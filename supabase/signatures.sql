-- ============================================================================
-- Email signatures for the Outlook add-in (OUTLOOK_SIGNATURE.md). Run once in
-- Supabase → SQL Editor. Safe to re-run.
--
-- One row per mailbox. Staff details are added separately and never go in the
-- repo. Row level security is on with no policies: only the site's server
-- function can read or write.
-- ============================================================================

create table if not exists public.signature_staff (
  mailbox          text primary key check (mailbox = lower(mailbox) and length(mailbox) <= 200),
  name             text not null check (length(name) between 1 and 80),
  credentials      text check (length(credentials) <= 120),
  title            text check (length(title) <= 120),
  phone            text check (length(phone) <= 40),
  mobile           text check (length(mobile) <= 40),
  mobile_first     boolean not null default false,  -- list the mobile above the phone
  email_shown      text not null check (length(email_shown) <= 200),
  active           boolean not null default true,   -- false: the add-in leaves their emails alone
  updated_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.signature_staff enable row level security;

-- optional Microsoft "Bookings with me" link, shown as "Book time to meet with me"
alter table public.signature_staff add column if not exists booking_url text check (length(booking_url) <= 400);

-- the person's own list of numbers, [{"type":"Mobile","number":"…"}], once they change it on
-- signature.html; null means main line, phone, mobile, fax
alter table public.signature_staff add column if not exists numbers jsonb;
