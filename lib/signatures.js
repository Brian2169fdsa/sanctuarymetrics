/* ============================================================================
   Outlook signature add-in, served at /outlook/<key>/… (rewritten in
   vercel.json to /api/auth?outlook=…, so the site stays within Vercel's 12
   functions). See OUTLOOK_SIGNATURE.md.

     GET  /outlook/<key>/launchevent.js     the add-in's code
     GET  /outlook/<key>/launchevent.html   the page that loads it
     POST /outlook/<key>/lookup {email}     that person's signature
                                            → { found, html, text }

   Outlook can't send a site session from inside an email, so the key in the
   address is what keeps the staff list from being open to anyone. It is only
   in the manifest that a Microsoft 365 admin deploys. A lookup returns one
   person's signature: what already goes out on every email they send.

   Environment: SIGNATURE_ADDIN_KEY (32+ letters and numbers), SUPABASE_URL,
   SUPABASE_SERVICE_ROLE_KEY.
   ========================================================================== */

const fs = require('fs');
const path = require('path');
const { sendJSON, readBody, passwordOk, supabase } = require('./db');
const S = require('./signature-html');

const DOMAINS = ['sanctuaryrecoverycenters.com', 'sanctuaryrc.com'];
const COLS = '*';   /* so a new optional column can't break the add-in before its SQL is run */

/* both company domains reach the same person, so look the mailbox up under either */
function mailboxes(email) {
  const m = /^([a-z0-9._'+-]{1,64})@([a-z0-9.-]{1,190})$/.exec(String(email || '').trim().toLowerCase());
  if (!m || DOMAINS.indexOf(m[2]) < 0) { return null; }
  return DOMAINS.map(function (d) { return m[1] + '@' + d; });
}

function send(res, type, body) {
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(body);
}

module.exports = async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const key = process.env.SIGNATURE_ADDIN_KEY;
  if (!key || key.length < 32 || !passwordOk(q.get('k'), key)) { return sendJSON(res, 404, { error: 'not_found' }); }
  /* classic Outlook on Windows runs the code outside a web page */
  res.setHeader('Access-Control-Allow-Origin', '*');

  const what = q.get('outlook');
  if (what === 'js' && req.method === 'GET') {
    const base = (process.env.SITE_URL || 'https://sanctuarymetrics.vercel.app').replace(/\/+$/, '');
    const js = fs.readFileSync(path.join(__dirname, 'outlook-launchevent.js'), 'utf8');
    return send(res, 'application/javascript; charset=utf-8', js.replace('__LOOKUP_URL__', base + '/outlook/' + key + '/lookup'));
  }
  if (what === 'html' && req.method === 'GET') {
    return send(res, 'text/html; charset=utf-8', '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sanctuary email signature</title>' +
      '<script src="https://appsforoffice.microsoft.com/lib/1/hosted/office.js"></script><script src="launchevent.js"></script></head>' +
      '<body style="font:14px Arial,sans-serif;padding:16px">Your Sanctuary signature is added when you start a new email or reply.</body></html>');
  }
  if (what === 'lookup' && req.method === 'POST') {
    let boxes;
    try { boxes = mailboxes((await readBody(req)).email); } catch (e) { return sendJSON(res, 400, { error: 'bad_request' }); }
    if (!boxes) { return sendJSON(res, 200, { found: false }); }
    try {
      const rows = await supabase('GET', '?active=is.true&mailbox=in.(' + boxes.map(function (b) { return encodeURIComponent('"' + b + '"'); }).join(',') +
        ')&select=' + COLS + '&limit=1', null, null, 'signature_staff');
      if (!rows.length) { return sendJSON(res, 200, { found: false }); }
      return sendJSON(res, 200, { found: true, html: S.html(rows[0]), text: S.text(rows[0]) });
    } catch (e) {
      console.error('signature lookup failed', e.status || '');
      return sendJSON(res, 502, { error: 'storage' });
    }
  }
  return sendJSON(res, 405, { error: 'method' });
};
module.exports.mailboxes = mailboxes;
