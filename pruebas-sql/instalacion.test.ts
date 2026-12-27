// La base que arma scripts/armar-base-nueva.mjs, sobre un proyecto como lo entrega Supabase (que da
// todos los permisos a lo que se crea), tiene que quedar igual que la publicada.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { armarSql, versionesIncluidas } from '../scripts/armar-base-nueva.mjs'
import { cargarUsuarios, como, crearBase, filasQueVe, SUPABASE } from './base'

const PROYECTO_NUEVO = `
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create publication supabase_realtime;
`

const PERMISOS = `
select 'tabla ' || c.relname as objeto, array(select unnest(c.relacl)::text order by 1) as permisos
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'S')
union all
select 'columna ' || c.relname || '.' || a.attname, array(select unnest(a.attacl)::text order by 1)
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace = 'public'::regnamespace and a.attacl is not null
union all
select 'funcion ' || p.oid::regprocedure::text, array(select unnest(p.proacl)::text order by 1)
  from pg_proc p where p.pronamespace = 'public'::regnamespace
order by 1
`

let nueva: PGlite

beforeAll(async () => {
  nueva = new PGlite()
  await nueva.exec(SUPABASE + PROYECTO_NUEVO)
  // PGlite no tiene pg_cron ni pg_net: los reemplazan los esquemas de SUPABASE.
  await nueva.exec(armarSql().replace(/^create extension if not exists (pg_cron|pg_net) .*$/gm, ''))
}, 60_000)

describe('base de un comercio nuevo', () => {
  it('queda con los mismos permisos que la publicada', async () => {
    const publicada = await crearBase()
    const esperado = await publicada.query(PERMISOS)
    const obtenido = await nueva.query(PERMISOS)
    expect(obtenido.rows).toEqual(esperado.rows)
  }, 60_000)

  it('programa las tareas y publica las tablas en vivo', async () => {
    const tareas = await nueva.query<{ jobname: string }>('select jobname from cron.job order by 1')
    expect(tareas.rows.map((t) => t.jobname)).toEqual([
      'cancel-expired-payments',
      'clean-cron-history',
      'notify-new-orders',
      'reopen-paused-store',
    ])
    const vivas = await nueva.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`
    )
    expect(vivas.rows.map((t) => t.tablename)).toEqual(['orders', 'products', 'store_config'])
  })

  it('tiene una configuración que la tienda puede leer, desactivada', async () => {
    const { rows } = await como(nueva, 'anon', (tx) =>
      tx.query<{ is_app_active: boolean }>('select is_app_active from public.store_config')
    )
    expect(rows).toEqual([{ is_app_active: false }])
  })

  it('solo el administrador sube archivos', async () => {
    await cargarUsuarios(nueva)
    const subir = (rol: 'authenticated' | 'admin') =>
      como(nueva, rol, (tx) =>
        tx.query(`insert into storage.objects (bucket_id, name) values ('Productos', 'a.webp')`)
      )
    await expect(subir('authenticated')).rejects.toThrow(/row-level security/)
    await subir('admin')
    expect(await filasQueVe(nueva, 'anon', 'public.products')).toBe(0)
  })

  it('no se puede correr dos veces', async () => {
    await expect(nueva.exec(armarSql())).rejects.toThrow(/ya está instalada/)
    await nueva.exec('rollback')
  })

  it('marca como aplicadas todas las migraciones que trae la foto', () => {
    const archivos = Object.keys(import.meta.glob('../supabase/migrations/*.sql'))
    expect(versionesIncluidas().length).toBeGreaterThan(20)
    expect(versionesIncluidas().length).toBeLessThanOrEqual(archivos.length)
  })
})
