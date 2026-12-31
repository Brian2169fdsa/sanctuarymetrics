# Outlook signature add-in

Puts the company signature in as soon as someone starts a new email, reply or
forward in Outlook (Windows classic and new, web, new Mac, iPhone, Android),
replacing any signature they had saved. Staff do nothing.

- **Design:** `lib/signature-html.js`, the same as the Exchange signature rules.
- **Details:** one row per mailbox in `public.signature_staff` (Supabase).
  A change shows on that person's next new email. Staff details never go in
  this repo, which is public.
- **Code:** `lib/outlook-launchevent.js` runs in Outlook; `lib/signatures.js` serves it.
- **Not on the list, offline, or an error:** the email is left as it was, and the
  Exchange rule adds the signature after sending. Keep those rules on. They skip
  emails that already contain "42 CFR Part 2" or "True Healing", so don't
  remove those words from the design.
- **Booking link:** a Microsoft "Bookings with me" address adds "Book time to
  meet with me". People set their own on the signature page (`booking_url`).
- **Leave someone out:** set `active` to false on their row.

## Setup

1. Supabase → SQL Editor: run `supabase/signatures.sql`, then the private staff file.
2. Vercel → Settings → Environment Variables (Production): `SIGNATURE_ADDIN_KEY`,
   32 or more letters and numbers. Redeploy.
3. `SIGNATURE_ADDIN_KEY=… node tools/build-outlook-manifest.js` writes
   `out/outlook-signature-manifest.xml`. It contains the key: don't commit it.
4. Microsoft 365 admin center → Settings → Integrated apps → Upload custom apps →
   Office Add-in → upload that file. Assign it to one person first, then a
   pilot group, then everyone.

To change the key, repeat steps 2 to 4 with an update to the same app. The old
key stops working as soon as the site redeploys.

## Self-service page: signature.html

Staff keep their own details right: **Email signature** in the site menu and
on Home.

- It opens on the signed-in person's own signature. Admins also get a search
  over everyone. Anyone not on the list is told to contact Brian Reinhart.
- "Your signature now" shows the real signature, exactly as it goes out, in a
  sandboxed frame. The preview updates as they type.
- They edit fields: name, credentials, job title, phone numbers (add, change or remove any) and
  booking link. The email
  is read-only. Nobody edits HTML. The server builds every signature with
  `lib/signature-html.js`, so everyone keeps the same format.
- Staff can see and change only their own, matched on the part of the email
  before the @ on either company domain. Admins can see and change anyone's. The server enforces this. During "View as",
  changes are saved under the real signed-in admin.
- A save updates `signature_staff`, including `updated_by_name` and
  `updated_at`, so the person's next new email in Outlook uses it. If someone
  else saved the same row in the meantime, the page says so and asks them to
  reload instead of overwriting.
- Every save first writes a row to `signature_changes`. If that fails, the
  change isn't saved. Admins see **Recent changes** on the page, with **Undo**.
- Admins get an alert for each change, with title and credential changes
  called out.

Server code: `lib/signature-page.js`, reached at `/api/auth?signature=…`,
because the site is at Vercel's 12-function limit.

### Setup

1. Supabase → SQL Editor: run `supabase/signature-changes.sql`, after
   `signatures.sql`. Both are also in `supabase/ALL.sql`.
2. Optional, Power Automate: set `SIGNATURE_WEBHOOK_URL` in Vercel (Production)
   to an HTTP-triggered flow's URL and redeploy. Each change is POSTed there
   as JSON:

   ```json
   { "event": "signature.changed",
     "change_id": "…", "mailbox": "…", "name": "…",
     "changed_by": "…", "changed_by_email": "…", "changed_at": "…",
     "changes": { "title": { "old": "…", "new": "…" } },
     "title_changed": true, "credentials_changed": false }
   ```

   An undo sends `"event": "signature.undone"`. If the flow is down or slow
   (5 seconds), the save still stands, and the error is logged without
   anyone's details.

Tests: `npm test` (`tests/signatures.test.js` and `tests/signature-page.test.js`)
