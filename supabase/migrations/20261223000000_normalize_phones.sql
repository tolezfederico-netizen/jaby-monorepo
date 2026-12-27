-- Tarea 1.4: teléfonos en un solo formato, 549 + área + número (13 dígitos).
--
-- 1. customers: une los clientes que son el mismo número escrito distinto.
-- 2. customers, orders y store_config: pasa los números al formato nuevo.
-- Los que no se pueden normalizar (dígitos de más o de menos) quedan como están: no se adivina.
--
-- Orden: primero desplegar create-order, que ya guarda en este formato. Si no, la función vieja
-- volvería a cargar números en el formato anterior.

-- Misma regla que shared/utils/phone.ts (pruebas-sql/telefonos.test.ts controla que coincidan).
-- Es temporal: no queda en la base.
create function pg_temp.normalize_phone(raw text) returns text
language plpgsql immutable as $$
declare
  digits text := regexp_replace(regexp_replace(coalesce(raw, ''), '[^0-9]', '', 'g'), '^0+', '');
begin
  if length(digits) > 10 then
    digits := regexp_replace(digits, '^549?0*', '');
  end if;
  digits := regexp_replace(digits, '^(11)15([0-9]{8})$', '\1\2');
  digits := regexp_replace(digits, '^([23][0-9]{2})15([0-9]{7})$', '\1\2');
  digits := regexp_replace(digits, '^([23][0-9]{3})15([0-9]{6})$', '\1\2');
  if digits ~ '^(11|[23][0-9])[0-9]{8}$' then
    return '549' || digits;
  end if;
  return null;
end;
$$;

-- Un solo bloque: se aplica todo o nada.
do $$
begin
  lock table public.customers in share row exclusive mode;

  -- Queda el registro más viejo, con su nombre (create-order tampoco lo pisa). Suma las reservas y
  -- junta las direcciones. El consentimiento solo queda si alguno de los registros lo había dado,
  -- con la fecha en que lo dio.
  update public.customers c
  set total_orders = g.total_orders,
      first_seen_at = g.first_seen_at,
      last_seen_at = g.last_seen_at,
      last_address = g.last_address,
      last_modality = g.last_modality,
      marketing_consent = g.marketing_consent,
      marketing_consent_at = g.marketing_consent_at,
      address_history = array(
        select a.address
        from public.customers o
        cross join lateral unnest(o.address_history) with ordinality as a (address, n)
        where pg_temp.normalize_phone(o.phone) = g.phone
        group by a.address
        order by min(o.first_seen_at), min(a.n)
      )
  from (
    select
      pg_temp.normalize_phone(phone) as phone,
      (array_agg(id order by first_seen_at, id))[1] as keep_id,
      sum(total_orders)::integer as total_orders,
      min(first_seen_at) as first_seen_at,
      max(last_seen_at) as last_seen_at,
      (array_agg(last_address order by last_seen_at desc, id)
        filter (where last_address is not null))[1] as last_address,
      (array_agg(last_modality order by last_seen_at desc, id)
        filter (where last_modality is not null))[1] as last_modality,
      bool_or(marketing_consent) as marketing_consent,
      max(marketing_consent_at) filter (where marketing_consent) as marketing_consent_at
    from public.customers
    where pg_temp.normalize_phone(phone) is not null
    group by 1
    having count(*) > 1
  ) g
  where c.id = g.keep_id;

  delete from public.customers c
  using public.customers k
  where pg_temp.normalize_phone(k.phone) = pg_temp.normalize_phone(c.phone)
    and (k.first_seen_at, k.id) < (c.first_seen_at, c.id);

  update public.customers
  set phone = pg_temp.normalize_phone(phone)
  where phone <> pg_temp.normalize_phone(phone);

  update public.orders
  set customer_phone = pg_temp.normalize_phone(customer_phone)
  where customer_phone <> pg_temp.normalize_phone(customer_phone);

  update public.store_config
  set whatsapp_number = pg_temp.normalize_phone(whatsapp_number)
  where whatsapp_number <> pg_temp.normalize_phone(whatsapp_number);
end;
$$;

drop function pg_temp.normalize_phone(text);

-- Reversa: no hay una exacta. El formato original y los clientes unidos solo se recuperan del
-- backup (docs/BACKUPS.md). No hace falta para volver atrás el código: la tienda, el admin y la
-- función anteriores también aceptan números de 13 dígitos.
