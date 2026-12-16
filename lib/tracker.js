/* ============================================================================
   Private tracker data for the Projects page: the Holiday Family Giving
   section (campaign summary, donations, nominated families) and the flags
   box. Served from /api/projects?store=tracker.

   Nothing here is in the code or the repository: it is loaded on the page
   from an update file (see pipeline/TRACKER_UPDATES.md) and lives only in
   the database. It holds family names and children's details (no phone numbers or
   emails: the import file leaves those out), so:
     - only people signed in with their own account who have Reports access
       (or are admins) may read or write it
     - the old shared team password is refused
     - the project list never returns these rows (api/projects.js)

   Storage: one row per item in public.projects, told apart by a seed_key
   that starts '__tracker_'; the item itself sits in the updates column
   (supabase/project-updates.sql), so there is no extra table to create.

   Routes:
     GET                       → { items: { holiday, families, flags, imports, pending } }
     PUT  { id, data }         replace one item
   ========================================================================== */

const { sendJSON, readBody, supabase } = require('./db');
const { authorize, access } = require('./auth');

const PREFIX = '__tracker_';
const IDS = ['holiday', 'families', 'flags', 'imports', 'pending', 'vendors'];
const MAX = 60000;   /* characters of JSON per item */

/* used by lib/tracker-batch.js, server-side only */
async function read() {
  const rows = await supabase('GET', '?select=seed_key,updates&seed_key=like.' + encodeURIComponent(PREFIX + '*'));
  const items = {};
  rows.forEach(function (r) { items[r.seed_key.slice(PREFIX.length)] = r.updates; });
  return items;
}
async function put(id, data, name) {
  const key = '?seed_key=eq.' + encodeURIComponent(PREFIX + id);
  const fields = { updates: data, updated_at: new Date().toISOString(), updated_by_name: name || null };
  const rows = await supabase('PATCH', key, fields);
  if (!rows.length) { await supabase('POST', '', Object.assign({ seed_key: PREFIX + id, title: PREFIX + id, source: 'Tracker data', status: '' }, fields)); }
}

async function handle(req, res) {
  const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter(function (k) { return !process.env[k]; });
  if (missing.length) { return sendJSON(res, 503, { error: 'not_configured', message: 'Not set up yet: missing ' + missing.join(', ') + '.' }); }
  const who = await authorize(req);
  const me = who && who.user;
  if (!me) { return sendJSON(res, 401, { error: 'signin', message: 'Sign in with your own account to see this.' }); }
  const a = access(me);
  if (!a.reports && !a.admin) { return sendJSON(res, 403, { error: 'access', message: 'This section is for people with Reports access.' }); }
  try {
    if (req.method === 'GET') {
      const rows = await supabase('GET', '?select=seed_key,updates,updated_at,updated_by_name&seed_key=like.' + encodeURIComponent(PREFIX + '*'));
      const items = {};
      rows.forEach(function (r) { items[r.seed_key.slice(PREFIX.length)] = r.updates; });
      return sendJSON(res, 200, { items: items });
    }
    if (req.method === 'PUT') {
      const body = await readBody(req);
      const id = String(body.id || '');
      if (IDS.indexOf(id) < 0) { return sendJSON(res, 400, { error: 'id', message: 'Unknown item.' }); }
      const data = body.data;
      if (data === null || typeof data !== 'object') { return sendJSON(res, 400, { error: 'data', message: 'Nothing to save.' }); }
      if (JSON.stringify(data).length > MAX) { return sendJSON(res, 400, { error: 'size', message: 'That is too much to save in one item.' }); }
      const key = '?seed_key=eq.' + encodeURIComponent(PREFIX + id);
      const fields = { updates: data, updated_at: new Date().toISOString(), updated_by_name: me.name };
      let rows = await supabase('PATCH', key, fields);
      if (!rows.length) {
        rows = await supabase('POST', '', Object.assign({ seed_key: PREFIX + id, title: PREFIX + id, source: 'Tracker data', status: '' }, fields));
      }
      return sendJSON(res, 200, { ok: true });
    }
    res.setHeader('Allow', 'GET, PUT');
    return sendJSON(res, 405, { error: 'method', message: 'Method not allowed.' });
  } catch (e) {
    const schema = /PGRST204|Could not find the .* column|42703|column .* does not exist/.test(e.message);
    return sendJSON(res, e instanceof SyntaxError || /body too large/.test(e.message) ? 400 : 502, {
      error: schema ? 'schema' : 'storage',
      message: schema ? 'Run supabase/project-updates.sql in Supabase first.' : /body too large/.test(e.message) ? 'That is too much to save at once.' : 'Could not reach the database. Try again shortly.'
    });
  }
}

module.exports = { handle: handle, read: read, put: put, PREFIX: PREFIX };
