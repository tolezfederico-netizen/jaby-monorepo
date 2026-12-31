import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: [
      '{client,admin}/src/**/*.test.{ts,tsx}',
      'shared/**/*.test.ts',
      'pruebas-sql/**/*.test.ts',
      'entrega/**/*.test.mjs',
    ],
    // Valores falsos: importar @jaby/shared crea el cliente de Supabase. Los tests no usan la red.
    env: {
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'test',
    },
  },
})
