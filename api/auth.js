/* ============================================================================
   /api/auth — sign in, sign out, who am I, change password.

     GET                                   → { user } (null when signed out)
     GET ?viewas=list                      the master admin: everyone, for the "View as" menu
     POST {action:'login', email, password}
     POST {action:'logout'}
     POST {action:'setup', email, password, team_password}
          First-time master admin. Only for an email in ADMIN_EMAILS
          (default breinhart@sanctuaryrecoverycenters.com), only while that
          account has no password yet, and only with the team password.
     POST {action:'password', current, password}   change your own password
     POST {action:'profile', name}                 change your display name

   Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PROJECTS_PASSWORD;
   optional ADMIN_EMAILS (comma-separated).
   ========================================================================== */

const { sendJSON, readBody, passwordOk, supabase } = require('../lib/db');
const A = require('../lib/auth');

function pub(u) {
  return u ? { id: u.id, email: u.email, name: u.name, role: u.role, must_change_password: !!u.must_change_password,
               access: A.access(u), view_as: !!u.view_as, real_name: u.real_name || null } : null;
}
/* what someone can see, in a few words, for the "View as" menu */
function seesLabel(u) {
  const a = A.access(u);
  return a.admin ? 'Admin' : a.cpao_admin ? 'HEAplus admin' : a.cpao_manager ? 'HEAplus manager' : a.cpao_mail ? 'CPAO letters'
    : a.costs ? 'Cost management' : a.reports ? 'Reports' : 'Staff';
}
async function byEmail(email) {
  const rows = await supabase('GET', '?email=eq.' + encodeURIComponent(email) + '&select=' + (await A.userCols()) +
                              ',password_hash,failed_logins,locked_until', null, null, 'app_users');
  return rows[0] || null;
}
function patchUser(id, fields) {
  return supabase('PATCH', '?id=eq.' + id, fields, { Prefer: 'return=minimal' }, 'app_users');
}

const people = require('../lib/people');
const signatures = require('../lib/signatures');
const signaturePage = require('../lib/signature-page');

module.exports = async function handler(req, res) {
  /* the Outlook signature add-in (lib/signatures.js) */
  if (new URL(req.url, 'http://x').searchParams.get('outlook')) { return signatures(req, res); }
  /* the self-service signature page, signature.html (lib/signature-page.js) */
  if (new URL(req.url, 'http://x').searchParams.get('signature')) { return signaturePage(req, res); }
  /* People admin lives here too (lib/people.js), to stay within 12 functions */
  if (new URL(req.url, 'http://x').searchParams.get('people')) { return people(req, res); }
  const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter(function (k) { return !process.env[k]; });
  if (missing.length) {
    return sendJSON(res, 503, { error: 'not_configured', message: 'Accounts are not set up yet: missing ' + missing.join(', ') + '.' });
  }

  try {
    if (req.method === 'GET') {
      if (new URL(req.url, 'http://x').searchParams.get('viewas') === 'list') {
        const real = await A.realUser(req);
        if (!A.canViewAs(real)) { return sendJSON(res, 403, { error: 'forbidden', message: 'Only the master admin can view as someone else.' }); }
        /* everyone with an account, plus people who don't have one yet: the
           HEAplus roster and the HEAplus admin / manager / letter lists */
        const all = await supabase('GET', '?select=' + (await A.userCols()) + '&order=name.asc', null, null, 'app_users');
        const seen = {}, people = [];
        all.forEach(function (u) {
          seen[String(u.email).toLowerCase()] = 1;
          if (!u.disabled && u.email !== real.email) { people.push({ email: u.email, name: u.name || u.email, sees: seesLabel(u) }); }
        });
        const extra = function (email, name) {
          email = String(email || '').toLowerCase();
          if (!email || seen[email] || email === real.email) { return; }
          seen[email] = 1;
          const u = { email: email, role: 'member', access_reports: false, access_costs: false, hidden_pages: A.DEFAULT_HIDDEN };
          people.push({ email: email, name: name || email, sees: seesLabel(u) + ' · no account yet' });
        };
        try {
          (await supabase('GET', '?status=not.eq.removed&select=email,first_name,last_name&order=last_name.asc', null, null, 'cpao_staff'))
            .forEach(function (r) { extra(r.email, r.first_name + ' ' + r.last_name); });
        } catch (e) { /* no HEAplus tables yet */ }
        A.cpaoAdmins().concat(A.cpaoManagers(), A.cpaoMailUploaders()).forEach(function (e) { extra(e); });
        people.sort(function (x, y) { return x.name.localeCompare(y.name); });
        return sendJSON(res, 200, { people: people });
      }
      const u = await A.currentUser(req);
      return sendJSON(res, 200, { user: pub(u), microsoft: A.microsoftEnabled(), can_view_as: A.canViewAs(await A.realUser(req)) });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return sendJSON(res, 405, { error: 'method', message: 'Method not allowed.' });
    }

    const body = await readBody(req);
    const action = body.action;
    const email = String(body.email || '').trim().toLowerCase().slice(0, 200);

    if (action === 'login') {
      const u = email && await byEmail(email);
      const now = Date.now();
      if (u && u.locked_until && new Date(u.locked_until).getTime() > now) {
        return sendJSON(res, 429, { error: 'locked', message: 'Too many wrong passwords. Try again in a few minutes.' });
      }
      if (!u || u.disabled || !u.password_hash || !A.verifyPassword(body.password, u.password_hash)) {
        if (u && u.password_hash) {
          const n = (u.failed_logins || 0) + 1;
          await patchUser(u.id, n >= A.MAX_FAILED
            ? { failed_logins: 0, locked_until: new Date(now + A.LOCK_MINUTES * 60000).toISOString() }
            : { failed_logins: n });
        }
        return sendJSON(res, 401, { error: 'login', message: 'That email and password don\'t match an account.' });
      }
      await patchUser(u.id, { failed_logins: 0, locked_until: null, last_login_at: new Date(now).toISOString() });
      await A.startSession(res, u, req.headers['user-agent']);
      return sendJSON(res, 200, { user: pub(u) });
    }

    if (action === 'logout') {
      await A.endSession(req, res);
      return sendJSON(res, 200, { user: null });
    }

    if (action === 'setup') {
      if (A.adminEmails().indexOf(email) < 0) {
        return sendJSON(res, 403, { error: 'setup', message: 'Only the master admin email can use first-time setup.' });
      }
      if (!process.env.PROJECTS_PASSWORD || !passwordOk(body.team_password, process.env.PROJECTS_PASSWORD)) {
        return sendJSON(res, 401, { error: 'setup', message: 'The team password is wrong.' });
      }
      const problem = A.passwordProblem(body.password);
      if (problem) { return sendJSON(res, 400, { error: 'password', message: problem }); }
      let u = await byEmail(email);
      if (u && u.password_hash) {
        return sendJSON(res, 409, { error: 'setup', message: 'This account is already set up — sign in instead.' });
      }
      const fields = { password_hash: A.hashPassword(body.password), must_change_password: false, role: 'admin', disabled: false,
                       last_login_at: new Date().toISOString() };
      if (u) {
        await patchUser(u.id, fields);
        u = Object.assign(u, fields);
      } else {
        const name = String(body.name || '').trim().slice(0, 80) || email.split('@')[0];
        u = (await supabase('POST', '', Object.assign({ email: email, name: name }, fields), null, 'app_users'))[0];
      }
      await A.startSession(res, u, req.headers['user-agent']);
      return sendJSON(res, 200, { user: pub(u) });
    }

    /* everything below needs a signed-in account */
    const me = await A.currentUser(req);
    if (!me) { return sendJSON(res, 401, { error: 'signin', message: 'Sign in first.' }); }

    if (action === 'password') {
      const full = await byEmail(me.email);
      if (!A.verifyPassword(body.current, full.password_hash)) {
        return sendJSON(res, 401, { error: 'password', message: 'Your current password is wrong.' });
      }
      const problem = A.passwordProblem(body.password);
      if (problem) { return sendJSON(res, 400, { error: 'password', message: problem }); }
      await patchUser(me.id, { password_hash: A.hashPassword(body.password), must_change_password: false });
      return sendJSON(res, 200, { user: pub(Object.assign(me, { must_change_password: false })) });
    }

    if (action === 'profile') {
      const name = String(body.name || '').trim().slice(0, 80);
      if (!name) { return sendJSON(res, 400, { error: 'name', message: 'Add a name.' }); }
      await patchUser(me.id, { name: name });
      return sendJSON(res, 200, { user: pub(Object.assign(me, { name: name })) });
    }

    return sendJSON(res, 400, { error: 'action', message: 'Unknown action.' });
  } catch (e) {
    if (/JSON|body too large/.test(e.message)) { return sendJSON(res, 400, { error: 'bad_request', message: 'Could not read the request.' }); }
    const schema = /PGRST20[25]|app_users|app_sessions|does not exist/.test(e.message);
    return sendJSON(res, 502, {
      error: schema ? 'schema' : 'storage',
      message: schema ? 'The accounts tables aren\'t in Supabase yet — run supabase/accounts.sql in the SQL Editor.'
        : 'Could not reach the accounts database. Try again shortly.'
    });
  }
};
