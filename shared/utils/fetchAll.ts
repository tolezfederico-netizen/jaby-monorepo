/** La API de Supabase devuelve hasta 1000 filas por vez (`max_rows`). */
export const API_PAGE_SIZE = 1000

type Page<T> = { data: T[] | null; error: { message: string } | null }

/**
 * Lee una consulta completa, de a tandas. `fetchPage` tiene que armar la consulta
 * de cero en cada llamada y desempatar el orden por algo único (el id): si no,
 * una fila puede repetirse o faltar entre tandas.
 */
export async function fetchAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + API_PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const page = data ?? []
    rows.push(...page)
    if (page.length < API_PAGE_SIZE) return rows
  }
}
