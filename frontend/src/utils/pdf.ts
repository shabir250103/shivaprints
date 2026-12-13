/**
 * PDF generation utility for invoices and quotations.
 * Uses jsPDF + jspdf-autotable (both already installed).
 * Generates professional A4 GST-compliant documents.
 */
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { resolveMediaUrl } from '../api/client'

export interface CompanyInfo {
  company_name: string
  address: string
  gstin: string
  contact_number: string
  email: string
  company_logo_url?: string
  digital_signature_url?: string
  authorized_person_name: string
  authorized_person_designation: string
  terms_and_conditions: string
  bank_name?: string
  bank_account_number?: string
  bank_ifsc?: string
}

export interface InvoiceLineItem {
  description: string
  details?: string
  hsn_sac?: string
  quantity: number | string
  unit_price: string | number
  amount: string | number
}

export interface InvoiceData {
  invoice_no: string
  invoice_date: string
  order_reference?: string
  terms?: string
  due_date?: string | null
  subject?: string
  round_off?: string | number
  customer_name_snapshot?: string
  customer_name?: string
  customer_address_snapshot?: string
  customer_gstin_snapshot?: string
  customer_contact_snapshot?: string
  subtotal: string | number
  discount: string | number
  taxable_amount: string | number
  gst_percent: string | number
  gst_amount: string | number
  cgst_amount: string | number
  sgst_amount: string | number
  grand_total: string | number
  amount_in_words: string
  payment_status: string
  is_igst_applicable: boolean
  notes?: string
  terms_snapshot?: string
  authorized_person_snapshot?: string
  authorized_designation_snapshot?: string
  signature_url?: string
  company_logo_url?: string
  company_name_snapshot?: string
  company_address_snapshot?: string
  company_gstin_snapshot?: string
  company_contact_snapshot?: string
  company_email_snapshot?: string
  line_items?: InvoiceLineItem[]
  company?: CompanyInfo | null
}

export interface QuotationItem {
  description: string
  quantity: string | number
  unit_price: string | number
}

export interface QuotationData {
  quotation_number: string
  quotation_date: string
  valid_until?: string | null
  status: string
  customer_name: string
  contact_number?: string | null
  billing_address?: string | null
  items: QuotationItem[]
  discount: string | number
  gst_percent: string | number
  totals?: {
    subtotal: string
    taxable_amount: string
    gst_amount: string
    grand_total: string
  }
  notes?: string | null
  terms?: string | null
  company?: CompanyInfo | null
}

// Colors
const PRIMARY = [239, 108, 62] as [number, number, number]   // #EF6C3E (brand orange)
const DARK = [23, 33, 43] as [number, number, number]         // #17212B (sidebar)
const LIGHT_GRAY = [248, 248, 248] as [number, number, number]
const MID_GRAY = [220, 220, 220] as [number, number, number]

const fmt = (v: string | number) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fmtNum = (v: string | number) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (v: string | number) => `${Number(v).toFixed(2)}%`

const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh',
}

export function getPlaceOfSupply(customerGstin?: string, companyGstin?: string): string {
  const gstin = (customerGstin && customerGstin.length >= 2 ? customerGstin : companyGstin) || ''
  const code = gstin.slice(0, 2)
  if (code && GST_STATE_CODES[code]) {
    return `${GST_STATE_CODES[code]} (${code})`
  }
  return 'Tamil Nadu (33)'
}

export function formatInvoiceDate(dateStr?: string): string {
  if (!dateStr) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr)
  if (match) return `${match[3]}/${match[2]}/${match[1]}`
  return dateStr
}

async function loadImageAsBase64(url: string): Promise<string | null> {
  try {
    const response = await fetch(url)
    const blob = await response.blob()
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result as string)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

function getImageFormat(dataUrl: string): string {
  if (dataUrl.includes('image/png')) return 'PNG'
  if (dataUrl.includes('image/jpg') || dataUrl.includes('image/jpeg')) return 'JPEG'
  return 'PNG'
}

function addCompanyHeader(doc: jsPDF, company: CompanyInfo | null | undefined, logoBase64: string | null) {
  const pageWidth = doc.internal.pageSize.getWidth()

  // Header background
  doc.setFillColor(...DARK)
  doc.rect(0, 0, pageWidth, 38, 'F')

  let xLogo = 14
  if (logoBase64) {
    try {
      const fmt = getImageFormat(logoBase64)
      doc.addImage(logoBase64, fmt, 14, 4, 30, 30)
      xLogo = 48
    } catch {
      // skip logo if error
    }
  }

  // Company name
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  const name = company?.company_name || 'Company Name'
  doc.text(name, xLogo, 14)

  // Company details
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(200, 200, 200)
  const details = [
    company?.address || '',
    company?.gstin ? `GSTIN: ${company.gstin}` : '',
    [company?.contact_number, company?.email].filter(Boolean).join(' | '),
  ].filter(Boolean)
  let yDetail = 20
  for (const line of details) {
    doc.text(line, xLogo, yDetail)
    yDetail += 4.5
  }
  doc.setTextColor(0, 0, 0)
}

function addInvoiceTitle(doc: jsPDF, title: string, number: string, date: string) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const y = 46

  // Title box on right
  doc.setFillColor(...PRIMARY)
  doc.roundedRect(pageWidth - 80, y - 2, 76, 14, 2, 2, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.text(title, pageWidth - 42, y + 7, { align: 'center' })

  // Number and date on left
  doc.setTextColor(...DARK)
  doc.setFontSize(10)
  doc.text(`${number}`, 14, y + 5)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100, 100, 100)
  doc.text(`Date: ${date}`, 14, y + 11)
}

function addPartyBox(doc: jsPDF, label: string, name: string, address: string, gstin: string, contact: string, x: number, y: number, w: number) {
  doc.setFillColor(...LIGHT_GRAY)
  doc.roundedRect(x, y, w, 36, 2, 2, 'F')
  doc.setDrawColor(...MID_GRAY)
  doc.roundedRect(x, y, w, 36, 2, 2, 'S')

  doc.setFontSize(7)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY)
  doc.text(label, x + 3, y + 5)

  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...DARK)
  doc.text(name, x + 3, y + 11, { maxWidth: w - 6 })

  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(60, 60, 60)
  const lines = doc.splitTextToSize(address, w - 6)
  doc.text(lines.slice(0, 3), x + 3, y + 18)

  if (gstin) {
    doc.setFont('helvetica', 'bold')
    doc.text(`GSTIN: ${gstin}`, x + 3, y + 31)
    doc.setFont('helvetica', 'normal')
  }
  if (contact) {
    doc.text(contact, x + 3, gstin ? y + 35 : y + 31)
  }
}

async function addSignatureSection(
  doc: jsPDF, 
  sigBase64: string | null,
  authorizedName: string,
  designation: string,
  startY: number
) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const sigX = pageWidth - 76
  const sigW = 72

  doc.setDrawColor(...MID_GRAY)
  doc.setFillColor(250, 250, 250)
  doc.roundedRect(sigX, startY, sigW, 32, 2, 2, 'FS')

  doc.setFontSize(7)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PRIMARY)
  doc.text('AUTHORISED SIGNATORY', sigX + sigW / 2, startY + 4, { align: 'center' })

  if (sigBase64) {
    try {
      const imgFmt = getImageFormat(sigBase64)
      doc.addImage(sigBase64, imgFmt, sigX + 8, startY + 7, 56, 14)
    } catch {
      // Skip if error
    }
  }

  doc.setDrawColor(...MID_GRAY)
  doc.line(sigX + 4, startY + 25, sigX + sigW - 4, startY + 25)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...DARK)
  doc.text(authorizedName, sigX + sigW / 2, startY + 29, { align: 'center' })
  if (designation) {
    doc.setFontSize(7)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(100, 100, 100)
    doc.text(designation, sigX + sigW / 2, startY + 33, { align: 'center' })
  }
}

function addFooter(doc: jsPDF, terms: string) {
  const pageHeight = doc.internal.pageSize.getHeight()
  const pageWidth = doc.internal.pageSize.getWidth()
  const y = pageHeight - 20

  doc.setFillColor(...DARK)
  doc.rect(0, y, pageWidth, 20, 'F')
  doc.setTextColor(180, 180, 180)
  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  if (terms) {
    const termsLines = doc.splitTextToSize(`Terms: ${terms}`, pageWidth - 28)
    doc.text(termsLines.slice(0, 2), 14, y + 6)
  }
  doc.setTextColor(100, 100, 100)
  doc.text('This is a computer-generated document.', pageWidth / 2, y + 16, { align: 'center' })
}

export async function generateInvoicePDF(invoiceData: InvoiceData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 10
  const contentW = pageWidth - margin * 2
  const borderColor: [number, number, number] = [170, 175, 180]
  const headerBg: [number, number, number] = [242, 244, 247]
  const company = invoiceData.company

  // Load images in parallel
  const logoUrl = company?.company_logo_url || invoiceData.company_logo_url || ''
  const sigUrl = company?.digital_signature_url || invoiceData.signature_url || ''
  const [logoBase64, sigBase64] = await Promise.all([
    logoUrl ? loadImageAsBase64(resolveMediaUrl(logoUrl)) : Promise.resolve(null),
    sigUrl ? loadImageAsBase64(resolveMediaUrl(sigUrl)) : Promise.resolve(null),
  ])

  const companyName = company?.company_name || invoiceData.company_name_snapshot || 'LIBIN PRINTS'
  const companyAddr = company?.address || invoiceData.company_address_snapshot || ''
  const companyGstin = company?.gstin || invoiceData.company_gstin_snapshot || ''
  const companyContact = company?.contact_number || invoiceData.company_contact_snapshot || ''
  const companyEmail = company?.email || invoiceData.company_email_snapshot || ''

  const customerName = invoiceData.customer_name_snapshot || invoiceData.customer_name || ''
  const customerAddr = invoiceData.customer_address_snapshot || ''
  const customerGstin = invoiceData.customer_gstin_snapshot || ''
  const customerContact = invoiceData.customer_contact_snapshot || ''

  const formattedDate = formatInvoiceDate(invoiceData.invoice_date)
  const formattedDueDate = formatInvoiceDate(invoiceData.due_date || invoiceData.invoice_date)
  const placeOfSupply = getPlaceOfSupply(customerGstin, companyGstin)

  let y = margin

  // 1. Header section (Logo + Company details on left, TAX INVOICE on right)
  const headerTop = y
  let xText = margin + 4
  if (logoBase64) {
    try {
      const imgFmt = getImageFormat(logoBase64)
      doc.addImage(logoBase64, imgFmt, margin + 4, y + 3, 24, 28)
      xText = margin + 32
    } catch {
      // skip logo if error
    }
  }

  let cy = y + 7
  doc.setTextColor(20, 20, 20)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(companyName.toUpperCase(), xText, cy)
  cy += 4.5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(40, 40, 40)
  const companyLines: string[] = []
  if (companyAddr) companyLines.push(...doc.splitTextToSize(companyAddr, 95))
  if (companyGstin) companyLines.push(`GSTIN ${companyGstin}`)
  if (companyContact) companyLines.push(companyContact)
  if (companyEmail) companyLines.push(companyEmail)

  for (const line of companyLines) {
    doc.text(line, xText, cy)
    cy += 3.8
  }

  const headerH = Math.max(34, cy - headerTop + 3)

  // TAX INVOICE title on right
  doc.setFont('times', 'normal')
  doc.setFontSize(22)
  doc.setTextColor(20, 20, 20)
  doc.text('TAX INVOICE', margin + contentW - 4, headerTop + headerH - 5, { align: 'right' })

  doc.setDrawColor(...borderColor)
  doc.rect(margin, headerTop, contentW, headerH, 'S')
  y = headerTop + headerH

  // 2. Invoice metadata & Place of Supply
  const halfW = contentW / 2
  const metaRows: [string, string][] = [
    ['#', invoiceData.invoice_no],
    ['Invoice Date', formattedDate],
    ['Terms', invoiceData.terms || (invoiceData.order_reference ? `Order Ref: ${invoiceData.order_reference}` : 'Due on Receipt')],
    ['Due Date', formattedDueDate],
  ]
  if (invoiceData.order_reference && invoiceData.terms) {
    metaRows.push(['Order Number', invoiceData.order_reference])
  }
  const metaH = metaRows.length * 4.8 + 4
  doc.rect(margin, y, halfW, metaH, 'S')
  doc.rect(margin + halfW, y, halfW, metaH, 'S')

  let my = y + 5.5
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(60, 60, 60)
    doc.text(label, margin + 3, my)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(20, 20, 20)
    doc.text(`: ${val}`, margin + 36, my)
    my += 4.8
  }

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(60, 60, 60)
  doc.text('Place Of Supply', margin + halfW + 3, y + 5.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(20, 20, 20)
  doc.text(`: ${placeOfSupply}`, margin + halfW + 42, y + 5.5)
  y += metaH

  // 3. Bill To / Ship To
  const partyHeaderH = 6.5
  doc.setFillColor(...headerBg)
  doc.rect(margin, y, halfW, partyHeaderH, 'FD')
  doc.rect(margin + halfW, y, halfW, partyHeaderH, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(40, 40, 40)
  doc.text('Bill To', margin + 3, y + 4.5)
  doc.text('Ship To', margin + halfW + 3, y + 4.5)
  y += partyHeaderH

  const billAddrLines = customerAddr ? doc.splitTextToSize(customerAddr, halfW - 6) : []
  const billLinesCount = 1 + billAddrLines.length + (customerGstin ? 1 : 0) + (customerContact ? 1 : 0)
  const partyBodyH = Math.max(22, billLinesCount * 4 + 6)

  doc.rect(margin, y, halfW, partyBodyH, 'S')
  doc.rect(margin + halfW, y, halfW, partyBodyH, 'S')

  // Bill To content
  let by = y + 5
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(26, 86, 219)
  doc.text(customerName || 'Customer', margin + 3, by, { maxWidth: halfW - 6 })
  by += 4.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(40, 40, 40)
  for (const line of billAddrLines.slice(0, 4)) {
    doc.text(line, margin + 3, by)
    by += 3.8
  }
  if (customerContact) {
    doc.text(customerContact, margin + 3, by)
    by += 3.8
  }
  if (customerGstin) {
    doc.text(`GSTIN ${customerGstin}`, margin + 3, by)
  }

  // Ship To content
  let syShip = y + 5
  for (const line of billAddrLines.slice(0, 4)) {
    doc.text(line, margin + halfW + 3, syShip)
    syShip += 3.8
  }
  if (!billAddrLines.length && customerName) {
    doc.text(customerName, margin + halfW + 3, syShip)
    syShip += 3.8
  }
  if (customerGstin) {
    doc.text(`GSTIN ${customerGstin}`, margin + halfW + 3, syShip)
  }
  y += partyBodyH

  // 4. Line Items Table with HSN/SAC & CGST/SGST (or IGST) columns
  const lineItems = invoiceData.line_items?.length ? invoiceData.line_items : [{
    description: 'Printing Services',
    details: invoiceData.order_reference || '',
    hsn_sac: '998912',
    quantity: 1,
    unit_price: invoiceData.subtotal,
    amount: invoiceData.subtotal,
  }]

  const gstPct = Number(invoiceData.gst_percent || 0)
  const halfGst = gstPct / 2
  const isIGST = invoiceData.is_igst_applicable
  const subtotalNum = Number(invoiceData.subtotal || 0)
  const taxableNum = Number(invoiceData.taxable_amount || 0)
  const taxScale = subtotalNum > 0 ? taxableNum / subtotalNum : 1

  const headRows = isIGST
    ? [
        [
          { content: '#', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const } },
          { content: 'Item & Description', rowSpan: 2, styles: { valign: 'middle' as const } },
          { content: 'HSN/SAC', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const } },
          { content: 'Qty', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
          { content: 'Rate', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
          { content: 'IGST', colSpan: 2, styles: { halign: 'center' as const } },
          { content: 'Amount', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
        ],
        [
          { content: '%', styles: { halign: 'right' as const } },
          { content: 'Amt', styles: { halign: 'right' as const } },
        ],
      ]
    : [
        [
          { content: '#', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const } },
          { content: 'Item & Description', rowSpan: 2, styles: { valign: 'middle' as const } },
          { content: 'HSN/SAC', rowSpan: 2, styles: { halign: 'center' as const, valign: 'middle' as const } },
          { content: 'Qty', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
          { content: 'Rate', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
          { content: 'CGST', colSpan: 2, styles: { halign: 'center' as const } },
          { content: 'SGST', colSpan: 2, styles: { halign: 'center' as const } },
          { content: 'Amount', rowSpan: 2, styles: { halign: 'right' as const, valign: 'middle' as const } },
        ],
        [
          { content: '%', styles: { halign: 'right' as const } },
          { content: 'Amt', styles: { halign: 'right' as const } },
          { content: '%', styles: { halign: 'right' as const } },
          { content: 'Amt', styles: { halign: 'right' as const } },
        ],
      ]

  const bodyRows = lineItems.map((item, i) => {
    const lineAmt = Number(item.amount || 0)
    const taxableLine = lineAmt * taxScale
    const desc = item.details ? `${item.description}\n${item.details}` : item.description
    if (isIGST) {
      const igstAmt = (taxableLine * gstPct) / 100
      return [
        i + 1,
        desc,
        item.hsn_sac || '998912',
        fmtNum(item.quantity),
        fmtNum(item.unit_price),
        `${gstPct}%`,
        fmtNum(igstAmt),
        fmtNum(lineAmt),
      ]
    }
    const cgstAmt = (taxableLine * halfGst) / 100
    const sgstAmt = (taxableLine * halfGst) / 100
    return [
      i + 1,
      desc,
      item.hsn_sac || '998912',
      fmtNum(item.quantity),
      fmtNum(item.unit_price),
      `${halfGst}%`,
      fmtNum(cgstAmt),
      `${halfGst}%`,
      fmtNum(sgstAmt),
      fmtNum(lineAmt),
    ]
  })

  autoTable(doc, {
    startY: y,
    head: headRows,
    body: bodyRows,
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      textColor: [30, 30, 30],
      lineColor: borderColor,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: headerBg,
      textColor: [30, 30, 30],
      fontStyle: 'bold',
      fontSize: 7.5,
      lineColor: borderColor,
      lineWidth: 0.2,
    },
    columnStyles: isIGST
      ? {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 18, halign: 'center' },
          3: { cellWidth: 16, halign: 'right' },
          4: { cellWidth: 18, halign: 'right' },
          5: { cellWidth: 12, halign: 'right' },
          6: { cellWidth: 18, halign: 'right' },
          7: { cellWidth: 22, halign: 'right' },
        }
      : {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 16, halign: 'center' },
          3: { cellWidth: 15, halign: 'right' },
          4: { cellWidth: 16, halign: 'right' },
          5: { cellWidth: 10, halign: 'right' },
          6: { cellWidth: 15, halign: 'right' },
          7: { cellWidth: 10, halign: 'right' },
          8: { cellWidth: 15, halign: 'right' },
          9: { cellWidth: 21, halign: 'right' },
        },
    margin: { left: margin, right: margin },
    theme: 'grid',
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY

  // 5. Bottom Split: Left (Words, Notes, Terms, Bank) | Right (Totals + Signature)
  const leftW = contentW * 0.56
  const rightW = contentW - leftW
  const bottomStartY = y

  // Left content
  let ly = bottomStartY + 5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(60, 60, 60)
  doc.text('Total In Words', margin + 3, ly)
  ly += 4.5
  doc.setFont('helvetica', 'bolditalic')
  doc.setFontSize(8)
  doc.setTextColor(20, 20, 20)
  const wordsLines = doc.splitTextToSize(invoiceData.amount_in_words || '', leftW - 6)
  doc.text(wordsLines, margin + 3, ly)
  ly += wordsLines.length * 4 + 4

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(60, 60, 60)
  doc.text('Notes', margin + 3, ly)
  ly += 4
  doc.setTextColor(30, 30, 30)
  const noteText = invoiceData.notes || 'Thanks for your business.'
  const noteLines = doc.splitTextToSize(noteText, leftW - 6)
  doc.text(noteLines.slice(0, 3), margin + 3, ly)
  ly += Math.min(noteLines.length, 3) * 3.8 + 4

  const termsText = company?.terms_and_conditions || invoiceData.terms_snapshot || ''
  if (termsText) {
    doc.setTextColor(60, 60, 60)
    doc.text('Terms & Conditions', margin + 3, ly)
    ly += 4
    doc.setFontSize(7.5)
    doc.setTextColor(40, 40, 40)
    const tLines = doc.splitTextToSize(termsText, leftW - 6)
    doc.text(tLines.slice(0, 3), margin + 3, ly)
    ly += Math.min(tLines.length, 3) * 3.5 + 3
  }

  if (company?.bank_name || company?.bank_account_number || company?.bank_ifsc) {
    doc.setFontSize(8)
    doc.setTextColor(40, 40, 40)
    doc.text('Company Bank Details:', margin + 3, ly)
    ly += 4.5
    doc.text(`ACCOUNT NAME : ${companyName.toUpperCase()}`, margin + 3, ly)
    ly += 4
    if (company.bank_name) {
      doc.text(`BANK NAME : ${company.bank_name}`, margin + 3, ly)
      ly += 4
    }
    if (company.bank_account_number) {
      doc.text(`A/c Number : ${company.bank_account_number}`, margin + 3, ly)
      ly += 4
    }
    if (company.bank_ifsc) {
      doc.text(`IFSC CODE : ${company.bank_ifsc}`, margin + 3, ly)
      ly += 4
    }
  }

  // Right content: Totals
  let ry = bottomStartY + 5
  const rxLabel = margin + leftW + 4
  const rxVal = margin + contentW - 4
  const summaryItems: Array<{ label: string; value: string; bold?: boolean; red?: boolean }> = [
    { label: 'Sub Total', value: fmtNum(invoiceData.subtotal) },
  ]
  if (Number(invoiceData.discount) > 0) {
    summaryItems.push({ label: 'Discount', value: `(-) ${fmtNum(invoiceData.discount)}` })
  }
  if (isIGST) {
    summaryItems.push({ label: `IGST (${gstPct}%)`, value: fmtNum(invoiceData.gst_amount) })
  } else {
    summaryItems.push({ label: `CGST${halfGst} (${halfGst}%)`, value: fmtNum(invoiceData.cgst_amount) })
    summaryItems.push({ label: `SGST${halfGst} (${halfGst}%)`, value: fmtNum(invoiceData.sgst_amount) })
  }
  if (Number(invoiceData.round_off || 0) !== 0) {
    summaryItems.push({ label: 'Round Off', value: fmtNum(invoiceData.round_off || 0) })
  }
  summaryItems.push({ label: 'Total', value: fmt(invoiceData.grand_total), bold: true })

  const isPaid = invoiceData.payment_status === 'paid'
  if (isPaid) {
    summaryItems.push({ label: 'Payment Made', value: `(-) ${fmtNum(invoiceData.grand_total)}`, red: true })
    summaryItems.push({ label: 'Balance Due', value: fmt(0), bold: true })
  } else {
    summaryItems.push({ label: 'Payment Status', value: (invoiceData.payment_status || 'UNPAID').toUpperCase() })
    summaryItems.push({ label: 'Balance Due', value: fmt(invoiceData.grand_total), bold: true })
  }

  for (const row of summaryItems) {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal')
    doc.setFontSize(row.bold ? 8.5 : 8)
    doc.setTextColor(row.bold ? 20 : 50, row.bold ? 20 : 50, row.bold ? 20 : 50)
    doc.text(row.label, rxLabel + 18, ry, { align: 'right' })
    if (row.red) doc.setTextColor(210, 45, 45)
    doc.text(row.value, rxVal, ry, { align: 'right' })
    ry += 5
  }

  // Signature box below totals on right
  const sigLineY = ry + 1
  doc.setDrawColor(...borderColor)
  doc.line(margin + leftW, sigLineY, margin + contentW, sigLineY)

  let sigY = sigLineY + 3
  if (sigBase64) {
    try {
      const imgFmt = getImageFormat(sigBase64)
      doc.addImage(sigBase64, imgFmt, margin + leftW + (rightW - 44) / 2, sigY, 44, 14)
      sigY += 16
    } catch {
      sigY += 14
    }
  } else {
    sigY += 14
  }

  const sigName = company?.authorized_person_name || invoiceData.authorized_person_snapshot || 'Authorised Signatory'
  const sigDesig = company?.authorized_person_designation || invoiceData.authorized_designation_snapshot || ''
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(30, 30, 30)
  doc.text(sigName, margin + leftW + rightW / 2, sigY, { align: 'center' })
  if (sigDesig) {
    sigY += 3.8
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(80, 80, 80)
    doc.text(sigDesig, margin + leftW + rightW / 2, sigY, { align: 'center' })
  }

  const totalBottomH = Math.max(ly - bottomStartY + 3, sigY - bottomStartY + 5, 48)
  doc.setDrawColor(...borderColor)
  doc.rect(margin, bottomStartY, leftW, totalBottomH, 'S')
  doc.rect(margin + leftW, bottomStartY, rightW, totalBottomH, 'S')

  doc.save(`Invoice_${invoiceData.invoice_no}.pdf`)
}


export async function generateQuotationPDF(quotationData: QuotationData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const company = quotationData.company

  const logoUrl = company?.company_logo_url || ''
  const sigUrl = company?.digital_signature_url || ''
  const [logoBase64, sigBase64] = await Promise.all([
    logoUrl ? loadImageAsBase64(resolveMediaUrl(logoUrl)) : Promise.resolve(null),
    sigUrl ? loadImageAsBase64(resolveMediaUrl(sigUrl)) : Promise.resolve(null),
  ])

  // Header
  addCompanyHeader(doc, company || null, logoBase64)

  // Title
  addInvoiceTitle(doc, 'QUOTATION', quotationData.quotation_number, quotationData.quotation_date)

  // Customer box
  const boxW = (pageWidth - 30) / 2
  addPartyBox(
    doc, 'QUOTED TO',
    quotationData.customer_name,
    quotationData.billing_address || '',
    '',
    quotationData.contact_number || '',
    14, 68, boxW
  )

  // Quote details
  doc.setFillColor(...LIGHT_GRAY)
  doc.roundedRect(14 + boxW + 4, 68, boxW, 36, 2, 2, 'F')
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(60, 60, 60)
  const details = [
    ['Quotation No', quotationData.quotation_number],
    ['Date', quotationData.quotation_date],
    ['Valid Until', quotationData.valid_until || 'Not specified'],
    ['Status', quotationData.status.toUpperCase()],
  ]
  let dY = 76
  for (const [label, value] of details) {
    doc.setFont('helvetica', 'bold')
    doc.text(label + ':', 14 + boxW + 8, dY)
    doc.setFont('helvetica', 'normal')
    doc.text(value, 14 + boxW + 8 + 28, dY)
    dY += 6
  }

  // Items table
  const totals = quotationData.totals
  const subtotal = Number(totals?.subtotal || 0)
  const discount = Number(quotationData.discount || 0)
  const gstPct = Number(quotationData.gst_percent || 0)
  const taxable = subtotal - discount
  const gstAmt = Math.round(taxable * gstPct) / 100
  const grandTotal = taxable + gstAmt
  const cgst = Math.round(gstAmt * 50) / 100
  const sgst = gstAmt - cgst

  autoTable(doc, {
    startY: 112,
    head: [['#', 'Description', 'Qty', 'Unit Price', 'Amount']],
    body: quotationData.items.map((item, i) => [
      i + 1,
      item.description,
      item.quantity,
      fmt(item.unit_price),
      fmt(Number(item.quantity) * Number(item.unit_price)),
    ]),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: DARK, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_GRAY },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 18, halign: 'center' },
      3: { cellWidth: 32, halign: 'right' },
      4: { cellWidth: 32, halign: 'right' },
    },
    margin: { left: 14, right: 14 },
    theme: 'grid',
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tableEndY = (doc as any).lastAutoTable.finalY + 6
  const summaryX = pageWidth - 95
  const colW = 48

  const summaryRows: [string, string][] = [
    ['Subtotal', fmt(subtotal)],
    ...(discount > 0 ? [['Discount', `- ${fmt(discount)}`] as [string, string]] : []),
    ['Taxable Amount', fmt(taxable)],
    [`CGST (${pct(gstPct / 2)})`, fmt(cgst)],
    [`SGST (${pct(gstPct / 2)})`, fmt(sgst)],
  ]

  let sy = tableEndY
  for (const [label, value] of summaryRows) {
    doc.setFillColor(252, 252, 252)
    doc.rect(summaryX, sy, colW, 6, 'F')
    doc.rect(summaryX + colW, sy, colW, 6, 'F')
    doc.setDrawColor(...MID_GRAY)
    doc.rect(summaryX, sy, colW, 6, 'S')
    doc.rect(summaryX + colW, sy, colW, 6, 'S')
    doc.setFontSize(8)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(60, 60, 60)
    doc.text(label, summaryX + 2, sy + 4)
    doc.text(value, summaryX + colW * 2 - 2, sy + 4, { align: 'right' })
    sy += 6
  }

  doc.setFillColor(...PRIMARY)
  doc.rect(summaryX, sy, colW * 2, 8, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('Grand Total', summaryX + 2, sy + 5.5)
  doc.text(fmt(grandTotal), summaryX + colW * 2 - 2, sy + 5.5, { align: 'right' })

  // Signature
  const sigName = company?.authorized_person_name || ''
  const sigDesig = company?.authorized_person_designation || ''
  await addSignatureSection(doc, sigBase64, sigName, sigDesig, tableEndY)

  // Notes
  if (quotationData.notes) {
    doc.setFontSize(7.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...DARK)
    doc.text('Notes:', 14, sy + 12)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(60, 60, 60)
    const noteLines = doc.splitTextToSize(quotationData.notes, pageWidth - 100)
    doc.text(noteLines.slice(0, 3), 14, sy + 17)
  }

  addFooter(doc, company?.terms_and_conditions || quotationData.terms || '')
  doc.save(`Quotation_${quotationData.quotation_number}.pdf`)
}
