// Se carga recién al bajar el Excel: la librería es pesada
import * as XLSX from 'xlsx-js-style'
import type { CustomerType } from '../hooks/useCustomers'
import { formatFullDate } from './formatDateTime'

/** Baja el Excel de clientes. */
export function downloadCustomers(customers: CustomerType[], fileName: string) {
  const headers = [
    'Nombre',
    'Teléfono',
    'Reservas (con canceladas)',
    'Última modalidad',
    'Última dirección',
    'Historial de direcciones',
    'Primera reserva',
    'Última reserva',
    'Acepta promociones',
  ]

  const colWidths = [25, 18, 25, 20, 30, 45, 25, 25, 20]

  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.total_orders,
    c.last_modality === 'delivery'
      ? 'Delivery'
      : c.last_modality === 'pickup'
        ? 'Retiro en local'
        : '',
    c.last_address ?? '',
    c.address_history.join(' / '),
    formatFullDate(c.first_seen_at),
    formatFullDate(c.last_seen_at),
    c.marketing_consent ? 'Sí' : 'No',
  ])

  const wsData = [headers, ...rows]
  const ws = XLSX.utils.aoa_to_sheet(wsData)

  // Anchos de columna
  ws['!cols'] = colWidths.map((w) => ({ wch: w }))

  const border = {
    top: { style: 'thin', color: { rgb: 'C0C8D0' } },
    bottom: { style: 'thin', color: { rgb: 'C0C8D0' } },
    left: { style: 'thin', color: { rgb: 'C0C8D0' } },
    right: { style: 'thin', color: { rgb: 'C0C8D0' } },
  }
  const headerStyle = {
    font: { bold: true, color: { rgb: 'FFFFFF' }, name: 'Calibri', sz: 11 },
    fill: { fgColor: { rgb: '1E3A5F' }, patternType: 'solid' },
    alignment: { horizontal: 'center', vertical: 'center' },
    border,
  }
  const getRowStyle = (color: string) => ({
    font: { name: 'Calibri', sz: 11 },
    fill: { fgColor: { rgb: color }, patternType: 'solid' },
    alignment: { vertical: 'center' },
    border,
  })
  const rowStyleEven = getRowStyle('F0F4F8')
  const rowStyleOdd = getRowStyle('FFFFFF')

  const totalRows = wsData.length
  const totalCols = headers.length

  for (let R = 0; R < totalRows; R++) {
    for (let C = 0; C < totalCols; C++) {
      const cellRef = XLSX.utils.encode_cell({ r: R, c: C })
      if (!ws[cellRef]) ws[cellRef] = { v: '', t: 's' }
      ws[cellRef].s = R === 0 ? headerStyle : R % 2 === 0 ? rowStyleEven : rowStyleOdd
    }
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Clientes')

  XLSX.writeFile(wb, fileName, { cellStyles: true })
}
