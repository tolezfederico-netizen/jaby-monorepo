import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCategories } from '../hooks/useCategories'
import { useApplyCatalogSheet } from '../hooks/useCatalogSheet'
import { useAllProducts } from '../hooks/useProducts'
import {
  compareSheet,
  fieldTitle,
  type Field,
  type Sheet,
  type SheetChange,
  type Value,
} from '../lib/catalogSheet'
import { downloadSheet, readSheet } from '../lib/catalogSheetFile'
import { formatPrice } from '../lib/prices'
import { AlertIcon, CheckCircleIcon, CloseIcon } from './icons'
import base from './StockModal.module.css'
import prices from './PriceModal.module.css'
import styles from './SheetModal.module.css'

/** Con miles de filas, mostrarlas todas juntas traba la pantalla. */
const VISIBLE_STEP = 100

const countText = (count: number, one: string, many: string) =>
  `${count.toLocaleString('es-AR')} ${count === 1 ? one : many}`

function formatValue(field: Field, value: Value): string {
  if (value === null) return field === 'stock' ? 'sin control' : 'vacío'
  return field === 'price' ? formatPrice(Number(value)) : String(value)
}

const getMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Algo falló. Intentá de nuevo.'

interface SheetModalProps {
  onClose: () => void
}

function SheetModal({ onClose }: SheetModalProps) {
  const { data: products, refetch: refetchProducts } = useAllProducts()
  const { data: categories, refetch: refetchCategories } = useCategories()
  const applySheet = useApplyCatalogSheet()
  const fileInput = useRef<HTMLInputElement>(null)

  const [busy, setBusy] = useState<'download' | 'read' | null>(null)
  const [upload, setUpload] = useState<{ fileName: string; sheet: Sheet } | null>(null)
  // Solo lo que se tildó o destildó a mano: el resto sigue su estado inicial
  const [decisions, setDecisions] = useState<Map<string, boolean>>(new Map())
  const [visible, setVisible] = useState(VISIBLE_STEP)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isPending = applySheet.isPending

  const close = useCallback(() => {
    if (!isPending) onClose()
  }, [isPending, onClose])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  /** Recién leídos: la lista de la pantalla puede tener varios minutos. */
  const fetchCatalog = async () => {
    const [freshProducts, freshCategories] = await Promise.all([
      refetchProducts(),
      refetchCategories(),
    ])
    if (freshProducts.isError || freshCategories.isError) {
      throw new Error('No se pudieron leer los productos. Revisá la conexión e intentá de nuevo.')
    }
    return { products: freshProducts.data ?? [], categories: freshCategories.data ?? [] }
  }

  const handleDownload = async () => {
    setBusy('download')
    setError(null)
    setDone(null)
    try {
      const catalog = await fetchCatalog()
      await downloadSheet(
        catalog.products.filter((product) => !product.deleted_at),
        catalog.categories
      )
    } catch (err) {
      setError(getMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Para poder elegir de nuevo el mismo archivo, corregido
    event.target.value = ''
    if (!file) return
    setBusy('read')
    setError(null)
    setDone(null)
    try {
      const sheet = await readSheet(file)
      await fetchCatalog()
      setDecisions(new Map())
      setVisible(VISIBLE_STEP)
      setUpload({ fileName: file.name, sheet })
    } catch (err) {
      setUpload(null)
      setError(getMessage(err))
    } finally {
      setBusy(null)
    }
  }

  // Se vuelve a comparar si cambian los productos: la vista previa siempre muestra el valor de hoy
  const comparison = useMemo(
    () =>
      upload && products && categories ? compareSheet(upload.sheet, products, categories) : null,
    [upload, products, categories]
  )

  // Primero lo que hay que mirar
  const changes = useMemo(() => {
    const rank = (change: SheetChange) => (change.isConflict ? 0 : change.warning ? 1 : 2)
    return [...(comparison?.changes ?? [])].sort((a, b) => rank(a) - rank(b))
  }, [comparison])
  const created = comparison?.created ?? []

  const isChecked = (key: string, initial = true) => decisions.get(key) ?? initial
  const toggle = (key: string, checked: boolean) =>
    setDecisions((prev) => new Map(prev).set(key, checked))

  const chosenChanges = changes.filter((change) => isChecked(change.key, !change.isConflict))
  const chosenCreated = created.filter((product) => isChecked(product.key))
  const changedCount = new Set(chosenChanges.map((change) => change.productId)).size
  const isNothingChosen = changedCount + chosenCreated.length === 0
  const total = changes.length + created.length

  const handleApply = async () => {
    if (isNothingChosen || isPending) return
    setError(null)
    try {
      await applySheet.mutateAsync({ changes: chosenChanges, created: chosenCreated })
      const parts = [
        changedCount > 0 &&
          countText(changedCount, 'producto actualizado', 'productos actualizados'),
        chosenCreated.length > 0 &&
          `${countText(chosenCreated.length, 'producto nuevo', 'productos nuevos')} en Pausados: subí la foto y activalo${chosenCreated.length === 1 ? '' : 's'}`,
      ].filter(Boolean)
      setDone(
        `Listo: ${parts.join(' y ')}.${
          chosenChanges.some((change) => change.field === 'price')
            ? ' Los precios se pueden deshacer desde Precios → Historial.'
            : ''
        }${comparison?.leftOut ? ' Para seguir con el resto, subí de nuevo la misma planilla.' : ''}`
      )
      setUpload(null)
    } catch (err) {
      setError(getMessage(err))
    }
  }

  const visibleChanges = changes.slice(0, visible)
  const visibleCreated = created.slice(0, visible)
  const hidden = total - visibleChanges.length - visibleCreated.length

  return createPortal(
    // Con una planilla a medio revisar, tocar afuera no la descarta
    <div className={base.overlay} onClick={upload ? undefined : close}>
      <div
        className={`${base.modal} ${prices.modal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={base.header}>
          <h2 id="sheet-title" className={base.title}>
            Planilla de Excel
          </h2>
          <button
            type="button"
            className={base.close}
            onClick={close}
            disabled={isPending}
            aria-label="Cerrar"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className={base.body}>
          {done && (
            <p className={base.success} role="status">
              <CheckCircleIcon size={16} />
              {done}
            </p>
          )}

          <input
            ref={fileInput}
            type="file"
            accept=".xlsx"
            hidden
            aria-label="Planilla editada"
            onChange={(event) => void handleFile(event)}
          />

          {!upload || !comparison ? (
            <>
              <div className={base.group}>
                <span className={base.label}>1. Bajá la planilla y editala</span>
                <span className={base.hint}>
                  Trae todos tus productos, con marca, categoría, precio y stock. Para sumar uno
                  nuevo, agregá una fila al final.
                </span>
                <button
                  type="button"
                  className={base.secondary}
                  onClick={() => void handleDownload()}
                  disabled={busy !== null}
                >
                  {busy === 'download' ? 'Preparando...' : 'Bajar planilla'}
                </button>
              </div>
              <div className={base.group}>
                <span className={base.label}>2. Subila</span>
                <span className={base.hint}>
                  Antes de guardar vas a ver qué cambia. Una celda vacía o una fila borrada no
                  cambian nada.
                </span>
                <button
                  type="button"
                  className={`${base.primary} ${styles.upload}`}
                  onClick={() => fileInput.current?.click()}
                  disabled={busy !== null}
                >
                  {busy === 'read' ? 'Leyendo...' : 'Subir planilla editada'}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className={`${base.text} ${styles.fileName}`}>
                {upload.fileName}
                <button
                  type="button"
                  className={base.link}
                  onClick={() => fileInput.current?.click()}
                  disabled={busy !== null || isPending}
                >
                  {busy === 'read' ? 'Leyendo...' : 'Subir otra'}
                </button>
              </p>

              {comparison.missingCategories.length > 0 && (
                <div className={base.notice}>
                  {comparison.missingCategories.length === 1
                    ? 'No existe esta categoría: '
                    : 'No existen estas categorías: '}
                  <strong>
                    {comparison.missingCategories
                      .map(({ name, rows }) => `${name} (${countText(rows, 'fila', 'filas')})`)
                      .join(', ')}
                  </strong>
                  .{' '}
                  {comparison.missingCategories.length === 1
                    ? 'Creala en Categorías, donde se elige si es'
                    : 'Crealas en Categorías, donde se elige si son'}{' '}
                  para mayores de 18, y volvé a subir la planilla. Esas filas no se aplican.
                </div>
              )}

              {comparison.problems.length > 0 && (
                <details className={styles.problems} open={comparison.problems.length <= 5}>
                  <summary>
                    {countText(comparison.problems.length, 'dato', 'datos')} para corregir. No se
                    {comparison.problems.length === 1 ? ' aplica' : ' aplican'}
                  </summary>
                  <ul>
                    {comparison.problems.slice(0, VISIBLE_STEP).map((problem, index) => (
                      <li key={index}>
                        <strong>
                          Fila {problem.row}, {problem.name}:
                        </strong>{' '}
                        {problem.message}
                      </li>
                    ))}
                    {comparison.problems.length > VISIBLE_STEP && (
                      <li>
                        Y {(comparison.problems.length - VISIBLE_STEP).toLocaleString('es-AR')} más.
                      </li>
                    )}
                  </ul>
                </details>
              )}

              {total === 0 && (
                <p className={base.text}>
                  No hay cambios para aplicar. Si editaste la planilla, fijate que la hayas guardado
                  antes de subirla.
                </p>
              )}

              {visibleChanges.length > 0 && (
                <div className={base.group}>
                  <span className={base.label}>
                    {countText(changes.length, 'cambio', 'cambios')}
                  </span>
                  <span className={base.hint}>Destildá lo que no quieras cambiar.</span>
                  <ul className={prices.items}>
                    {visibleChanges.map((change) => {
                      const checked = isChecked(change.key, !change.isConflict)
                      return (
                        <li key={change.key}>
                          <label className={`${prices.item} ${checked ? '' : prices.itemExcluded}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isPending}
                              onChange={() => toggle(change.key, !checked)}
                            />
                            <span className={styles.change}>
                              <span>
                                {change.name}
                                {change.description && ` · ${change.description}`}
                              </span>
                              <span>
                                {fieldTitle(change.field)}:{' '}
                                {formatValue(change.field, change.before)} →{' '}
                                <strong>{formatValue(change.field, change.after)}</strong>
                              </span>
                              {change.isConflict && (
                                <small>También cambió acá después de bajar la planilla.</small>
                              )}
                              {change.warning && (
                                <small>{change.warning}. Fijate que esté bien escrito.</small>
                              )}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {visibleCreated.length > 0 && (
                <div className={base.group}>
                  <span className={base.label}>
                    {countText(created.length, 'producto nuevo', 'productos nuevos')}
                  </span>
                  <span className={base.hint}>
                    Entran pausados, sin foto. No se ven en la tienda hasta que los actives.
                  </span>
                  <ul className={prices.items}>
                    {visibleCreated.map(({ key, category, note, sent }) => {
                      const checked = isChecked(key)
                      return (
                        <li key={key}>
                          <label className={`${prices.item} ${checked ? '' : prices.itemExcluded}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isPending}
                              onChange={() => toggle(key, !checked)}
                            />
                            <span className={styles.change}>
                              <span>
                                {sent.name}
                                {sent.description && ` · ${sent.description}`}
                              </span>
                              <span>
                                {[
                                  sent.brand,
                                  category,
                                  sent.stock === undefined ? null : `Stock ${sent.stock}`,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                              {note && <small>{note}</small>}
                            </span>
                            <strong className={prices.itemPrice}>{formatPrice(sent.price)}</strong>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {hidden > 0 && (
                <div className={base.group}>
                  <span className={base.hint}>
                    {hidden === 1
                      ? 'Falta mostrar 1 fila, que también se aplica.'
                      : `Faltan mostrar ${hidden.toLocaleString('es-AR')} filas, que también se aplican.`}
                  </span>
                  <button
                    type="button"
                    className={base.secondary}
                    onClick={() => setVisible((prev) => prev + VISIBLE_STEP * 5)}
                  >
                    Mostrar más
                  </button>
                </div>
              )}

              {comparison.leftOut > 0 && (
                <p className={base.hint}>
                  Son demasiados para una sola vez:{' '}
                  {countText(comparison.leftOut, 'producto queda', 'productos quedan')} para
                  después. Al terminar, subí de nuevo la misma planilla.
                </p>
              )}
              {comparison.alreadyLoaded > 0 && (
                <p className={base.hint}>
                  {comparison.alreadyLoaded === 1
                    ? '1 fila sin código es de un producto que ya está cargado. Para cambiarlo'
                    : `${comparison.alreadyLoaded.toLocaleString('es-AR')} filas sin código son de productos que ya están cargados. Para cambiarlos`}
                  , bajá una planilla nueva.
                </p>
              )}
              {comparison.cleared > 0 && (
                <p className={base.hint}>
                  {countText(comparison.cleared, 'celda vaciada', 'celdas vaciadas')}: esos datos
                  quedan como están. Para borrarlos, editá el producto.
                </p>
              )}
            </>
          )}
        </div>

        {/* Fuera de la lista: con muchos cambios, al final no se vería */}
        {error && (
          <p className={`${base.error} ${styles.error}`} role="alert">
            <AlertIcon size={16} />
            {error}
          </p>
        )}

        {upload && total > 0 && (
          <div className={prices.footer}>
            <span className={base.hint}>
              Se guarda todo junto. Las reservas ya hechas no cambian.
            </span>
            <button
              type="button"
              className={base.primary}
              onClick={() => void handleApply()}
              disabled={isNothingChosen || isPending || busy !== null}
            >
              {isPending
                ? 'Guardando...'
                : isNothingChosen
                  ? 'Aplicar'
                  : `Aplicar a ${countText(changedCount + chosenCreated.length, 'producto', 'productos')}`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export default SheetModal
