// Copia una rama al repo de un cliente sin su historia: cada entrega es un solo commit nuevo.
// No viaja lo que se sacó del paquete ni lo interno (.gitattributes).
//   node entrega/entregar.mjs cliente/<nombre> <carpeta del repo del cliente>
// La carpeta va fuera del proyecto; si no existe, la crea. No hace push. Más en docs/PAQUETES.md.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const MARCA = 'Versión de origen:'
const proyecto = resolve(import.meta.dirname, '..')

const git = (donde, ...args) =>
  execFileSync('git', ['-C', donde, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()

const anda = (donde, ...args) => {
  try {
    git(donde, ...args)
    return true
  } catch {
    return false
  }
}

const salir = (motivo) => {
  console.error(`No se entregó nada: ${motivo}`)
  process.exit(1)
}

// Sin conversión de saltos de línea: al cliente le llega byte a byte lo que está en la rama
const SIN_CONVERTIR = ['-c', 'core.autocrlf=false']

const [rama, carpeta] = process.argv.slice(2)
if (!rama || !carpeta) salir('faltan datos. Uso: node entrega/entregar.mjs <rama> <carpeta>')
const destino = resolve(carpeta)

if (!anda(proyecto, 'rev-parse', '--verify', '--quiet', `refs/heads/${rama}`))
  salir(`no existe la rama ${rama}.`)
if (!anda(proyecto, 'cat-file', '-e', `${rama}:.gitattributes`))
  salir(`a ${rama} le falta .gitattributes: se irían los documentos internos.`)

// Se entrega lo commiteado: avisar si en la rama quedó algo sin commitear
if (git(proyecto, 'branch', '--show-current') === rama) {
  // Sin contar los archivos que solo difieren en los saltos de línea
  const cambios = git(proyecto, 'diff', 'HEAD', '--ignore-space-at-eol', '--shortstat')
  const nuevos = git(proyecto, 'ls-files', '--others', '--exclude-standard')
  if (cambios || nuevos) salir(`${rama} tiene cambios sin commitear.`)
}

if (!existsSync(destino) || readdirSync(destino).length === 0) {
  mkdirSync(destino, { recursive: true })
  if (anda(destino, 'rev-parse', '--git-dir'))
    salir(`${destino} está dentro de otro repo. Elegí una carpeta de afuera.`)
  git(destino, 'init', '-b', 'master')
} else {
  // Se reemplaza todo lo que hay: antes, asegurarse de que sea el repo de una entrega
  if (!existsSync(join(destino, '.git'))) salir(`${destino} tiene archivos y no es un repo.`)
  if (git(destino, 'status', '--porcelain')) salir(`${destino} tiene cambios sin commitear.`)
  if (anda(destino, 'rev-parse', '--verify', '--quiet', 'HEAD')) {
    const inicio = git(destino, 'rev-list', '--max-parents=0', 'HEAD').split('\n')
    if (inicio.some((commit) => anda(proyecto, 'cat-file', '-e', commit)))
      salir(`${destino} es una copia del proyecto con toda su historia.`)
    if (!git(destino, 'log', '-1', '--format=%B').includes(MARCA))
      salir(`el último commit de ${destino} no es una entrega: ahí hay cambios que se perderían.`)
  }
}

// Dentro de .git y con ruta relativa: el tar de Windows y el de Git Bash leen distinto las otras.
// `git rm` saca solo lo versionado: node_modules y los .env.local del cliente quedan.
const paquete = join(destino, '.git', 'entrega.tar')
try {
  git(proyecto, ...SIN_CONVERTIR, 'archive', '--format=tar', '-o', paquete, rama)
  if (git(destino, 'ls-files')) git(destino, 'rm', '-rfq', '.')
  execFileSync('tar', ['-xf', '.git/entrega.tar'], { cwd: destino })
} finally {
  rmSync(paquete, { force: true })
}

git(destino, ...SIN_CONVERTIR, 'add', '-A')
const tieneEntregas = anda(destino, 'rev-parse', '--verify', '--quiet', 'HEAD')
if (tieneEntregas && anda(destino, 'diff', '--cached', '--quiet')) {
  console.log('El repo del cliente ya estaba al día.')
} else {
  const fecha = new Date().toLocaleDateString('es-AR')
  const origen = git(proyecto, 'rev-parse', '--short', rama)
  git(destino, 'commit', '-q', '-m', `Entrega del ${fecha}\n\n${MARCA} ${origen}`)
  const entregas = git(destino, 'rev-list', '--count', 'HEAD')
  console.log(`Entregado ${rama} en ${destino} (entrega n.º ${entregas}). Falta el push.`)
}
