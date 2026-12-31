/* ============================================================================
   /api/projects — the shared store behind the Projects page.

   Rows live in a Supabase table (public.projects). The browser never talks to
   Supabase directly: this function holds the secret key server-side and the
   page reaches it with a shared team password.

   Environment variables (Vercel → Settings → Environment Variables):

     SUPABASE_URL                required. e.g. https://abcd1234.supabase.co
     SUPABASE_SERVICE_ROLE_KEY   required. The secret (service_role / sb_secret_)
                                 key — server-side only, never sent to the page.
     PROJECTS_PASSWORD           optional. The old shared team password, still
                                 accepted as an alternative to signing in.

   It fails closed: any missing variable returns a clear message rather than
   running with an open table.

   Table columns added after launch (run once in Supabase → SQL Editor):

     alter table public.projects
       add column if not exists notes         text,
       add column if not exists is_event      boolean not null default false,
       add column if not exists event_date    date,
       add column if not exists event_address text;

     and for meeting invites (Teams / Outlook buttons on the page):

     alter table public.projects
       add column if not exists event_time     text,      -- 'HH:MM', 24-hour
       add column if not exists event_duration integer,   -- minutes
       add column if not exists attendees      text;      -- comma-separated emails
     notify pgrst, 'reload schema';

   and for who added / last changed a project (also in supabase/accounts.sql):

     alter table public.projects
       add column if not exists created_by      uuid references public.app_users (id) on delete set null,
       add column if not exists created_by_name text,
       add column if not exists updated_by_name text;

   Two kinds of row share the table:
     seed_key = null      a project added on the page
     seed_key = <title>   the page's edits to an L10 rock (status, importance,
                          due date) — the rock itself still comes from data.js

   Who sees what: people with Reports access (and admins) see and edit the
   whole list. Staff see only the requests they filed themselves (print,
   website, flyer, presentation, social…) and can't change them — they follow
   along and use each one's messages.

   Routes (all need a signed-in account — see api/auth.js — or the old
   X-Projects-Password header):
     GET                  list every row, each with its theme (project-themes.js)
     POST   {fields}      add a project
     PATCH  ?id=… {fields}        edit a project
     PUT    {seed_key, fields}    create-or-update the edits to an L10 rock
     DELETE ?id=…         remove a project
     PUT    ?action=order {order: ['row:<id>' | 'seed:<title>', …]}
                          drag-and-drop priority: rank 1, 2, 3… in that order
                          (needs the rank column: supabase/projects-priority.sql)
   Updates: PATCH and PUT also take, beside the fields,
     add_update: { text, waiting_on }   a dated update on the project; the
                                        newest one's waiting_on is who it is
                                        waiting on now (empty = no one)
     remove_update: '<at>'              take one back
   They live in the updates column (supabase/project-updates.sql) and are
   never sent to staff, who only follow their own requests.
   A cancelled project is status 'Cancelled' (prev_status keeps what it was).
   Rocks (source 'Team rock') and help requests (source 'Help request') are
   rows like any other, shown in their own sections; their titles can change.
   ========================================================================== */

const { sendJSON, readBody, supabase, projectWrite, addedBy } = require('../lib/db');
const { authorize, access, canReport } = require('../lib/auth');
/* the SCI Fundraising page's shared state rides in this function
   (?store=fundraising, or /api/fundraising-state via vercel.json) because
   the site is at Vercel's 12-function limit — see lib/fundraising.js */
const fundraising = require('../lib/fundraising');
/* every row comes back with its theme (project-themes.js), so new tasks are sorted automatically */
const { themeOf } = require('../project-themes.js');

/* the only columns the page may write, with their maximum lengths */
const FIELDS = { title: 300, owner: 120, status: 120, importance: 20, due: 10, prev_status: 120, source: 200,
                 notes: 4000, event_date: 10, event_address: 300, event_time: 5, attendees: 4000 };
const EMAIL = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/;
const MAX_ATTENDEES = 50;
const DATE_FIELDS = { due: 1, event_date: 1 };

/* the Rocks and Request help sections at the bottom of the Projects page are
   ordinary rows told apart by their source. Unlike projects, their titles can
   be edited. */
const ROCK = 'Team rock', HELP = 'Help request';
/* Leadership requests are rows too: source 'Leadership request · <group>' */
const RENAMEABLE = '&or=(source.in.(' + encodeURIComponent('"' + ROCK + '","' + HELP + '"') + '),source.like.' + encodeURIComponent('Leadership request*') + ')';
/* one-time items, each added once. A marker row (unique seed_key) goes in
   first, so two people opening the page at the same moment can't add them
   twice, and deleting them later doesn't bring them back. Add a new batch
   with a new key; never reuse or rename a key. */
const GRAHAM_CARDS = [
  'Business cards for the Sanctuary Graham County team (from Ben Soghigian\'s phone tree).',
  '',
  'Every card:',
  '- Email: grahamaz@sanctuaryrc.com (the shared Graham County address, not personal emails)',
  '- Main line for admissions and services: 480-680-7260',
  '- Then the person\'s name and their own SRC number',
  '',
  'Cards needed:',
  '[ ] Ashley Rios: 480-787-0876',
  '[ ] Marissa Fischer: 480-418-8109',
  '[ ] Javier Garcia: 480-631-7735',
  '[ ] Kristen Johnson: 480-933-6759',
  '[ ] Mary Richardson: 480-526-4669',
  '',
  'To check with Ben before printing: job titles for each card, quantities, and whether Ben and Angelo ' +
  '(reached through the main line) need cards too. Each SRC number routes to that person\'s cell.'
].join('\n');
const STARTER_BATCHES = [
  { key: '__team_rocks_v1', label: 'Starter rocks added', rows: [
    { source: ROCK, title: 'Create a system to monitor actual Microsoft usage, to keep bloat and costs down', owner: 'Brian Reinhart' },
    { source: ROCK, title: 'Stand up the Salesforce instance and data system for Sanctuary CI', owner: 'Brian Reinhart' },
    { source: ROCK, title: 'Create the tracking and visibility website', owner: 'Brian Reinhart' },
    { source: ROCK, title: 'Help drive SCI fundraising in Donorbox and on social media', owner: 'Brian Reinhart' },
    { source: HELP, status: 'New', title: 'Help dial in the plan for the fundraising push and set a dollar goal to reach', owner: 'Joey, Jeremy, Elyssa',
      notes: 'Help wanted with the SCI fundraising push: firm up the plan (what we run, where and when) and agree a dollar goal to aim for.' }
  ] },
  /* Urgent, so it sits first on the Projects page */
  { key: '__graham_cards_v1', label: 'Graham County cards added', rows: [
    { source: 'Print request · Graham County phone tree', status: 'New', importance: 'Urgent', owner: 'Brian Reinhart',
      title: 'Business cards: Sanctuary Graham County team (grahamaz@sanctuaryrc.com)', notes: GRAHAM_CARDS }
  ] }
];
const STARTER_KEYS = STARTER_BATCHES.map(function (b) { return b.key; });
async function addStarters(me, batch) {
  try {
    await projectWrite('POST', '', Object.assign({ seed_key: batch.key, title: batch.key, source: batch.label, status: '' }, addedBy(me)));
  } catch (e) {
    if (e.status === 409) { return false; }   /* someone else just added them */
    throw e;
  }
  /* one at a time, so they keep this order on the page */
  for (const r of batch.rows) {
    await projectWrite('POST', '', Object.assign({ status: 'On-track', notes: null }, r, { seed_key: null }, addedBy(me)));
  }
  return true;
}

/* dated updates on a project: the list after adding and/or removing one, or
   undefined when the request doesn't touch updates. who and when are stamped
   here, never taken from the page. */
const UPDATES_KEPT = 300;
async function updatesAfter(filter, body, me, now) {
  const add = body && body.add_update, remove = body && body.remove_update;
  if (!add && !remove) { return undefined; }
  const cur = filter ? await supabase('GET', '?select=updates&' + filter) : [];   /* no filter: a new project */
  let list = cur.length && Array.isArray(cur[0].updates) ? cur[0].updates : [];
  if (remove) { list = list.filter(function (u) { return u.at !== String(remove); }); }
  if (add) {
    const text = String(add.text || '').trim().slice(0, 1000);
    const waiting = String(add.waiting_on || '').trim().slice(0, 200);
    if (!text && !waiting) { throw new Error('An update must be given some text.'); }
    list = list.concat([{ at: now, by: me ? me.name : '', text: text, waiting_on: waiting || null }]).slice(-UPDATES_KEPT);
  }
  return list;
}

/* keep only known columns; empty strings become null so dates stay valid */
function clean(input) {
  const out = {};
  Object.keys(FIELDS).forEach(function (k) {
    if (!(k in (input || {}))) { return; }
    let v = input[k];
    if (v === null || v === undefined || v === '') { out[k] = null; return; }
    v = String(v).trim().slice(0, FIELDS[k]);
    if (DATE_FIELDS[k] && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { throw new Error(k + ' must be YYYY-MM-DD'); }
    if (k === 'event_time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) { throw new Error('event_time must be HH:MM'); }
    if (k === 'attendees') {
      const list = v.split(/[\s,;]+/).filter(Boolean);
      const bad = list.filter(function (a) { return !EMAIL.test(a); });
      if (bad.length) { throw new Error('Not an email address: ' + bad.slice(0, 3).join(', ')); }
      if (list.length > MAX_ATTENDEES) { throw new Error('Too many invitees (max ' + MAX_ATTENDEES + ')'); }
      v = list.filter(function (a, i) { return list.indexOf(a) === i; }).join(', ') || null;
    }
    out[k] = v;
  });
  if ('event_duration' in (input || {})) {
    const d = input.event_duration;
    if (d === null || d === undefined || d === '') { out.event_duration = null; }
    else {
      const n = Number(d);
      if (!Number.isInteger(n) || n < 5 || n > 1440) { throw new Error('event_duration must be 5–1440 minutes'); }
      out.event_duration = n;
    }
  }
  /* priority position on the tracker (1 = top); null clears it */
  if ('rank' in (input || {})) {
    const r = input.rank;
    if (r === null || r === '') { out.rank = null; }
    else {
      const n = Number(r);
      if (!isFinite(n) || n < 0 || n > 100000) { throw new Error('rank must be a number'); }
      out.rank = n;
    }
  }
  /* the event flag is the one non-text column */
  if ('is_event' in (input || {})) { out.is_event = input.is_event === true || input.is_event === 'true'; }
  /* turning the event flag off clears the event details with it */
  if (out.is_event === false) {
    out.event_date = null; out.event_address = null;
    out.event_time = null; out.event_duration = null; out.attendees = null;
  }
  return out;
}

async function handler(req, res) {
  if (new URL(req.url, 'http://x').searchParams.get('store') === 'fundraising') { return fundraising.handle(req, res); }
  /* SCI donors ("Who's giving"): private, own-account sign-in only — see lib/donors.js */
  if (new URL(req.url, 'http://x').searchParams.get('store') === 'donors') { return require('../lib/donors').handle(req, res); }
  /* the private Holiday section and flags on the Projects page: see lib/tracker.js */
  if (new URL(req.url, 'http://x').searchParams.get('store') === 'tracker') { return require('../lib/tracker').handle(req, res); }
  const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
    .filter(function (k) { return !process.env[k]; });
  if (missing.length) {
    return sendJSON(res, 503, { error: 'not_configured', message: 'Shared projects are not set up yet: missing ' + missing.join(', ') + '.' });
  }
  const who = await authorize(req);
  if (!who) {
    return sendJSON(res, 401, { error: 'signin', message: 'Sign in to see the project list.' });
  }
  const me = who.user || null;
  /* staff (signed in, no Reports access) only follow their own requests */
  const staff = !!me && !canReport(me, 'projects');

  const id = new URL(req.url, 'http://x').searchParams.get('id');
  const now = new Date().toISOString();

  try {
    if (req.method === 'GET') {
      const q = '?select=*' + (staff ? '&seed_key=is.null&created_by=eq.' + me.id : '') + '&order=created_at.asc';
      let rows = await supabase('GET', q);
      if (!staff) {
        let added = false;
        for (const b of STARTER_BATCHES) {
          if (rows.some(function (r) { return r.seed_key === b.key; })) { continue; }
          try { if (await addStarters(me, b)) { added = true; } } catch (e) { /* the list still loads */ }
        }
        if (added) { rows = await supabase('GET', q); }
        /* one-time tracker updates (lib/tracker-batch.js); if one fails the list still loads and it runs again next time */
        try { if (await require('../lib/tracker-batch').applyBatches(rows, me)) { rows = await supabase('GET', q); } }
        catch (e) { console.error('tracker batch:', e.message); }
      }
      /* marker rows and the private tracker rows (lib/tracker.js) never go to the page */
      rows = rows.filter(function (r) { return STARTER_KEYS.indexOf(r.seed_key) < 0 && String(r.seed_key || '').indexOf('__') !== 0; });
      rows.forEach(function (r) { r.theme = themeOf(r).key; if (staff) { delete r.updates; } });
      return sendJSON(res, 200, { rows: rows, staff: staff });
    }
    if (staff) {
      return sendJSON(res, 403, { error: 'access', message: 'Your requests are tracked here; marketing updates them. Use the messages to ask about one.' });
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const fields = clean(body);
      /* a new project can arrive with its first update */
      const first = await updatesAfter(null, { add_update: body.add_update }, me, now);
      if (first) { fields.updates = first; }
      if (!fields.title) { return sendJSON(res, 400, { error: 'title', message: 'A project needs a title.' }); }
      /* who did it is stamped here from the signed-in account, never taken from the page */
      Object.assign(fields, addedBy(me));
      const rows = await projectWrite('POST', '', Object.assign(fields, { seed_key: null }));
      return sendJSON(res, 201, { row: rows[0] });
    }

    if (req.method === 'PATCH') {
      if (!/^[0-9a-f-]{36}$/i.test(id || '')) { return sendJSON(res, 400, { error: 'id', message: 'Missing or bad id.' }); }
      const body = await readBody(req);
      const fields = clean(body);
      const updates = await updatesAfter('id=eq.' + id, body, me, now);
      if (updates) { fields.updates = updates; }
      /* project titles are fixed once added; rocks and help requests can be renamed */
      const title = fields.title;
      delete fields.title;
      fields.updated_at = now;
      if (me) { fields.updated_by_name = me.name; }
      if (title) { await projectWrite('PATCH', '?id=eq.' + id + RENAMEABLE, { title: title }); }
      const rows = await projectWrite('PATCH', '?id=eq.' + id, fields);
      if (!rows.length) { return sendJSON(res, 404, { error: 'not_found', message: 'That project no longer exists.' }); }
      return sendJSON(res, 200, { row: rows[0] });
    }

    if (req.method === 'PUT' && new URL(req.url, 'http://x').searchParams.get('action') === 'order') {
      const body = await readBody(req);
      const order = Array.isArray(body.order) ? body.order.slice(0, 500) : [];
      if (!order.length) { return sendJSON(res, 400, { error: 'order', message: 'Nothing to reorder.' }); }
      const who = me ? { updated_at: now, updated_by_name: me.name } : { updated_at: now };
      /* a few at a time, so a long list doesn't flood Supabase */
      for (let i = 0; i < order.length; i += 8) {
        await Promise.all(order.slice(i, i + 8).map(function (ref, j) {
          const rank = i + j + 1;
          const m = /^row:([0-9a-f-]{36})$/i.exec(String(ref));
          if (m) { return projectWrite('PATCH', '?id=eq.' + m[1] + '&seed_key=is.null', Object.assign({ rank: rank }, who)); }
          const k = /^seed:(.{1,300})$/.exec(String(ref));
          if (!k || k[1].indexOf('__') === 0) { return null; }
          const key = '?seed_key=eq.' + encodeURIComponent(k[1]);
          return projectWrite('PATCH', key, Object.assign({ rank: rank }, who)).then(function (rows) {
            if (rows && rows.length) { return rows; }
            return projectWrite('POST', '', Object.assign({ seed_key: k[1], title: k[1], source: 'L10 edit', status: '', rank: rank }, addedBy(me), who))
              .catch(function (e) { if (e.status !== 409) { throw e; } return projectWrite('PATCH', key, Object.assign({ rank: rank }, who)); });
          });
        }));
      }
      return sendJSON(res, 200, { ok: true });
    }

    if (req.method === 'PUT') {
      const body = await readBody(req);
      const seedKey = String(body.seed_key || '').trim().slice(0, 300);
      if (!seedKey) { return sendJSON(res, 400, { error: 'seed_key', message: 'Missing seed_key.' }); }
      /* marker rows and the private tracker rows are not rocks */
      if (seedKey.indexOf('__') === 0) { return sendJSON(res, 400, { error: 'seed_key', message: 'That is not a rock.' }); }
      const fields = clean(body.fields || {});
      delete fields.title;
      /* status is NOT NULL in the table. On an L10 edit row an empty status
         means "no override — show the L10 status", so null is stored as ''. */
      if ('status' in fields && fields.status === null) { fields.status = ''; }
      fields.updated_at = now;
      if (me) { fields.updated_by_name = me.name; }
      const key = '?seed_key=eq.' + encodeURIComponent(seedKey);
      const updates = await updatesAfter(key.slice(1), body, me, now);
      if (updates) { fields.updates = updates; }
      let rows = await projectWrite('PATCH', key, fields);
      if (!rows.length) {
        /* first edit to this rock: insert, without letting the table's
           'On-track' default override the L10 status */
        const row = Object.assign({ seed_key: seedKey, title: seedKey, source: 'L10 edit', status: '' }, addedBy(me), fields);
        try {
          rows = await projectWrite('POST', '', row);
        } catch (e) {
          if (e.status !== 409) { throw e; }
          rows = await projectWrite('PATCH', key, fields);   /* another tab inserted it first */
        }
      }
      return sendJSON(res, 200, { row: rows[0] });
    }

    if (req.method === 'DELETE') {
      if (!/^[0-9a-f-]{36}$/i.test(id || '')) { return sendJSON(res, 400, { error: 'id', message: 'Missing or bad id.' }); }
      /* only page-added projects can be removed; L10 edit rows stay */
      await supabase('DELETE', '?id=eq.' + id + '&seed_key=is.null');
      return sendJSON(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, PUT, DELETE');
    return sendJSON(res, 405, { error: 'method', message: 'Method not allowed.' });
  } catch (e) {
    const bad = /must be |rank must|Not an email|Too many invitees|JSON|body too large/.test(e.message);
    /* PGRST204 = a column the page sent doesn't exist yet (table not migrated) */
    const missingColumn = /PGRST204|Could not find the .* column|42703|column .* does not exist/.test(e.message);
    return sendJSON(res, bad ? 400 : 502, {
      error: bad ? 'bad_request' : (missingColumn ? 'schema' : 'storage'),
      message: bad ? e.message
        : missingColumn ? 'The projects table is missing a newer column — run supabase/project-updates.sql and projects-priority.sql (or ALL.sql) in Supabase.'
        : 'Could not reach the projects database. ' + (e.status === 404 ? 'Check the projects table exists.' : 'Try again shortly.')
    });
  }
}

module.exports = handler;
