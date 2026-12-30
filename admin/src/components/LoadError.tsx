import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import block from './Block.module.css'

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={block.value} role="alert">
      <p className={fields.error}>{message}</p>
      <button type="button" className={buttons.button} onClick={onRetry}>
        Reintentar
      </button>
    </div>
  )
}

export default LoadError
