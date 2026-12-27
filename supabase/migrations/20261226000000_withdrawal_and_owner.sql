-- Tarea 4.6: botón de arrepentimiento y datos del titular. Solo agrega: lo publicado sigue
-- funcionando igual. Va antes de publicar la tienda y el admin nuevos.
--
-- 1. store_config: datos del titular, que la tienda muestra (Resolución 270/2020).
-- 2. withdrawal_requests: las solicitudes de arrepentimiento.
-- 3. request_withdrawal: la única forma de crear una, sin registro.
-- 4. anonymize_customer: también borra los datos de sus solicitudes.

alter table public.store_config
  add column legal_name text check (char_length(legal_name) <= 160),
  add column tax_id text check (tax_id ~ '^[0-9]{11}$'),
  add column legal_address text check (char_length(legal_address) <= 200),
  add column contact_email text check (char_length(contact_email) <= 254);

comment on column public.store_config.legal_name is 'Nombre o razón social del titular. Es público.';
comment on column public.store_config.tax_id is 'CUIT del titular, solo dígitos. Es público.';

create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  order_id uuid references public.orders (id) on delete set null,
  order_reference text check (char_length(order_reference) <= 40),
  customer_name text not null,
  customer_phone text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  anonymized_at timestamptz
);

create index withdrawal_requests_created_at_idx on public.withdrawal_requests (created_at);

comment on table public.withdrawal_requests is
  'Botón de arrepentimiento. Las crea request_withdrawal; el administrador las marca como resueltas.';
comment on column public.withdrawal_requests.order_id is
  'Solo si el número que escribió es de una reserva hecha con ese mismo teléfono.';

alter table public.withdrawal_requests enable row level security;
revoke all on table public.withdrawal_requests from anon, authenticated;
grant select, delete, update (resolved_at) on public.withdrawal_requests to authenticated;
grant all on table public.withdrawal_requests to service_role;

create policy withdrawal_requests_admin_select on public.withdrawal_requests
  for select to authenticated using ((select public.is_admin()));
create policy withdrawal_requests_admin_update on public.withdrawal_requests
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
-- Se puede borrar lo ya resuelto (el formulario es público y puede llegar basura), nunca lo pendiente.
create policy withdrawal_requests_admin_delete on public.withdrawal_requests
  for delete to authenticated
  using ((select public.is_admin()) and resolved_at is not null);

-- La respuesta no dice si la reserva existe: con un teléfono ajeno no se puede averiguar nada.
create function public.request_withdrawal(
  p_name text,
  p_phone text,
  p_order_reference text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_reference text := nullif(left(btrim(coalesce(p_order_reference, '')), 40), '');
  v_digits text;
  v_order_id uuid;
  v_request public.withdrawal_requests%rowtype;
begin
  if char_length(v_name) not between 3 and 120 then
    raise exception 'Ingresá tu nombre y apellido.';
  end if;
  if p_phone is null or p_phone !~ '^549[0-9]{10}$' then
    raise exception 'Revisá el número de WhatsApp.';
  end if;

  -- Uno a la vez, para que envíos simultáneos no salteen los límites.
  perform pg_advisory_xact_lock(4600, 0);

  -- Un reenvío (doble toque, sin señal) devuelve la solicitud que ya está.
  select * into v_request
  from public.withdrawal_requests
  where customer_phone = p_phone
    and order_reference is not distinct from v_reference
    and resolved_at is null
    and created_at > now() - interval '10 minutes'
  order by created_at desc
  limit 1;

  if not found then
    if (
      select count(*) from public.withdrawal_requests
      where customer_phone = p_phone and created_at > now() - interval '10 minutes'
    ) >= 3 or (
      select count(*) from public.withdrawal_requests
      where created_at > now() - interval '10 minutes'
    ) >= 30 then
      raise exception 'Hay demasiadas solicitudes seguidas. Esperá unos minutos o escribinos por WhatsApp.';
    end if;

    v_digits := regexp_replace(coalesce(v_reference, ''), '[[:space:]#]', '', 'g');
    if v_digits ~ '^[0-9]{1,9}$' then
      select id into v_order_id
      from public.orders
      where order_number = v_digits::integer and customer_phone = p_phone
      order by created_at desc
      limit 1;
    end if;

    insert into public.withdrawal_requests (
      code, order_id, order_reference, customer_name, customer_phone
    )
    values (
      'ARR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
      v_order_id, v_reference, v_name, p_phone
    )
    returning * into v_request;
  end if;

  return jsonb_build_object('code', v_request.code, 'created_at', v_request.created_at);
end;
$$;

revoke all on function public.request_withdrawal(text, text, text) from public;
grant execute on function public.request_withdrawal(text, text, text)
  to anon, authenticated, service_role;

create or replace function public.anonymize_customer(p_customer_id uuid) returns integer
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

  select string_agg(
    distinct '#' || lpad(o.order_number::text, greatest(4, length(o.order_number::text)), '0'), ', '
  )
  into v_open
  from public.payments_to_review r
  join public.orders o on o.id = r.order_id
  where o.customer_phone = v_phone;

  if v_open is not null then
    raise exception 'Tiene pagos sin resolver: %. Devolvelos o marcalos como resueltos antes de eliminar al cliente.', v_open;
  end if;

  select string_agg(code, ', ' order by created_at)
  into v_open
  from public.withdrawal_requests
  where customer_phone = v_phone and resolved_at is null;

  if v_open is not null then
    raise exception 'Tiene arrepentimientos sin resolver: %. Resolvelos antes de eliminar al cliente.', v_open;
  end if;

  update public.orders set
    customer_name = 'Cliente eliminado',
    customer_phone = null,
    customer_address = null,
    notes = null,
    anonymized_at = now()
  where customer_phone = v_phone;
  get diagnostics v_orders = row_count;

  update public.withdrawal_requests set
    customer_name = 'Cliente eliminado',
    customer_phone = null,
    anonymized_at = now()
  where customer_phone = v_phone;

  delete from public.customers where id = p_customer_id;

  return v_orders;
end;
$$;

-- Para deshacer: borrar request_withdrawal y withdrawal_requests, sacar las cuatro columnas de
-- store_config y volver a crear anonymize_customer como está en 20261225000000_online_payments.sql.
