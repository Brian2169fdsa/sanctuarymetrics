-- Projects page: dated updates on each project ("Spoke with Ben, waiting on
-- job titles"). Run once in Supabase → SQL Editor. Safe to run again.
--
-- Each update is one entry in the list: { at, by, text, waiting_on }.
-- The newest entry's waiting_on is who the project is waiting on now.
do $$
begin
  if to_regclass('public.projects') is not null then
    alter table public.projects
      add column if not exists updates jsonb not null default '[]'::jsonb;
  end if;
end $$;
notify pgrst, 'reload schema';
