-- Planilla de Excel del catálogo (tarea 5.7).
--
-- 1. price_changes: un cambio hecho con la planilla no tiene un porcentaje ni un redondeo.
-- 2. product_key: cuándo dos productos son el mismo, para no cargarlo dos veces.
-- 3. apply_catalog_sheet: aplica juntos los cambios y los productos nuevos que quedaron tildados en la
--    vista previa. Todo o nada.
--
-- No cambia ningún dato. La tienda y el admin publicados siguen andando igual.

-- 1. Vacíos los dos = planilla. "Deshacer" sirve igual para estos cambios.
alter table public.price_changes
  alter column percentage drop not null,
  alter column rounding drop not null,
  add constraint price_changes_sheet_check check ((percentage is null) = (rounding is null));

comment on column public.price_changes.percentage is
  'Null, igual que rounding = se cambió con la planilla de Excel.';

-- 2. Mismo nombre y misma descripción, sin mirar mayúsculas, acentos ni espacios de más. El nombre solo
-- no alcanza: "Pepsi" (Lata) y "Pepsi" (500ml) son dos productos. Está copiada en
-- admin/src/lib/catalogSheet.ts: si cambia una, cambiar la otra (lo controla pruebas-sql/planilla.test.ts).
create function public.product_key(p_name text, p_description text) returns text
language sql immutable set search_path = '' as $$
  select lower(translate(
    btrim(regexp_replace(p_name, '\s+', ' ', 'g')) || '|'
      || btrim(regexp_replace(coalesce(p_description, ''), '\s+', ' ', 'g')),
    'áàäâÁÀÄÂéèëêÉÈËÊíìïîÍÌÏÎóòöôÓÒÖÔúùüûÚÙÜÛçÇÑ',
    'aaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuuuuccñ'
  ))
$$;

revoke all on function public.product_key(text, text) from public, anon, authenticated, service_role;

-- 3. p_changes: [{ "id": producto, "before": {...}, "after": {...} }]
--      before y after llevan solo lo que cambia: name, description, brand, category_id, price, stock.
--      before es lo que mostró la vista previa: si la base ya tiene otra cosa, no se cambia nada.
--    p_new: [{ "name", "description", "brand", "category_id", "price", "stock" }]
--      Entran pausados. Son obligatorios el nombre, la categoría y el precio.
--    Un dato vacío es un error: la planilla nunca borra nada.
--    Los dos ajustes de planes son para normalize_brand: con muchos productos recién escritos, Postgres
--    recorría toda la tabla por cada uno en lugar de usar el índice de marcas, y tardaba más de un minuto.
create function public.apply_catalog_sheet(p_changes jsonb, p_new jsonb) returns jsonb
language plpgsql security definer
set search_path = '' set enable_seqscan = off set plan_cache_mode = force_custom_plan as $$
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

revoke all on function public.apply_catalog_sheet(jsonb, jsonb) from public, anon, service_role;
grant execute on function public.apply_catalog_sheet(jsonb, jsonb) to authenticated;

-- Reversa (en una migración nueva; borra del historial los cambios hechos con la planilla, y los
-- precios quedan como estén):
--   drop function public.apply_catalog_sheet(jsonb, jsonb);
--   drop function public.product_key(text, text);
--   delete from public.price_changes where percentage is null;
--   alter table public.price_changes
--     drop constraint price_changes_sheet_check,
--     alter column percentage set not null,
--     alter column rounding set not null;
