// Postgres 17 en memoria (PGlite) con supabase/schema.sql y las migraciones que todavía no están en
// esa foto. No toca la red ni la base publicada.
// Límite: acá las migraciones corren como superusuario; en Supabase, `postgres` no lo es.
import { PGlite, type Transaction } from '@electric-sql/pglite'
import schema from '../supabase/schema.sql?raw'

/**
 * Última migración incluida en supabase/schema.sql. Al regenerar ese archivo, poner acá la última
 * aplicada: las posteriores se corren encima.
 */
const ULTIMA_EN_SCHEMA = '20270104000000'

/** `authenticated` es un usuario con sesión que no es administrador; `admin`, uno que sí. */
export type Rol = 'anon' | 'authenticated' | 'admin' | 'service_role'

const USUARIOS = {
  authenticated: '00000000-0000-0000-0000-000000000001',
  admin: '00000000-0000-0000-0000-0000000000ad',
}

/** Da de alta a los dos usuarios de prueba. Necesita la tabla admins (tarea 2.1). */
export async function cargarUsuarios(db: PGlite) {
  await db.query('insert into auth.users (id) values ($1), ($2)', [
    USUARIOS.authenticated,
    USUARIOS.admin,
  ])
  await db.query('insert into public.admins (user_id) values ($1)', [USUARIOS.admin])
}

/** Para business_schedule y delivery_schedule: todos los días, las 24 horas. */
export const SIEMPRE_ABIERTO = JSON.stringify(Array(7).fill([{ open: '00:00', close: '00:00' }]))

const migraciones = Object.entries(
  import.meta.glob<string>('../supabase/migrations/*.sql', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
)
  .map(([ruta, sql]) => ({ nombre: ruta.split('/').pop()!, sql }))
  .sort((a, b) => (a.nombre < b.nombre ? -1 : 1))

// Lo mínimo de Supabase que usan el esquema y las migraciones. auth.role() y auth.uid() leen el
// token, como en Supabase.
export const SUPABASE = `
create role anon;
create role authenticated;
create role service_role bypassrls;
create role supabase_admin;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text
);
alter table storage.objects enable row level security;

grant usage on schema auth, storage to anon, authenticated, service_role;
grant all on all tables in schema storage to anon, authenticated, service_role;

create schema extensions;

-- pg_cron y pg_net: anotan lo que se les pide, sin correr tareas ni salir a la red.
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create table cron.job_run_details (end_time timestamptz);
create function cron.schedule(job_name text, schedule text, command text) returns void
language sql as $$
  insert into cron.job values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
$$;
create schema net;
create table net.pedidos (url text, body jsonb);
create function net.http_post(
  url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{"Content-Type": "application/json"}',
  timeout_milliseconds integer default 5000
) returns bigint language sql as $$
  insert into net.pedidos values (url, body) returning 1::bigint
$$;
`

// No existen en PGlite: las reemplazan los esquemas cron y net de arriba.
const EXTENSIONES = /^create extension if not exists (pg_cron|pg_net) .*$/gm

/** Corre una migración de supabase/migrations/ entera o nada. */
export async function aplicarMigracion(db: PGlite, nombre: string) {
  const migracion = migraciones.find((m) => m.nombre === nombre)
  if (!migracion) throw new Error(`No existe supabase/migrations/${nombre}`)
  try {
    await db.transaction((tx) => tx.exec(migracion.sql.replace(EXTENSIONES, '')))
  } catch (error) {
    throw new Error(
      `Falló ${nombre}. Si dice "already exists", revisar ULTIMA_EN_SCHEMA en pruebas-sql/base.ts`,
      { cause: error }
    )
  }
}

/**
 * Crea la base. Con `pendientes: false` queda como supabase/schema.sql, para cargar datos viejos y
 * después correr la migración con `aplicarMigracion`.
 */
export async function crearBase({ pendientes = true } = {}) {
  const db = new PGlite()
  await db.exec(SUPABASE)
  // El volcado crea el esquema public. \restrict y \unrestrict son comandos de psql, no SQL.
  await db.exec('drop schema public')
  await db.exec(schema.replace(/^\\(un)?restrict .*$/gm, ''))
  // El volcado deja search_path vacío y row_security apagado en la sesión.
  await db.exec('reset all')

  if (pendientes) {
    for (const { nombre } of migraciones) {
      if (nombre.split('_')[0] > ULTIMA_EN_SCHEMA) await aplicarMigracion(db, nombre)
    }
  }
  return db
}

/** Corre `accion` como lo haría la API de Supabase con ese rol. Si falla, no deja cambios. */
export function como<T>(db: PGlite, rol: Rol, accion: (tx: Transaction) => Promise<T>) {
  const rolDePostgres = rol === 'admin' ? 'authenticated' : rol
  const token =
    rol === 'authenticated' || rol === 'admin'
      ? { role: rolDePostgres, sub: USUARIOS[rol] }
      : { role: rolDePostgres }
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(token)])
    await tx.exec(`set local role ${rolDePostgres}`)
    return accion(tx)
  })
}

/** Cantidad de filas de una tabla que ve ese rol. */
export async function filasQueVe(db: PGlite, rol: Rol, tabla: string) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>(`select count(*)::int as n from ${tabla}`)
  )
  return rows[0].n
}
