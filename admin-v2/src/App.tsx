import { RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { router } from './router'
import ToastProvider from './components/ToastProvider'
import StoreBranding from './components/StoreBranding'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <StoreBranding />
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  )
}

export default App
