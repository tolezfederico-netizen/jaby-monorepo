import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { isLowStock, type ProductType } from '@jaby/shared'
import { useUpdateProduct } from '../hooks/useProducts'
import { useChangeStock, useReservedUnits, type StockChange } from '../hooks/useStock'
import { AlertIcon, CheckCircleIcon, CloseIcon } from './icons'
import styles from './StockModal.module.css'

interface StockModalProps {
  product: ProductType
  threshold: number
  onClose: () => void
}

const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, 5)

function StockModal({ product, threshold, onClose }: StockModalProps) {
  const queryClient = useQueryClient()
  const changeStock = useChangeStock(product.id)
  const updateProduct = useUpdateProduct()
  const { data: reserved = 0 } = useReservedUnits(product.id)

  const [units, setUnits] = useState('1')
  const [total, setTotal] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const stock = product.stock ?? null
  const isControlled = stock !== null
  const busy = changeStock.isPending || updateProduct.isPending

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // La lista puede tener varios minutos, y las reservas descuentan solas
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] })
  }, [queryClient])

  const run = async (change: StockChange, getMessage: (left: number | null) => string) => {
    setMessage(null)
    setError(null)
    try {
      const left = await changeStock.mutateAsync(change)
      setUnits('1')
      setTotal('')
      setMessage(getMessage(left))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar. Intentá de nuevo.')
    }
  }

  const removeSoldOutMark = async () => {
    setMessage(null)
    setError(null)
    try {
      await updateProduct.mutateAsync({ id: product.id, payload: { is_out_of_stock: false } })
      setMessage('Ya no está marcado como agotado.')
    } catch {
      setError('No se pudo guardar. Intentá de nuevo.')
    }
  }

  const handleTotal = (event: React.FormEvent) => {
    event.preventDefault()
    if (total === '') return
    void run({ type: 'set', stock: Number(total) }, (left) => `Listo: el stock es de ${left}.`)
  }

  const stockClass =
    stock === 0 ? styles.stockOut : isLowStock(product, threshold) ? styles.stockLow : ''

  return createPortal(
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 id="stock-title" className={styles.title}>
            Stock de {product.name}
          </h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={18} />
          </button>
        </div>

        <div className={styles.body}>
          {isControlled ? (
            <p className={styles.current}>
              <strong className={stockClass}>{stock}</strong>{' '}
              {stock === 1 ? 'unidad para vender' : 'unidades para vender'}
            </p>
          ) : (
            <p className={styles.text}>
              Hoy no se controla: se puede reservar sin límite. Si cargás cuántas hay, cada reserva
              descuenta sola y en 0 la tienda lo muestra agotado.
            </p>
          )}

          {product.is_out_of_stock && (
            <div className={styles.notice}>
              <span>
                Está marcado como agotado: la tienda no deja reservarlo aunque tenga stock.
              </span>
              <button type="button" onClick={removeSoldOutMark} disabled={busy}>
                Quitar la marca
              </button>
            </div>
          )}

          {isControlled && (
            <div className={styles.group}>
              <label className={styles.label} htmlFor="stock-units">
                Cantidad
              </label>
              <div className={styles.row}>
                <input
                  id="stock-units"
                  type="text"
                  inputMode="numeric"
                  className={styles.input}
                  value={units}
                  onChange={(event) => setUnits(onlyDigits(event.target.value))}
                  onFocus={(event) => event.target.select()}
                  disabled={busy}
                />
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() =>
                    run({ type: 'add', units: Number(units) }, (left) => `Listo: hay ${left}.`)
                  }
                  disabled={busy || !Number(units)}
                >
                  Sumar
                </button>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() =>
                    run(
                      { type: 'sold', units: Number(units) },
                      (left) => `Venta descontada: ${left === 1 ? 'queda 1' : `quedan ${left}`}.`
                    )
                  }
                  disabled={busy || !Number(units)}
                >
                  Vendí en mostrador
                </button>
              </div>
            </div>
          )}

          <form className={styles.group} onSubmit={handleTotal}>
            <label className={styles.label} htmlFor="stock-total">
              {isControlled ? 'Corregir el total' : '¿Cuántas hay para vender?'}
            </label>
            <div className={styles.row}>
              <input
                id="stock-total"
                type="text"
                inputMode="numeric"
                className={styles.input}
                value={total}
                onChange={(event) => setTotal(onlyDigits(event.target.value))}
                placeholder={isControlled ? String(stock) : '0'}
                disabled={busy}
              />
              <button
                type="submit"
                className={isControlled ? styles.secondary : styles.primary}
                disabled={busy || total === ''}
              >
                {isControlled ? 'Guardar total' : 'Controlar stock'}
              </button>
            </div>
            {isControlled && reserved > 0 && (
              <span className={styles.hint}>
                Si contás en el local, no sumes{' '}
                {reserved === 1 ? 'la unidad reservada' : `las ${reserved} unidades reservadas`} que
                todavía no se {reserved === 1 ? 'entregó' : 'entregaron'}: ya se{' '}
                {reserved === 1 ? 'descontó' : 'descontaron'}.
              </span>
            )}
          </form>

          {error && (
            <p className={styles.error} role="alert">
              <AlertIcon size={16} />
              {error}
            </p>
          )}
          {message && (
            <p className={styles.success} role="status">
              <CheckCircleIcon size={16} />
              {message}
            </p>
          )}

          {isControlled && (
            <button
              type="button"
              className={styles.link}
              onClick={() => run({ type: 'set', stock: null }, () => 'El stock ya no se controla.')}
              disabled={busy}
            >
              Dejar de controlar el stock
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

export default StockModal
