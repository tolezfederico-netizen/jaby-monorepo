import type { ReactNode } from 'react'
import { useCategories } from '../hooks/useCategories'
import { PRODUCTS } from '../lib/sections'
import SectionHeader from './SectionHeader'

/** Título y pestañas de Productos. En Categorías, el número es cuántas faltan definir. */
function ProductsHeader({ summary, aside }: { summary: string; aside?: ReactNode }) {
  const { data: categories } = useCategories()
  const undefinedCount = categories?.filter((category) => !category.age_restriction).length
  const tabs = PRODUCTS.tabs?.map((tab) =>
    tab.to === '/categories' ? { ...tab, count: undefinedCount } : tab
  )
  return <SectionHeader title={PRODUCTS.label} tabs={tabs} summary={summary} aside={aside} />
}

export default ProductsHeader
