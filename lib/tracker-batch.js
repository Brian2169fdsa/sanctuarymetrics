/* ============================================================================
   One-time tracker updates that apply themselves the next time the Projects
   page loads (api/projects.js calls this on GET). Each batch is a file
   api/_batch-<date>.js made by pipeline/tracker_package.py.

   What a batch does, in this order (nothing is ever deleted):
     - new projects: added, unless one with that title exists. A new item
       marked dupOf that fits exactly one existing project is merged into it
       as an update instead of being added twice.
     - leadership requests: added unless the title exists
     - flags and the Holiday summary: stored privately (lib/tracker.js)
     - changes to existing items: the batch names items by its own IDs, so a
       change is applied only when its title words fit exactly one project
       (and, when the batch says what the status was, that status agrees).
       The rest are stored as "pending" and matched by hand on the page.
   Every step can run twice without doubling anything, so a batch that fails
   part-way simply runs again on the next load. A marker row stops two people
   loading the page at once from running it together.
   ========================================================================== */

const { supabase, projectWrite, addedBy } = require('./db');
const tracker = require('./tracker');

/* a batch file that isn't there is simply not applied */
const BATCHES = [];
try { BATCHES.push(require('../api/_batch-2026-12-16.js')); } catch (e) { /* no batch file */ }
const KEYS = BATCHES.map(function (b) { return b.key; });
const DONE = ' done';

function rx(hint) { try { return hint ? new RegExp(hint, 'i') : null; } catch (e) { return null; } }
function isLead(r) { return String(r.source || '').indexOf('Leadership request') === 0; }

/* existing projects and L10 rocks a change could apply to */
function candidates(rows, batch) {
  const list = rows.filter(function (r) { return !r.seed_key && !isLead(r) && r.source !== 'added here · ' + batch.label; })   /* not the batch's own new items */
    .map(function (r) { return { row: r, title: r.title, status: r.status || '' }; });
  batch.seeds.forEach(function (s) {
    const edit = rows.filter(function (r) { return r.seed_key === s.title; })[0];
    list.push({ seed: s.title, row: edit, title: s.title, status: (edit && edit.status) || s.status });
  });
  return list;
}
function pick(cands, hint, old) {
  const re = rx(hint);
  if (!re) { return null; }
  let m = cands.filter(function (c) { return re.test(c.title); });
  if (old) {
    const n = m.filter(function (c) { return c.status.toLowerCase().indexOf(old.toLowerCase()) === 0; });
    if (m.length > 1 && n.length) { m = n; }
    else if (m.length === 1 && !n.length) { return null; }   /* the status disagrees: leave it for a person */
  }
  return m.length === 1 ? m[0] : null;
}
/* add updates a row doesn't already carry (same text = already there) */
function withUpdates(existing, texts, label, t0) {
  const list = Array.isArray(existing) ? existing.slice() : [];
  texts.forEach(function (u, i) {
    if (list.some(function (x) { return x.text === u.text; })) { return; }
    list.push({ at: new Date(t0 + i).toISOString(), by: label, text: u.text, waiting_on: u.waiting_on || null });
  });
  return list;
}
async function saveTo(cand, fields, me) {
  const who = { updated_at: new Date().toISOString(), updated_by_name: (me && me.name) || 'Tracker update' };
  if (cand.row) { return projectWrite('PATCH', '?id=eq.' + cand.row.id, Object.assign({}, fields, who)); }
  return projectWrite('POST', '', Object.assign({ seed_key: cand.seed, title: cand.seed, source: 'L10 edit', status: '' }, addedBy(me), fields, who));
}
async function inGroups(jobs, n) {
  for (let i = 0; i < jobs.length; i += n) { await Promise.all(jobs.slice(i, i + n).map(function (j) { return j(); })); }
}

async function applyOne(batch, rows, me) {
  const t0 = Date.now();
  const have = {};
  rows.forEach(function (r) { have[String(r.title).toLowerCase()] = 1; });
  const cands = candidates(rows, batch);
  const stamp = 'added here · ' + batch.label;

  /* which change goes where; two changes never share a project */
  const target = {}, count = {};
  batch.changes.forEach(function (ch) { const c = pick(cands, ch.hint, ch.old); if (c) { target[ch.id] = c; count[c.title] = (count[c.title] || 0) + 1; } });
  Object.keys(target).forEach(function (id) { if (count[target[id].title] > 1) { delete target[id]; } });

  const jobs = [];
  batch.new.forEach(function (n) {
    if (have[n.title.toLowerCase()]) { return; }
    /* already merged into another project on an earlier run */
    const mark = n.title + ': ';
    if (rows.some(function (r) { return Array.isArray(r.updates) && r.updates.some(function (u) { return String(u.text).indexOf(mark) === 0; }); })) { return; }
    const dup = n.dupOf ? pick(cands, n.dupOf, '') : null;
    if (dup) {
      jobs.push(function () {
        const cur = dup.row || {};
        const f = { updates: withUpdates(cur.updates, [{ text: n.title + ': ' + n.notes }], batch.label, t0 + 500) };
        if (n.importance && !cur.importance) { f.importance = n.importance; }
        if (n.due && !cur.due) { f.due = n.due; }
        dup.row = Object.assign({}, cur, f);
        return saveTo(dup, f, me).then(function (r) { if (r && r[0]) { dup.row = r[0]; } });
      });
      return;
    }
    jobs.push(function () {
      return projectWrite('POST', '', Object.assign({ seed_key: null, title: n.title, owner: n.owner || null, status: n.status, importance: n.importance || null,
        due: n.due || null, notes: n.notes || null, source: stamp }, addedBy(me)));
    });
  });
  batch.leadership.forEach(function (n) {
    if (have[n.title.toLowerCase()]) { return; }
    jobs.push(function () {
      return projectWrite('POST', '', Object.assign({ seed_key: null, title: n.title, owner: n.owner || null, status: n.status, notes: n.notes || null,
        source: 'Leadership request' + (n.group ? ' · ' + n.group : ''),
        updates: n.update ? withUpdates([], [{ text: n.update }], batch.label, t0) : [] }, addedBy(me)));
    });
  });
  await inGroups(jobs, 6);

  const name = (me && me.name) || 'Tracker update';
  const items = await tracker.read();
  await tracker.put('flags', batch.flags, name);
  if (!items.holiday) { await tracker.put('holiday', batch.holiday, name); }

  /* one at a time: a merged new item above may share a row with a change */
  const applied = [], pending = [];
  for (const ch of batch.changes) {
    /* an earlier run that stopped part-way already put this one on a project: leave it there */
    const was = rows.filter(function (r) { return Array.isArray(r.updates) && r.updates.some(function (u) { return u.by === batch.label && String(u.text).indexOf(ch.id + ' · ') === 0; }); })[0];
    if (was) { applied.push({ id: ch.id, title: was.title }); continue; }
    const c = target[ch.id];
    if (!c) { pending.push(ch); continue; }
    const ups = (ch.updates || []).map(function (u) { return { text: ch.id + ' · ' + u.text, waiting_on: u.waiting_on }; });
    const f = Object.assign({}, ch.set || {}, { updates: withUpdates(c.row && c.row.updates, ups, batch.label, t0 + 1000) });
    const r = await saveTo(c, f, me);
    if (r && r[0]) { c.row = r[0]; }
    applied.push({ id: ch.id, title: c.title });
  }
  /* what a person already matched by hand stays matched */
  const byHand = {};
  (items.imports || []).forEach(function (r) { if (r.label === batch.label) { (r.applied || []).forEach(function (id) { byHand[id] = 1; }); } });
  await tracker.put('pending', { label: batch.label, changes: pending.filter(function (ch) { return !byHand[ch.id]; }), applied: applied }, name);
}

/* returns true when something was applied, so the caller re-reads the list */
async function applyBatches(rows, me) {
  let ran = false;
  for (const batch of BATCHES) {
    if (rows.some(function (r) { return r.seed_key === batch.key && r.source === batch.label + DONE; })) { continue; }
    const marker = { seed_key: batch.key, title: batch.key, source: batch.label, status: '' };
    try { await supabase('POST', '', marker); }
    catch (e) {
      if (e.status !== 409) { throw e; }
      /* a marker without "done": another load is running it, or one failed. Take over only if it is old. */
      const old = rows.filter(function (r) { return r.seed_key === batch.key; })[0];
      if (!old || Date.now() - Date.parse(old.updated_at || old.created_at || 0) < 120000) { continue; }
      await supabase('PATCH', '?seed_key=eq.' + encodeURIComponent(batch.key), { updated_at: new Date().toISOString() });
    }
    await applyOne(batch, rows, me);
    await supabase('PATCH', '?seed_key=eq.' + encodeURIComponent(batch.key), { source: batch.label + DONE, updated_at: new Date().toISOString() });
    ran = true;
  }
  return ran;
}

module.exports = { applyBatches: applyBatches, KEYS: KEYS };
