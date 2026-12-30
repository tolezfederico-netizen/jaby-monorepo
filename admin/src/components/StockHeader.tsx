import type { ReactNode } from 'react'
import { STOCK } from '../lib/sections'
import SectionHeader from './SectionHeader'

/** Título y pestañas de Stock. */
function StockHeader({ summary, aside }: { summary?: string; aside?: ReactNode }) {
  return <SectionHeader title={STOCK.label} tabs={STOCK.tabs} summary={summary} aside={aside} />
}

export default StockHeader
