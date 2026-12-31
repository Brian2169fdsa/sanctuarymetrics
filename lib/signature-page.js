/* ============================================================================
   Self-service email signatures (signature.html), served at
   /api/auth?signature=… so the site stays within Vercel's 12 functions.

     GET  ?signature=list                     names and mailboxes: just you, or everyone for admins
     GET  ?signature=get&mailbox=…            one person's fields + the real HTML
     POST ?signature=preview {mailbox, fields}  fields → HTML; saves nothing
     POST ?signature=save {mailbox, fields, updated_at}
     GET  ?signature=changes                  admins: recent changes
     POST ?signature=undo {id}                admins: put a change back

   The HTML always comes from lib/signature-html.js, the same code the Outlook
   add-in uses (lib/signatures.js), so a save reaches Outlook on the person's
   next new email with no other step. Staff edit fields, never HTML.

   Staff can see and change only their own signature (matched on the part of
   the email before the @, on either company domain); admins can see and
   change anyone's. "View as" is read-only for the person being
   viewed: changes are made and recorded as the real signed-in admin.

   Every save writes a row to public.signature_changes first
   (supabase/signature-changes.sql). If that fails the change isn't saved.

   Optional: SIGNATURE_WEBHOOK_URL — each change is also POSTed there as JSON
   (for Power Automate). A failure there never undoes the save.
   ========================================================================== */

const { sendJSON, readBody, supabase } = require('./db');
const A = require('./auth');
const S = require('./signature-html');
const { mailboxes } = require('./signatures');

/* editable fields and their limits (supabase/signatures.sql) */
const FIELDS = { name: 80, credentials: 120, title: 120, booking_url: 400 };
const MAX_NUMBERS = 6, NUMBER_LENGTH = 40;
const LABELS = { name: 'Name', credentials: 'Credentials', title: 'Job title', booking_url: 'Booking link', numbers: 'Phone numbers' };
const ROW_COLS = '*';
const MAILBOX = /^[a-z0-9._'+-]{1,64}@[a-z0-9.-]{1,130}$/;
const WEBHOOK_TIMEOUT_MS = 5000;

/* ── validation ─────────────────────────────────────────────────────────── */
/* digits and normal phone characters, optionally followed by "ext. 123" */
const PHONE = /^\+?[0-9 ().\-/]*[0-9][0-9 ().\-/]*(?:\s*,?\s*ext\.?\s*[0-9]{1,6})?$/i;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;

/* a link copied out of an email is wrapped by Microsoft's Safe Links: get the real one */
function unwrap(v) {
  if (v.length > 4000 || !/^https:\/\/[a-z0-9-]+\.safelinks\.protection\.outlook\.com\//i.test(v)) { return v; }
  try { return new URL(v).searchParams.get('url') || v; } catch (e) { return v; }
}

/* → { fields } or { errors: {field: message} }. Blanks become null. */
function clean(input) {
  input = input && typeof input === 'object' ? input : {};
  const fields = {}, errors = {};
  Object.keys(FIELDS).forEach(function (k) {
    const raw = input[k];
    if (raw !== null && raw !== undefined && typeof raw !== 'string') { errors[k] = LABELS[k] + ' must be text.'; return; }
    /* a page left open from before this field existed doesn't send it: leave it alone */
    if (k === 'booking_url' && raw === undefined) { return; }
    let v = String(raw || '').trim();
    if (k === 'booking_url') { v = unwrap(v); }
    if (CONTROL.test(v)) { errors[k] = LABELS[k] + ' must be on one line.'; return; }
    if (v.length > FIELDS[k]) { errors[k] = LABELS[k] + ' can be at most ' + FIELDS[k] + ' characters.'; return; }
    if (k === 'booking_url' && v && !S.bookingUrl({ booking_url: v })) {
      errors[k] = 'That isn\'t a Microsoft booking page. It should start with https://outlook.office.com/bookwithme/.'; return;
    }
    fields[k] = v || null;
  });
  /* [{type, number}], top to bottom; a page left open from before this existed doesn't send it */
  if (input.numbers !== undefined) {
    const list = Array.isArray(input.numbers) ? input.numbers : null;
    const rows = (list || []).map(function (n) {
      return { type: n && n.type, number: n && typeof n.number === 'string' ? n.number.trim() : '' };
    }).filter(function (n) { return n.number; });
    if (!list || rows.some(function (n) { return S.TYPES.indexOf(n.type) < 0; })) { errors.numbers = 'Pick a type for each number.'; }
    else if (rows.length > MAX_NUMBERS) { errors.numbers = 'You can have up to ' + MAX_NUMBERS + ' numbers.'; }
    else if (rows.some(function (n) { return n.number.length > NUMBER_LENGTH || !PHONE.test(n.number); })) {
      errors.numbers = 'Numbers can only use digits, spaces, ( ) - . + / and "ext.", like (602) 555-0100 ext. 12.';
    } else { fields.numbers = rows; }
  }
  if (!errors.name && !fields.name) { errors.name = 'Name is required.'; }
  return Object.keys(errors).length ? { errors: errors } : { fields: fields };
}

function pick(row) {
  const o = {};
  Object.keys(FIELDS).forEach(function (k) { o[k] = row[k] === undefined || row[k] === '' ? null : row[k]; });
  o.numbers = S.numbers(row);
  return o;
}
/* compare values, including the list of numbers, whatever order the database returns its keys in */
function same(a, b) {
  const flat = function (v) { return Array.isArray(v) ? JSON.stringify(v.map(function (n) { return [n.type, n.number]; })) : v || null; };
  return flat(a) === flat(b);
}
function shown(v) { return Array.isArray(v) ? v.map(function (n) { return n.type + ' ' + n.number; }).join(', ') || '(none)' : v || '(blank)'; }
function diff(before, after) {
  return Object.keys(FIELDS).concat('numbers').filter(function (k) { return !same(before[k], after[k]); });
}

/* ── who may do what ────────────────────────────────────────────────────── */
function isAdmin(u) { return !!u && A.access(u).admin; }
function ownMailboxes(u) { return (u && mailboxes(u.email)) || []; }
/* the same rule for seeing one and changing one */
function canEdit(u, mailbox) { return isAdmin(u) || ownMailboxes(u).indexOf(mailbox) >= 0; }

/* ── storage ────────────────────────────────────────────────────────────── */
async function getRow(mailbox) {
  return (await supabase('GET', '?mailbox=eq.' + encodeURIComponent(mailbox) + '&select=' + ROW_COLS + '&limit=1', null, null, 'signature_staff'))[0] || null;
}

/* save the new values for one row; the history row goes first, and the
   update only lands if the row is still what the editor saw */
async function save(actor, row, fields, opts) {
  opts = opts || {};
  const before = pick(row), changed = diff(before, fields);
  if (!changed.length) { return { status: 400, body: { error: 'unchanged', message: 'Nothing has changed.' } }; }
  const old = {}, now = {};
  changed.forEach(function (k) { old[k] = before[k]; now[k] = fields[k]; });

  let change;
  try {
    change = (await supabase('POST', '', {
      mailbox: row.mailbox, old_values: old, new_values: now, kind: opts.undoOf ? 'undo' : 'edit', undo_of: opts.undoOf || null,
      changed_by_id: actor.id || null, changed_by_name: actor.name || actor.email || null, changed_by_email: actor.email || null
    }, null, 'signature_changes'))[0];
  } catch (e) {
    console.error('signature history write failed', e.status || '');
    return { status: 502, body: { error: 'history', message: 'The change couldn\'t be recorded, so it wasn\'t saved. Try again shortly.' } };
  }

  let rows;
  try {
    rows = await supabase('PATCH', '?mailbox=eq.' + encodeURIComponent(row.mailbox) + '&updated_at=eq.' + encodeURIComponent(row.updated_at) +
      '&select=' + ROW_COLS, Object.assign({}, now, { updated_by_name: actor.name || actor.email || null, updated_at: new Date().toISOString() }),
      null, 'signature_staff');
  } catch (e) {
    await dropChange(change);
    console.error('signature save failed', e.status || '');
    return { status: 502, body: { error: 'storage', message: 'Could not save the signature. Try again shortly.' } };
  }
  if (!rows || !rows.length) {
    await dropChange(change);
    return { status: 409, body: conflict() };
  }

  const saved = rows[0];
  await announce(actor, saved, old, now, change, opts);
  return { status: 200, body: { ok: true, change_id: change && change.id, signature: view(saved, actor) } };
}
function conflict() {
  return { error: 'conflict', message: 'This signature was changed by someone else since you opened it. Reload to see the latest, then make your change again.' };
}
async function dropChange(change) {
  if (!change || !change.id) { return; }
  try { await supabase('DELETE', '?id=eq.' + change.id, null, { Prefer: 'return=minimal' }, 'signature_changes'); } catch (e) { /* the save didn't happen either way */ }
}

/* ── after a save: admin alerts and the Power Automate webhook ─────────── */
function changeLines(old, now) {
  return Object.keys(now).map(function (k) {
    return LABELS[k] + ': ' + shown(old[k]) + ' → ' + shown(now[k]);
  });
}
async function announce(actor, row, old, now, change, opts) {
  const who = actor.name || actor.email || 'Someone';
  const self = ownMailboxes(actor).indexOf(row.mailbox) >= 0;
  const flags = [];
  if ('title' in now) { flags.push('job title'); }
  if ('credentials' in now) { flags.push('credentials'); }
  try {
    const ids = (await A.admins()).map(function (a) { return a.id; }).filter(function (id) { return id !== actor.id; });
    await A.sendAlerts(ids, {
      from_user_id: actor.id || null, kind: 'alert', link: 'signature.html',
      title: (opts.undoOf ? who + ' undid a signature change for ' + row.name
        : who + ' changed ' + (self ? 'their own' : row.name + '\'s') + ' email signature') + (flags.length ? ' — ' + flags.join(' and ') + ' changed' : ''),
      body: changeLines(old, now).join('\n')
    });
  } catch (e) { /* alerts never block a save */ }

  const url = process.env.SIGNATURE_WEBHOOK_URL;
  if (!url) { return; }
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, WEBHOOK_TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({
        event: opts.undoOf ? 'signature.undone' : 'signature.changed', change_id: change && change.id,
        mailbox: row.mailbox, name: row.name, changed_by: who, changed_by_email: actor.email || null, changed_at: row.updated_at,
        changes: Object.keys(now).reduce(function (o, k) { o[k] = { old: old[k], new: now[k] }; return o; }, {}),
        title_changed: 'title' in now, credentials_changed: 'credentials' in now
      })
    });
    if (!r.ok) { console.error('signature webhook failed', r.status); }
  } catch (e) {
    console.error('signature webhook failed', e.name === 'AbortError' ? 'timeout' : 'network');
  } finally { clearTimeout(timer); }
}

/* ── responses ──────────────────────────────────────────────────────────── */
function view(row, actor) {
  return Object.assign(pick(row), {
    mailbox: row.mailbox, email_shown: row.email_shown, address: S.ADDRESS, active: row.active !== false,
    updated_at: row.updated_at, updated_by_name: row.updated_by_name || null,
    html: S.html(row), can_edit: canEdit(actor, row.mailbox)
  });
}

module.exports = async function handler(req, res) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return sendJSON(res, 503, { error: 'not_configured', message: 'Accounts are not set up yet.' });
  }
  const q = new URL(req.url, 'http://x').searchParams;
  const action = q.get('signature');
  try {
    /* the person really signed in (an admin's own account during "View as") */
    const actor = await A.realUser(req);
    if (!actor) { return sendJSON(res, 401, { error: 'signin', message: 'Sign in first.' }); }

    if (req.method === 'GET' && action === 'list') {
      /* the person the page is for: the viewed-as person during "View as", so an
         admin sees what that person sees */
      const shown = await A.currentUser(req) || actor;
      const mine = ownMailboxes(shown), all = isAdmin(shown);
      const rows = !all && !mine.length ? [] : await supabase('GET', '?active=is.true' + (all ? '' : '&mailbox=in.(' + mine.map(function (b) {
        return encodeURIComponent('"' + b + '"'); }).join(',') + ')') + '&select=mailbox,name&order=name.asc', null, null, 'signature_staff');
      const me = rows.filter(function (r) { return mine.indexOf(r.mailbox) >= 0; })[0];
      return sendJSON(res, 200, { staff: rows, me: me ? me.mailbox : null, admin: all,
                                  viewing_as: shown !== actor ? shown.name || shown.email : null });
    }

    if (req.method === 'GET' && action === 'get') {
      const mailbox = String(q.get('mailbox') || '').toLowerCase();
      if (!MAILBOX.test(mailbox)) { return sendJSON(res, 400, { error: 'mailbox', message: 'Pick someone from the list.' }); }
      if (!canEdit(actor, mailbox)) { return sendJSON(res, 403, { error: 'not_yours', message: 'You can only see your own signature.' }); }
      const row = await getRow(mailbox);
      if (!row || (row.active === false && !isAdmin(actor))) { return sendJSON(res, 404, { error: 'not_found', message: 'That person isn\'t on the signature list.' }); }
      return sendJSON(res, 200, { signature: view(row, actor) });
    }

    if (req.method === 'GET' && action === 'changes') {
      if (!isAdmin(actor)) { return sendJSON(res, 403, { error: 'admin', message: 'Only admins can see the change history.' }); }
      const rows = await supabase('GET', '?select=id,mailbox,old_values,new_values,kind,undo_of,undone_at,changed_by_name,changed_at' +
        '&order=changed_at.desc&limit=30', null, null, 'signature_changes');
      const names = {};
      if (rows.length) {
        const boxes = rows.map(function (r) { return r.mailbox; }).filter(function (m, i, a) { return a.indexOf(m) === i; });
        (await supabase('GET', '?mailbox=in.(' + boxes.map(function (b) { return encodeURIComponent('"' + b + '"'); }).join(',') + ')&select=mailbox,name',
          null, null, 'signature_staff')).forEach(function (r) { names[r.mailbox] = r.name; });
      }
      return sendJSON(res, 200, { changes: rows.map(function (r) { return Object.assign({ person: names[r.mailbox] || r.mailbox }, r); }) });
    }

    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return sendJSON(res, 405, { error: 'method', message: 'Method not allowed.' }); }
    const b = await readBody(req);

    if (action === 'preview' || action === 'save') {
      const mailbox = String(b.mailbox || '').toLowerCase();
      if (!MAILBOX.test(mailbox)) { return sendJSON(res, 400, { error: 'mailbox', message: 'Pick someone from the list.' }); }
      if (!canEdit(actor, mailbox)) {
        return sendJSON(res, 403, { error: 'not_yours', message: 'You can only change your own signature. Ask an admin to change someone else\'s.' });
      }
      const c = clean(b.fields);
      if (c.errors) { return sendJSON(res, 400, { error: 'invalid', message: 'Check the highlighted fields.', fields: c.errors }); }
      const row = await getRow(mailbox);
      if (!row || (row.active === false && !isAdmin(actor))) { return sendJSON(res, 404, { error: 'not_found', message: 'That person isn\'t on the signature list.' }); }
      if (action === 'preview') { return sendJSON(res, 200, { html: S.html(Object.assign({}, row, c.fields)) }); }
      if (String(b.updated_at || '') !== String(row.updated_at || '')) { return sendJSON(res, 409, conflict()); }
      const r = await save(actor, row, Object.assign({}, pick(row), c.fields));
      return sendJSON(res, r.status, r.body);
    }

    if (action === 'undo') {
      if (!isAdmin(actor)) { return sendJSON(res, 403, { error: 'admin', message: 'Only admins can undo a change.' }); }
      const id = String(b.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) { return sendJSON(res, 400, { error: 'id', message: 'Missing or bad change id.' }); }
      const ch = (await supabase('GET', '?id=eq.' + id + '&select=id,mailbox,old_values,new_values,undone_at&limit=1', null, null, 'signature_changes'))[0];
      if (!ch) { return sendJSON(res, 404, { error: 'not_found', message: 'That change no longer exists.' }); }
      if (ch.undone_at) { return sendJSON(res, 409, { error: 'undone', message: 'That change was already undone.' }); }
      const row = await getRow(ch.mailbox);
      if (!row) { return sendJSON(res, 404, { error: 'not_found', message: 'That person is no longer on the signature list.' }); }
      /* only if the signature still shows what that change set */
      const current = pick(row);
      const stale = Object.keys(ch.new_values || {}).some(function (k) { return !same(current[k], ch.new_values[k]); });
      if (stale) { return sendJSON(res, 409, { error: 'conflict', message: 'This signature has been changed again since, so that change can\'t be undone on its own. Edit it instead.' }); }
      const r = await save(actor, row, Object.assign({}, current, ch.old_values), { undoOf: ch.id });
      if (r.status === 200) {
        try { await supabase('PATCH', '?id=eq.' + ch.id, { undone_at: new Date().toISOString() }, { Prefer: 'return=minimal' }, 'signature_changes'); } catch (e) { /* the undo itself is saved and recorded */ }
      }
      return sendJSON(res, r.status, r.body);
    }

    return sendJSON(res, 400, { error: 'action', message: 'Unknown action.' });
  } catch (e) {
    if (/JSON|body too large/.test(e.message)) { return sendJSON(res, 400, { error: 'bad_request', message: 'Could not read the request.' }); }
    console.error('signature page failed', e.status || '');
    return sendJSON(res, 502, { error: 'storage', message: 'Could not reach the signature list. Try again shortly.' });
  }
};
module.exports.clean = clean;
module.exports.canEdit = canEdit;
