-- Deshacer el último paso de una reserva (admin v2, paso 3).
--
-- 1. stock_movements acepta el motivo 'reopening': lo que se descuenta de nuevo al deshacer una
--    cancelación.
-- 2. validate_order_status deja volver atrás solo desde undo_order_status, y borra la fecha del paso
--    deshecho.
-- 3. undo_order_status: vuelve al paso anterior.
--
-- El admin publicado sigue igual: un UPDATE directo tiene las mismas reglas que antes.

-- 1. Motivo nuevo
alter table public.stock_movements drop constraint stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check
  check (reason in ('order', 'cancellation', 'reopening', 'adjustment', 'counter_sale'));

-- 2. Lo único nuevo es el bloque "Deshacer". El resto es igual a 20261225000000_online_payments.sql.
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

-- 3. Vuelve la reserva al paso anterior y devuelve cuál es. p_expected es el estado que se veía en la
-- pantalla: si otro dispositivo ya la cambió, no se deshace nada.
create function public.undo_order_status(p_order_id uuid, p_expected text) returns text
language plpgsql security definer set search_path = '' as $$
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

revoke all on function public.undo_order_status(uuid, text) from public, anon, service_role;
grant execute on function public.undo_order_status(uuid, text) to authenticated;

-- Reversa (en una migración nueva). Los pasos ya deshechos quedan como están:
--   drop function public.undo_order_status(uuid, text);
--   Volver a crear validate_order_status como está en 20261225000000_online_payments.sql.
--   update public.stock_movements set reason = 'order' where reason = 'reopening';
--   alter table public.stock_movements drop constraint stock_movements_reason_check;
--   alter table public.stock_movements add constraint stock_movements_reason_check
--     check (reason in ('order', 'cancellation', 'adjustment', 'counter_sale'));
