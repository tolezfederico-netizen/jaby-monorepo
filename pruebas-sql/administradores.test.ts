import type { PGlite } from '@electric-sql/pglite'
import { afterEach, describe, expect, it } from 'vitest'
import { crearBase } from './base'
import migracion from '../supabase/migrations/20261223010000_create_admins.sql?raw'

const ADMIN_ACTUAL = 'c43aeff4-0160-44ad-811b-f4c9ad4dd4b5'
const OTRO = '00000000-0000-0000-0000-000000000001'

let db: PGlite

afterEach(() => db?.close())

// Base sin la migración: si schema.sql ya la trae, se deshace lo que ella crea.
async function migrarCon(usuarios: string[]) {
  db = await crearBase({ pendientes: false })
  await db.exec(`
    drop function if exists public.is_admin() cascade;
    drop table if exists public.admins;
  `)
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
