-- Primera parte de scripts/base-nueva.sql (la arma scripts/armar-base-nueva.mjs).

do $$
begin
  if to_regclass('public.store_config') is not null then
    raise exception 'Esta base ya está instalada: este archivo es solo para un proyecto nuevo.';
  end if;
end $$;

-- Un proyecto nuevo de Supabase da todos los permisos sobre cada tabla y función que se crea. Se
-- sacan mientras se carga el esquema, para que queden solo los que declara supabase/schema.sql, que
-- al final los vuelve a poner.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
