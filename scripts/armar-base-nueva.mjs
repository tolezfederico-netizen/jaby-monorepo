// Arma scripts/base-nueva.sql: el SQL que deja lista la base de un comercio nuevo. Se corre entero,
// una sola vez, en el SQL Editor de un proyecto vacío. No se conecta a ninguna base.
// Las migraciones no alcanzan: arrancan con las tablas ya creadas. Pasos en docs/INSTALACION.md.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = fileURLToPath(new URL('..', import.meta.url))
const leer = (ruta) => readFileSync(join(raiz, ruta), 'utf8').replace(/\r\n/g, '\n')

// Líneas de supabase/schema.sql que un proyecto de Supabase ya trae o no deja correr a `postgres`.
// \restrict es un comando de psql, no SQL.
const SOBRAN =
  /^(\\(un)?restrict |CREATE SCHEMA public;|COMMENT ON SCHEMA public |ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin ).*$/gm

export function armarSql() {
  return [
    'begin;',
    leer('scripts/base-nueva-antes.sql'),
    leer('supabase/schema.sql').replace(SOBRAN, ''),
    leer('scripts/base-nueva-despues.sql'),
    'commit;',
    '',
  ].join('\n')
}

/** Migraciones que ya están dentro de supabase/schema.sql. */
export function versionesIncluidas() {
  const ultima = leer('pruebas-sql/base.ts').match(/ULTIMA_EN_SCHEMA = '(\d+)'/)?.[1]
  if (!ultima) throw new Error('No encontré ULTIMA_EN_SCHEMA en pruebas-sql/base.ts')
  return readdirSync(join(raiz, 'supabase/migrations'))
    .map((nombre) => nombre.split('_')[0])
    .filter((version) => version <= ultima)
    .sort()
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  writeFileSync(join(raiz, 'scripts/base-nueva.sql'), armarSql())
  console.log('Listo: scripts/base-nueva.sql')
  console.log('\nDespués de correrlo, marcar las migraciones como aplicadas:\n')
  console.log(`supabase migration repair --status applied ${versionesIncluidas().join(' ')}`)
}
