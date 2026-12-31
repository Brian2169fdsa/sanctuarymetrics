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

Tests: `node --test tests/signatures.test.js`
