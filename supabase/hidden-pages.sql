-- ============================================================================
-- Hide single tabs from one person (Account -> People -> Tabs). Run once in
-- Supabase -> SQL Editor, after accounts.sql. Safe to re-run.
-- Page names without .html, e.g. {projects,salesforce}. Admins ignore it.
-- New accounts start with the list below hidden.
-- ============================================================================
alter table public.app_users add column if not exists hidden_pages text[];
alter table public.app_users alter column hidden_pages set default
  '{index,compare,twoweeks,biziq,projects,salesforce,offboarding,sanctuaryci,fundraising,pal-email,cpao-admin}';
-- people who already had an account: start them with the same list (once)
update public.app_users set hidden_pages = default where hidden_pages is null and role <> 'admin';
update public.app_users set hidden_pages = '{}' where hidden_pages is null;
alter table public.app_users alter column hidden_pages set not null;
