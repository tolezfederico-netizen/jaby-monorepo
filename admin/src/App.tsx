import { RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { router } from './router'
import StoreBranding from './components/StoreBranding'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <StoreBranding />
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export default App
