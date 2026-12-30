import { useState } from 'react'
import { PRICES } from '../lib/sections'
import buttons from '../styles/buttons.module.css'
import SectionHeader from './SectionHeader'
import SheetModal from './SheetModal'

/** Título y pestañas de Precios, con la planilla a mano. */
function PricesHeader() {
  const [isSheetOpen, setIsSheetOpen] = useState(false)

  return (
    <>
      <SectionHeader
        title="Precios"
        tabs={PRICES.tabs}
        summary="Para cambiar varios juntos. De a uno se cambian en Productos."
        aside={
          <button type="button" className={buttons.button} onClick={() => setIsSheetOpen(true)}>
            Con Excel
          </button>
        }
      />
      {isSheetOpen && <SheetModal onClose={() => setIsSheetOpen(false)} />}
    </>
  )
}

export default PricesHeader
