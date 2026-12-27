-- Resto de la tarea 5.2: borra las columnas de horario viejas. Desde 20261227010000_schedules.sql los
-- horarios están en business_schedule y delivery_schedule, y nada lee ni escribe estas.
--
-- Aplicar desde el 28/12/2026: una pestaña de la tienda abierta desde antes de la 5.2 todavía las lee.

alter table public.store_config
  drop column business_hours_open,
  drop column business_hours_close,
  drop column delivery_hours_open,
  drop column delivery_hours_close;

-- Reversa (en una migración nueva). Vuelven con el valor por defecto, no con el horario que tenían:
--   alter table public.store_config
--     add column business_hours_open time not null default '10:00',
--     add column business_hours_close time not null default '23:00',
--     add column delivery_hours_open time not null default '18:00',
--     add column delivery_hours_close time not null default '23:00';
