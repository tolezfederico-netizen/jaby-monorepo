// Arma el manual del dueño en PDF, solo con lo que trae su paquete. Sale de docs/MANUAL-DUENO.md.
//   node entrega/manual.mjs <vidriera|mostrador|completo> "<Nombre del comercio>" <carpeta>
// Usa el Edge o el Chrome de la PC para imprimir. No se conecta a ninguna base.
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PAQUETES = ['vidriera', 'mostrador', 'completo']

export const leerManual = () =>
  readFileSync(resolve(import.meta.dirname, '../docs/MANUAL-DUENO.md'), 'utf8')

/** Deja lo del paquete y saca las marcas. Una marca en un título vale para toda su sección. */
export function filtrar(texto, paquete) {
  let nivelSalteado = 0
  return texto
    .replace(/\r\n/g, '\n')
    .replace(/^<!--.*-->\n/gm, '')
    .split('\n')
    .flatMap((linea) => {
      const nivel = linea.match(/^(#+) /)?.[1].length
      if (nivel && nivel <= nivelSalteado) nivelSalteado = 0
      if (nivelSalteado) return []
      const marca = linea.match(/ <!-- (.+) -->$/)
      if (!marca) return [linea]
      const van = marca[1].split(', ')
      const mal = van.find((nombre) => !PAQUETES.includes(nombre))
      if (mal) throw new Error(`No existe el paquete "${mal}" en: ${linea}`)
      if (van.includes(paquete)) return [linea.slice(0, marca.index)]
      if (nivel) nivelSalteado = nivel
      return []
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
}

const escapar = (texto) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const enLinea = (texto) => escapar(texto).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

/** Solo lo que usa el manual: títulos, párrafos, listas, una tabla y negritas. */
export function aHtml(texto) {
  return texto
    .trim()
    .split(/\n\n+/)
    .map((bloque) => {
      const lineas = bloque.split('\n')
      const titulo = bloque.match(/^(#{1,3}) (.+)$/)
      if (titulo) return `<h${titulo[1].length}>${enLinea(titulo[2])}</h${titulo[1].length}>`
      const lista = [
        ['ul', /^- /],
        ['ol', /^\d+\. /],
      ].find(([, inicio]) => lineas.every((linea) => inicio.test(linea)))
      if (lista) {
        const items = lineas.map((linea) => `<li>${enLinea(linea.replace(lista[1], ''))}</li>`)
        return `<${lista[0]}>${items.join('')}</${lista[0]}>`
      }
      if (lineas.every((linea) => linea.startsWith('|'))) {
        const [cabeza, , ...filas] = lineas.map((linea) =>
          linea
            .split('|')
            .slice(1, -1)
            .map((celda) => enLinea(celda.trim()))
        )
        const fila = (celdas, tipo) =>
          `<tr>${celdas.map((celda) => `<${tipo}>${celda}</${tipo}>`).join('')}</tr>`
        return `<table>${fila(cabeza, 'th')}${filas.map((celdas) => fila(celdas, 'td')).join('')}</table>`
      }
      if (lineas.length > 1) throw new Error(`No sé pasar esto a PDF: ${lineas[0]}`)
      return `<p>${enLinea(bloque)}</p>`
    })
    .join('\n')
}

// Hoja A5: se lee en el celular sin agrandar y, si la quiere en papel, entran dos por hoja
const ESTILO = `
@page { size: A5; margin: 14mm 13mm; }
body { font: 11pt/1.5 'Segoe UI', system-ui, sans-serif; color: #1a1a2e; margin: 0; }
.comercio { font-size: 10pt; margin: 0; color: #5f5f6e; }
h1 { font-size: 21pt; line-height: 1.2; margin: 0 0 12pt; }
h2 { font-size: 15pt; margin: 20pt 0 6pt; padding-top: 10pt; border-top: 1px solid #dcdce2; }
h3 { font-size: 12pt; margin: 14pt 0 4pt; }
h1, h2, h3 { break-after: avoid; }
p { margin: 0 0 7pt; }
ul, ol { margin: 0 0 7pt; padding-left: 16pt; }
li { margin-bottom: 4pt; }
p, li, tr { break-inside: avoid; }
table { width: 100%; border-collapse: collapse; margin: 0 0 9pt; font-size: 10pt; }
th, td { text-align: left; padding: 5pt 6pt 5pt 0; border-bottom: 1px solid #dcdce2; }
`

export const armarPagina = (paquete, comercio) => `<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><title>Manual de ${escapar(comercio)}</title>
<style>${ESTILO}</style></head>
<body><p class="comercio">${escapar(comercio)}</p>
${aHtml(filtrar(leerManual(), paquete))}
</body></html>`

const NAVEGADORES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
]

function main() {
  const salir = (motivo) => {
    console.error(`No se armó el manual: ${motivo}`)
    process.exit(1)
  }
  const [paquete, comercio, carpeta] = process.argv.slice(2)
  if (!PAQUETES.includes(paquete) || !comercio || !carpeta)
    salir('uso: node entrega/manual.mjs <vidriera|mostrador|completo> "<Comercio>" <carpeta>')
  const navegador = NAVEGADORES.find((ruta) => existsSync(ruta))
  if (!navegador) salir('no encontré Edge ni Chrome.')

  mkdirSync(resolve(carpeta), { recursive: true })
  // Lo que Windows no acepta en el nombre de un archivo
  const salida = join(resolve(carpeta), `Manual - ${comercio.replace(/[<>:"/\\|?*]/g, '')}.pdf`)
  const temporal = mkdtempSync(join(tmpdir(), 'manual-'))
  try {
    rmSync(salida, { force: true })
    const pagina = join(temporal, 'manual.html')
    writeFileSync(pagina, armarPagina(paquete, comercio))
    execFileSync(
      navegador,
      [
        '--headless',
        '--disable-gpu',
        '--no-first-run',
        `--user-data-dir=${join(temporal, 'perfil')}`,
        '--no-pdf-header-footer',
        `--print-to-pdf=${salida}`,
        pathToFileURL(pagina).href,
      ],
      { stdio: 'ignore', timeout: 60_000 }
    )
  } finally {
    rmSync(temporal, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
  if (!existsSync(salida) || statSync(salida).size === 0) salir('el navegador no generó el PDF.')
  console.log(`Listo: ${salida}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
