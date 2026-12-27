-- Tarea 2.3: la reserva se valida y se guarda en una sola transacción, sin duplicados.
--
-- Va antes de desplegar la create-order de esta tarea, que llama a esta función. La create-order
-- anterior sigue andando con esta migración aplicada.
--
-- 1. orders.attempt_key: clave que manda la tienda en cada intento de reserva y repite si reintenta.
-- 2. is_within_hours: horarios del local, también los que cruzan la medianoche.
-- 3. create_order: valida, numera y guarda reserva, ítems y cliente. Si algo falla, no queda nada.
--
-- Las dos funciones son solo para service_role: la puerta de entrada es la Edge Function create-order,
-- que valida el formato y normaliza el teléfono.

alter table public.orders add column attempt_key uuid;
alter table public.orders add constraint orders_attempt_key_key unique (attempt_key);

-- Misma regla que client/src/lib/hours.ts.
create function public.is_within_hours(p_open time, p_close time, p_at time) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_close <= p_open then p_at >= p_open or p_at < p_close
    else p_at >= p_open and p_at < p_close
  end;
$$;

revoke all on function public.is_within_hours(time, time, time) from public, anon, authenticated;
grant execute on function public.is_within_hours(time, time, time) to service_role;

-- p_order: { modality, customer_name, customer_phone, customer_address?, notes?, marketing_consent?,
--            attempt_key?, items: [{ product_id, product_name, quantity }] }
-- Los precios, el envío y el total que mande la tienda se ignoran: salen de la base.
--
-- Los rechazos para mostrarle al cliente usan el código por defecto de raise (P0001). Cualquier otro
-- error es interno y create-order no muestra el detalle.
create function public.create_order(p_order jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_attempt_key uuid := (p_order ->> 'attempt_key')::uuid;
  v_modality text := p_order ->> 'modality';
  v_name text := p_order ->> 'customer_name';
  v_phone text := p_order ->> 'customer_phone';
  v_address text := p_order ->> 'customer_address';
  v_consent boolean := coalesce((p_order ->> 'marketing_consent')::boolean, false);
  v_now time := (now() at time zone 'America/Argentina/Buenos_Aires')::time;
  v_config public.store_config%rowtype;
  v_previous public.orders%rowtype;
  v_item record;
  v_items jsonb := '[]'::jsonb;
  v_items_total numeric := 0;
  v_delivery_cost numeric := 0;
  v_order_id uuid;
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
      if v_previous.customer_phone is distinct from v_phone then
        raise exception 'No pudimos registrar la reserva. Recargá la página e intentá de nuevo.';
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
        'order_number', v_previous.order_number,
        'total', v_previous.total,
        'delivery_cost', coalesce(v_previous.delivery_cost, 0),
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

  -- El número se pide recién acá: una reserva rechazada no saltea ninguno
  v_order_number := public.next_order_number();

  insert into public.orders (
    order_number, status, modality, customer_name, customer_phone, customer_address, notes,
    total, delivery_cost, attempt_key
  ) values (
    v_order_number, 'pending', v_modality, v_name, v_phone, v_address, p_order ->> 'notes',
    v_items_total + v_delivery_cost,
    case when v_modality = 'delivery' then v_delivery_cost end,
    v_attempt_key
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, product_name, quantity, unit_price, subtotal
  )
  select v_order_id, i.product_id, i.product_name, i.quantity, i.unit_price, i.subtotal
  from jsonb_to_recordset(v_items) as i (
    product_id uuid, product_name text, quantity integer, unit_price numeric, subtotal numeric
  );

  -- Si el cliente ya existe no se pisa el nombre: el teléfono no prueba que quien reserva sea el
  -- titular. El consentimiento solo se registra cuando se da; nunca se revoca solo.
  insert into public.customers as c (
    phone, name, last_address, address_history, last_modality, marketing_consent, marketing_consent_at
  ) values (
    v_phone, v_name, v_address,
    case when v_address is null then '{}'::text[] else array[v_address] end,
    v_modality, v_consent,
    case when v_consent then now() end
  )
  on conflict (phone) do update set
    last_seen_at = now(),
    last_modality = excluded.last_modality,
    total_orders = c.total_orders + 1,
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
    'order_number', v_order_number,
    'total', v_items_total + v_delivery_cost,
    'delivery_cost', v_delivery_cost,
    'items', (
      select jsonb_agg(i.value - 'unit_price' order by i.position)
      from jsonb_array_elements(v_items) with ordinality as i (value, position)
    )
  );
end;
$$;

revoke all on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- Reversa (en una migración nueva). Antes hay que volver a desplegar la create-order anterior: la de
-- esta tarea depende de create_order. Se pierden las claves de intento, no las reservas.
--   drop function public.create_order(jsonb);
--   drop function public.is_within_hours(time, time, time);
--   alter table public.orders drop column attempt_key;
