-- Revisión de solo lectura de la base publicada. La corre scripts/volcar-base.ps1.
-- Solo devuelve cantidades, fechas y nombres de objetos: nunca nombres, teléfonos ni direcciones.
\set ON_ERROR_STOP on
\pset footer off
BEGIN TRANSACTION READ ONLY;

\qecho '== Version'
SELECT current_setting('server_version') AS version;

\qecho '== D1: reservas por mes'
SELECT to_char(created_at AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM') AS mes,
       count(*) AS reservas,
       count(DISTINCT customer_phone) AS telefonos_distintos,
       count(*) FILTER (WHERE status = 'completed') AS completadas,
       count(*) FILTER (WHERE is_archived) AS archivadas
FROM public.orders
GROUP BY 1
ORDER BY 1;

\qecho '== D1: clientes'
SELECT count(*) AS clientes,
       count(*) FILTER (WHERE marketing_consent) AS con_consentimiento,
       min(first_seen_at)::date AS primero,
       max(last_seen_at)::date AS ultimo
FROM public.customers;

\qecho '== Filas por tabla'
SELECT 'banners' AS tabla, count(*) AS filas FROM public.banners
UNION ALL SELECT 'categories', count(*) FROM public.categories
UNION ALL SELECT 'customers', count(*) FROM public.customers
UNION ALL SELECT 'media_content', count(*) FROM public.media_content
UNION ALL SELECT 'order_items', count(*) FROM public.order_items
UNION ALL SELECT 'orders', count(*) FROM public.orders
UNION ALL SELECT 'products', count(*) FROM public.products
UNION ALL SELECT 'store_config', count(*) FROM public.store_config
ORDER BY 1;

\qecho '== Extensiones para las etapas 3 y 4 (instalada vacia = disponible sin activar)'
SELECT name, default_version, installed_version AS instalada
FROM pg_available_extensions
WHERE name IN ('pg_cron', 'pg_net', 'supabase_vault', 'pgcrypto')
ORDER BY name;

\qecho '== Migraciones registradas'
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;

\qecho '== Policies de Storage'
SELECT policyname, cmd, roles::text AS roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
ORDER BY policyname;

\qecho '== Buckets (archivos: no entran en el volcado)'
SELECT b.id, b.public, count(o.id) AS archivos
FROM storage.buckets b
LEFT JOIN storage.objects o ON o.bucket_id = b.id
GROUP BY b.id, b.public
ORDER BY b.id;

\qecho '== Tablas en Realtime'
SELECT tablename FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY 1;

ROLLBACK;
