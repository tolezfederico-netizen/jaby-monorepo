-- Tarea 5.1: "+18" solo cuando corresponde. Va después de publicar la tienda nueva y de desplegar
-- create-order: desde acá, create_order rechaza una reserva para mayores de 18 que no traiga is_adult.
--
-- 1. categories.age_restriction: alcohol, otros productos para mayores de 18 (cigarrillos) o ninguna.
--    Null = sin definir, y se sigue pidiendo la edad como siempre.
-- 2. store_config: horario de venta de alcohol, para retiro y para delivery. Vacío = sin límite.
-- 3. create_order: valida la edad y el horario. El resto es igual.

alter table public.categories add column age_restriction text
  check (age_restriction in ('none', 'adults', 'alcohol'));

comment on column public.categories.age_restriction is
  'none, adults (solo mayores de 18, como cigarrillos) o alcohol (además, con horario de venta). Null = sin definir: se pide la mayoría de edad igual.';

alter table public.store_config
  add column alcohol_pickup_open time,
  add column alcohol_pickup_close time,
  add column alcohol_delivery_open time,
  add column alcohol_delivery_close time,
  -- Las dos horas o ninguna. Iguales no: is_within_hours lo toma como todo el día.
  add constraint store_config_alcohol_pickup_check check (
    num_nulls(alcohol_pickup_open, alcohol_pickup_close) in (0, 2)
    and alcohol_pickup_open <> alcohol_pickup_close
  ),
  add constraint store_config_alcohol_delivery_check check (
    num_nulls(alcohol_delivery_open, alcohol_delivery_close) in (0, 2)
    and alcohol_delivery_open <> alcohol_delivery_close
  );

comment on column public.store_config.alcohol_pickup_open is
  'Horario para reservar alcohol con retiro. Vacío = sin límite. Puede pasar la medianoche.';
comment on column public.store_config.alcohol_delivery_open is
  'Horario para reservar alcohol con delivery. Vacío = sin límite. Puede pasar la medianoche.';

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
  v_is_adult boolean := coalesce((p_order ->> 'is_adult')::boolean, false);
  v_has_alcohol boolean := false;
  v_needs_adult boolean := false;
  v_alcohol_open time;
  v_alcohol_close time;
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
      p.id, p.name, p.price, p.is_active, p.is_out_of_stock, c.age_restriction
    from jsonb_array_elements(p_order -> 'items') with ordinality as i (value, position)
    left join public.products p on p.id = (i.value ->> 'product_id')::uuid
    left join public.categories c on c.id = p.category_id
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
    v_has_alcohol := v_has_alcohol or coalesce(v_item.age_restriction = 'alcohol', false);
    v_needs_adult := v_needs_adult or v_item.age_restriction is distinct from 'none';
  end loop;

  -- Mayoría de edad, y horario para las bebidas alcohólicas. Una categoría sin definir pide la edad,
  -- pero no queda atada al horario.
  if v_needs_adult and not v_is_adult then
    raise exception 'Para reservar tenés que confirmar que sos mayor de 18 años. Si ya lo hiciste, recargá la página.';
  end if;

  if v_modality = 'delivery' then
    v_alcohol_open := v_config.alcohol_delivery_open;
    v_alcohol_close := v_config.alcohol_delivery_close;
  else
    v_alcohol_open := v_config.alcohol_pickup_open;
    v_alcohol_close := v_config.alcohol_pickup_close;
  end if;

  if v_has_alcohol and v_alcohol_open is not null then
    if not public.is_within_hours(v_alcohol_open, v_alcohol_close, v_now) then
      raise exception 'Las bebidas alcohólicas se pueden reservar para % de % a %. Sacalas de la reserva para seguir.',
        case when v_modality = 'delivery' then 'delivery' else 'retiro' end,
        to_char(v_alcohol_open, 'HH24:MI'), to_char(v_alcohol_close, 'HH24:MI');
    end if;
    -- Online se vende al pagar: los 15 minutos para hacerlo también tienen que entrar en el horario
    if v_online
      and not public.is_within_hours(v_alcohol_open, v_alcohol_close, v_now + interval '15 minutes')
    then
      raise exception 'Está por terminar el horario de venta de bebidas alcohólicas y no se llega a pagar online. Elegí pagar al % o sacalas de la reserva.',
        case when v_modality = 'delivery' then 'recibir' else 'retirar' end;
    end if;
  end if;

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

-- Reversa:
--   Volver a crear create_order como está en 20261225000000_online_payments.sql y después:
--   alter table public.categories drop column age_restriction;
--   alter table public.store_config
--     drop column alcohol_pickup_open, drop column alcohol_pickup_close,
--     drop column alcohol_delivery_open, drop column alcohol_delivery_close;
