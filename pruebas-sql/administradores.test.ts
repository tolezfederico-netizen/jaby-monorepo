import type { PGlite } from '@electric-sql/pglite'
import { afterEach, describe, expect, it } from 'vitest'
import { crearBase } from './base'
import migracion from '../supabase/migrations/20261223010000_create_admins.sql?raw'

const ADMIN_ACTUAL = 'c43aeff4-0160-44ad-811b-f4c9ad4dd4b5'
const OTRO = '00000000-0000-0000-0000-000000000001'

// schema.sql ya trae la migración: esto es su reversa, para poder correrla de nuevo.
const REVERSA = `
-- Las agregó la 3.1 (20261224020000_order_notifications.sql) y dependen de admins
drop table public.order_notifications, public.notification_devices, public.notification_config;
-- La quitó la 2.6 (20261224010000_anonymize_customer.sql)
create policy customers_admin_delete on public.customers for delete using (public.is_admin());
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and coalesce(qual, with_check) like '%is_admin()%'
  loop
    execute format('alter policy %I on public.%I to public', p.policyname, p.tablename)
      || case when p.qual is null then '' else $q$ using (auth.role() = 'authenticated')$q$ end
      || case when p.with_check is null then '' else $q$ with check (auth.role() = 'authenticated')$q$ end;
    if p.policyname like 'Admins can %' then
      execute format('alter policy %I on public.%I rename to %I', p.policyname, p.tablename,
        replace(p.policyname, 'Admins can', 'Authenticated users can'));
    end if;
  end loop;
end;
$$;
drop function public.is_admin();
drop table public.admins;
`

let db: PGlite

afterEach(() => db?.close())

async function migrarCon(usuarios: string[]) {
  db = await crearBase({ pendientes: false })
  await db.exec(REVERSA)
  for (const id of usuarios) await db.query('insert into auth.users (id) values ($1)', [id])
  await db.transaction((tx) => tx.exec(migracion))
  const { rows } = await db.query<{ user_id: string }>('select user_id from public.admins')
  return rows.map((fila) => fila.user_id)
}

describe('migración de administradores', () => {
  it('carga solo al administrador actual', async () => {
    expect(await migrarCon([OTRO, ADMIN_ACTUAL])).toEqual([ADMIN_ACTUAL])
  })

  it('en una base nueva, sin usuarios, no carga a nadie y no falla', async () => {
    expect(await migrarCon([])).toEqual([])
  })

  it('si dejaría al dueño afuera, falla y no cambia nada', async () => {
    await expect(migrarCon([OTRO])).rejects.toThrow(/ningún administrador/)
    const { rows } = await db.query(`select to_regclass('public.admins') as tabla`)
    expect(rows).toEqual([{ tabla: null }])
  })
}, 60_000)
