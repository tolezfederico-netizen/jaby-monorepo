import { RouterProvider } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { router } from './router'
import { CartProvider } from './context/CartContext'
import PendingPaymentSync from './components/PendingPaymentSync'
import StoreBranding from './components/StoreBranding'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CartProvider>
        <StoreBranding />
        <PendingPaymentSync />
        <RouterProvider router={router} />
      </CartProvider>
    </QueryClientProvider>
  )
}

export default App
