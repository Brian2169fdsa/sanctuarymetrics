/* node --test tests/signature-page.test.js — the self-service signature page.
   Everyone here is made up: this repo is public. */
const test = require('node:test');
const assert = require('node:assert');
process.env.SUPABASE_URL = 'http://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const A = require('../lib/auth');
const handler = require('../lib/signature-page');

const STAFF = { id: '11111111-1111-1111-1111-111111111111', email: 'jexample@sanctuaryrecoverycenters.com', name: 'Jordan Example', role: 'member' };
const OTHER = { id: '22222222-2222-2222-2222-222222222222', email: 'rsample@sanctuaryrc.com', name: 'Riley Sample', role: 'member' };
const ADMIN = { id: '33333333-3333-3333-3333-333333333333', email: 'admin.test@sanctuaryrecoverycenters.com', name: 'Avery Admin', role: 'admin' };

let db, failHistory, failWebhook, webhookCalls, alerts, errors;
function reset() {
  db = {
    signature_staff: [
      { mailbox: 'jexample@sanctuaryrc.com', name: 'Jordan Example', credentials: null, title: 'Coordinator', phone: null, mobile: '(602) 555-0101',
        mobile_first: false, email_shown: 'jexample@sanctuaryrc.com', active: true, updated_at: '2026-12-01T10:00:00.000001+00:00', updated_by_name: null },
      { mailbox: 'rsample@sanctuaryrecoverycenters.com', name: 'Riley Sample', credentials: 'LCSW', title: 'Therapist', phone: '(602) 555-0102', mobile: null,
        mobile_first: false, email_shown: 'rsample@sanctuaryrecoverycenters.com', active: true, updated_at: '2026-12-01T10:00:00.000002+00:00', updated_by_name: null }
    ],
    signature_changes: []
  };
  failHistory = false; failWebhook = false; webhookCalls = []; alerts = []; errors = [];
  delete process.env.SIGNATURE_WEBHOOK_URL;
}
let nextId = 0;
const json = function (status, body) { return { ok: status < 300, status: status, text: async function () { return body === undefined ? '' : JSON.stringify(body); } }; };
function filter(rows, qs) {
  return rows.filter(function (r) {
    for (const [k, v] of qs) {
      if (['select', 'order', 'limit'].indexOf(k) >= 0) { continue; }
      if (v.startsWith('eq.') && String(r[k]) !== v.slice(3)) { return false; }
      if (v === 'is.true' && r[k] !== true) { return false; }
      if (v.startsWith('in.(')) { const list = v.slice(4, -1).split(',').map(function (x) { return x.replace(/^"|"$/g, ''); }); if (list.indexOf(r[k]) < 0) { return false; } }
    }
    return true;
  });
}
global.fetch = async function (url, opts) {
  opts = opts || {};
  if (url.startsWith('https://hooks.test/')) {
    webhookCalls.push(JSON.parse(opts.body));
    if (failWebhook) { throw new Error('connect ECONNREFUSED'); }
    return json(200, {});
  }
  const u = new URL(url), table = u.pathname.split('/').pop(), qs = Array.from(u.searchParams.entries());
  const rows = db[table], method = opts.method || 'GET', body = opts.body ? JSON.parse(opts.body) : null;
  if (method === 'GET') {
    const sel = u.searchParams.get('select');
    return json(200, filter(rows, qs).map(function (r) {
      if (!sel || sel === '*') { return r; }
      const o = {}; sel.split(',').forEach(function (c) { o[c] = r[c]; }); return o;
    }));
  }
  if (method === 'POST') {
    if (table === 'signature_changes' && failHistory) { return json(500, { message: 'down' }); }
    const row = Object.assign({ id: 'aaaaaaaa-0000-0000-0000-' + String(++nextId).padStart(12, '0'), changed_at: new Date().toISOString(), undone_at: null }, body);
    rows.push(row); return json(201, [row]);
  }
  if (method === 'PATCH') { const hit = filter(rows, qs); hit.forEach(function (r) { Object.assign(r, body); }); return json(200, hit); }
  if (method === 'DELETE') { filter(rows, qs).forEach(function (r) { rows.splice(rows.indexOf(r), 1); }); return json(204); }
  throw new Error('unexpected ' + method);
};
/* the signed-in person, and (for "View as") who the page is showing */
A.realUser = async function (req) { return req.real; };
A.currentUser = async function (req) { return req.shown || req.real; };
A.admins = async function () { return [ADMIN]; };
A.sendAlerts = async function (ids, alert) { alerts.push({ ids: ids, alert: alert }); };
const origError = console.error;
console.error = function () { errors.push(Array.from(arguments).join(' ')); };
test.after(function () { console.error = origError; });

function call(user, method, action, body, extra) {
  return new Promise(function (resolve) {
    const res = { headers: {}, setHeader: function (k, v) { this.headers[k] = v; }, getHeader: function () {},
      end: function (b) { resolve({ status: this.statusCode, body: b ? JSON.parse(b) : null }); } };
    handler(Object.assign({ method: method, url: '/api/auth?signature=' + action, body: body ? JSON.stringify(body) : undefined, headers: {}, real: user }, extra || {}), res);
  });
}
const row = function (m) { return db.signature_staff.filter(function (r) { return r.mailbox === m; })[0]; };
const save = function (user, mailbox, fields, at) {
  const r = row(mailbox);
  return call(user, 'POST', 'save', { mailbox: mailbox, fields: Object.assign({ name: r.name, credentials: r.credentials, title: r.title }, fields),
    updated_at: at === undefined ? r.updated_at : at });
};

test('the list is names and mailboxes only, and finds you on either domain', async function () {
  reset();
  const r = await call(STAFF, 'GET', 'list');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(Object.keys(r.body.staff[0]).sort(), ['mailbox', 'name']);
  assert.strictEqual(r.body.me, 'jexample@sanctuaryrc.com');
  assert.strictEqual(r.body.admin, false);
  assert.strictEqual((await call(Object.assign({}, STAFF, { email: 'nobody@sanctuaryrc.com' }), 'GET', 'list')).body.me, null);
  assert.strictEqual((await call(Object.assign({}, STAFF, { email: 'jexample@gmail.com' }), 'GET', 'list')).body.me, null);
});

test('signed out gets nothing', async function () {
  reset();
  assert.strictEqual((await call(null, 'GET', 'list')).status, 401);
});

test('staff see only themselves; admins see everyone', async function () {
  reset();
  assert.deepStrictEqual((await call(STAFF, 'GET', 'list')).body.staff.map(function (p) { return p.mailbox; }), ['jexample@sanctuaryrc.com']);
  assert.deepStrictEqual((await call(Object.assign({}, STAFF, { email: 'jexample@gmail.com' }), 'GET', 'list')).body.staff, []);
  const a = (await call(ADMIN, 'GET', 'list')).body;
  assert.strictEqual(a.admin, true);
  assert.ok(a.staff.length > 1);
  assert.strictEqual((await call(ADMIN, 'GET', 'get&mailbox=' + encodeURIComponent('rsample@sanctuaryrecoverycenters.com'))).body.signature.can_edit, true);
});

test('staff can\'t open, preview or change someone else\'s', async function () {
  reset();
  const other = 'rsample@sanctuaryrecoverycenters.com';
  const g = await call(STAFF, 'GET', 'get&mailbox=' + encodeURIComponent(other));
  assert.strictEqual(g.status, 403);
  assert.ok(!JSON.stringify(g.body).includes('Riley'));
  assert.strictEqual((await call(STAFF, 'POST', 'preview', { mailbox: other, fields: { name: 'X' } })).status, 403);
  const r = await save(STAFF, other, { title: 'Director' });
  assert.strictEqual(r.status, 403);
  assert.strictEqual(row(other).title, 'Therapist');
  assert.strictEqual(db.signature_changes.length, 0);
});

test('staff can edit their own, matched on either company domain', async function () {
  reset();
  /* signed in on sanctuaryrecoverycenters.com, row on sanctuaryrc.com */
  const r = await save(STAFF, 'jexample@sanctuaryrc.com', { title: 'Senior Coordinator' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(row('jexample@sanctuaryrc.com').title, 'Senior Coordinator');
  assert.strictEqual(row('jexample@sanctuaryrc.com').updated_by_name, 'Jordan Example');
  assert.notStrictEqual(row('jexample@sanctuaryrc.com').updated_at, '2026-12-01T10:00:00.000001+00:00');
  /* and the other way round */
  const r2 = await save(OTHER, 'rsample@sanctuaryrecoverycenters.com', { numbers: [{ type: 'Mobile', number: '602-555-0199' }] });
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(row('rsample@sanctuaryrecoverycenters.com').numbers[0].number, '602-555-0199');
});

test('admins can edit anyone', async function () {
  reset();
  const r = await save(ADMIN, 'rsample@sanctuaryrecoverycenters.com', { credentials: 'LCSW, LISAC' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(row('rsample@sanctuaryrecoverycenters.com').credentials, 'LCSW, LISAC');
  assert.strictEqual(row('rsample@sanctuaryrecoverycenters.com').updated_by_name, 'Avery Admin');
});

test('"View as": changes are recorded under the real signed-in admin', async function () {
  reset();
  const shown = Object.assign({}, STAFF, { view_as: true });
  const l = await call(ADMIN, 'GET', 'list', null, { shown: shown });
  assert.strictEqual(l.body.me, 'jexample@sanctuaryrc.com');
  assert.strictEqual(l.body.viewing_as, 'Jordan Example');
  assert.strictEqual(l.body.admin, false);
  assert.strictEqual(l.body.staff.length, 1);
  const r = await save(ADMIN, 'jexample@sanctuaryrc.com', { title: 'Lead' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(db.signature_changes[0].changed_by_name, 'Avery Admin');
  assert.strictEqual(db.signature_changes[0].changed_by_id, ADMIN.id);
});

test('numbers: the boxes start with what the signature shows, and removing all of them sticks', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com';
  const g = (await call(STAFF, 'GET', 'get&mailbox=' + encodeURIComponent(m))).body.signature;
  assert.deepStrictEqual(g.numbers.map(function (n) { return n.type; }), ['Main', 'Mobile', 'Fax']);
  g.numbers.forEach(function (n) { assert.ok(g.html.includes(n.number)); });
  /* sending the same list back is not a change */
  assert.strictEqual((await save(STAFF, m, { numbers: g.numbers })).status, 400);
  const two = [{ type: 'Mobile', number: '(602) 555-0101' }, { type: 'Mobile', number: '(602) 555-0177' }];
  const r = await save(STAFF, m, { numbers: two });
  assert.deepStrictEqual(r.body.signature.numbers, two);
  assert.ok(!r.body.signature.html.includes('978-8783'));
  const none = await save(STAFF, m, { numbers: [] });
  assert.deepStrictEqual(none.body.signature.numbers, []);
  /* undo puts the two back, whatever order the database hands the keys over in */
  row(m).numbers = []; const last = db.signature_changes[db.signature_changes.length - 1];
  last.old_values.numbers = last.old_values.numbers.map(function (n) { return { number: n.number, type: n.type }; });
  assert.strictEqual((await call(ADMIN, 'POST', 'undo', { id: last.id })).status, 200);
  assert.strictEqual(row(m).numbers.length, 2);
});

test('booking link: Safe Links are unwrapped, other sites refused, older pages leave it alone', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com', url = 'https://outlook.office.com/bookwithme/user/abc@sanctuaryrc.com?anonymous&ep=x';
  const wrapped = 'https://nam12.safelinks.protection.outlook.com/?url=' + encodeURIComponent(url) + '&data=' + 'z'.repeat(300) + '&reserved=0';
  const r = await save(STAFF, m, { booking_url: wrapped });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(row(m).booking_url, url);
  assert.match(r.body.signature.html, /Book time to meet with me/);
  const bad = await save(STAFF, m, { booking_url: 'https://example.com/book' });
  assert.strictEqual(bad.status, 400);
  assert.match(bad.body.fields.booking_url, /Microsoft booking page/);
  assert.strictEqual((await save(STAFF, m, { title: 'Lead' })).status, 200);
  assert.strictEqual(row(m).booking_url, url);
  assert.strictEqual((await save(STAFF, m, { booking_url: '' })).status, 200);
  assert.strictEqual(row(m).booking_url, null);
});

test('bad input is rejected; blanks become null', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com';
  const bad = [
    [{ name: '   ' }, 'name', /required/],
    [{ title: 'Line one\nLine two' }, 'title', /one line/],
    [{ credentials: 'x'.repeat(121) }, 'credentials', /at most 120/],
    [{ name: 'x'.repeat(81) }, 'name', /at most 80/],
    [{ numbers: [{ type: 'Phone', number: 'call me' }] }, 'numbers', /digits/],
    [{ numbers: [{ type: 'Mobile', number: '602-555-0100; drop' }] }, 'numbers', /digits/],
    [{ numbers: [{ type: 'Pager', number: '602-555-0100' }] }, 'numbers', /type/],
    [{ numbers: 'x' }, 'numbers', /type/],
    [{ numbers: Array(7).fill({ type: 'Phone', number: '602-555-0100' }) }, 'numbers', /up to 6/],
    [{ numbers: [{ type: 'Phone', number: '(602) 555-0100 x 5' }] }, 'numbers', /digits/],
    [{ title: 42 }, 'title', /text/]
  ];
  for (const [fields, key, re] of bad) {
    const r = await save(STAFF, m, fields);
    assert.strictEqual(r.status, 400, JSON.stringify(fields));
    assert.match(r.body.fields[key], re);
  }
  assert.strictEqual(db.signature_changes.length, 0);
  assert.strictEqual(row(m).title, 'Coordinator');
  const ok = await save(STAFF, m, { name: '  Jordan Example  ', numbers: [{ type: 'Phone', number: ' (602) 555-0100 ext. 12 ' }, { type: 'Fax', number: '  ' }], title: '   ' });
  assert.strictEqual(ok.status, 200);
  assert.deepStrictEqual(row(m).numbers, [{ type: 'Phone', number: '(602) 555-0100 ext. 12' }]);
  assert.strictEqual(row(m).title, null);
  assert.strictEqual(row(m).name, 'Jordan Example');
  /* nothing changed: nothing saved */
  assert.strictEqual((await save(STAFF, m, {})).status, 400);
});

test('what people type is escaped in the HTML', async function () {
  reset();
  const r = await call(STAFF, 'POST', 'preview', { mailbox: 'jexample@sanctuaryrc.com',
    fields: { name: 'Jordan <b>Example</b>', title: '<script>alert(1)</script>"&', credentials: '<img src=x onerror=y>' } });
  assert.strictEqual(r.status, 200);
  assert.ok(!/<script>|<b>Example|<img src=x/.test(r.body.html));
  assert.match(r.body.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&amp;/);
  /* the preview saved nothing */
  assert.strictEqual(row('jexample@sanctuaryrc.com').title, 'Coordinator');
  assert.strictEqual(db.signature_changes.length, 0);
  /* and it's the real design, not a copy */
  assert.match(r.body.html, /42 CFR Part 2/);
});

test('every save writes history first; no history, no save', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com';
  await save(STAFF, m, { title: 'Manager', numbers: [] });
  assert.strictEqual(db.signature_changes.length, 1);
  const c = db.signature_changes[0];
  assert.strictEqual(c.mailbox, m);
  assert.deepStrictEqual(c.old_values, { title: 'Coordinator', numbers: [{ type: 'Main', number: '(844) 978-8783' }, { type: 'Mobile', number: '(602) 555-0101' }, { type: 'Fax', number: '(480) 281-5225' }] });
  assert.deepStrictEqual(c.new_values, { title: 'Manager', numbers: [] });
  assert.strictEqual(c.changed_by_name, 'Jordan Example');
  assert.strictEqual(c.kind, 'edit');
  failHistory = true;
  const r = await save(STAFF, m, { title: 'Director' });
  assert.strictEqual(r.status, 502);
  assert.strictEqual(row(m).title, 'Manager');
  assert.strictEqual(db.signature_changes.length, 1);
});

test('two people editing the same row: the second gets "reload", not an overwrite', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com', seen = row(m).updated_at;
  assert.strictEqual((await save(ADMIN, m, { title: 'First' }, seen)).status, 200);
  const r = await save(STAFF, m, { title: 'Second' }, seen);
  assert.strictEqual(r.status, 409);
  assert.match(r.body.message, /Reload/);
  assert.strictEqual(row(m).title, 'First');
  assert.strictEqual(db.signature_changes.length, 1);
});

test('admins see recent changes and can undo one', async function () {
  reset();
  const m = 'rsample@sanctuaryrecoverycenters.com';
  await save(OTHER, m, { title: 'Clinical Director', credentials: 'LCSW, LISAC' });
  assert.strictEqual((await call(OTHER, 'GET', 'changes')).status, 403);
  const list = await call(ADMIN, 'GET', 'changes');
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.body.changes[0].person, 'Riley Sample');
  assert.strictEqual((await call(OTHER, 'POST', 'undo', { id: list.body.changes[0].id })).status, 403);
  const u = await call(ADMIN, 'POST', 'undo', { id: list.body.changes[0].id });
  assert.strictEqual(u.status, 200);
  assert.strictEqual(row(m).title, 'Therapist');
  assert.strictEqual(row(m).credentials, 'LCSW');
  assert.strictEqual(db.signature_changes.length, 2);
  assert.strictEqual(db.signature_changes[1].kind, 'undo');
  assert.ok(db.signature_changes[0].undone_at);
  assert.strictEqual((await call(ADMIN, 'POST', 'undo', { id: list.body.changes[0].id })).status, 409);
});

test('undo is refused once the signature has changed again', async function () {
  reset();
  const m = 'jexample@sanctuaryrc.com';
  await save(STAFF, m, { title: 'One' });
  const first = db.signature_changes[0].id;
  await save(STAFF, m, { title: 'Two' });
  const r = await call(ADMIN, 'POST', 'undo', { id: first });
  assert.strictEqual(r.status, 409);
  assert.strictEqual(row(m).title, 'Two');
});

test('admins are alerted, with title and credential changes called out', async function () {
  reset();
  await save(OTHER, 'rsample@sanctuaryrecoverycenters.com', { title: 'Director', credentials: 'LPC' });
  assert.strictEqual(alerts.length, 1);
  assert.deepStrictEqual(alerts[0].ids, [ADMIN.id]);
  assert.match(alerts[0].alert.title, /Riley Sample changed their own email signature/);
  assert.match(alerts[0].alert.title, /job title and credentials changed/);
  assert.match(alerts[0].alert.body, /Job title: Therapist → Director/);
});

test('a webhook failure doesn\'t lose the save, and logs nothing personal', async function () {
  reset();
  process.env.SIGNATURE_WEBHOOK_URL = 'https://hooks.test/flow';
  failWebhook = true;
  const r = await save(STAFF, 'jexample@sanctuaryrc.com', { title: 'Lead' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(row('jexample@sanctuaryrc.com').title, 'Lead');
  assert.strictEqual(webhookCalls.length, 1);
  assert.strictEqual(webhookCalls[0].event, 'signature.changed');
  assert.deepStrictEqual(webhookCalls[0].changes, { title: { old: 'Coordinator', new: 'Lead' } });
  assert.strictEqual(webhookCalls[0].title_changed, true);
  assert.ok(errors.length >= 1);
  errors.forEach(function (e) { assert.ok(!/Jordan|jexample|Lead|Coordinator|@/.test(e), e); });
  /* with it working, it's sent too */
  failWebhook = false; webhookCalls = [];
  assert.strictEqual((await save(STAFF, 'jexample@sanctuaryrc.com', { title: 'Lead 2' })).status, 200);
  assert.strictEqual(webhookCalls.length, 1);
});
