-- Reportes (tarea 5.6). Solo agrega dos funciones de lectura y un índice: no cambia datos.
--
-- Vendido = reservas en completed, por la fecha en que se completaron, sin el envío. Una con el pago
-- devuelto no cuenta. Las archivadas sí.

create index order_items_order_id_idx on public.order_items (order_id);

create function public.sales_report(p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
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

-- Productos a la venta que no se vendieron en los últimos p_days días: activos, sin eliminar, con algo
-- para vender, cargados antes del plazo y sin reservas en curso. Cuenta como venta una reserva
-- completada o un "Vendí en mostrador".
create function public.unsold_products(p_days integer) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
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

revoke all on function public.sales_report(date, date) from public, anon, service_role;
revoke all on function public.unsold_products(integer) from public, anon, service_role;
grant execute on function public.sales_report(date, date) to authenticated;
grant execute on function public.unsold_products(integer) to authenticated;

-- Reversa (en una migración nueva):
--   drop function public.sales_report(date, date);
--   drop function public.unsold_products(integer);
--   drop index public.order_items_order_id_idx;
