-- Newer Supabase projects don't hand table rights to API roles automatically.
-- The upload function works as service_role: give it exactly what it needs.
grant usage on schema public to service_role;
grant select, insert on public.runs to service_role;
grant select on public.setup_stats to service_role;
-- The website reads only the summary.
grant usage on schema public to anon, authenticated;
grant select on public.setup_stats to anon, authenticated;
