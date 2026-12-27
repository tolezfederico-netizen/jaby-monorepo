import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const CATEGORIA = '00000000-0000-0000-0000-0000000000c1'
const A = '00000000-0000-0000-0000-0000000000d1'
const B = '00000000-0000-0000-0000-0000000000d2'
const C = '00000000-0000-0000-0000-0000000000d3'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name) values ('${CATEGORIA}', 'Varios');
    insert into products (id, name, category_id) values
      ('${A}', 'A', '${CATEGORIA}'), ('${B}', 'B', '${CATEGORIA}'), ('${C}', 'C', '${CATEGORIA}');
  `)
}, 60_000)

beforeEach(() => db.exec('update products set brand = null'))
afterAll(() => db?.close())

const escribir = (id: string, marca: string | null) =>
  como(db, 'admin', (tx) => tx.query('update products set brand = $1 where id = $2', [marca, id]))

async function marcas() {
  const { rows } = await db.query<{ brand: string | null }>(
    'select brand from products order by name'
  )
  return rows.map((r) => r.brand)
}

async function ponerJuntos(ids: string[] | null, marca: string | null, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ m: string | null }>('select set_products_brand($1, $2) as m', [ids, marca])
  )
  return rows[0].m
}

describe('una marca se escribe de una sola forma', () => {
  it.each(['Coca Cola', 'coca-cola', ' COCA  COLA ', 'CocaCola', 'Cóca Cola'])(
    '"%s" queda como la que ya estaba',
    async (marca) => {
      await escribir(A, 'Coca-Cola')
      await escribir(B, marca)
      expect(await marcas()).toEqual(['Coca-Cola', 'Coca-Cola', null])
    }
  )

  it('recorta los espacios, y vacía es sin marca', async () => {
    await escribir(A, '  La   Serenísima ')
    await escribir(B, '   ')
    expect(await marcas()).toEqual(['La Serenísima', null, null])
  })

  it('no junta marcas distintas', async () => {
    await escribir(A, 'Peñaflor')
    await escribir(B, 'Penaflor')
    await escribir(C, '+')
    expect(await marcas()).toEqual(['Peñaflor', 'Penaflor', '+'])
  })

  it('vale también al crear, y no deja más de 40 caracteres', async () => {
    await escribir(A, 'Quilmes')
    const crear = (marca: string) =>
      como(db, 'admin', async (tx) => {
        const { rows } = await tx.query<{ brand: string }>(
          `insert into products (name, category_id, brand) values ('Z', $1, $2) returning brand`,
          [CATEGORIA, marca]
        )
        await tx.rollback()
        return rows[0].brand
      })
    expect(await crear('QUILMES')).toBe('Quilmes')
    await expect(crear('x'.repeat(41))).rejects.toThrow(/products_brand_check/)
  })
})

describe('set_products_brand', () => {
  it('la pone a los elegidos y devuelve cómo quedó', async () => {
    await escribir(C, 'Coca-Cola')
    expect(await ponerJuntos([A, B], 'coca cola')).toBe('Coca-Cola')
    expect(await marcas()).toEqual(['Coca-Cola', 'Coca-Cola', 'Coca-Cola'])
  })

  it('con todos los de la marca, corrige cómo está escrita', async () => {
    await ponerJuntos([A, B], 'quilmes')
    expect(await ponerJuntos([A, B], 'Quilmes')).toBe('Quilmes')
    expect(await marcas()).toEqual(['Quilmes', 'Quilmes', null])
  })

  it('con null la quita', async () => {
    await ponerJuntos([A, B], 'Quilmes')
    expect(await ponerJuntos([A], null)).toBeNull()
    expect(await marcas()).toEqual([null, 'Quilmes', null])
  })

  it('rechaza lo vacío sin cambiar nada', async () => {
    await escribir(A, 'Quilmes')
    await expect(ponerJuntos([A], '  ')).rejects.toThrow('Escribí la marca')
    await expect(ponerJuntos([], 'X')).rejects.toThrow('al menos un producto')
    await expect(ponerJuntos(null, 'X')).rejects.toThrow('al menos un producto')
    await expect(ponerJuntos([A], 'x'.repeat(41))).rejects.toThrow('hasta 40')
    await expect(ponerJuntos([CATEGORIA], 'X')).rejects.toThrow('ya no existen')
    expect(await marcas()).toEqual(['Quilmes', null, null])
  })

  it.each(['anon', 'authenticated', 'service_role'] as const)('%s no puede', async (rol) => {
    await expect(ponerJuntos([A], 'X', rol)).rejects.toThrow(/permission denied|administrador/)
    expect(await marcas()).toEqual([null, null, null])
  })
})

it('el resto de los roles sigue escribiendo productos: usan el índice de brand_key', async () => {
  await escribir(A, 'Quilmes')
  await como(db, 'service_role', (tx) =>
    tx.query(`update products set stock = 3 where id = '${A}'`)
  )
  expect((await marcas())[0]).toBe('Quilmes')
})
