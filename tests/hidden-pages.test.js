/* node --test tests/hidden-pages.test.js — hiding single tabs from one person */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
process.env.SUPABASE_URL = 'http://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const A = require('../lib/auth');
const HID = ['projects', 'biziq', 'salesforce', 'offboarding', 'sanctuaryci', 'fundraising', 'pal-email', 'cpao-admin'];
const PERSON = { id: '1', email: 'person@sanctuaryrc.com', role: 'member', access_reports: true, hidden_pages: HID };

test('hidden pages leave the rest of someone\'s access alone', function () {
  assert.deepStrictEqual(A.access(PERSON).hidden, HID);
  assert.strictEqual(A.access(PERSON).reports, true);
  assert.strictEqual(A.canReport(PERSON, 'fundraising'), false);
  assert.strictEqual(A.canReport(PERSON, 'compare'), true);
  assert.strictEqual(A.canReport(Object.assign({}, PERSON, { access_reports: false }), 'compare'), false);
});
test('admins are never locked out; unknown names and older accounts are fine', function () {
  assert.deepStrictEqual(A.access(Object.assign({}, PERSON, { role: 'admin' })).hidden, []);
  assert.deepStrictEqual(A.access(Object.assign({}, PERSON, { hidden_pages: ['nope', 'print'] })).hidden, ['print']);
  assert.deepStrictEqual(A.access({ id: '2', email: 'a@b.c', role: 'member' }).hidden, []);
});

async function visit(user, page, opts) {
  opts = opts || {};
  const src = fs.readFileSync(path.join(__dirname, '../middleware.js'), 'utf8');
  const mw = (await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))).default;
  global.fetch = async function (url) {
    if (opts.noColumn && url.includes('hidden_pages')) { return { ok: false, status: 400 }; }
    const body = url.includes('/app_sessions') ? [{ user: opts.viewer || user }] : [user];
    return { ok: true, status: 200, json: async function () { return body; } };
  };
  const r = await mw(new Request('https://site.test' + page, { headers: { cookie: 'sm_session=t' + (opts.viewer ? '; sm_view_as=' + user.email : '') } }));
  return r ? r.headers.get('location') || r.status : 'ok';
}
test('the front door blocks each hidden page and nothing else', async function () {
  for (const p of HID) { assert.match(String(await visit(PERSON, '/' + p + '.html')), /home\.html\?denied=/, p); }
  for (const p of ['/pal-email', '/donors.html', '/cpao-mail.html']) { assert.match(String(await visit(PERSON, p)), /denied=/, p); }
  for (const p of ['/', '/home.html', '/index.html', '/compare.html', '/twoweeks.html', '/social.html', '/print.html', '/photos.html', '/website.html', '/signature.html']) {
    assert.strictEqual(await visit(PERSON, p), 'ok', p);
  }
});
test('"View as" shows the same, and the site works before the SQL is run', async function () {
  const admin = { role: 'admin', email: 'breinhart@sanctuaryrecoverycenters.com' };
  assert.match(String(await visit(PERSON, '/projects.html', { viewer: admin })), /denied=/);
  assert.strictEqual(await visit(admin, '/projects.html'), 'ok');
  const older = { role: 'member', email: 'p@sanctuaryrc.com', access_reports: false };
  assert.match(String(await visit(older, '/compare.html', { noColumn: true })), /denied=/);
  assert.strictEqual(await visit(older, '/print.html', { noColumn: true }), 'ok');
});
test('new accounts start without the restricted tabs, and the lists agree', function () {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/hidden-pages.sql'), 'utf8');
  const mw = fs.readFileSync(path.join(__dirname, '../middleware.js'), 'utf8');
  assert.ok(sql.includes("'{" + A.DEFAULT_HIDDEN.join(',') + "}'"));
  assert.ok(mw.includes("const DEFAULT_HIDDEN = ['" + A.DEFAULT_HIDDEN.join("', '") + "'];"));
  assert.ok(A.DEFAULT_HIDDEN.every(function (p) { return A.HIDEABLE.indexOf(p) >= 0; }));
});
