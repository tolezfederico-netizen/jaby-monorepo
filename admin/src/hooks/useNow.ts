import { useEffect, useState } from 'react'

/** La hora, al día cada minuto: las esperas avanzan aunque no llegue nada nuevo. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}
