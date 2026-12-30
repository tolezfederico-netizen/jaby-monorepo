import { getScheduleLines } from '@jaby/shared'
import type { WeeklyScheduleType } from '@jaby/shared'
import styles from './Block.module.css'

function ScheduleLines({ schedule }: { schedule: WeeklyScheduleType }) {
  return (
    <dl className={styles.lines}>
      {getScheduleLines(schedule).map(({ days, hours }) => (
        <div key={days}>
          <dt>{days}</dt>
          <dd>{hours}</dd>
        </div>
      ))}
    </dl>
  )
}

export default ScheduleLines
