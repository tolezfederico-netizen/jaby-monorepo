-- Última parte de scripts/base-nueva.sql: lo que no está en el esquema public, y las filas iniciales.
-- Si una migración suma un bucket, una política de Storage, una tabla en vivo o una tarea
-- programada, sumarlo también acá (lo controla pruebas-sql/instalacion.test.ts).

reset all;

insert into storage.buckets (id, name, public)
values ('Productos', 'Productos', true), ('media-thumbnails', 'media-thumbnails', true)
on conflict (id) do nothing;

create policy "Public can read media thumbnails"
  on storage.objects
  for select
  using (bucket_id = 'media-thumbnails');

create policy "Admins can upload images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

create policy "Admins can update images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()))
  with check (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

create policy "Admins can delete images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

-- Cambios en vivo que escucha la tienda.
alter publication supabase_realtime add table public.products, public.orders, public.store_config;

select cron.schedule('notify-new-orders', '* * * * *', 'select public.notify_new_orders()');
select cron.schedule(
  'clean-cron-history',
  '17 7 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
select cron.schedule('cancel-expired-payments', '* * * * *', 'select public.cancel_expired_payments()');
select cron.schedule('reopen-paused-store', '* * * * *', 'select public.reopen_paused_store()');

insert into public.notification_config default values;

-- La tienda arranca desactivada: se activa desde el admin cuando los datos están cargados.
insert into public.store_config (store_name, address, whatsapp_number, is_app_active)
values ('Mi tienda', '', '', false);
