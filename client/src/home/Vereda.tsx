import { Link } from 'react-router-dom'
import type { Question } from './storeTexts'
import styles from './Vereda.module.css'

// Las preguntas de siempre, plegadas
export function Preguntas({ questions }: { questions: Question[] }) {
  return (
    <section className={styles.preguntas} aria-labelledby="preguntas-title">
      <h2 id="preguntas-title" className={styles.title}>
        Lo que se pregunta en la cuadra
      </h2>
      {questions.map(({ q, a, link }) => (
        <details key={q} className={styles.pregunta}>
          <summary>{q}</summary>
          <p>
            {a}{' '}
            {link && (
              <Link to={link.to} className={styles.link}>
                {link.label}
              </Link>
            )}
          </p>
        </details>
      ))}
    </section>
  )
}
