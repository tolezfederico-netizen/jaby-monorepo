-- Stock y Productos (admin v2, paso 4).
--
-- 1. stock_movements acepta tres motivos más: 'restock' (llegó mercadería), 'count' (conteo) y 'undo'
--    (se deshizo una carga).
-- 2. stock_loads: cada carga de varios productos juntos. Sirve para no cargarla dos veces si se
--    reintenta y para poder deshacerla.
-- 3. save_stock_load y undo_stock_load.
-- 4. save_product: guarda el producto y su stock juntos, y no publica uno sin precio.
-- 5. sort_categories: el orden de las categorías en la tienda.
--
-- El admin publicado sigue igual: usa adjust_stock, set_stock y la escritura directa, que no cambian.

-- 1. Motivos nuevos
alter table public.stock_movements drop constraint stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check
  check (reason in (
    'order', 'cancellation', 'reopening', 'adjustment', 'counter_sale', 'restock', 'count', 'undo'
  ));

-- Para "Últimos movimientos", que los muestra de todos los productos juntos
create index stock_movements_created_at_idx on public.stock_movements (created_at desc);

-- 2. Cargas
create table public.stock_loads (
  id uuid primary key,
  reason text not null check (reason in ('restock', 'counter_sale', 'count')),
  items jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);

comment on table public.stock_loads is
  'Cargas de stock de varios productos. El id lo elige la pantalla: repetido, no se carga de nuevo.';
comment on column public.stock_loads.items is
  'Por producto: before y after (stock antes y después) y unmarked (si se le quitó la marca de agotado).';

-- Sin permisos ni policies: solo la usan las dos funciones de abajo
alter table public.stock_loads enable row level security;
revoke all on table public.stock_loads from anon, authenticated;

-- 3. Guarda varias cantidades juntas, todo o nada, y devuelve cuántos productos fueron.
-- p_items: [{ "id", "quantity", "seen" }]. seen es el stock que mostraba la pantalla y solo se usa al
-- contar: si entre que se contó y se guardó entró una reserva, esas unidades se descuentan de lo contado.
create function public.save_stock_load(p_id uuid, p_reason text, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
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

-- Deshace una carga entera, o nada. Va por diferencia: lo que se reservó o vendió después se respeta.
create function public.undo_stock_load(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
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

-- 4. Crea o edita un producto, con su stock, todo o nada, y lo devuelve como quedó.
-- p_id lo elige la pantalla también al crear: un reintento encuentra el producto y no crea otro.
-- p_product trae solo lo que cambió: el resto no se pisa si se tocó desde otro lado.
-- p_stock: { "before", "after" }, o null si no se tocó. after null = no llevar la cuenta.
create function public.save_product(
  p_id uuid, p_is_new boolean, p_product jsonb, p_stock jsonb default null
) returns public.products
language plpgsql security definer set search_path = '' as $$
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

-- 5. Recibe todas las categorías en el orden nuevo. Si otro dispositivo sumó o borró una, no cambia nada.
create function public.sort_categories(p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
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

revoke all on function public.save_stock_load(uuid, text, jsonb) from public, anon, service_role;
revoke all on function public.undo_stock_load(uuid) from public, anon, service_role;
revoke all on function public.save_product(uuid, boolean, jsonb, jsonb) from public, anon, service_role;
revoke all on function public.sort_categories(uuid[]) from public, anon, service_role;
grant execute on function public.save_stock_load(uuid, text, jsonb) to authenticated;
grant execute on function public.undo_stock_load(uuid) to authenticated;
grant execute on function public.save_product(uuid, boolean, jsonb, jsonb) to authenticated;
grant execute on function public.sort_categories(uuid[]) to authenticated;

-- Reversa (en una migración nueva). El stock, los productos y el orden quedan como están:
--   drop function public.sort_categories(uuid[]);
--   drop function public.save_product(uuid, boolean, jsonb, jsonb);
--   drop function public.undo_stock_load(uuid);
--   drop function public.save_stock_load(uuid, text, jsonb);
--   drop table public.stock_loads;
--   drop index public.stock_movements_created_at_idx;
--   update public.stock_movements set reason = 'adjustment' where reason in ('restock', 'count', 'undo');
--   alter table public.stock_movements drop constraint stock_movements_reason_check;
--   alter table public.stock_movements add constraint stock_movements_reason_check
--     check (reason in ('order', 'cancellation', 'reopening', 'adjustment', 'counter_sale'));
