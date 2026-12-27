import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getDistanceSale, normalizePhone, PHONE_HELP } from '@jaby/shared'
import Footer from '../components/Footer'
import PageHeader from '../components/PageHeader'
import { useRequestWithdrawal } from '../hooks/useRequestWithdrawal'
import { useStoreConfig } from '../hooks/useStoreConfig'
import styles from './WithdrawalPage.module.css'

/** Botón de arrepentimiento: sin registro ni otro trámite, y con el código en el momento. */
function WithdrawalPage() {
  const { data: config } = useStoreConfig()
  const sale = getDistanceSale(config)
  const request = useRequestWithdrawal()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (request.isPending) return
    setError(null)

    if (name.trim().length < 3) {
      setError('Ingresá tu nombre y apellido.')
      return
    }
    const normalizedPhone = normalizePhone(phone)
    if (!normalizedPhone) {
      setError(`Revisá el número de WhatsApp. ${PHONE_HELP}`)
      return
    }

    request.mutate(
      { name: name.trim(), phone: normalizedPhone, reference: reference.trim() },
      { onError: (failure) => setError(failure.message) }
    )
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className={styles.layout}>
      <PageHeader title="Arrepentimiento" />
      <main className={styles.page}>
        <section className={styles.card}>
          {request.data ? (
            <>
              <div role="status">
                <h2 className={styles.headline}>Solicitud registrada</h2>
                <p className={styles.code}>{request.data.code}</p>
                <p className={styles.text}>
                  Guardá este código: identifica tu solicitud. El Local se va a comunicar con vos
                  por WhatsApp para coordinar la devolución.
                </p>
              </div>
              <button
                type="button"
                className={styles.button}
                onClick={() => copyCode(request.data.code)}
              >
                {copied ? 'Código copiado' : 'Copiar código'}
              </button>
            </>
          ) : (
            <>
              <h2 className={styles.headline}>Botón de arrepentimiento</h2>
              <p className={styles.text}>
                {sale.applies ? `${sale.scope}, p` : 'P'}odés arrepentirte de tu compra dentro de
                los 10 días corridos desde que {sale.applies ? sale.receives : 'recibís'} los
                productos. No hace falta que te registres ni que hagas otro trámite.{' '}
                <Link to="/terminos">Ver las condiciones</Link>.
              </p>

              <form className={styles.form} onSubmit={handleSubmit} noValidate>
                <label className={styles.field}>
                  Nombre y apellido
                  <input
                    className={styles.input}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                    maxLength={120}
                    required
                    disabled={request.isPending}
                  />
                </label>
                <label className={styles.field}>
                  WhatsApp
                  <input
                    className={styles.input}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    type="tel"
                    autoComplete="tel"
                    placeholder="11 2345-6789"
                    maxLength={30}
                    required
                    disabled={request.isPending}
                  />
                  <span className={styles.hint}>El mismo con el que hiciste la reserva.</span>
                </label>
                <label className={styles.field}>
                  Número de reserva (opcional)
                  <input
                    className={styles.input}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    inputMode="numeric"
                    placeholder="#0012"
                    maxLength={40}
                    disabled={request.isPending}
                  />
                </label>

                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
                <button type="submit" className={styles.button} disabled={request.isPending}>
                  {request.isPending ? 'Enviando…' : 'Enviar solicitud'}
                </button>
              </form>
            </>
          )}
        </section>
      </main>
      <Footer />
    </div>
  )
}

export default WithdrawalPage
