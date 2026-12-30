import styles from './Switch.module.css'

interface SwitchProps {
  isOn: boolean
  /** Lo que se lee al lado. */
  text: string
  /** Para el lector de pantalla, si el texto solo no alcanza. */
  label?: string
  disabled?: boolean
  onChange: () => void
}

function Switch({ isOn, text, label, disabled, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      className={`${styles.switch} ${isOn ? styles.on : ''}`}
      disabled={disabled}
      onClick={onChange}
    >
      <span className={styles.track} aria-hidden="true" />
      {text}
    </button>
  )
}

export default Switch
