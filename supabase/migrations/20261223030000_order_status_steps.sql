-- Tarea 2.2: se puede cancelar una reserva y la base controla los pasos.
--
-- Va después de publicar el admin de esta tarea: el anterior pasa un retiro de confirmed a completed,
-- y acá eso se rechaza.
--
-- 1. Estado cancelled y las fechas in_progress_at y cancelled_at.
-- 2. Trigger que valida cada paso y pone su fecha.
--
-- in_progress es "Lista para retirar" en un retiro y "En camino" en un delivery; completed, "Retirada"
-- o "Entregada".

alter table public.orders
  add column in_progress_at timestamptz,
  add column cancelled_at timestamptz;

alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled'));

create function public.validate_order_status() returns trigger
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

  -- completed y cancelled son finales.
  if not (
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
  end case;

  return new;
end;
$$;

create trigger orders_validate_status
before update on public.orders
for each row
execute function public.validate_order_status();

-- Reversa (en una migración nueva). Se pierden las dos fechas nuevas, y si ya hay reservas
-- canceladas hay que decidir antes qué estado les queda: el check viejo no las acepta.
--   drop trigger orders_validate_status on public.orders;
--   drop function public.validate_order_status();
--   alter table public.orders drop constraint orders_status_check;
--   alter table public.orders add constraint orders_status_check
--     check (status in ('pending', 'confirmed', 'in_progress', 'completed'));
--   alter table public.orders drop column in_progress_at, drop column cancelled_at;
