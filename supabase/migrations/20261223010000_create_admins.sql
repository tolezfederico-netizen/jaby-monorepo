-- Tarea 2.1: solo los administradores manejan el panel. Hasta acá alcanzaba con tener sesión.
--
-- 1. Tabla admins y función is_admin().
-- 2. Carga al administrador actual. Va antes que las policies: si no, el dueño queda afuera.
-- 3. Las policies pasan de auth.role() = 'authenticated' a is_admin().
-- Las de Storage están en la migración siguiente.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.admins is
  'Usuarios de auth.users que son administradores. Cerrada para la API: se consulta con is_admin().';

-- Sin policies, y sin los permisos que Supabase da por defecto a cada tabla nueva.
alter table public.admins enable row level security;
revoke all on table public.admins from anon, authenticated;

-- security definer: quien llama no puede leer admins. No recibe parámetros: cada uno pregunta por sí.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- Por id y no por email, porque el repo es público. En una base nueva no encuentra a nadie: ahí el
-- administrador se da de alta a mano (docs/ADMINISTRADORES.md).
insert into public.admins (user_id)
select id from auth.users where id = 'c43aeff4-0160-44ad-811b-f4c9ad4dd4b5';

do $$
begin
  if exists (select 1 from auth.users) and not exists (select 1 from public.admins) then
    raise exception 'Hay usuarios pero ningún administrador cargado: el dueño quedaría afuera del panel';
  end if;
end;
$$;

-- "to authenticated": anon no puede ejecutar is_admin() y no tiene que evaluar estas policies.
-- "(select ...)": se calcula una vez por consulta y no por fila.
alter policy banners_admin_write on public.banners
  to authenticated using ((select public.is_admin()));
alter policy categories_admin_write on public.categories
  to authenticated using ((select public.is_admin()));
alter policy "Admin puede leer clientes" on public.customers
  to authenticated using ((select public.is_admin()));
alter policy customers_admin_delete on public.customers
  to authenticated using ((select public.is_admin()));
alter policy order_items_admin_all on public.order_items
  to authenticated using ((select public.is_admin()));
alter policy orders_admin_all on public.orders
  to authenticated using ((select public.is_admin()));
alter policy products_admin_write on public.products
  to authenticated using ((select public.is_admin()));
alter policy store_config_admin_write on public.store_config
  to authenticated using ((select public.is_admin()));

alter policy "Authenticated users can insert media content" on public.media_content
  to authenticated with check ((select public.is_admin()));
alter policy "Authenticated users can update media content" on public.media_content
  to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy "Authenticated users can delete media content" on public.media_content
  to authenticated using ((select public.is_admin()));

alter policy "Authenticated users can insert media content" on public.media_content
  rename to "Admins can insert media content";
alter policy "Authenticated users can update media content" on public.media_content
  rename to "Admins can update media content";
alter policy "Authenticated users can delete media content" on public.media_content
  rename to "Admins can delete media content";

-- Reversa (en una migración nueva; vuelve a darle el panel a cualquier usuario con sesión). Primero
-- la de Storage y el admin anterior, que no llama a is_admin(). Después, en cada policy de arriba:
--   alter policy <nombre> on <tabla> to public using (auth.role() = 'authenticated');
--   (en las de insert y update de media_content, también o solo "with check")
-- y al final:
--   drop function public.is_admin();
--   drop table public.admins;
