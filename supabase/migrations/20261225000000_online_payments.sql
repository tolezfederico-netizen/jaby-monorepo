-- Tarea 4.2: base del pago online con Mercado Pago. Queda apagado: la tienda sigue igual.
-- Definiciones en docs/PAGO-ONLINE.md.
--
-- Va antes de desplegar create-order y notify-new-order. Lo publicado hoy sigue funcionando: sin forma
-- de pago, create_order guarda la reserva como siempre.
--
-- 1. store_config: los dos interruptores. Se prenden por SQL al instalar, no desde el admin.
-- 2. orders: forma y estado del pago, y el estado pending_payment.
-- 3. payment_events: un renglón por pago y resultado. payments_to_review: lo que el dueño tiene que
--    resolver.
-- 4. register_payment: lo único que da una reserva por pagada. La llama el webhook (tarea 4.3).
-- 5. cancel_expired_payments: cada minuto, cancela lo que no se pagó a tiempo.
-- 6. Se reemplazan create_order, get_order_tracking, orders_to_notify, validate_order_status y
--    anonymize_customer.
-- 7. Permisos: el administrador solo cambia el estado y archiva, y no crea reservas. Una reserva por
--    la que entró plata no se borra.

alter table public.store_config
  add column mercadopago_enabled boolean not null default false,
  add column mercadopago_delivery_enabled boolean not null default false;

comment on column public.store_config.mercadopago_enabled is
  'Pago online. Se prende por SQL al instalar, con las credenciales cargadas y los textos legales revisados.';
comment on column public.store_config.mercadopago_delivery_enabled is
  'Pago online también en delivery. No hace nada si mercadopago_enabled está apagado.';

alter table public.orders
  add column payment_method text not null default 'on_site',
  add column payment_status text not null default 'not_applicable',
  add column payment_expires_at timestamptz,
  add column paid_at timestamptz,
  add column paid_amount numeric(10,2),
  add column mp_preference_id text,
  add column mp_payment_id text,
  drop constraint orders_status_check,
  add constraint orders_status_check check (
    status in ('pending_payment', 'pending', 'confirmed', 'in_progress', 'completed', 'cancelled')
  ),
  add constraint orders_payment_method_check check (payment_method in ('on_site', 'mercadopago')),
  add constraint orders_payment_status_check check (
    payment_status in ('not_applicable', 'pending', 'rejected', 'approved', 'in_review', 'refunded')
  ),
  add constraint orders_payment_check check (
    (payment_method = 'on_site') = (payment_status = 'not_applicable')
    and (payment_method = 'on_site' or payment_expires_at is not null)
    and (status <> 'pending_payment' or payment_method = 'mercadopago')
  ),
  add constraint orders_mp_payment_id_key unique (mp_payment_id);

comment on column public.orders.payment_status is
  'in_review = se acreditó con la reserva ya cancelada. refunded incluye los contracargos.';
comment on column public.orders.mp_payment_id is
  'El pago acreditado de la reserva. Los rechazados y los repetidos quedan solo en payment_events.';

create table public.payment_events (
  payment_id text not null,
  status text not null check (status in ('approved', 'rejected', 'refunded')),
  order_id uuid not null references public.orders (id) on delete cascade,
  amount numeric(10,2),
  detail text,
  outcome text not null
    check (outcome in ('approved', 'late', 'extra', 'amount_mismatch', 'rejected', 'refunded')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key (payment_id, status)
);

create index payment_events_order_id_idx on public.payment_events (order_id);

comment on table public.payment_events is
  'Pagos informados por Mercado Pago. outcome: late = llegó con la reserva cancelada; extra = la reserva ya tenía un pago; amount_mismatch = no coincide con el total.';
comment on column public.payment_events.resolved_at is
  'Cuándo se devolvió la plata, o el dueño lo marcó como resuelto.';

alter table public.payment_events enable row level security;
revoke all on table public.payment_events from anon, authenticated;
grant select, update (resolved_at) on public.payment_events to authenticated;
grant all on table public.payment_events to service_role;

create policy payment_events_admin_select on public.payment_events
  for select to authenticated using ((select public.is_admin()));
create policy payment_events_admin_update on public.payment_events
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Plata que entró y no corresponde a una reserva en pie. Con security_invoker valen las policies de
-- las tablas: solo la ve un administrador.
create view public.payments_to_review with (security_invoker = true) as
  select
    e.payment_id,
    e.order_id,
    case when e.outcome = 'approved' then 'cancelled' else e.outcome end as reason,
    e.amount,
    e.created_at
  from public.payment_events e
  join public.orders o on o.id = e.order_id
  where e.status = 'approved'
    and e.resolved_at is null
    and (e.outcome <> 'approved' or o.status = 'cancelled');

revoke all on table public.payments_to_review from anon, authenticated;
grant select on public.payments_to_review to authenticated, service_role;

-- Registra lo que Mercado Pago dice de un pago. Se puede llamar varias veces con lo mismo y en
-- cualquier orden. El monto y el estado salen de consultar el pago, nunca del navegador ni del cuerpo
-- del aviso. Devuelve qué hizo.
create function public.register_payment(
  p_order_id uuid,
  p_payment_id text,
  p_status text,
  p_amount numeric,
  p_detail text default null
) returns text
language plpgsql set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_status text := case
    when p_status = 'approved' then 'approved'
    when p_status in ('rejected', 'cancelled') then 'rejected'
    when p_status in ('refunded', 'charged_back') then 'refunded'
  end;
  v_outcome text;
begin
  if p_payment_id is null or v_status is null then
    return 'ignored';
  end if;

  -- De a uno por reserva: dos avisos a la vez no se pisan, y la cancelación por vencimiento espera.
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return 'not_found';
  end if;

  -- Devuelto es final: un aviso viejo de aprobado no lo revive.
  if exists (
    select 1 from public.payment_events
    where payment_id = p_payment_id and status in (v_status, 'refunded')
  ) then
    return 'unchanged';
  end if;

  if v_status = 'approved' then
    v_outcome := case
      when v_order.payment_status not in ('pending', 'rejected') then 'extra'
      when p_amount is distinct from v_order.total then 'amount_mismatch'
      when v_order.status = 'pending_payment' then 'approved'
      else 'late'
    end;
  else
    v_outcome := v_status;
  end if;

  insert into public.payment_events (payment_id, status, order_id, amount, detail, outcome)
  values (p_payment_id, v_status, p_order_id, p_amount, p_detail, v_outcome);

  if v_outcome = 'approved' then
    update public.orders set
      status = 'pending',
      payment_status = 'approved',
      mp_payment_id = p_payment_id,
      paid_at = now(),
      paid_amount = p_amount
    where id = p_order_id;

    update public.customers set total_orders = total_orders + 1, last_seen_at = now()
    where phone = v_order.customer_phone;

  elsif v_outcome = 'late' then
    update public.orders set
      payment_status = 'in_review',
      mp_payment_id = p_payment_id,
      paid_at = now(),
      paid_amount = p_amount
    where id = p_order_id;

  elsif v_outcome = 'rejected' then
    update public.orders set payment_status = 'rejected'
    where id = p_order_id and payment_status = 'pending';

  elsif v_outcome = 'refunded' then
    -- Devolver un pago repetido no toca la reserva: el suyo sigue acreditado
    update public.orders set payment_status = 'refunded'
    where id = p_order_id and mp_payment_id = p_payment_id;

    update public.payment_events set resolved_at = now()
    where payment_id = p_payment_id and status = 'approved' and resolved_at is null;
  end if;

  return v_outcome;
end;
$$;

-- El cliente tiene 15 minutos (create_order). Los 5 de más son para el pago hecho sobre la hora, cuyo
-- aviso llega un poco después.
create function public.cancel_expired_payments() returns void
language sql set search_path = '' as $$
  update public.orders set status = 'cancelled'
  where status = 'pending_payment' and payment_expires_at < now() - interval '5 minutes';
$$;

revoke all on function public.register_payment(uuid, text, text, numeric, text),
  public.cancel_expired_payments() from public, anon, authenticated;
revoke all on function public.cancel_expired_payments() from service_role;
grant execute on function public.register_payment(uuid, text, text, numeric, text) to service_role;

select cron.schedule(
  'cancel-expired-payments',
  '* * * * *',
  'select public.cancel_expired_payments()'
);

-- Cambia: pending_payment pasa a pending solo con el pago acreditado, o a cancelled.
create or replace function public.validate_order_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Las fechas de los pasos no se escriben desde afuera: se ignora lo que mande quien actualiza.
  new.confirmed_at := old.confirmed_at;
  new.in_progress_at := old.in_progress_at;
  new.completed_at := old.completed_at;
  new.cancelled_at := old.cancelled_at;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- completed y cancelled son finales.
  if not (
    (old.status = 'pending_payment' and new.status = 'pending' and new.payment_status = 'approved') or
    (old.status = 'pending_payment' and new.status = 'cancelled') or
    (old.status = 'pending' and new.status in ('confirmed', 'cancelled')) or
    (old.status = 'confirmed' and new.status in ('in_progress', 'cancelled')) or
    (old.status = 'in_progress' and new.status in ('completed', 'cancelled'))
  ) then
    raise exception 'Paso de reserva inválido: % → %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  case new.status
    when 'confirmed' then new.confirmed_at := now();
    when 'in_progress' then new.in_progress_at := now();
    when 'completed' then new.completed_at := now();
    when 'cancelled' then new.cancelled_at := now();
    else null; -- pending: la fecha del pago la pone register_payment
  end case;

  return new;
end;
$$;

-- Cambia: la forma de pago, el vencimiento y cuándo se cuenta la reserva del cliente.
create or replace function public.create_order(p_order jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_attempt_key uuid := (p_order ->> 'attempt_key')::uuid;
  v_modality text := p_order ->> 'modality';
  v_name text := p_order ->> 'customer_name';
  v_phone text := p_order ->> 'customer_phone';
  v_address text := p_order ->> 'customer_address';
  v_payment_method text := coalesce(p_order ->> 'payment_method', 'on_site');
  v_online boolean := v_payment_method = 'mercadopago';
  v_payment_expires_at timestamptz;
  v_consent boolean := coalesce((p_order ->> 'marketing_consent')::boolean, false);
  v_now time := (now() at time zone 'America/Argentina/Buenos_Aires')::time;
  v_config public.store_config%rowtype;
  v_previous public.orders%rowtype;
  v_item record;
  v_items jsonb := '[]'::jsonb;
  v_items_total numeric := 0;
  v_delivery_cost numeric := 0;
  v_order_id uuid;
  v_public_token uuid;
  v_order_number integer;
begin
  if coalesce(v_phone, '') = '' then
    raise exception 'Ingresá tu WhatsApp para reservar';
  end if;

  -- El mismo intento devuelve la reserva que ya creó. Va antes que lo demás: un reintento no tiene que
  -- chocar con el cierre del local ni con el límite. El lock hace esperar al segundo de dos envíos
  -- simultáneos, que después encuentra la reserva del primero.
  if v_attempt_key is not null then
    perform pg_advisory_xact_lock(2301, hashtext(v_attempt_key::text));

    select * into v_previous from public.orders where attempt_key = v_attempt_key;
    if found then
      if v_previous.customer_phone is distinct from v_phone
        or v_previous.payment_method <> v_payment_method
      then
        raise exception 'No pudimos registrar la reserva. Recargá la página e intentá de nuevo.';
      end if;
      if v_online and v_previous.status = 'cancelled' then
        raise exception 'Esa reserva se canceló. Recargá la página y hacela de nuevo.';
      end if;

      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'product_id', product_id,
            'product_name', product_name,
            'quantity', quantity,
            'subtotal', subtotal
          )
          order by product_name, id
        ),
        '[]'::jsonb
      )
      into v_items
      from public.order_items
      where order_id = v_previous.id;

      return jsonb_build_object(
        'order_id', v_previous.id,
        'public_token', v_previous.public_token,
        'order_number', v_previous.order_number,
        'total', v_previous.total,
        'delivery_cost', coalesce(v_previous.delivery_cost, 0),
        'payment_method', v_previous.payment_method,
        'payment_expires_at', v_previous.payment_expires_at,
        'items', v_items
      );
    end if;
  end if;

  -- El local tiene que estar activo y abierto
  select * into v_config from public.store_config;
  if not found then
    raise exception 'Falta la configuración del local' using errcode = 'no_data_found';
  end if;

  if not v_config.is_app_active
    or not public.is_within_hours(v_config.business_hours_open, v_config.business_hours_close, v_now)
  then
    raise exception 'El local no está tomando reservas en este momento';
  end if;

  -- Pago online: apagado por defecto. Con los precios ocultos no se cobra lo que no se vio.
  if v_payment_method not in ('on_site', 'mercadopago') then
    raise exception 'La forma de pago no es válida';
  end if;
  if v_online and not (v_config.mercadopago_enabled and v_config.show_prices) then
    raise exception 'El pago online no está disponible en este momento';
  end if;
  if v_online and v_modality = 'delivery' and not v_config.mercadopago_delivery_enabled then
    raise exception 'El delivery se paga al recibir. Elegí esa forma de pago para seguir.';
  end if;

  -- Freno a reservas en cadena: hasta 3 cada 10 minutos por teléfono. El lock evita que varios envíos
  -- simultáneos cuenten lo mismo y pasen todos.
  perform pg_advisory_xact_lock(2302, hashtext(v_phone));
  if (
    select count(*) from public.orders
    where customer_phone = v_phone and created_at > now() - interval '10 minutes'
  ) >= 3 then
    raise exception 'Ya hiciste varias reservas seguidas. Esperá unos minutos y probá de nuevo.';
  end if;

  -- Productos: que existan, se puedan reservar y tengan precio. El precio es el de la base.
  if jsonb_typeof(p_order -> 'items') is distinct from 'array'
    or jsonb_array_length(p_order -> 'items') = 0
  then
    raise exception 'La reserva no tiene productos';
  end if;

  for v_item in
    select
      i.value ->> 'product_name' as requested_name,
      (i.value ->> 'quantity')::integer as quantity,
      p.id, p.name, p.price, p.is_active, p.is_out_of_stock
    from jsonb_array_elements(p_order -> 'items') with ordinality as i (value, position)
    left join public.products p on p.id = (i.value ->> 'product_id')::uuid
    order by i.position
  loop
    if v_item.id is null then
      raise exception 'El producto "%" ya no existe', v_item.requested_name;
    end if;
    if not v_item.is_active then
      raise exception 'El producto "%" ya no está disponible', v_item.name;
    end if;
    if v_item.is_out_of_stock then
      raise exception 'El producto "%" está agotado', v_item.name;
    end if;
    if v_item.price is null then
      raise exception 'El producto "%" no tiene precio configurado', v_item.name;
    end if;

    v_items := v_items || jsonb_build_object(
      'product_id', v_item.id,
      'product_name', v_item.name,
      'quantity', v_item.quantity,
      'unit_price', v_item.price,
      'subtotal', v_item.price * v_item.quantity
    );
    v_items_total := v_items_total + v_item.price * v_item.quantity;
  end loop;

  if v_modality = 'delivery' then
    if not v_config.delivery_enabled
      or not public.is_within_hours(v_config.delivery_hours_open, v_config.delivery_hours_close, v_now)
    then
      raise exception 'El delivery no está disponible en este momento';
    end if;

    if v_items_total < v_config.delivery_minimum_order then
      -- 1500.5 → 1.500,5
      raise exception 'El monto mínimo para delivery es de $%', rtrim(
        translate(to_char(v_config.delivery_minimum_order, 'FM99,999,990.99'), ',.', '.,'), ','
      );
    end if;

    v_delivery_cost := v_config.delivery_cost;
  end if;

  if v_online then
    if v_items_total + v_delivery_cost <= 0 then
      raise exception 'Esta reserva no se puede pagar online';
    end if;
    v_payment_expires_at := now() + interval '15 minutes';
  end if;

  -- El número se pide recién acá: una reserva rechazada no saltea ninguno
  v_order_number := public.next_order_number();

  insert into public.orders (
    order_number, status, modality, customer_name, customer_phone, customer_address, notes,
    total, delivery_cost, attempt_key, payment_method, payment_status, payment_expires_at
  ) values (
    v_order_number, case when v_online then 'pending_payment' else 'pending' end,
    v_modality, v_name, v_phone, v_address, p_order ->> 'notes',
    v_items_total + v_delivery_cost,
    case when v_modality = 'delivery' then v_delivery_cost end,
    v_attempt_key,
    v_payment_method,
    case when v_online then 'pending' else 'not_applicable' end,
    v_payment_expires_at
  )
  returning id, public_token into v_order_id, v_public_token;

  insert into public.order_items (
    order_id, product_id, product_name, quantity, unit_price, subtotal
  )
  select v_order_id, i.product_id, i.product_name, i.quantity, i.unit_price, i.subtotal
  from jsonb_to_recordset(v_items) as i (
    product_id uuid, product_name text, quantity integer, unit_price numeric, subtotal numeric
  );

  -- Si el cliente ya existe no se pisa el nombre: el teléfono no prueba que quien reserva sea el
  -- titular. El consentimiento solo se registra cuando se da; nunca se revoca solo.
  -- Con pago online la reserva se cuenta al acreditarse (register_payment). La ficha se crea igual,
  -- con 0 reservas: sin ella, los datos de una reserva abandonada no se podrían eliminar.
  insert into public.customers as c (
    phone, name, last_address, address_history, last_modality, marketing_consent, marketing_consent_at,
    total_orders
  ) values (
    v_phone, v_name, v_address,
    case when v_address is null then '{}'::text[] else array[v_address] end,
    v_modality, v_consent,
    case when v_consent then now() end,
    case when v_online then 0 else 1 end
  )
  on conflict (phone) do update set
    last_seen_at = now(),
    last_modality = excluded.last_modality,
    total_orders = c.total_orders + excluded.total_orders,
    last_address = coalesce(excluded.last_address, c.last_address),
    address_history = case
      when excluded.last_address is null or excluded.last_address = any (c.address_history)
        then c.address_history
      else array_append(c.address_history, excluded.last_address)
    end,
    marketing_consent = c.marketing_consent or excluded.marketing_consent,
    marketing_consent_at = coalesce(excluded.marketing_consent_at, c.marketing_consent_at);

  return jsonb_build_object(
    'order_id', v_order_id,
    'public_token', v_public_token,
    'order_number', v_order_number,
    'total', v_items_total + v_delivery_cost,
    'delivery_cost', v_delivery_cost,
    'payment_method', v_payment_method,
    'payment_expires_at', v_payment_expires_at,
    'items', (
      select jsonb_agg(i.value - 'unit_price' order by i.position)
      from jsonb_array_elements(v_items) with ordinality as i (value, position)
    )
  );
end;
$$;

-- Cambia: suma forma, estado y vencimiento del pago. Sigue sin datos personales.
create or replace function public.get_order_tracking(p_order_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'modality', o.modality,
    'total', o.total,
    'delivery_cost', coalesce(o.delivery_cost, 0),
    'created_at', o.created_at,
    'confirmed_at', o.confirmed_at,
    'in_progress_at', o.in_progress_at,
    'completed_at', o.completed_at,
    'cancelled_at', o.cancelled_at,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'payment_expires_at', o.payment_expires_at,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'product_name', i.product_name,
            'quantity', i.quantity,
            'subtotal', i.subtotal
          )
          order by i.product_name, i.id
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = o.id
    )
  )
  from public.orders o
  where o.id = p_order_id and o.public_token = p_token;
$$;

-- Cambia: en un pago online, la hora corre desde que se acreditó.
create or replace function public.orders_to_notify() returns setof uuid
language sql stable set search_path = '' as $$
  select o.id
  from public.orders o
  left join public.order_notifications n on n.order_id = o.id
  where o.status = 'pending'
    and not o.is_archived
    and coalesce(o.paid_at, o.created_at) > now() - interval '1 hour'
    and (
      n.order_id is null
      or (n.sent_at is null and n.claimed_at < now() - interval '2 minutes')
    );
$$;

-- Cambia: no se elimina a un cliente con plata para devolver.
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

-- El administrador cambia el estado y archiva; nada más. Las reservas las crea create_order.
revoke insert, update on table public.orders from anon, authenticated;
grant update (status, is_archived) on public.orders to authenticated;

create function public.prevent_paid_order_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.payment_events where order_id = old.id and status = 'approved'
  ) then
    raise exception 'Esta reserva tiene un pago registrado y no se puede eliminar. Podés archivarla.';
  end if;
  return old;
end;
$$;

revoke all on function public.prevent_paid_order_delete() from public, anon, authenticated;

create trigger orders_prevent_paid_delete before delete on public.orders
  for each row execute function public.prevent_paid_order_delete();

-- Reversa (en una migración nueva), solo si todavía no hubo pagos online: se pierde su registro.
--   select cron.unschedule('cancel-expired-payments');
--   drop trigger orders_prevent_paid_delete on public.orders;
--   drop function public.prevent_paid_order_delete(), public.cancel_expired_payments(),
--     public.register_payment(uuid, text, text, numeric, text);
--   Volver a crear create_order, get_order_tracking, orders_to_notify, validate_order_status y
--     anonymize_customer como están en las migraciones 20261223030000 a 20261224020000.
--   drop view public.payments_to_review;
--   drop table public.payment_events;
--   grant insert, update on public.orders to anon, authenticated;
--   alter table public.orders
--     drop constraint orders_payment_check, drop constraint orders_status_check,
--     add constraint orders_status_check check (
--       status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')
--     ),
--     drop column payment_method, drop column payment_status, drop column payment_expires_at,
--     drop column paid_at, drop column paid_amount, drop column mp_preference_id,
--     drop column mp_payment_id;
--   alter table public.store_config
--     drop column mercadopago_enabled, drop column mercadopago_delivery_enabled;
