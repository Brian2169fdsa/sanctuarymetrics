-- ============================================================================
-- History for the self-service signature page (signature.html). Run once in
-- Supabase → SQL Editor, after signatures.sql. Safe to re-run.
--
-- One row per saved change to public.signature_staff: the old and new values
-- of the fields that changed, who changed them and when. The page writes the
-- history row first and only then saves the change, so every change is here.
-- Admins can undo a change from the page; that is recorded as a change too.
-- Row level security is on with no policies: only the site's server
-- function can read or write.
-- ============================================================================

create table if not exists public.signature_changes (
  id                uuid primary key default gen_random_uuid(),
  mailbox           text not null check (length(mailbox) <= 200),
  old_values        jsonb not null default '{}'::jsonb,
  new_values        jsonb not null default '{}'::jsonb,
  kind              text not null default 'edit' check (kind in ('edit', 'undo')),
  undo_of           uuid references public.signature_changes (id) on delete set null,
  undone_at         timestamptz,                         -- set when an admin undoes this change
  changed_by_id     uuid references public.app_users (id) on delete set null,
  changed_by_name   text,
  changed_by_email  text,
  changed_at        timestamptz not null default now()
);
create index if not exists signature_changes_recent  on public.signature_changes (changed_at desc);
create index if not exists signature_changes_mailbox on public.signature_changes (mailbox, changed_at desc);
alter table public.signature_changes enable row level security;
