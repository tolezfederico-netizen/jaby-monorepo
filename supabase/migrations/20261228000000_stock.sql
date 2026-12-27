-- Stock numérico opcional (tarea 5.3).
--
-- products.stock vacío = no se controla: todo sigue como antes, con "Agotado" a mano. Con un número, se
-- descuenta al reservar y vuelve al cancelar o al vencer el pago online.
--
-- 1. products.stock y store_config.low_stock_threshold.
-- 2. stock_movements: qué cambió el stock. De ahí sale cuánto devolver al cancelar.
-- 3. El stock no se escribe directo: solo con adjust_stock, set_stock y las reservas.
-- 4. out_of_stock_since también cuenta desde que el stock llega a 0.
-- 5. create_order: descuenta el stock. El resto es igual a 20261227010000_schedules.sql.
--
-- Con la tienda y el admin publicados sigue andando igual: nadie tiene stock cargado.

-- 1. Columnas
alter table public.products
  add column stock integer,
  add constraint products_stock_check check (stock between 0 and 99999);

alter table public.store_config
  add column low_stock_threshold integer not null default 3,
  add constraint store_config_low_stock_threshold_check check (low_stock_threshold between 1 and 99);

comment on column public.products.stock is
  'Unidades para vender. Null = no se controla. En 0 la tienda lo muestra agotado, sin tocar is_out_of_stock.';
comment on column public.store_config.low_stock_threshold is
  'Con este stock o menos, la tienda muestra "Últimas N unidades" y el admin avisa stock bajo.';

-- 2. Movimientos
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  delta integer not null,
  stock integer,
  reason text not null check (reason in ('order', 'cancellation', 'adjustment', 'counter_sale')),
  order_id uuid references public.orders (id) on delete set null,
  created_at timestamptz not null default now()
);

create index stock_movements_order_id_idx on public.stock_movements (order_id)
  where order_id is not null;
create index stock_movements_product_id_idx on public.stock_movements (product_id, created_at desc);

comment on column public.stock_movements.stock is
  'Cómo quedó el stock. Null = se dejó de controlar.';

alter table public.stock_movements enable row level security;
revoke all on table public.stock_movements from anon, authenticated;
grant select on table public.stock_movements to authenticated;

create policy stock_movements_admin_read on public.stock_movements
  for select to authenticated using ((select public.is_admin()));

-- 3. Un formulario abierto hace rato no puede pisar lo que descontaron las reservas. Las funciones de
-- abajo son security definer: adentro, current_user es su dueño y el cambio pasa.
create function public.protect_stock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
    and new.stock is distinct from (case when tg_op = 'UPDATE' then old.stock end)
  then
    raise exception 'El stock se cambia con adjust_stock o set_stock'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

revoke all on function public.protect_stock() from public, anon, authenticated;

create trigger products_protect_stock
before insert or update of stock on public.products
for each row execute function public.protect_stock();

-- Suma o resta a un stock que ya se controla, y devuelve cómo quedó. Va por diferencia y no por total:
-- así no pisa una reserva que entró mientras tanto.
create function public.adjust_stock(
  p_product_id uuid, p_delta integer, p_reason text default 'adjustment'
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_stock integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar el stock' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or p_reason not in ('adjustment', 'counter_sale') then
    raise exception 'El motivo no es válido';
  end if;
  if p_delta is null or p_delta = 0 or (p_reason = 'counter_sale' and p_delta > 0) then
    raise exception 'La cantidad no es válida';
  end if;

  select stock into v_stock from public.products where id = p_product_id for update;
  if not found then
    raise exception 'El producto ya no existe';
  end if;
  if v_stock is null then
    raise exception 'Este producto no tiene control de stock';
  end if;
  if v_stock + p_delta < 0 then
    raise exception 'No alcanza: el stock es de %', v_stock;
  end if;
  if v_stock::bigint + p_delta > 99999 then
    raise exception 'El stock puede ser de hasta 99.999 unidades';
  end if;

  update public.products set stock = v_stock + p_delta where id = p_product_id;
  insert into public.stock_movements (product_id, delta, stock, reason)
  values (p_product_id, p_delta, v_stock + p_delta, p_reason);

  return v_stock + p_delta;
end;
$$;

-- Pone el stock en un número (al empezar a controlarlo o después de contar), o en null para no
-- controlarlo más.
create function public.set_stock(p_product_id uuid, p_stock integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_stock integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar el stock' using errcode = 'insufficient_privilege';
  end if;
  if p_stock not between 0 and 99999 then
    raise exception 'El stock tiene que ser un número de 0 a 99.999';
  end if;

  select stock into v_stock from public.products where id = p_product_id for update;
  if not found then
    raise exception 'El producto ya no existe';
  end if;

  if v_stock is distinct from p_stock then
    update public.products set stock = p_stock where id = p_product_id;
    insert into public.stock_movements (product_id, delta, stock, reason)
    values (p_product_id, coalesce(p_stock, 0) - coalesce(v_stock, 0), p_stock, 'adjustment');
  end if;

  return p_stock;
end;
$$;

revoke all on function public.adjust_stock(uuid, integer, text) from public, anon, service_role;
revoke all on function public.set_stock(uuid, integer) from public, anon, service_role;
grant execute on function public.adjust_stock(uuid, integer, text) to authenticated;
grant execute on function public.set_stock(uuid, integer) to authenticated;

-- Al cancelar una reserva, a mano o por vencimiento, vuelve lo que esa reserva descontó: si el producto
-- se empezó a controlar después, no hay nada para devolver. Si se dejó de controlar, tampoco.
-- cancelled es un estado final (validate_order_status), así que corre una sola vez por reserva.
create function public.restore_order_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_movement record;
  v_stock integer;
begin
  for v_movement in
    select product_id, -sum(delta)::integer as quantity
    from public.stock_movements
    where order_id = new.id
    group by product_id
    having sum(delta) < 0
    order by product_id
  loop
    -- El tope de la columna no puede impedir una cancelación
    update public.products set stock = least(stock + v_movement.quantity, 99999)
    where id = v_movement.product_id and stock is not null
    returning stock into v_stock;

    if found then
      insert into public.stock_movements (product_id, delta, stock, reason, order_id)
      values (v_movement.product_id, v_movement.quantity, v_stock, 'cancellation', new.id);
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.restore_order_stock() from public, anon, authenticated;

create trigger orders_restore_stock
after update of status on public.orders
for each row when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
execute function public.restore_order_stock();

-- 4. Agotado es a mano o con stock 0
create or replace function public.set_products_out_of_stock_since() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_was_out boolean := old.is_out_of_stock or coalesce(old.stock = 0, false);
  v_is_out boolean := new.is_out_of_stock or coalesce(new.stock = 0, false);
begin
  if v_was_out is distinct from v_is_out then
    new.out_of_stock_since := case when v_is_out then now() end;
  end if;

  return new;
end;
$$;

-- 5. Reservas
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
  v_local timestamp := now() at time zone 'America/Argentina/Buenos_Aires';
  v_now time := v_local::time;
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
  v_stock integer;
  v_movements jsonb := '[]'::jsonb;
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
    or not public.is_open_at(v_config.business_schedule, v_local)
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
      or not public.is_open_at(v_config.delivery_schedule, v_local)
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

  -- Stock: solo lo que se controla. La fila queda tomada hasta el final, así dos reservas simultáneas no
  -- se llevan la misma unidad. Siempre en el mismo orden, para que no se traben entre sí, y sumando las
  -- cantidades, por si un producto viene repetido.
  for v_item in
    select i.product_id, min(i.product_name) as name, sum(i.quantity)::integer as quantity
    from jsonb_to_recordset(v_items) as i (product_id uuid, product_name text, quantity integer)
    group by i.product_id
    order by i.product_id
  loop
    select stock into v_stock from public.products
    where id = v_item.product_id and stock is not null
    for update;
    continue when not found;

    if v_stock = 0 then
      raise exception 'El producto "%" está agotado', v_item.name;
    elsif v_stock = 1 and v_item.quantity > 1 then
      raise exception 'Queda 1 unidad de "%". Cambiá la cantidad para seguir.', v_item.name;
    elsif v_stock < v_item.quantity then
      raise exception 'Quedan % unidades de "%". Cambiá la cantidad para seguir.', v_stock, v_item.name;
    end if;

    update public.products set stock = v_stock - v_item.quantity where id = v_item.product_id;
    v_movements := v_movements || jsonb_build_object(
      'product_id', v_item.product_id,
      'delta', -v_item.quantity,
      'stock', v_stock - v_item.quantity
    );
  end loop;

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

  insert into public.stock_movements (product_id, delta, stock, reason, order_id)
  select m.product_id, m.delta, m.stock, 'order', v_order_id
  from jsonb_to_recordset(v_movements) as m (product_id uuid, delta integer, stock integer);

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

-- Reversa (en una migración nueva):
--   Volver a crear create_order como está en 20261227010000_schedules.sql y
--   set_products_out_of_stock_since como está en 20260909000000_add_products_out_of_stock_since.sql. Después:
--   drop trigger orders_restore_stock on public.orders;
--   drop trigger products_protect_stock on public.products;
--   drop function public.restore_order_stock();
--   drop function public.protect_stock();
--   drop function public.adjust_stock(uuid, integer, text);
--   drop function public.set_stock(uuid, integer);
--   drop table public.stock_movements;
--   alter table public.products drop column stock;
--   alter table public.store_config drop column low_stock_threshold;
