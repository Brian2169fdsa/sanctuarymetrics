/* node --test tests/signatures.test.js — the Outlook signature add-in */
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const S = require('../lib/signature-html');
const KEY = 'k'.repeat(40);
process.env.SIGNATURE_ADDIN_KEY = KEY;
process.env.SUPABASE_URL = 'http://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const handler = require('../lib/signatures');

const P = { name: 'Test Person', credentials: 'LCSW', title: 'Therapist', phone: null, mobile: '(602) 555-0100', email_shown: 'tperson@sanctuaryrc.com' };
let asked = [], rows = [P], dbStatus = 200;
global.fetch = async function (url) { asked.push(url); return { ok: dbStatus === 200, status: dbStatus, text: async function () { return JSON.stringify(rows); } }; };

function call(method, url, body) {
  return new Promise(function (resolve) {
    const res = { headers: {}, setHeader: function (k, v) { this.headers[k] = v; }, end: function (b) { resolve({ status: this.statusCode, headers: this.headers, body: b }); } };
    handler({ method: method, url: url, body: body, headers: {} }, res);
  });
}
const lookup = function (email, k) { return call('POST', '/api/auth?outlook=lookup&k=' + (k || KEY), JSON.stringify({ email: email })); };

test('keeps the words the Exchange rules look for', function () {
  [S.html(P), S.text(P)].forEach(function (s) { assert.match(s, /42 CFR Part 2/); assert.match(s, /True Healing/); });
});
test('escapes what people type', function () {
  const h = S.html(Object.assign({}, P, { title: '<script>x</script>"&' }));
  assert.ok(!h.includes('<script>')); assert.match(h, /&lt;script&gt;x&lt;\/script&gt;&quot;&amp;/);
});
test('a booking link shows only when it is a Microsoft booking page', function () {
  const ok = 'https://outlook.office.com/bookwithme/user/abc@sanctuaryrecoverycenters.com?anonymous&ep=x';
  assert.match(S.html(Object.assign({}, P, { booking_url: ok })), /anonymous&amp;ep=x"[^>]*>Book time to meet with me/);
  [null, 'https://evil.test/bookwithme/user/a', 'javascript:alert(1)', ok + '"onclick="x'].forEach(function (u) {
    assert.ok(!S.html(Object.assign({}, P, { booking_url: u })).includes('Book time')); });
});
test('wrong or missing key gets nothing', async function () {
  assert.strictEqual((await lookup('a@sanctuaryrc.com', 'nope')).status, 404);
  assert.strictEqual((await call('GET', '/api/auth?outlook=js')).status, 404);
});
test('either company domain finds the person; others are never looked up', async function () {
  asked = [];
  const r = JSON.parse((await lookup('TPerson@SanctuaryRC.com')).body);
  assert.strictEqual(r.found, true); assert.match(r.html, /Test Person, LCSW/);
  assert.match(decodeURIComponent(asked[0]), /"tperson@sanctuaryrecoverycenters.com","tperson@sanctuaryrc.com"/);
  asked = [];
  for (const bad of ['x@gmail.com', '', null, 'a"),(b@sanctuaryrc.com', 'a@sanctuaryrc.com.evil.com']) {
    assert.deepStrictEqual(JSON.parse((await lookup(bad)).body), { found: false });
  }
  assert.strictEqual(asked.length, 0);
});

/* run the real add-in code against a stand-in for Outlook */
async function compose(opts) {
  const js = (await call('GET', '/api/auth?outlook=js&k=' + KEY)).body;
  const log = []; let fn;
  const item = { body: { setSignatureAsync: function (s, o, cb) {
    const fail = opts.plain && o.coercionType === 'html';
    log.push((fail ? 'refused ' : 'set ') + o.coercionType + (/Test Person/.test(s) ? '' : ' WRONG')); cb({ status: fail ? 'failed' : 'succeeded' }); } } };
  if (!opts.noDisable) { item.disableClientSignatureAsync = function (cb) { log.push('old signature off'); cb({ status: 'succeeded' }); }; }
  function XHR() {}
  XHR.prototype = { open: function (m, u) { this.u = u; }, setRequestHeader: function () {}, send: async function (b) {
    if (opts.offline) { this.onerror(); return; }
    assert.strictEqual(this.u, 'https://sanctuarymetrics.vercel.app/outlook/' + KEY + '/lookup');
    const r = await call('POST', '/api/auth?outlook=lookup&k=' + KEY, b);
    this.readyState = 4; this.status = r.status; this.responseText = r.body; this.onreadystatechange(); } };
  vm.runInNewContext(js, { XMLHttpRequest: XHR, Office: { CoercionType: { Html: 'html', Text: 'text' }, AsyncResultStatus: { Succeeded: 'succeeded' },
    actions: { associate: function (n, f) { fn = f; } }, context: { mailbox: { item: item, userProfile: { emailAddress: 'tperson@sanctuaryrc.com' } } } } });
  await new Promise(function (done) { let n = 0; fn({ completed: function () { n++; log.push('done'); assert.strictEqual(n, 1); done(); } }); });
  return log;
}
test('replaces the old signature', async function () { assert.deepStrictEqual(await compose({}), ['old signature off', 'set html', 'done']); });
test('works where the old signature can\'t be turned off first', async function () { assert.deepStrictEqual(await compose({ noDisable: true }), ['set html', 'done']); });
test('plain-text emails get the text version', async function () { assert.deepStrictEqual(await compose({ plain: true }), ['old signature off', 'refused html', 'set text', 'done']); });
test('offline, not listed or database down: the email is left alone', async function () {
  assert.deepStrictEqual(await compose({ offline: true }), ['done']);
  rows = []; assert.deepStrictEqual(await compose({}), ['done']); rows = [P];
  dbStatus = 500; assert.deepStrictEqual(await compose({}), ['done']); dbStatus = 200;
});
