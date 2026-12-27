/** El mensaje para el cliente que mandó la Edge Function, o `fallback` si no hubo respuesta. */
export async function getFunctionErrorMessage(
  error: { context?: { json?: () => Promise<unknown> } },
  fallback: string
): Promise<string> {
  try {
    const body = (await error.context?.json?.()) as { error?: unknown } | null | undefined
    return typeof body?.error === 'string' && body.error ? body.error : fallback
  } catch {
    return fallback
  }
}
