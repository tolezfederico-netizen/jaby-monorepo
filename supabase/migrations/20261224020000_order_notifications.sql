-- Tarea 3.1: aviso al dueño cuando entra una reserva.
--
-- Cada minuto pg_cron busca reservas sin avisar y, si hay alguna y a quién avisarle, llama a la Edge
-- Function notify-new-order, que manda la notificación y el email. Hasta que se active un dispositivo
-- o un email (tarea 3.2) no llama a nadie. La tienda y el admin publicados no cambian.
--
-- 1. Extensiones pg_cron y pg_net.
-- 2. Tablas notification_config, notification_devices y order_notifications.
-- 3. Funciones que eligen, reservan y mandan a avisar.
-- 4. Dos tareas programadas: el aviso, y la limpieza del historial de pg_cron.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Fila única. function_url y vapid_keys las completa la función.
create table public.notification_config (
  singleton boolean primary key default true check (singleton),
  function_url text,
  vapid_keys jsonb,
  email text check (
    char_length(email) <= 254 and email ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
  )
);

insert into public.notification_config default values;

comment on column public.notification_config.vapid_keys is
  'Claves con las que se firman las notificaciones. Las crea notify-new-order y solo las lee service_role. Si se borran, hay que activar de nuevo cada dispositivo.';

create table public.notification_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.admins (user_id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index notification_devices_user_id_idx on public.notification_devices (user_id);

-- Aparte de orders, para no pasar por sus triggers.
create table public.order_notifications (
  order_id uuid primary key references public.orders (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz
);

comment on table public.order_notifications is
  'Reservas avisadas al dueño. sent_at NULL = falta o falló. Solo la usa service_role.';

-- Permisos. Se sacan los que Supabase da por defecto a cada tabla nueva.
alter table public.notification_config enable row level security;
alter table public.notification_devices enable row level security;
alter table public.order_notifications enable row level security;

revoke all on table public.notification_config, public.notification_devices,
  public.order_notifications from anon, authenticated;
grant select (singleton, email), update (email) on public.notification_config to authenticated;
grant select, insert, delete on public.notification_devices to authenticated;
grant all on table public.notification_config, public.notification_devices,
  public.order_notifications to service_role;

create policy notification_config_admin_select on public.notification_config
  for select to authenticated using ((select public.is_admin()));
create policy notification_config_admin_update on public.notification_config
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Cada administrador maneja solo los suyos.
create policy notification_devices_admin_all on public.notification_devices
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_admin()))
  with check (user_id = (select auth.uid()) and (select public.is_admin()));

-- Pendientes de la última hora sin avisar, o con un intento de hace más de 2 minutos que no llegó.
create function public.orders_to_notify() returns setof uuid
language sql stable set search_path = '' as $$
  select o.id
  from public.orders o
  left join public.order_notifications n on n.order_id = o.id
  where o.status = 'pending'
    and not o.is_archived
    and o.created_at > now() - interval '1 hour'
    and (
      n.order_id is null
      or (n.sent_at is null and n.claimed_at < now() - interval '2 minutes')
    );
$$;

-- La función se queda con las que va a avisar: dos llamadas a la vez no repiten el aviso.
create function public.claim_orders_to_notify() returns setof uuid
language sql set search_path = '' as $$
  insert into public.order_notifications as n (order_id)
  select public.orders_to_notify()
  on conflict (order_id) do update set claimed_at = now()
    where n.sent_at is null and n.claimed_at < now() - interval '2 minutes'
  returning n.order_id;
$$;

-- La corre pg_cron.
create function public.notify_new_orders() returns void
language plpgsql set search_path = '' as $$
declare
  v_url text;
begin
  select function_url into v_url
  from public.notification_config
  where email is not null or exists (select 1 from public.notification_devices);

  if v_url is null or not exists (select 1 from public.orders_to_notify()) then
    return;
  end if;

  perform net.http_post(
    url := v_url,
    body := '{"action":"notify"}'::jsonb,
    timeout_milliseconds := 10000
  );
end;
$$;

-- anon va aparte: Supabase le da permiso a cada función nueva.
revoke all on function public.orders_to_notify(), public.claim_orders_to_notify(),
  public.notify_new_orders() from public, anon, authenticated;
revoke all on function public.notify_new_orders() from service_role;
grant execute on function public.orders_to_notify(), public.claim_orders_to_notify()
  to service_role;

select cron.schedule('notify-new-orders', '* * * * *', 'select public.notify_new_orders()');

-- pg_cron anota cada corrida y no borra nada: serían 1.440 filas por día.
select cron.schedule(
  'clean-cron-history',
  '17 7 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);

-- Reversa (en una migración nueva). Se pierden los dispositivos activados y el email cargado.
--   select cron.unschedule('notify-new-orders');
--   select cron.unschedule('clean-cron-history');
--   drop function public.notify_new_orders(), public.claim_orders_to_notify(),
--     public.orders_to_notify();
--   drop table public.order_notifications, public.notification_devices, public.notification_config;
--   drop extension pg_net;
--   drop extension pg_cron;
