--
-- PostgreSQL database dump
--

\restrict kOhI2HM6CU97peB0pbo5FD3dWffF5DaMlO8yNSK8V7i2IqKs4Mx6XDFHXNGrxnX

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.11

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: adjust_stock(uuid, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.adjust_stock(p_product_id uuid, p_delta integer, p_reason text DEFAULT 'adjustment'::text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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


--
-- Name: adjusted_price(numeric, numeric, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.adjusted_price(p_price numeric, p_percentage numeric, p_rounding integer) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case
    when p_percentage > 0 then greatest(p_price, rounded.price)
    else least(p_price, rounded.price)
  end
  from (
    select round(p_price * (100 + p_percentage) / (100 * p_rounding)) * p_rounding as price
  ) rounded
$$;


--
-- Name: anonymize_customer(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.anonymize_customer(p_customer_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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


--
-- Name: apply_catalog_sheet(jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_catalog_sheet(p_changes jsonb, p_new jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    SET enable_seqscan TO 'off'
    SET plan_cache_mode TO 'force_custom_plan'
    AS $$
declare
  v_name text;
  v_problem text;
  v_change_id uuid;
  v_count integer;
  v_row record;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede aplicar una planilla'
      using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_typeof(p_new) is distinct from 'array' then
    raise exception 'La planilla no es válida';
  end if;
  if jsonb_array_length(p_changes) + jsonb_array_length(p_new) = 0 then
    raise exception 'No hay nada para aplicar';
  end if;
  -- La API corta a los 8 segundos
  if jsonb_array_length(p_changes) > 3000 or jsonb_array_length(p_new) > 1000 then
    raise exception 'Es demasiado para una sola vez: hasta 3.000 productos con cambios y 1.000 nuevos. Aplicá una parte y después el resto.';
  end if;

  -- De a una por vez: un doble envío espera acá y después encuentra todo ya cargado
  perform pg_advisory_xact_lock(2303);

  -- Se toman antes de comparar, en el mismo orden que create_order y change_prices
  perform 1 from public.products
  where id in (select c.id from jsonb_to_recordset(p_changes) as c (id uuid))
  order by id
  for no key update;

  -- Los que cambian tienen que existir y seguir como los mostró la vista previa
  if exists (
    select 1
    from jsonb_to_recordset(p_changes) as c (id uuid)
    left join public.products p on p.id = c.id and p.deleted_at is null
    group by c.id
    having count(*) > 1 or count(p.id) = 0
  ) then
    raise exception 'Algún producto de la planilla ya no existe o está repetido. No se cambió nada: revisá de nuevo la vista previa.';
  end if;

  select p.name into v_name
  from jsonb_to_recordset(p_changes) as c (id uuid, before jsonb, after jsonb)
  join public.products p on p.id = c.id
  where c.before is distinct from (
    select jsonb_object_agg(k.key, jsonb_build_object(
      'name', p.name, 'description', p.description, 'brand', p.brand,
      'category_id', p.category_id, 'price', p.price, 'stock', p.stock
    ) -> k.key)
    from jsonb_object_keys(c.after) as k (key)
  )
  limit 1;
  if found then
    raise exception '"%" cambió mientras revisabas la planilla. No se cambió nada: revisá de nuevo la vista previa.', v_name;
  end if;

  -- Las mismas reglas para lo que cambia y para lo nuevo
  select r.name, r.problem into v_name, v_problem
  from (
    select x.name, case
      when x.item - array['name', 'description', 'brand', 'category_id', 'price', 'stock'] <> '{}'
        then 'trae un dato que no se puede cambiar'
      when x.is_new and not (x.item ? 'name' and x.item ? 'category_id' and x.item ? 'price')
        then 'necesita nombre, categoría y precio'
      when exists (
        select 1 from jsonb_each_text(x.item) as e where btrim(coalesce(e.value, '')) = ''
      ) then 'tiene un dato vacío'
      when char_length(btrim(x.item ->> 'brand')) > 40
        then 'tiene una marca de más de 40 caracteres'
      when (x.item ->> 'price')::numeric not between 0.01 and 99999999.99
        or (x.item ->> 'price')::numeric <> round((x.item ->> 'price')::numeric, 2)
        then 'tiene un precio que no es válido'
      when (x.item ->> 'stock')::numeric not between 0 and 99999
        or (x.item ->> 'stock')::numeric <> trunc((x.item ->> 'stock')::numeric)
        then 'tiene un stock que no es válido'
      when x.item ? 'category_id' and not exists (
        select 1 from public.categories k where k.id = (x.item ->> 'category_id')::uuid
      ) then 'tiene una categoría que ya no existe'
    end as problem
    from (
      select p.name, c.after as item, false as is_new
      from jsonb_to_recordset(p_changes) as c (id uuid, after jsonb)
      join public.products p on p.id = c.id
      union all
      select coalesce(n.value ->> 'name', 'Un producto nuevo'), n.value, true
      from jsonb_array_elements(p_new) as n
    ) x
  ) r
  where r.problem is not null
  limit 1;
  if found then
    raise exception '"%" %. No se cambió nada.', v_name, v_problem;
  end if;

  -- Cambios. La marca se quita primero, como en set_products_brand: así se puede corregir cómo está
  -- escrita si van todos los productos de esa marca.
  update public.products p set brand = null
  from jsonb_to_recordset(p_changes) as c (id uuid, after jsonb)
  where p.id = c.id and c.after ? 'brand' and p.brand is not null;

  -- Una sola escritura por producto: cada una le avisa a la tienda abierta
  update public.products p set
    name = coalesce(btrim(c.after ->> 'name'), p.name),
    description = coalesce(btrim(c.after ->> 'description'), p.description),
    brand = coalesce(c.after ->> 'brand', p.brand),
    category_id = coalesce((c.after ->> 'category_id')::uuid, p.category_id),
    price = coalesce((c.after ->> 'price')::numeric, p.price),
    stock = coalesce((c.after ->> 'stock')::numeric::integer, p.stock)
  from jsonb_to_recordset(p_changes) as c (id uuid, after jsonb)
  where p.id = c.id;

  insert into public.stock_movements (product_id, delta, stock, reason)
  select c.id, c.after_stock - coalesce(c.before_stock, 0), c.after_stock, 'adjustment'
  from (
    select x.id, (x.before ->> 'stock')::numeric::integer as before_stock,
      (x.after ->> 'stock')::numeric::integer as after_stock
    from jsonb_to_recordset(p_changes) as x (id uuid, before jsonb, after jsonb)
  ) c
  where c.after_stock is distinct from c.before_stock and c.after_stock is not null;

  -- Historial de precios. El que no tenía precio no va: no hay uno anterior al que volver.
  select count(*) into v_count
  from jsonb_to_recordset(p_changes) as c (before jsonb, after jsonb)
  where (c.after ->> 'price')::numeric <> (c.before ->> 'price')::numeric;

  if v_count > 0 then
    insert into public.price_changes (scope, product_count)
    values ('Planilla de Excel', v_count)
    returning id into v_change_id;

    insert into public.price_change_items (change_id, product_id, old_price, new_price)
    select v_change_id, c.id, (c.before ->> 'price')::numeric, (c.after ->> 'price')::numeric
    from jsonb_to_recordset(p_changes) as c (id uuid, before jsonb, after jsonb)
    where (c.after ->> 'price')::numeric <> (c.before ->> 'price')::numeric;
  end if;

  -- Nuevos: ninguno puede repetir a otro, ni de la planilla ni del catálogo
  select min(n.name) into v_name
  from jsonb_to_recordset(p_new) as n (name text, description text)
  group by public.product_key(n.name, n.description)
  having count(*) > 1
  limit 1;
  if found then
    raise exception '"%" está dos veces entre los productos nuevos, con la misma descripción. No se cambió nada.', v_name;
  end if;

  select n.name into v_name
  from jsonb_to_recordset(p_new) as n (name text, description text)
  where public.product_key(n.name, n.description) in (
    select public.product_key(p.name, p.description) from public.products p where p.deleted_at is null
  )
  limit 1;
  if found then
    raise exception 'Ya hay un producto "%" con la misma descripción. No se cambió nada: revisá de nuevo la vista previa.', v_name;
  end if;

  for v_row in
    select * from jsonb_to_recordset(p_new) as n (
      name text, description text, brand text, category_id uuid, price numeric, stock numeric
    )
  loop
    insert into public.products (name, description, brand, category_id, price, is_active)
    values (
      btrim(v_row.name), btrim(v_row.description), v_row.brand, v_row.category_id, v_row.price, false
    )
    returning id into v_id;

    if v_row.stock is not null then
      -- Aparte: out_of_stock_since se pone al actualizar, y puede entrar con stock 0
      update public.products set stock = v_row.stock::integer where id = v_id;
      insert into public.stock_movements (product_id, delta, stock, reason)
      values (v_id, v_row.stock::integer, v_row.stock::integer, 'adjustment');
    end if;
  end loop;

  return jsonb_build_object(
    'updated', jsonb_array_length(p_changes),
    'created', jsonb_array_length(p_new)
  );
end;
$$;


--
-- Name: brand_key(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.brand_key(p_brand text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select coalesce(
    nullif(
      regexp_replace(
        lower(translate(p_brand, 'áàäâÁÀÄÂéèëêÉÈËÊíìïîÍÌÏÎóòöôÓÒÖÔúùüûÚÙÜÛçÇÑ',
                                 'aaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuuuuccñ')),
        '[^a-z0-9ñ]+', '', 'g'
      ),
      ''
    ),
    lower(p_brand) -- solo signos u otro alfabeto
  )
$$;


--
-- Name: cancel_expired_payments(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_expired_payments() RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  update public.orders set status = 'cancelled'
  where status = 'pending_payment' and payment_expires_at < now() - interval '5 minutes';
$$;


--
-- Name: change_prices(jsonb, numeric, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.change_prices(p_items jsonb, p_percentage numeric, p_rounding integer, p_scope text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  v_change_id uuid;
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar los precios'
      using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Elegí al menos un producto. No se cambió nada.';
  end if;
  if coalesce(p_percentage, 0) = 0 or p_percentage not between -90 and 500
    or p_percentage <> round(p_percentage, 2)
  then
    raise exception 'El porcentaje no es válido: se puede subir hasta 500%% o bajar hasta 90%%.';
  end if;
  if p_rounding is null or p_rounding not in (1, 10, 50, 100) then
    raise exception 'El redondeo no es válido';
  end if;

  -- Se toman antes de leer, siempre en el mismo orden: el precio de antes que se guarda es el real
  perform 1 from public.products
  where id in (select i.id from jsonb_to_recordset(p_items) as i (id uuid))
  order by id
  for no key update;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i (id uuid, price numeric)
    left join public.products p on p.id = i.id
    where p.price is distinct from i.price or p.price is null
  ) then
    raise exception 'Algún precio cambió desde que abriste la pantalla. No se cambió nada: revisá la vista previa y probá de nuevo.';
  end if;

  insert into public.price_changes (scope, percentage, rounding)
  values (p_scope, p_percentage, p_rounding)
  returning id into v_change_id;

  insert into public.price_change_items (change_id, product_id, old_price, new_price)
  select v_change_id, c.id, c.price, c.new_price
  from (
    select p.id, p.price, public.adjusted_price(p.price, p_percentage, p_rounding) as new_price
    from public.products p
    where p.id in (select i.id from jsonb_to_recordset(p_items) as i (id uuid))
  ) c
  where c.new_price <> c.price;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'Con ese porcentaje y ese redondeo no cambia ningún precio';
  end if;
  if exists (
    select 1 from public.price_change_items where change_id = v_change_id and new_price <= 0
  ) then
    raise exception 'Algún precio quedaría en $0. No se cambió nada: bajá menos o usá un redondeo más chico.';
  end if;

  update public.products p set price = i.new_price
  from public.price_change_items i
  where i.change_id = v_change_id and p.id = i.product_id;

  update public.price_changes set product_count = v_count where id = v_change_id;

  return v_count;
end;
$_$;


--
-- Name: claim_orders_to_notify(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_orders_to_notify() RETURNS SETOF uuid
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  insert into public.order_notifications as n (order_id)
  select public.orders_to_notify()
  on conflict (order_id) do update set claimed_at = now()
    where n.sent_at is null and n.claimed_at < now() - interval '2 minutes'
  returning n.order_id;
$$;


--
-- Name: create_order(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_order(p_order jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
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
    if v_config.delivery_paused_until > now() then
      raise exception 'El delivery está suspendido por hoy. Podés reservar con retiro en el local.';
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
$_$;


--
-- Name: get_order_tracking(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_order_tracking(p_order_id uuid, p_token uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;


--
-- Name: is_open_at(jsonb, timestamp without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_open_at(p_schedule jsonb, p_at timestamp without time zone) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from jsonb_to_recordset(p_schedule -> (extract(isodow from p_at)::integer - 1))
      as today (open time, close time)
    where p_at::time >= today.open and (p_at::time < today.close or today.close <= today.open)
  ) or exists (
    -- Lo que sigue abierto desde ayer
    select 1
    from jsonb_to_recordset(p_schedule -> (extract(isodow from p_at - interval '1 day')::integer - 1))
      as yesterday (open time, close time)
    where yesterday.close <= yesterday.open and p_at::time < yesterday.close
  );
$$;


--
-- Name: is_valid_schedule(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_valid_schedule(p_schedule jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $_$
declare
  v_time constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  v_day jsonb;
  v_range jsonb;
begin
  if jsonb_typeof(p_schedule) is distinct from 'array' or jsonb_array_length(p_schedule) <> 7 then
    return false;
  end if;

  for v_day in select value from jsonb_array_elements(p_schedule) loop
    if jsonb_typeof(v_day) <> 'array' or jsonb_array_length(v_day) > 2 then
      return false;
    end if;

    for v_range in select value from jsonb_array_elements(v_day) loop
      if jsonb_typeof(v_range) <> 'object'
        or coalesce(v_range ->> 'open', '') !~ v_time
        or coalesce(v_range ->> 'close', '') !~ v_time
      then
        return false;
      end if;
    end loop;

    -- Con dos franjas, van en orden y solo la segunda puede pasar la medianoche
    if jsonb_array_length(v_day) = 2 and (
      (v_day -> 0 ->> 'open')::time >= (v_day -> 0 ->> 'close')::time
      or (v_day -> 1 ->> 'open')::time < (v_day -> 0 ->> 'close')::time
      or (v_day -> 1 ->> 'open')::time = (v_day -> 1 ->> 'close')::time
    ) then
      return false;
    end if;
  end loop;

  return true;
end;
$_$;


--
-- Name: is_within_hours(time without time zone, time without time zone, time without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_within_hours(p_open time without time zone, p_close time without time zone, p_at time without time zone) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case
    when p_close <= p_open then p_at >= p_open or p_at < p_close
    else p_at >= p_open and p_at < p_close
  end;
$$;


--
-- Name: next_order_number(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_order_number() RETURNS integer
    LANGUAGE sql SECURITY DEFINER
    AS $$
  select nextval('public.order_number_seq')::integer;
$$;


--
-- Name: normalize_brand(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.normalize_brand() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.brand := nullif(btrim(regexp_replace(new.brand, '\s+', ' ', 'g')), '');

  if new.brand is not null then
    -- Alcanza con encontrar uno: los de una misma marca ya están escritos igual
    new.brand := coalesce(
      (
        select p.brand from public.products p
        where p.brand is not null
          and p.deleted_at is null
          and public.brand_key(p.brand) = public.brand_key(new.brand)
          and p.id <> new.id
        limit 1
      ),
      new.brand
    );
  end if;

  return new;
end;
$$;


--
-- Name: notify_new_orders(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_new_orders() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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


--
-- Name: orders_to_notify(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.orders_to_notify() RETURNS SETOF uuid
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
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


--
-- Name: prevent_paid_order_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_paid_order_delete() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if exists (
    select 1 from public.payment_events where order_id = old.id and status = 'approved'
  ) then
    raise exception 'Esta reserva tiene un pago registrado y no se puede eliminar. Podés archivarla.';
  end if;
  return old;
end;
$$;


--
-- Name: product_key(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.product_key(p_name text, p_description text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select lower(translate(
    btrim(regexp_replace(p_name, '\s+', ' ', 'g')) || '|'
      || btrim(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g')),
    'áàäâÁÀÄÂéèëêÉÈËÊíìïîÍÌÏÎóòöôÓÒÖÔúùüûÚÙÜÛçÇÑ',
    'aaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuuuuccñ'
  ))
$$;


--
-- Name: protect_deleted_product(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_deleted_product() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.deleted_at is not null then
    if tg_op = 'UPDATE' then
      new.deleted_at := coalesce(old.deleted_at, now());
    else
      new.deleted_at := now();
    end if;
    new.is_active := false;
    new.is_featured := false;
  end if;
  return new;
end;
$$;


--
-- Name: protect_stock(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_stock() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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


--
-- Name: register_payment(uuid, text, text, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_payment(p_order_id uuid, p_payment_id text, p_status text, p_amount numeric, p_detail text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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


--
-- Name: reopen_paused_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reopen_paused_store() RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  update public.store_config as c
  set is_app_active = true, reopens_on = null
  from (select now() at time zone 'America/Argentina/Buenos_Aires' as at) as l
  where not c.is_app_active
    and (
      c.reopens_on < l.at::date
      or c.reopens_on = l.at::date and not exists (
        select 1
        from jsonb_to_recordset(
          c.business_schedule -> (extract(isodow from l.at - interval '1 day')::integer - 1)
        ) as yesterday (open time, close time)
        where yesterday.close <= yesterday.open and l.at::time < yesterday.close
      )
    );
$$;


--
-- Name: request_withdrawal(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.request_withdrawal(p_name text, p_phone text, p_order_reference text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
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
$_$;


--
-- Name: restore_order_stock(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.restore_order_stock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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


--
-- Name: sales_report(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_report(p_from date, p_to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare
  v_zone constant text := 'America/Argentina/Buenos_Aires';
  v_start timestamptz;
  v_end timestamptz;
  v_group text;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver los reportes'
      using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'El período no es válido';
  end if;
  if p_to - p_from > 731 then
    raise exception 'El período puede ser de hasta 2 años';
  end if;

  v_start := p_from::timestamp at time zone v_zone;
  v_end := (p_to + 1)::timestamp at time zone v_zone;
  -- Hasta dos meses, una barra por día; más largo, una por mes
  v_group := case when p_to - p_from < 62 then 'day' else 'month' end;

  return (
    with sales as (
      select o.id, o.modality,
        coalesce(o.delivery_cost, 0) as delivery,
        date_trunc(v_group, coalesce(o.completed_at, o.created_at) at time zone v_zone)::date as period
      from public.orders o
      where o.status = 'completed'
        and o.payment_status <> 'refunded'
        and coalesce(o.completed_at, o.created_at) >= v_start
        and coalesce(o.completed_at, o.created_at) < v_end
    ),
    items as (
      select i.product_id, i.product_name, i.quantity, i.subtotal, i.order_id
      from public.order_items i
      join sales s on s.id = i.order_id
    ),
    -- Lo vendido sale de los renglones: así el envío no entra
    amounts as (
      select s.id, s.modality, s.delivery, s.period, coalesce(sum(i.subtotal), 0) as amount
      from sales s
      left join items i on i.order_id = s.id
      group by s.id, s.modality, s.delivery, s.period
    ),
    periods as (
      select g::date as period
      from generate_series(
        date_trunc(v_group, p_from::timestamp),
        date_trunc(v_group, p_to::timestamp),
        ('1 ' || v_group)::interval
      ) g
    ),
    series as (
      select p.period, coalesce(sum(a.amount), 0) as sold, count(a.id) as orders
      from periods p
      left join amounts a on a.period = p.period
      group by p.period
    ),
    -- El nombre es el de la última venta. Un producto borrado se agrupa por nombre.
    by_product as (
      select
        (array_agg(i.product_id))[1] as product_id,
        (array_agg(i.product_name order by o.created_at desc))[1] as name,
        sum(i.quantity) as units,
        sum(i.subtotal) as amount
      from items i
      join public.orders o on o.id = i.order_id
      group by coalesce(i.product_id::text, 'borrado:' || i.product_name)
    ),
    top_units as (
      select * from by_product order by units desc, amount desc, name limit 10
    ),
    top_amount as (
      select * from by_product order by amount desc, units desc, name limit 10
    )
    select jsonb_build_object(
      'grouping', v_group,
      'summary', (
        select jsonb_build_object(
          'sold', coalesce(sum(amount), 0),
          'orders', count(*),
          'average', round(coalesce(avg(amount), 0)),
          'units', (select coalesce(sum(quantity), 0) from items),
          'delivery_fees', coalesce(sum(delivery), 0)
        )
        from amounts
      ),
      'modality', (
        select jsonb_object_agg(m.modality, jsonb_build_object(
          'orders', (select count(*) from amounts a where a.modality = m.modality),
          'sold', (select coalesce(sum(a.amount), 0) from amounts a where a.modality = m.modality)
        ))
        from (values ('pickup'), ('delivery')) as m (modality)
      ),
      'series', (
        select jsonb_agg(to_jsonb(s) order by s.period) from series s
      ),
      'top_units', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.units desc, t.amount desc, t.name), '[]'::jsonb)
        from top_units t
      ),
      'top_amount', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.amount desc, t.units desc, t.name), '[]'::jsonb)
        from top_amount t
      )
    )
  );
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    price numeric(10,2),
    category_id uuid NOT NULL,
    image_url text,
    is_active boolean DEFAULT true NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_out_of_stock boolean DEFAULT false NOT NULL,
    out_of_stock_since timestamp with time zone,
    stock integer,
    brand text,
    deleted_at timestamp with time zone,
    CONSTRAINT products_brand_check CHECK (((char_length(brand) >= 1) AND (char_length(brand) <= 40))),
    CONSTRAINT products_stock_check CHECK (((stock >= 0) AND (stock <= 99999)))
);


--
-- Name: COLUMN products.stock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.stock IS 'Unidades para vender. Null = no se controla. En 0 la tienda lo muestra agotado, sin tocar is_out_of_stock.';


--
-- Name: COLUMN products.brand; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.brand IS 'Marca, opcional. La escribe siempre igual el trigger products_normalize_brand. La lee cualquiera.';


--
-- Name: COLUMN products.deleted_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.deleted_at IS 'Cuándo se eliminó; vacío = no está eliminado. La fecha la pone la base.';


--
-- Name: save_product(uuid, boolean, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_product(p_id uuid, p_is_new boolean, p_product jsonb, p_stock jsonb DEFAULT NULL::jsonb) RETURNS public.products
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_product public.products%rowtype;
  v_new public.products%rowtype;
  v_exists boolean;
  v_before integer := (p_stock ->> 'before')::integer;
  v_after integer := (p_stock ->> 'after')::integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar los productos'
      using errcode = 'insufficient_privilege';
  end if;
  if p_id is null or jsonb_typeof(p_product) is distinct from 'object'
    or p_product - array[
      'name', 'description', 'price', 'category_id', 'brand', 'image_url', 'is_active', 'is_featured',
      'is_out_of_stock'
    ] <> '{}'
  then
    raise exception 'Los datos del producto no son válidos';
  end if;

  -- Un doble envío espera acá
  perform pg_advisory_xact_lock(2305, hashtext(p_id::text));

  select * into v_product from public.products where id = p_id for update;
  v_exists := found;
  if not v_exists then
    if p_is_new is not true then
      raise exception 'El producto ya no existe. Actualizá la página.';
    end if;
    v_product.id := p_id;
    v_product.is_active := false;
    v_product.is_featured := false;
    v_product.is_out_of_stock := false;
  elsif v_product.deleted_at is not null then
    raise exception 'El producto está en Eliminados: recuperalo para cambiarlo.';
  end if;

  v_new := jsonb_populate_record(v_product, p_product);
  v_new.name := btrim(v_new.name);
  v_new.description := nullif(btrim(v_new.description), '');
  v_new.image_url := nullif(btrim(v_new.image_url), '');

  if coalesce(v_new.name, '') = '' then
    raise exception 'Falta el nombre';
  end if;
  if v_new.category_id is null
    or not exists (select 1 from public.categories where id = v_new.category_id)
  then
    raise exception 'Elegí una categoría';
  end if;
  if char_length(btrim(v_new.brand)) > 40 then
    raise exception 'La marca puede tener hasta 40 caracteres';
  end if;
  if p_product ? 'price' and v_new.price <= 0 then
    raise exception 'El precio tiene que ser mayor que 0';
  end if;
  if v_new.is_active and v_new.price is null then
    raise exception 'Sin precio no se puede publicar. Ponele uno o guardalo pausado.';
  end if;

  -- Si ya está en ese número, es un reintento
  if p_stock is not null and v_product.stock is distinct from v_after then
    if v_after not between 0 and 99999 then
      raise exception 'El stock tiene que ser un número de 0 a 99.999';
    end if;
    if v_product.stock is distinct from v_before then
      raise exception 'El stock cambió mientras editabas: %. No se guardó nada: revisalo y guardá de nuevo.',
        case when v_product.stock is null then 'ya no se lleva la cuenta'
          else 'ahora es de ' || v_product.stock end;
    end if;
    v_new.stock := v_after;
  end if;

  -- Entra pausado y se completa abajo: out_of_stock_since se pone al actualizar
  if not v_exists then
    insert into public.products (id, name, category_id, is_active)
    values (p_id, v_new.name, v_new.category_id, false);
  end if;

  update public.products set
    name = v_new.name,
    description = v_new.description,
    price = v_new.price,
    category_id = v_new.category_id,
    brand = v_new.brand,
    image_url = v_new.image_url,
    is_active = v_new.is_active,
    is_featured = v_new.is_featured,
    is_out_of_stock = v_new.is_out_of_stock,
    stock = v_new.stock
  where id = p_id
  returning * into v_new;

  if v_new.stock is distinct from v_product.stock then
    insert into public.stock_movements (product_id, delta, stock, reason)
    values (
      p_id, coalesce(v_new.stock, 0) - coalesce(v_product.stock, 0), v_new.stock,
      case when v_new.stock is null then 'adjustment' else 'count' end
    );
  end if;

  return v_new;
end;
$$;


--
-- Name: save_stock_load(uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_stock_load(p_id uuid, p_reason text, p_items jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_items jsonb;
  v_count integer;
  v_name text;
  v_stock integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar el stock' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null or p_reason is null or p_reason not in ('restock', 'counter_sale', 'count')
    or jsonb_typeof(p_items) is distinct from 'array'
  then
    raise exception 'La carga no es válida';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count = 0 then
    raise exception 'Escribí al menos una cantidad';
  end if;
  if v_count > 1000 then
    raise exception 'Son demasiados para una sola vez: hasta 1.000 productos. Guardá una parte y después el resto.';
  end if;

  -- Un doble envío espera acá, y después encuentra la carga ya hecha
  perform pg_advisory_xact_lock(2304, hashtext(p_id::text));
  if exists (select 1 from public.stock_loads where id = p_id) then
    return v_count;
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_items) as i (id uuid, quantity numeric)
    where i.quantity is null or i.quantity <> trunc(i.quantity)
      or i.quantity not between (case when p_reason = 'count' then 0 else 1 end) and 99999
  ) then
    raise exception 'Alguna cantidad no es válida. No se guardó nada.';
  end if;

  -- Se toman en el mismo orden que create_order, para que no se traben entre sí
  perform 1 from public.products
  where id in (select i.id from jsonb_to_recordset(p_items) as i (id uuid))
  order by id
  for update;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i (id uuid)
    left join public.products p on p.id = i.id and p.deleted_at is null
    group by i.id
    having count(*) > 1 or count(p.id) = 0
  ) then
    raise exception 'Algún producto ya no existe o está repetido. No se guardó nada: actualizá la página.';
  end if;

  if p_reason <> 'count' then
    select p.name into v_name
    from jsonb_to_recordset(p_items) as i (id uuid)
    join public.products p on p.id = i.id
    where p.stock is null
    order by p.name
    limit 1;
    if found then
      raise exception '"%" todavía no lleva la cuenta: primero contalo. No se guardó nada.', v_name;
    end if;
  end if;

  select jsonb_agg(jsonb_build_object(
    'id', c.id, 'before', c.stock, 'after', c.after,
    'unmarked', c.is_out_of_stock and p_reason <> 'counter_sale' and c.after > 0
  ))
  into v_items
  from (
    select p.id, p.stock, p.is_out_of_stock, case p_reason
      when 'restock' then p.stock + i.quantity::integer
      when 'counter_sale' then p.stock - i.quantity::integer
      else greatest(i.quantity::integer + coalesce(p.stock - i.seen, 0), 0)
    end as after
    from jsonb_to_recordset(p_items) as i (id uuid, quantity numeric, seen integer)
    join public.products p on p.id = i.id
  ) c;

  select p.name, p.stock into v_name, v_stock
  from jsonb_to_recordset(v_items) as c (id uuid, after integer)
  join public.products p on p.id = c.id
  where c.after < 0
  order by p.name
  limit 1;
  if found then
    raise exception 'De "%" hay %: no se guardó nada.', v_name, v_stock;
  end if;

  select p.name into v_name
  from jsonb_to_recordset(v_items) as c (id uuid, after integer)
  join public.products p on p.id = c.id
  where c.after > 99999
  order by p.name
  limit 1;
  if found then
    raise exception 'De "%" quedarían más de 99.999 unidades. No se guardó nada.', v_name;
  end if;

  insert into public.stock_loads (id, reason, items) values (p_id, p_reason, v_items);

  -- Si llegó o se contó algo, hay: se quita la marca de agotado. Una venta en mostrador no la toca.
  update public.products p set
    stock = c.after,
    is_out_of_stock = p.is_out_of_stock and not c.unmarked
  from jsonb_to_recordset(v_items) as c (id uuid, after integer, unmarked boolean)
  where p.id = c.id and (p.stock is distinct from c.after or c.unmarked);

  insert into public.stock_movements (product_id, delta, stock, reason)
  select c.id, c.after - coalesce(c.before, 0), c.after, p_reason
  from jsonb_to_recordset(v_items) as c (id uuid, before integer, after integer)
  where c.before is distinct from c.after;

  return v_count;
end;
$$;


--
-- Name: set_delivery_paused(boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_delivery_paused(p_paused boolean) RETURNS timestamp with time zone
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_config public.store_config%rowtype;
  v_local timestamp := now() at time zone 'America/Argentina/Buenos_Aires';
  v_today date := v_local::date;
  v_until timestamp;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cortar el delivery' using errcode = 'insufficient_privilege';
  end if;

  select * into v_config from public.store_config for update;
  if not found then
    raise exception 'Falta la configuración del local' using errcode = 'no_data_found';
  end if;

  if p_paused then
    if not v_config.delivery_enabled then
      raise exception 'El delivery está apagado en Configuración';
    end if;

    -- El turno de ayer que sigue abierto
    select v_today + r.close into v_until
    from jsonb_to_recordset(
      v_config.delivery_schedule -> (extract(isodow from v_today - 1)::integer - 1)
    ) as r (open time, close time)
    where r.close <= r.open and v_local::time < r.close;

    -- Si no, lo que queda de hoy, con el turno que pasa la medianoche si lo hay
    if v_until is null then
      select v_today + 1 + coalesce(max(r.close) filter (where r.close <= r.open), '00:00')
      into v_until
      from jsonb_to_recordset(
        v_config.delivery_schedule -> (extract(isodow from v_today)::integer - 1)
      ) as r (open time, close time);
    end if;
  end if;

  update public.store_config
  set delivery_paused_until = v_until at time zone 'America/Argentina/Buenos_Aires'
  where id = v_config.id;

  return v_until at time zone 'America/Argentina/Buenos_Aires';
end;
$$;


--
-- Name: set_products_brand(uuid[], text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_products_brand(p_product_ids uuid[], p_brand text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_brand text := btrim(regexp_replace(p_brand, '\s+', ' ', 'g'));
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar las marcas'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(cardinality(p_product_ids), 0) = 0 then
    raise exception 'Elegí al menos un producto';
  end if;
  if v_brand = '' then
    raise exception 'Escribí la marca';
  end if;
  if char_length(v_brand) > 40 then
    raise exception 'La marca puede tener hasta 40 caracteres';
  end if;

  -- Primero se quita: así, si van todos los de una marca, se puede corregir cómo está escrita. Si no,
  -- el trigger encontraría la forma vieja en los que faltan cambiar y la volvería a poner.
  update public.products set brand = null
  where id = any (p_product_ids) and brand is not null;

  if v_brand is null then
    return null;
  end if;

  update public.products set brand = v_brand where id = any (p_product_ids);
  if not found then
    raise exception 'Esos productos ya no existen';
  end if;

  return (select brand from public.products where id = any (p_product_ids) limit 1);
end;
$$;


--
-- Name: set_products_out_of_stock_since(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_products_out_of_stock_since() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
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


--
-- Name: set_stock(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_stock(p_product_id uuid, p_stock integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


--
-- Name: sort_categories(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sort_categories(p_ids uuid[]) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ordenar las categorías'
      using errcode = 'insufficient_privilege';
  end if;
  if (select array_agg(id order by id) from public.categories)
    is distinct from (select array_agg(i.id order by i.id) from unnest(p_ids) as i (id))
  then
    raise exception 'Las categorías cambiaron desde otro lugar. No se cambió el orden: actualizá la página.';
  end if;

  update public.categories c set sort_order = i.position
  from unnest(p_ids) with ordinality as i (id, position)
  where c.id = i.id and c.sort_order <> i.position;
end;
$$;


--
-- Name: undo_order_status(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_order_status(p_order_id uuid, p_expected text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_order public.orders%rowtype;
  v_phone text;
  v_previous text;
  v_item record;
  v_stock integer;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede deshacer un cambio'
      using errcode = 'insufficient_privilege';
  end if;

  -- El mismo lock que anonymize_customer, y antes que la fila: una reserva no puede volver a estar en
  -- curso mientras se borran los datos de su cliente.
  select customer_phone into v_phone from public.orders where id = p_order_id;
  perform pg_advisory_xact_lock(2302, hashtext(v_phone));

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'La reserva ya no existe. Actualizá la página.';
  end if;
  if v_order.status is distinct from p_expected then
    raise exception 'La reserva cambió desde otro lugar. Actualizá la página.';
  end if;
  if v_order.status in ('pending_payment', 'pending') then
    raise exception 'Esta reserva no tiene un paso anterior';
  end if;
  if v_order.anonymized_at is not null then
    raise exception 'Los datos de este cliente se eliminaron: la reserva no se puede cambiar.';
  end if;
  if v_order.payment_status = 'refunded' then
    raise exception 'El pago de esta reserva se devolvió: no se puede volver atrás.';
  end if;
  if exists (select 1 from public.payments_to_review where order_id = p_order_id) then
    raise exception 'Esta reserva tiene un pago para revisar: no se puede volver atrás.';
  end if;
  -- Se canceló sin pagarse, o el dueño ya resolvió qué hacer con la plata
  if v_order.status = 'cancelled' and v_order.payment_method = 'mercadopago' then
    raise exception 'Una reserva con pago online que se canceló no se puede recuperar. Hay que hacerla de nuevo.';
  end if;

  -- Una cancelada vuelve al último paso que llegó a tener
  v_previous := case
    when v_order.status = 'completed' then 'in_progress'
    when v_order.status = 'in_progress' then 'confirmed'
    when v_order.status = 'confirmed' then 'pending'
    when v_order.in_progress_at is not null then 'in_progress'
    when v_order.confirmed_at is not null then 'confirmed'
    else 'pending'
  end;

  -- Al deshacer una cancelación se descuenta lo que esa cancelación devolvió, todo o nada. Queda
  -- anotado en la reserva: si se cancela otra vez, vuelve. Mismo orden que create_order, para que no
  -- se traben entre sí.
  if v_order.status = 'cancelled' then
    for v_item in
      select product_id, sum(delta)::integer as quantity
      from public.stock_movements
      where order_id = p_order_id and reason in ('cancellation', 'reopening')
      group by product_id
      having sum(delta) > 0
      order by product_id
    loop
      select stock, name into v_stock, v_name from public.products
      where id = v_item.product_id and stock is not null
      for update;
      continue when not found;

      if v_stock < v_item.quantity then
        raise exception 'No alcanza el stock de "%": la reserva lleva % y quedan %.',
          v_name, v_item.quantity, v_stock;
      end if;

      update public.products set stock = v_stock - v_item.quantity where id = v_item.product_id;
      insert into public.stock_movements (product_id, delta, stock, reason, order_id)
      values (
        v_item.product_id, -v_item.quantity, v_stock - v_item.quantity, 'reopening', p_order_id
      );
    end loop;
  end if;

  -- También la desarchiva: archivada y en curso no se vería en ninguna lista de lo que hay que atender.
  perform set_config('app.undo_order', p_order_id::text, true);
  update public.orders set status = v_previous, is_archived = false where id = p_order_id;
  perform set_config('app.undo_order', '', true);

  return v_previous;
end;
$$;


--
-- Name: undo_price_change(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_price_change(p_change_id uuid, p_expected integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_undone_at timestamptz;
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar los precios'
      using errcode = 'insufficient_privilege';
  end if;

  select undone_at into v_undone_at from public.price_changes where id = p_change_id for update;
  if not found then
    raise exception 'Ese cambio de precios ya no existe';
  end if;
  if v_undone_at is not null then
    raise exception 'Ese cambio de precios ya se deshizo';
  end if;

  perform 1 from public.products
  where id in (select product_id from public.price_change_items where change_id = p_change_id)
  order by id
  for no key update;

  update public.products p set price = i.old_price
  from public.price_change_items i
  where i.change_id = p_change_id and p.id = i.product_id and p.price = i.new_price;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'Esos precios se cambiaron después: no hay nada para deshacer';
  end if;
  if v_count is distinct from p_expected then
    raise exception 'Algún precio cambió desde que abriste la pantalla. No se deshizo nada: revisalo y probá de nuevo.';
  end if;

  update public.price_changes set undone_at = now(), restored_count = v_count
  where id = p_change_id;

  return v_count;
end;
$$;


--
-- Name: undo_stock_load(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_stock_load(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_load public.stock_loads%rowtype;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar el stock' using errcode = 'insufficient_privilege';
  end if;

  select * into v_load from public.stock_loads where id = p_id for update;
  if not found then
    raise exception 'Esa carga no se guardó: no hay nada para deshacer.';
  end if;
  -- Un doble toque no la deshace dos veces
  if v_load.undone_at is not null then
    return;
  end if;

  perform 1 from public.products
  where id in (select c.id from jsonb_to_recordset(v_load.items) as c (id uuid))
  order by id
  for update;

  -- Un producto que antes no llevaba la cuenta vuelve a no llevarla. Uno borrado definitivamente no
  -- impide deshacer el resto.
  select p.name into v_name
  from jsonb_to_recordset(v_load.items) as c (id uuid, before integer, after integer)
  join public.products p on p.id = c.id
  where c.before is not null
    and (p.stock is null or p.stock + c.before - c.after not between 0 and 99999)
  order by p.name
  limit 1;
  if found then
    raise exception 'El stock de "%" cambió después de esa carga: no se puede deshacer. Corregilo con "Conté el local".', v_name;
  end if;

  insert into public.stock_movements (product_id, delta, stock, reason)
  select p.id, coalesce(p.stock + c.before - c.after, 0) - coalesce(p.stock, 0),
    p.stock + c.before - c.after, 'undo'
  from jsonb_to_recordset(v_load.items) as c (id uuid, before integer, after integer)
  join public.products p on p.id = c.id
  where c.before is distinct from c.after and p.stock is not null;

  update public.products p set
    stock = p.stock + c.before - c.after,
    is_out_of_stock = p.is_out_of_stock or c.unmarked
  from jsonb_to_recordset(v_load.items) as c (id uuid, before integer, after integer, unmarked boolean)
  where p.id = c.id and (c.before is distinct from c.after or c.unmarked);

  -- "Sin ventas" (unsold_products) toma las ventas en mostrador: una deshecha no es una venta. Los
  -- movimientos de una carga tienen su misma fecha, la de la transacción.
  if v_load.reason = 'counter_sale' then
    update public.stock_movements set reason = 'adjustment'
    where reason = 'counter_sale' and created_at = v_load.created_at
      and product_id in (select c.id from jsonb_to_recordset(v_load.items) as c (id uuid));
  end if;

  update public.stock_loads set undone_at = now() where id = p_id;
end;
$$;


--
-- Name: unsold_products(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.unsold_products(p_days integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare
  v_cutoff timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver los reportes'
      using errcode = 'insufficient_privilege';
  end if;
  if p_days is null or p_days not between 1 and 365 then
    raise exception 'El plazo tiene que ser de 1 a 365 días';
  end if;

  v_cutoff := now() - make_interval(days => p_days);

  return (
    with sold as (
      select v.product_id, max(v.sold_at) as last_sale
      from (
        select i.product_id, coalesce(o.completed_at, o.created_at) as sold_at
        from public.order_items i
        join public.orders o on o.id = i.order_id
        where o.status = 'completed' and o.payment_status <> 'refunded' and i.product_id is not null
        union all
        select m.product_id, m.created_at
        from public.stock_movements m
        where m.reason = 'counter_sale'
      ) v
      group by v.product_id
    ),
    idle as (
      select p.id, p.name, p.brand, p.stock, p.created_at, s.last_sale
      from public.products p
      left join sold s on s.product_id = p.id
      where p.is_active
        and p.deleted_at is null
        and not p.is_out_of_stock
        and (p.stock is null or p.stock > 0)
        and p.created_at < v_cutoff
        and (s.last_sale is null or s.last_sale < v_cutoff)
        and not exists (
          select 1
          from public.order_items i
          join public.orders o on o.id = i.order_id
          where i.product_id = p.id
            and o.status in ('pending_payment', 'pending', 'confirmed', 'in_progress')
            and not o.is_archived
        )
    ),
    first_idle as (
      select * from idle order by coalesce(last_sale, created_at), name, id limit 100
    )
    select jsonb_build_object(
      'total', (select count(*) from idle),
      'products', (
        select coalesce(
          jsonb_agg(to_jsonb(f) order by coalesce(f.last_sale, f.created_at), f.name, f.id),
          '[]'::jsonb)
        from first_idle f
      )
    )
  );
end;
$$;


--
-- Name: validate_order_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_order_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  -- Las fechas de los pasos no se escriben desde afuera: se ignora lo que mande quien actualiza.
  new.confirmed_at := old.confirmed_at;
  new.in_progress_at := old.in_progress_at;
  new.completed_at := old.completed_at;
  new.cancelled_at := old.cancelled_at;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- Deshacer: solo adentro de undo_order_status, que es security definer y anota qué reserva vuelve.
  -- El paso deshecho pierde su fecha; las anteriores quedan.
  if current_user not in ('anon', 'authenticated', 'service_role')
    and current_setting('app.undo_order', true) = old.id::text
  then
    case old.status
      when 'confirmed' then new.confirmed_at := null;
      when 'in_progress' then new.in_progress_at := null;
      when 'completed' then new.completed_at := null;
      when 'cancelled' then new.cancelled_at := null;
    end case;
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


--
-- Name: admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admins (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE admins; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.admins IS 'Usuarios de auth.users que son administradores. Cerrada para la API: se consulta con is_admin().';


--
-- Name: banners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.banners (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    text text NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    age_restriction text,
    CONSTRAINT categories_age_restriction_check CHECK ((age_restriction = ANY (ARRAY['none'::text, 'adults'::text, 'alcohol'::text])))
);


--
-- Name: COLUMN categories.age_restriction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.categories.age_restriction IS 'none, adults (solo mayores de 18, como cigarrillos) o alcohol (además, con horario de venta). Null = sin definir: se pide la mayoría de edad igual.';


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    phone text NOT NULL,
    name text NOT NULL,
    last_address text,
    address_history text[] DEFAULT '{}'::text[] NOT NULL,
    total_orders integer DEFAULT 1 NOT NULL,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_modality text,
    marketing_consent boolean DEFAULT false NOT NULL,
    marketing_consent_at timestamp with time zone
);


--
-- Name: media_content; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_content (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider text NOT NULL,
    url text NOT NULL,
    "order" integer NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    thumbnail_url text,
    thumbnail_source text DEFAULT 'auto'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_content_provider_check CHECK ((provider = ANY (ARRAY['tiktok'::text, 'instagram'::text]))),
    CONSTRAINT media_content_thumbnail_source_check CHECK ((thumbnail_source = ANY (ARRAY['auto'::text, 'manual'::text])))
);


--
-- Name: notification_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_config (
    singleton boolean DEFAULT true NOT NULL,
    function_url text,
    vapid_keys jsonb,
    email text,
    CONSTRAINT notification_config_email_check CHECK (((char_length(email) <= 254) AND (email ~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'::text))),
    CONSTRAINT notification_config_singleton_check CHECK (singleton)
);


--
-- Name: COLUMN notification_config.vapid_keys; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.notification_config.vapid_keys IS 'Claves con las que se firman las notificaciones. Las crea notify-new-order y solo las lee service_role. Si se borran, hay que activar de nuevo cada dispositivo.';


--
-- Name: notification_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_sent_at timestamp with time zone,
    CONSTRAINT notification_devices_auth_check CHECK ((char_length(auth) <= 100)),
    CONSTRAINT notification_devices_endpoint_check CHECK (((endpoint ~ '^https://'::text) AND (char_length(endpoint) <= 2000))),
    CONSTRAINT notification_devices_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 60))),
    CONSTRAINT notification_devices_p256dh_check CHECK ((char_length(p256dh) <= 200))
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    product_id uuid,
    product_name text NOT NULL,
    quantity integer NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    subtotal numeric(10,2) NOT NULL,
    CONSTRAINT order_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: order_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_notifications (
    order_id uuid NOT NULL,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone
);


--
-- Name: TABLE order_notifications; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.order_notifications IS 'Reservas avisadas al dueño. sent_at NULL = falta o falló. Solo la usa service_role.';


--
-- Name: order_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number integer NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    modality text NOT NULL,
    customer_name text NOT NULL,
    customer_address text,
    notes text,
    total numeric(10,2) DEFAULT 0 NOT NULL,
    delivery_cost numeric(10,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone,
    completed_at timestamp with time zone,
    customer_phone text,
    is_archived boolean DEFAULT false NOT NULL,
    in_progress_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    attempt_key uuid,
    public_token uuid DEFAULT gen_random_uuid() NOT NULL,
    anonymized_at timestamp with time zone,
    payment_method text DEFAULT 'on_site'::text NOT NULL,
    payment_status text DEFAULT 'not_applicable'::text NOT NULL,
    payment_expires_at timestamp with time zone,
    paid_at timestamp with time zone,
    paid_amount numeric(10,2),
    mp_preference_id text,
    mp_payment_id text,
    CONSTRAINT orders_modality_check CHECK ((modality = ANY (ARRAY['pickup'::text, 'delivery'::text]))),
    CONSTRAINT orders_payment_check CHECK ((((payment_method = 'on_site'::text) = (payment_status = 'not_applicable'::text)) AND ((payment_method = 'on_site'::text) OR (payment_expires_at IS NOT NULL)) AND ((status <> 'pending_payment'::text) OR (payment_method = 'mercadopago'::text)))),
    CONSTRAINT orders_payment_method_check CHECK ((payment_method = ANY (ARRAY['on_site'::text, 'mercadopago'::text]))),
    CONSTRAINT orders_payment_status_check CHECK ((payment_status = ANY (ARRAY['not_applicable'::text, 'pending'::text, 'rejected'::text, 'approved'::text, 'in_review'::text, 'refunded'::text]))),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['pending_payment'::text, 'pending'::text, 'confirmed'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text])))
);


--
-- Name: COLUMN orders.public_token; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.public_token IS 'Código del enlace de seguimiento. Quien lo tiene ve la reserva con get_order_tracking().';


--
-- Name: COLUMN orders.anonymized_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.anonymized_at IS 'Cuándo se borraron nombre, teléfono, domicilio y notas (anonymize_customer). NULL = datos intactos.';


--
-- Name: COLUMN orders.payment_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.payment_status IS 'in_review = se acreditó con la reserva ya cancelada. refunded incluye los contracargos.';


--
-- Name: COLUMN orders.mp_payment_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.orders.mp_payment_id IS 'El pago acreditado de la reserva. Los rechazados y los repetidos quedan solo en payment_events.';


--
-- Name: payment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_events (
    payment_id text NOT NULL,
    status text NOT NULL,
    order_id uuid NOT NULL,
    amount numeric(10,2),
    detail text,
    outcome text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    CONSTRAINT payment_events_outcome_check CHECK ((outcome = ANY (ARRAY['approved'::text, 'late'::text, 'extra'::text, 'amount_mismatch'::text, 'rejected'::text, 'refunded'::text]))),
    CONSTRAINT payment_events_status_check CHECK ((status = ANY (ARRAY['approved'::text, 'rejected'::text, 'refunded'::text])))
);


--
-- Name: TABLE payment_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.payment_events IS 'Pagos informados por Mercado Pago. outcome: late = llegó con la reserva cancelada; extra = la reserva ya tenía un pago; amount_mismatch = no coincide con el total.';


--
-- Name: COLUMN payment_events.resolved_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_events.resolved_at IS 'Cuándo se devolvió la plata, o el dueño lo marcó como resuelto.';


--
-- Name: payments_to_review; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.payments_to_review WITH (security_invoker='true') AS
 SELECT e.payment_id,
    e.order_id,
        CASE
            WHEN (e.outcome = 'approved'::text) THEN 'cancelled'::text
            ELSE e.outcome
        END AS reason,
    e.amount,
    e.created_at
   FROM (public.payment_events e
     JOIN public.orders o ON ((o.id = e.order_id)))
  WHERE ((e.status = 'approved'::text) AND (e.resolved_at IS NULL) AND ((e.outcome <> 'approved'::text) OR (o.status = 'cancelled'::text)));


--
-- Name: price_change_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_change_items (
    change_id uuid NOT NULL,
    product_id uuid NOT NULL,
    old_price numeric(10,2) NOT NULL,
    new_price numeric(10,2) NOT NULL
);


--
-- Name: price_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_changes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    scope text NOT NULL,
    percentage numeric(5,2),
    rounding integer,
    product_count integer DEFAULT 0 NOT NULL,
    undone_at timestamp with time zone,
    restored_count integer,
    CONSTRAINT price_changes_scope_check CHECK (((char_length(scope) >= 1) AND (char_length(scope) <= 200))),
    CONSTRAINT price_changes_sheet_check CHECK (((percentage IS NULL) = (rounding IS NULL)))
);


--
-- Name: COLUMN price_changes.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.price_changes.scope IS 'A qué se aplicó, para mostrarlo: "Coca-Cola", "Cervezas" o "8 productos elegidos".';


--
-- Name: COLUMN price_changes.percentage; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.price_changes.percentage IS 'Null, igual que rounding = se cambió con la planilla de Excel.';


--
-- Name: COLUMN price_changes.product_count; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.price_changes.product_count IS 'Cuántos precios cambió. Si después se elimina un producto, su renglón se borra y este número no.';


--
-- Name: stock_loads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_loads (
    id uuid NOT NULL,
    reason text NOT NULL,
    items jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    undone_at timestamp with time zone,
    CONSTRAINT stock_loads_reason_check CHECK ((reason = ANY (ARRAY['restock'::text, 'counter_sale'::text, 'count'::text])))
);


--
-- Name: TABLE stock_loads; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.stock_loads IS 'Cargas de stock de varios productos. El id lo elige la pantalla: repetido, no se carga de nuevo.';


--
-- Name: COLUMN stock_loads.items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_loads.items IS 'Por producto: before y after (stock antes y después) y unmarked (si se le quitó la marca de agotado).';


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    delta integer NOT NULL,
    stock integer,
    reason text NOT NULL,
    order_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_movements_reason_check CHECK ((reason = ANY (ARRAY['order'::text, 'cancellation'::text, 'reopening'::text, 'adjustment'::text, 'counter_sale'::text, 'restock'::text, 'count'::text, 'undo'::text])))
);


--
-- Name: COLUMN stock_movements.stock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_movements.stock IS 'Cómo quedó el stock. Null = se dejó de controlar.';


--
-- Name: store_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_config (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_name text NOT NULL,
    address text NOT NULL,
    whatsapp_number text NOT NULL,
    delivery_enabled boolean DEFAULT false NOT NULL,
    delivery_cost numeric(10,2) DEFAULT 0 NOT NULL,
    delivery_minimum_order numeric(10,2) DEFAULT 0 NOT NULL,
    delivery_coverage_zones text[] DEFAULT '{}'::text[] NOT NULL,
    show_prices boolean DEFAULT true NOT NULL,
    is_app_active boolean DEFAULT true NOT NULL,
    instagram_url text,
    logo_url text,
    neighborhood text,
    municipality text,
    tiktok_username text,
    mercadopago_enabled boolean DEFAULT false NOT NULL,
    mercadopago_delivery_enabled boolean DEFAULT false NOT NULL,
    legal_name text,
    tax_id text,
    legal_address text,
    contact_email text,
    alcohol_pickup_open time without time zone,
    alcohol_pickup_close time without time zone,
    alcohol_delivery_open time without time zone,
    alcohol_delivery_close time without time zone,
    business_schedule jsonb DEFAULT '[[{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}], [{"open": "10:00", "close": "23:00"}]]'::jsonb NOT NULL,
    delivery_schedule jsonb DEFAULT '[[{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}], [{"open": "18:00", "close": "23:00"}]]'::jsonb NOT NULL,
    reopens_on date,
    low_stock_threshold integer DEFAULT 3 NOT NULL,
    delivery_paused_until timestamp with time zone,
    CONSTRAINT store_config_alcohol_delivery_check CHECK (((num_nulls(alcohol_delivery_open, alcohol_delivery_close) = ANY (ARRAY[0, 2])) AND (alcohol_delivery_open <> alcohol_delivery_close))),
    CONSTRAINT store_config_alcohol_pickup_check CHECK (((num_nulls(alcohol_pickup_open, alcohol_pickup_close) = ANY (ARRAY[0, 2])) AND (alcohol_pickup_open <> alcohol_pickup_close))),
    CONSTRAINT store_config_business_schedule_check CHECK (public.is_valid_schedule(business_schedule)),
    CONSTRAINT store_config_contact_email_check CHECK ((char_length(contact_email) <= 254)),
    CONSTRAINT store_config_delivery_schedule_check CHECK (public.is_valid_schedule(delivery_schedule)),
    CONSTRAINT store_config_legal_address_check CHECK ((char_length(legal_address) <= 200)),
    CONSTRAINT store_config_legal_name_check CHECK ((char_length(legal_name) <= 160)),
    CONSTRAINT store_config_low_stock_threshold_check CHECK (((low_stock_threshold >= 1) AND (low_stock_threshold <= 99))),
    CONSTRAINT store_config_reopens_on_check CHECK (((reopens_on IS NULL) OR (NOT is_app_active))),
    CONSTRAINT store_config_tax_id_check CHECK ((tax_id ~ '^[0-9]{11}$'::text))
);


--
-- Name: COLUMN store_config.mercadopago_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.mercadopago_enabled IS 'Pago online. Se prende por SQL al instalar, con las credenciales cargadas y los textos legales revisados.';


--
-- Name: COLUMN store_config.mercadopago_delivery_enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.mercadopago_delivery_enabled IS 'Pago online también en delivery. No hace nada si mercadopago_enabled está apagado.';


--
-- Name: COLUMN store_config.legal_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.legal_name IS 'Nombre o razón social del titular. Es público.';


--
-- Name: COLUMN store_config.tax_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.tax_id IS 'CUIT del titular, solo dígitos. Es público.';


--
-- Name: COLUMN store_config.alcohol_pickup_open; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.alcohol_pickup_open IS 'Horario para reservar alcohol con retiro. Vacío = sin límite. Puede pasar la medianoche.';


--
-- Name: COLUMN store_config.alcohol_delivery_open; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.alcohol_delivery_open IS 'Horario para reservar alcohol con delivery. Vacío = sin límite. Puede pasar la medianoche.';


--
-- Name: COLUMN store_config.business_schedule; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.business_schedule IS 'Horario del local: 7 días desde el lunes, con 0 a 2 franjas {open, close}. Puede pasar la medianoche.';


--
-- Name: COLUMN store_config.delivery_schedule; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.delivery_schedule IS 'Horario del delivery, con el mismo formato. Para reservar, el local también tiene que estar abierto.';


--
-- Name: COLUMN store_config.reopens_on; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.reopens_on IS 'Día en que la tienda desactivada vuelve sola (reopen_paused_store). Null = se activa a mano.';


--
-- Name: COLUMN store_config.low_stock_threshold; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.low_stock_threshold IS 'Con este stock o menos, la tienda muestra "Últimas N unidades" y el admin avisa stock bajo.';


--
-- Name: COLUMN store_config.delivery_paused_until; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.store_config.delivery_paused_until IS 'El delivery está cortado hasta este momento (set_delivery_paused). Null o pasado = no está cortado.';


--
-- Name: withdrawal_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.withdrawal_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    order_id uuid,
    order_reference text,
    customer_name text NOT NULL,
    customer_phone text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    anonymized_at timestamp with time zone,
    CONSTRAINT withdrawal_requests_order_reference_check CHECK ((char_length(order_reference) <= 40))
);


--
-- Name: TABLE withdrawal_requests; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.withdrawal_requests IS 'Botón de arrepentimiento. Las crea request_withdrawal; el administrador las marca como resueltas.';


--
-- Name: COLUMN withdrawal_requests.order_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.withdrawal_requests.order_id IS 'Solo si el número que escribió es de una reserva hecha con ese mismo teléfono.';


--
-- Name: admins admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_pkey PRIMARY KEY (user_id);


--
-- Name: banners banners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banners
    ADD CONSTRAINT banners_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: customers customers_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_phone_key UNIQUE (phone);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: media_content media_content_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_content
    ADD CONSTRAINT media_content_pkey PRIMARY KEY (id);


--
-- Name: notification_config notification_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_config
    ADD CONSTRAINT notification_config_pkey PRIMARY KEY (singleton);


--
-- Name: notification_devices notification_devices_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_devices
    ADD CONSTRAINT notification_devices_endpoint_key UNIQUE (endpoint);


--
-- Name: notification_devices notification_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_devices
    ADD CONSTRAINT notification_devices_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_notifications order_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_notifications
    ADD CONSTRAINT order_notifications_pkey PRIMARY KEY (order_id);


--
-- Name: orders orders_attempt_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_attempt_key_key UNIQUE (attempt_key);


--
-- Name: orders orders_mp_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_mp_payment_id_key UNIQUE (mp_payment_id);


--
-- Name: orders orders_order_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: payment_events payment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_pkey PRIMARY KEY (payment_id, status);


--
-- Name: price_change_items price_change_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_change_items
    ADD CONSTRAINT price_change_items_pkey PRIMARY KEY (change_id, product_id);


--
-- Name: price_changes price_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_changes
    ADD CONSTRAINT price_changes_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: stock_loads stock_loads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_loads
    ADD CONSTRAINT stock_loads_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: store_config store_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_config
    ADD CONSTRAINT store_config_pkey PRIMARY KEY (id);


--
-- Name: withdrawal_requests withdrawal_requests_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_code_key UNIQUE (code);


--
-- Name: withdrawal_requests withdrawal_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_pkey PRIMARY KEY (id);


--
-- Name: banners_single_row; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX banners_single_row ON public.banners USING btree ((true));


--
-- Name: idx_orders_is_archived; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_is_archived ON public.orders USING btree (is_archived);


--
-- Name: notification_devices_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_devices_user_id_idx ON public.notification_devices USING btree (user_id);


--
-- Name: order_items_order_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_order_id_idx ON public.order_items USING btree (order_id);


--
-- Name: payment_events_order_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_events_order_id_idx ON public.payment_events USING btree (order_id);


--
-- Name: price_change_items_product_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX price_change_items_product_id_idx ON public.price_change_items USING btree (product_id);


--
-- Name: price_changes_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX price_changes_created_at_idx ON public.price_changes USING btree (created_at DESC);


--
-- Name: products_brand_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_brand_key_idx ON public.products USING btree (public.brand_key(brand)) WHERE (brand IS NOT NULL);


--
-- Name: stock_movements_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_created_at_idx ON public.stock_movements USING btree (created_at DESC);


--
-- Name: stock_movements_order_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_order_id_idx ON public.stock_movements USING btree (order_id) WHERE (order_id IS NOT NULL);


--
-- Name: stock_movements_product_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stock_movements_product_id_idx ON public.stock_movements USING btree (product_id, created_at DESC);


--
-- Name: store_config_single_row; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX store_config_single_row ON public.store_config USING btree ((true));


--
-- Name: withdrawal_requests_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX withdrawal_requests_created_at_idx ON public.withdrawal_requests USING btree (created_at);


--
-- Name: banners banners_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER banners_set_updated_at BEFORE UPDATE ON public.banners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: orders orders_prevent_paid_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_prevent_paid_delete BEFORE DELETE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.prevent_paid_order_delete();


--
-- Name: orders orders_restore_stock; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_restore_stock AFTER UPDATE OF status ON public.orders FOR EACH ROW WHEN (((new.status = 'cancelled'::text) AND (old.status IS DISTINCT FROM 'cancelled'::text))) EXECUTE FUNCTION public.restore_order_stock();


--
-- Name: orders orders_validate_status; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_validate_status BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.validate_order_status();


--
-- Name: products products_normalize_brand; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_normalize_brand BEFORE INSERT OR UPDATE OF brand ON public.products FOR EACH ROW EXECUTE FUNCTION public.normalize_brand();


--
-- Name: products products_protect_deleted; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_protect_deleted BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.protect_deleted_product();


--
-- Name: products products_protect_stock; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_protect_stock BEFORE INSERT OR UPDATE OF stock ON public.products FOR EACH ROW EXECUTE FUNCTION public.protect_stock();


--
-- Name: products products_set_out_of_stock_since; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_set_out_of_stock_since BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_products_out_of_stock_since();


--
-- Name: admins admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: notification_devices notification_devices_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_devices
    ADD CONSTRAINT notification_devices_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.admins(user_id) ON DELETE CASCADE;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: order_notifications order_notifications_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_notifications
    ADD CONSTRAINT order_notifications_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: payment_events payment_events_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: price_change_items price_change_items_change_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_change_items
    ADD CONSTRAINT price_change_items_change_id_fkey FOREIGN KEY (change_id) REFERENCES public.price_changes(id) ON DELETE CASCADE;


--
-- Name: price_change_items price_change_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_change_items
    ADD CONSTRAINT price_change_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;


--
-- Name: stock_movements stock_movements_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: stock_movements stock_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: withdrawal_requests withdrawal_requests_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: customers Admin puede leer clientes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin puede leer clientes" ON public.customers FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: media_content Admins can delete media content; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can delete media content" ON public.media_content FOR DELETE TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: media_content Admins can insert media content; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can insert media content" ON public.media_content FOR INSERT TO authenticated WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: media_content Admins can update media content; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can update media content" ON public.media_content FOR UPDATE TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: media_content Public can read media content; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public can read media content" ON public.media_content FOR SELECT USING (true);


--
-- Name: admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

--
-- Name: banners; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

--
-- Name: banners banners_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY banners_admin_write ON public.banners TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: banners banners_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY banners_public_read ON public.banners FOR SELECT USING (true);


--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: categories categories_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categories_admin_write ON public.categories TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: categories categories_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categories_public_read ON public.categories FOR SELECT USING (true);


--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: media_content; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.media_content ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_config ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_config notification_config_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notification_config_admin_select ON public.notification_config FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: notification_config notification_config_admin_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notification_config_admin_update ON public.notification_config FOR UPDATE TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: notification_devices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_devices ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_devices notification_devices_admin_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notification_devices_admin_all ON public.notification_devices TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.is_admin() AS is_admin))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.is_admin() AS is_admin)));


--
-- Name: order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: order_items order_items_admin_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY order_items_admin_all ON public.order_items TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: order_notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: orders orders_admin_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY orders_admin_all ON public.orders TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: payment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_events payment_events_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payment_events_admin_select ON public.payment_events FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: payment_events payment_events_admin_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY payment_events_admin_update ON public.payment_events FOR UPDATE TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: price_change_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.price_change_items ENABLE ROW LEVEL SECURITY;

--
-- Name: price_change_items price_change_items_admin_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY price_change_items_admin_read ON public.price_change_items FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: price_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.price_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: price_changes price_changes_admin_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY price_changes_admin_read ON public.price_changes FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: products products_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY products_admin_write ON public.products TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: products products_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY products_public_read ON public.products FOR SELECT USING (true);


--
-- Name: stock_loads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_loads ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_movements stock_movements_admin_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY stock_movements_admin_read ON public.stock_movements FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: store_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_config ENABLE ROW LEVEL SECURITY;

--
-- Name: store_config store_config_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY store_config_admin_write ON public.store_config TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: store_config store_config_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY store_config_public_read ON public.store_config FOR SELECT USING (true);


--
-- Name: withdrawal_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: withdrawal_requests withdrawal_requests_admin_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY withdrawal_requests_admin_delete ON public.withdrawal_requests FOR DELETE TO authenticated USING ((( SELECT public.is_admin() AS is_admin) AND (resolved_at IS NOT NULL)));


--
-- Name: withdrawal_requests withdrawal_requests_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY withdrawal_requests_admin_select ON public.withdrawal_requests FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: withdrawal_requests withdrawal_requests_admin_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY withdrawal_requests_admin_update ON public.withdrawal_requests FOR UPDATE TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION adjust_stock(p_product_id uuid, p_delta integer, p_reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.adjust_stock(p_product_id uuid, p_delta integer, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.adjust_stock(p_product_id uuid, p_delta integer, p_reason text) TO authenticated;


--
-- Name: FUNCTION adjusted_price(p_price numeric, p_percentage numeric, p_rounding integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.adjusted_price(p_price numeric, p_percentage numeric, p_rounding integer) FROM PUBLIC;


--
-- Name: FUNCTION anonymize_customer(p_customer_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.anonymize_customer(p_customer_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.anonymize_customer(p_customer_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.anonymize_customer(p_customer_id uuid) TO service_role;


--
-- Name: FUNCTION apply_catalog_sheet(p_changes jsonb, p_new jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_catalog_sheet(p_changes jsonb, p_new jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_catalog_sheet(p_changes jsonb, p_new jsonb) TO authenticated;


--
-- Name: FUNCTION brand_key(p_brand text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.brand_key(p_brand text) TO anon;
GRANT ALL ON FUNCTION public.brand_key(p_brand text) TO authenticated;
GRANT ALL ON FUNCTION public.brand_key(p_brand text) TO service_role;


--
-- Name: FUNCTION cancel_expired_payments(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cancel_expired_payments() FROM PUBLIC;


--
-- Name: FUNCTION change_prices(p_items jsonb, p_percentage numeric, p_rounding integer, p_scope text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.change_prices(p_items jsonb, p_percentage numeric, p_rounding integer, p_scope text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.change_prices(p_items jsonb, p_percentage numeric, p_rounding integer, p_scope text) TO authenticated;


--
-- Name: FUNCTION claim_orders_to_notify(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_orders_to_notify() FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_orders_to_notify() TO service_role;


--
-- Name: FUNCTION create_order(p_order jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_order(p_order jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_order(p_order jsonb) TO service_role;


--
-- Name: FUNCTION get_order_tracking(p_order_id uuid, p_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_order_tracking(p_order_id uuid, p_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_order_tracking(p_order_id uuid, p_token uuid) TO anon;
GRANT ALL ON FUNCTION public.get_order_tracking(p_order_id uuid, p_token uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_order_tracking(p_order_id uuid, p_token uuid) TO service_role;


--
-- Name: FUNCTION is_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_admin() TO service_role;


--
-- Name: FUNCTION is_open_at(p_schedule jsonb, p_at timestamp without time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_open_at(p_schedule jsonb, p_at timestamp without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_open_at(p_schedule jsonb, p_at timestamp without time zone) TO service_role;


--
-- Name: FUNCTION is_valid_schedule(p_schedule jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_valid_schedule(p_schedule jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_valid_schedule(p_schedule jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.is_valid_schedule(p_schedule jsonb) TO service_role;


--
-- Name: FUNCTION is_within_hours(p_open time without time zone, p_close time without time zone, p_at time without time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_within_hours(p_open time without time zone, p_close time without time zone, p_at time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_within_hours(p_open time without time zone, p_close time without time zone, p_at time without time zone) TO service_role;


--
-- Name: FUNCTION next_order_number(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.next_order_number() FROM PUBLIC;
GRANT ALL ON FUNCTION public.next_order_number() TO service_role;


--
-- Name: FUNCTION normalize_brand(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.normalize_brand() FROM PUBLIC;
GRANT ALL ON FUNCTION public.normalize_brand() TO service_role;


--
-- Name: FUNCTION notify_new_orders(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.notify_new_orders() FROM PUBLIC;


--
-- Name: FUNCTION orders_to_notify(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.orders_to_notify() FROM PUBLIC;
GRANT ALL ON FUNCTION public.orders_to_notify() TO service_role;


--
-- Name: FUNCTION prevent_paid_order_delete(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.prevent_paid_order_delete() FROM PUBLIC;
GRANT ALL ON FUNCTION public.prevent_paid_order_delete() TO service_role;


--
-- Name: FUNCTION product_key(p_name text, p_description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.product_key(p_name text, p_description text) FROM PUBLIC;


--
-- Name: FUNCTION protect_deleted_product(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.protect_deleted_product() FROM PUBLIC;
GRANT ALL ON FUNCTION public.protect_deleted_product() TO service_role;


--
-- Name: FUNCTION protect_stock(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.protect_stock() FROM PUBLIC;
GRANT ALL ON FUNCTION public.protect_stock() TO service_role;


--
-- Name: FUNCTION register_payment(p_order_id uuid, p_payment_id text, p_status text, p_amount numeric, p_detail text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.register_payment(p_order_id uuid, p_payment_id text, p_status text, p_amount numeric, p_detail text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.register_payment(p_order_id uuid, p_payment_id text, p_status text, p_amount numeric, p_detail text) TO service_role;


--
-- Name: FUNCTION reopen_paused_store(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reopen_paused_store() FROM PUBLIC;


--
-- Name: FUNCTION request_withdrawal(p_name text, p_phone text, p_order_reference text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.request_withdrawal(p_name text, p_phone text, p_order_reference text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.request_withdrawal(p_name text, p_phone text, p_order_reference text) TO anon;
GRANT ALL ON FUNCTION public.request_withdrawal(p_name text, p_phone text, p_order_reference text) TO authenticated;
GRANT ALL ON FUNCTION public.request_withdrawal(p_name text, p_phone text, p_order_reference text) TO service_role;


--
-- Name: FUNCTION restore_order_stock(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.restore_order_stock() FROM PUBLIC;
GRANT ALL ON FUNCTION public.restore_order_stock() TO service_role;


--
-- Name: FUNCTION sales_report(p_from date, p_to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_report(p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_report(p_from date, p_to date) TO authenticated;


--
-- Name: TABLE products; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.products TO anon;
GRANT ALL ON TABLE public.products TO authenticated;
GRANT ALL ON TABLE public.products TO service_role;


--
-- Name: FUNCTION save_product(p_id uuid, p_is_new boolean, p_product jsonb, p_stock jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_product(p_id uuid, p_is_new boolean, p_product jsonb, p_stock jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_product(p_id uuid, p_is_new boolean, p_product jsonb, p_stock jsonb) TO authenticated;


--
-- Name: FUNCTION save_stock_load(p_id uuid, p_reason text, p_items jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_stock_load(p_id uuid, p_reason text, p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_stock_load(p_id uuid, p_reason text, p_items jsonb) TO authenticated;


--
-- Name: FUNCTION set_delivery_paused(p_paused boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_delivery_paused(p_paused boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_delivery_paused(p_paused boolean) TO authenticated;


--
-- Name: FUNCTION set_products_brand(p_product_ids uuid[], p_brand text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_products_brand(p_product_ids uuid[], p_brand text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_products_brand(p_product_ids uuid[], p_brand text) TO authenticated;


--
-- Name: FUNCTION set_products_out_of_stock_since(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_products_out_of_stock_since() TO anon;
GRANT ALL ON FUNCTION public.set_products_out_of_stock_since() TO authenticated;
GRANT ALL ON FUNCTION public.set_products_out_of_stock_since() TO service_role;


--
-- Name: FUNCTION set_stock(p_product_id uuid, p_stock integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_stock(p_product_id uuid, p_stock integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_stock(p_product_id uuid, p_stock integer) TO authenticated;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION sort_categories(p_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sort_categories(p_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sort_categories(p_ids uuid[]) TO authenticated;


--
-- Name: FUNCTION undo_order_status(p_order_id uuid, p_expected text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_order_status(p_order_id uuid, p_expected text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_order_status(p_order_id uuid, p_expected text) TO authenticated;


--
-- Name: FUNCTION undo_price_change(p_change_id uuid, p_expected integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_price_change(p_change_id uuid, p_expected integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_price_change(p_change_id uuid, p_expected integer) TO authenticated;


--
-- Name: FUNCTION undo_stock_load(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_stock_load(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_stock_load(p_id uuid) TO authenticated;


--
-- Name: FUNCTION unsold_products(p_days integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unsold_products(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unsold_products(p_days integer) TO authenticated;


--
-- Name: FUNCTION validate_order_status(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.validate_order_status() TO anon;
GRANT ALL ON FUNCTION public.validate_order_status() TO authenticated;
GRANT ALL ON FUNCTION public.validate_order_status() TO service_role;


--
-- Name: TABLE admins; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.admins TO service_role;


--
-- Name: TABLE banners; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.banners TO anon;
GRANT ALL ON TABLE public.banners TO authenticated;
GRANT ALL ON TABLE public.banners TO service_role;


--
-- Name: TABLE categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.categories TO anon;
GRANT ALL ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;


--
-- Name: TABLE customers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.customers TO anon;
GRANT ALL ON TABLE public.customers TO authenticated;
GRANT ALL ON TABLE public.customers TO service_role;


--
-- Name: TABLE media_content; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.media_content TO anon;
GRANT ALL ON TABLE public.media_content TO authenticated;
GRANT ALL ON TABLE public.media_content TO service_role;


--
-- Name: TABLE notification_config; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notification_config TO service_role;


--
-- Name: COLUMN notification_config.singleton; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(singleton) ON TABLE public.notification_config TO authenticated;


--
-- Name: COLUMN notification_config.email; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(email),UPDATE(email) ON TABLE public.notification_config TO authenticated;


--
-- Name: TABLE notification_devices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notification_devices TO service_role;
GRANT SELECT,INSERT,DELETE ON TABLE public.notification_devices TO authenticated;


--
-- Name: TABLE order_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_items TO anon;
GRANT ALL ON TABLE public.order_items TO authenticated;
GRANT ALL ON TABLE public.order_items TO service_role;


--
-- Name: TABLE order_notifications; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_notifications TO service_role;


--
-- Name: SEQUENCE order_number_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.order_number_seq TO anon;
GRANT ALL ON SEQUENCE public.order_number_seq TO authenticated;
GRANT ALL ON SEQUENCE public.order_number_seq TO service_role;


--
-- Name: TABLE orders; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.orders TO anon;
GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.orders TO authenticated;
GRANT ALL ON TABLE public.orders TO service_role;


--
-- Name: COLUMN orders.status; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(status) ON TABLE public.orders TO authenticated;


--
-- Name: COLUMN orders.is_archived; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(is_archived) ON TABLE public.orders TO authenticated;


--
-- Name: TABLE payment_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_events TO service_role;
GRANT SELECT ON TABLE public.payment_events TO authenticated;


--
-- Name: COLUMN payment_events.resolved_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(resolved_at) ON TABLE public.payment_events TO authenticated;


--
-- Name: TABLE payments_to_review; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payments_to_review TO service_role;
GRANT SELECT ON TABLE public.payments_to_review TO authenticated;


--
-- Name: TABLE price_change_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.price_change_items TO service_role;
GRANT SELECT ON TABLE public.price_change_items TO authenticated;


--
-- Name: TABLE price_changes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.price_changes TO service_role;
GRANT SELECT ON TABLE public.price_changes TO authenticated;


--
-- Name: TABLE stock_loads; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stock_loads TO service_role;


--
-- Name: TABLE stock_movements; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stock_movements TO service_role;
GRANT SELECT ON TABLE public.stock_movements TO authenticated;


--
-- Name: TABLE store_config; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.store_config TO anon;
GRANT ALL ON TABLE public.store_config TO authenticated;
GRANT ALL ON TABLE public.store_config TO service_role;


--
-- Name: TABLE withdrawal_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.withdrawal_requests TO service_role;
GRANT SELECT,DELETE ON TABLE public.withdrawal_requests TO authenticated;


--
-- Name: COLUMN withdrawal_requests.resolved_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(resolved_at) ON TABLE public.withdrawal_requests TO authenticated;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict kOhI2HM6CU97peB0pbo5FD3dWffF5DaMlO8yNSK8V7i2IqKs4Mx6XDFHXNGrxnX

