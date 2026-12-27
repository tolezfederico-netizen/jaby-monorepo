-- Cambio de precios por porcentaje, con historial y "Deshacer" (tarea 5.4, entrega b).
--
-- 1. price_changes y price_change_items: cada cambio, con el precio de antes y el de después.
-- 2. adjusted_price: la cuenta. Está copiada en admin/src/lib/prices.ts para la vista previa: si cambia
--    una, cambiar la otra (lo controla pruebas-sql/precios.test.ts).
-- 3. change_prices: recibe los productos uno por uno, con el precio que mostró la vista previa. No hay
--    forma de pedirle "todo el catálogo" por dejar algo vacío.
-- 4. undo_price_change: vuelve atrás lo que no se tocó después.
--
-- No cambia ningún precio. Las reservas ya hechas guardan el suyo en order_items.

-- 1. Historial
create table public.price_changes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scope text not null check (char_length(scope) between 1 and 200),
  percentage numeric(5, 2) not null,
  rounding integer not null,
  product_count integer not null default 0,
  undone_at timestamptz,
  restored_count integer
);

create table public.price_change_items (
  change_id uuid not null references public.price_changes (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  old_price numeric(10, 2) not null,
  new_price numeric(10, 2) not null,
  primary key (change_id, product_id)
);

create index price_changes_created_at_idx on public.price_changes (created_at desc);
create index price_change_items_product_id_idx on public.price_change_items (product_id);

comment on column public.price_changes.scope is
  'A qué se aplicó, para mostrarlo: "Coca-Cola", "Cervezas" o "8 productos elegidos".';
comment on column public.price_changes.product_count is
  'Cuántos precios cambió. Si después se elimina un producto, su renglón se borra y este número no.';

alter table public.price_changes enable row level security;
alter table public.price_change_items enable row level security;
revoke all on table public.price_changes, public.price_change_items from anon, authenticated;
grant select on table public.price_changes, public.price_change_items to authenticated;

create policy price_changes_admin_read on public.price_changes
  for select to authenticated using ((select public.is_admin()));
create policy price_change_items_admin_read on public.price_change_items
  for select to authenticated using ((select public.is_admin()));

-- 2. Redondea al múltiplo más cercano. Al subir, el redondeo nunca deja el precio más bajo que antes, ni
-- más alto al bajar: $520 + 2% a $100 queda en $520, no en $500.
create function public.adjusted_price(p_price numeric, p_percentage numeric, p_rounding integer)
returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_percentage > 0 then greatest(p_price, rounded.price)
    else least(p_price, rounded.price)
  end
  from (
    select round(p_price * (100 + p_percentage) / (100 * p_rounding)) * p_rounding as price
  ) rounded
$$;

revoke all on function public.adjusted_price(numeric, numeric, integer)
  from public, anon, authenticated, service_role;

-- 3. p_items: [{ "id": producto, "price": precio que mostró la vista previa }]
create function public.change_prices(
  p_items jsonb, p_percentage numeric, p_rounding integer, p_scope text
) returns integer
language plpgsql security definer set search_path = '' as $$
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
$$;

-- 4. Un precio vuelve solo si sigue como lo dejó el cambio. p_expected es cuántos dijo la pantalla que
-- vuelven: si ya no son esos, no cambia nada.
create function public.undo_price_change(p_change_id uuid, p_expected integer) returns integer
language plpgsql security definer set search_path = '' as $$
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

revoke all on function public.change_prices(jsonb, numeric, integer, text)
  from public, anon, service_role;
revoke all on function public.undo_price_change(uuid, integer) from public, anon, service_role;
grant execute on function public.change_prices(jsonb, numeric, integer, text) to authenticated;
grant execute on function public.undo_price_change(uuid, integer) to authenticated;

-- Reversa (en una migración nueva; pierde el historial y los precios quedan como estén):
--   drop function public.undo_price_change(uuid, integer);
--   drop function public.change_prices(jsonb, numeric, integer, text);
--   drop function public.adjusted_price(numeric, numeric, integer);
--   drop table public.price_change_items;
--   drop table public.price_changes;
