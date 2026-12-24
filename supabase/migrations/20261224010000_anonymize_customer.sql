-- Tarea 2.6: eliminar un cliente borra también sus datos personales de las reservas terminadas.
--
-- Va antes de publicar el admin de esta tarea. Con el admin anterior, "Eliminar cliente" da error y no
-- borra nada; la tienda no cambia.
--
-- 1. orders.anonymized_at: cuándo se borraron los datos personales de la reserva.
-- 2. anonymize_customer: limpia las reservas del cliente y borra su ficha, todo o nada.
-- 3. Se quita el borrado directo de customers: dejaba los datos en las reservas, sin la ficha para
--    poder encontrarlos.

alter table public.orders add column anonymized_at timestamptz;

comment on column public.orders.anonymized_at is
  'Cuándo se borraron nombre, teléfono, domicilio y notas (anonymize_customer). NULL = datos intactos.';

-- Devuelve cuántas reservas limpió. Quedan número, fechas, productos y montos, y el enlace de
-- seguimiento, que no muestra datos personales. Los errores sin código (P0001) se le muestran al
-- administrador tal cual.
create function public.anonymize_customer(p_customer_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
  v_open text;
  v_orders integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede eliminar clientes'
      using errcode = 'insufficient_privilege';
  end if;

  select phone into v_phone from public.customers where id = p_customer_id;
  if not found then
    raise exception 'El cliente ya no existe. Actualizá la página.';
  end if;

  -- El mismo lock que create_order: si está entrando una reserva con este teléfono, se la espera y se
  -- la ve en el control que sigue.
  perform pg_advisory_xact_lock(2302, hashtext(v_phone));

  -- Con una reserva en curso, el local todavía necesita los datos. Todo lo que no sea final cuenta.
  select string_agg(
    '#' || lpad(order_number::text, greatest(4, length(order_number::text)), '0'),
    ', ' order by order_number
  )
  into v_open
  from public.orders
  where customer_phone = v_phone and status not in ('completed', 'cancelled');

  if v_open is not null then
    raise exception 'Tiene reservas en curso: %. Completalas o cancelalas antes de eliminar al cliente.', v_open;
  end if;

  update public.orders set
    customer_name = 'Cliente eliminado',
    customer_phone = null,
    customer_address = null,
    notes = null,
    anonymized_at = now()
  where customer_phone = v_phone;
  get diagnostics v_orders = row_count;

  delete from public.customers where id = p_customer_id;

  return v_orders;
end;
$$;

-- anon va aparte: Supabase le da permiso a cada función nueva.
revoke all on function public.anonymize_customer(uuid) from public, anon;
grant execute on function public.anonymize_customer(uuid) to authenticated;

drop policy customers_admin_delete on public.customers;

-- Reversa (en una migración nueva), con el admin anterior publicado. Los datos ya borrados no vuelven.
--   create policy customers_admin_delete on public.customers for delete to authenticated
--     using ((select public.is_admin()));
--   drop function public.anonymize_customer(uuid);
--   alter table public.orders drop column anonymized_at;
