// "09:30:00" → "09:30"
export function formatHour(time: string | null | undefined): string {
  if (!time) return ''
  return time.slice(0, 5)
}
