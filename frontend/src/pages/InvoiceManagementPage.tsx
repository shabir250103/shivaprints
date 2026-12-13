import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, Autocomplete, Badge, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, IconButton, InputAdornment, MenuItem, Pagination, Paper,
  Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Tooltip, Typography,
} from '@mui/material'
import SearchRounded from '@mui/icons-material/SearchRounded'
import ReceiptLongRounded from '@mui/icons-material/ReceiptLongRounded'
import VisibilityRounded from '@mui/icons-material/VisibilityRounded'
import DownloadRounded from '@mui/icons-material/DownloadRounded'
import PrintRounded from '@mui/icons-material/PrintRounded'
import CloseRounded from '@mui/icons-material/CloseRounded'
import FilterListRounded from '@mui/icons-material/FilterListRounded'
import AddRounded from '@mui/icons-material/AddRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import TableViewRounded from '@mui/icons-material/TableViewRounded'
import { api, apiError, resolveMediaUrl } from '../api/client'
import { fmtNum, formatInvoiceDate, generateInvoicePDF, getPlaceOfSupply, type InvoiceData } from '../utils/pdf'
import { exportReportToExcel } from '../utils/reportExport'

type Invoice = {
  id: number
  invoice_no: string
  invoice_date: string
  order_reference: string
  terms?: string
  due_date?: string | null
  subject?: string
  round_off?: string
  customer_name_snapshot: string
  customer_name: string
  customer_address_snapshot?: string
  customer_gstin_snapshot?: string
  customer_contact_snapshot?: string
  job_number: string
  subtotal: string
  discount: string
  taxable_amount: string
  gst_percent: string
  gst_amount: string
  cgst_amount: string
  sgst_amount: string
  grand_total: string
  amount_in_words: string
  payment_status: string
  is_igst_applicable: boolean
  notes: string
  terms_snapshot: string
  signature_url: string
  authorized_person_snapshot: string
  authorized_designation_snapshot: string
  company_name_snapshot: string
  company_address_snapshot: string
  company_gstin_snapshot: string
  company_contact_snapshot: string
  company_email_snapshot: string
  company_logo_url: string
  in_job: number | null
  out_job: number | null
  delivery_status?: string
}

type InvoicePreviewData = Invoice & {
  line_items: Array<{ description: string; details?: string; hsn_sac?: string; quantity: number | string; unit_price: string; amount: string }>
  company: {
    company_name: string; address: string; gstin: string; contact_number: string
    email: string; company_logo_url: string; digital_signature_url: string
    authorized_person_name: string; authorized_person_designation: string
    terms_and_conditions: string; bank_name: string; bank_account_number: string; bank_ifsc: string
  } | null
}

const statusColors: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  paid: 'success', partial: 'warning', unpaid: 'error',
}

const deliveryStatusColors: Record<string, 'success' | 'warning' | 'info' | 'error' | 'default'> = {
  delivered: 'success', dispatched: 'info', ready: 'warning', pending: 'default', failed: 'error',
}

const fmt = (v: string | number) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`

export function InvoicePreviewDialog({ invoiceId, onClose }: { invoiceId: number; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['invoice-preview', invoiceId],
    queryFn: async () => (await api.get<InvoicePreviewData>(`/invoices/${invoiceId}/preview-data/`)).data,
  })
  const [downloading, setDownloading] = useState(false)

  if (query.isPending) return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogContent sx={{ display: 'flex', justifyContent: 'center', p: 6 }}>
        <CircularProgress />
      </DialogContent>
    </Dialog>
  )

  if (query.isError) return (
    <Dialog open onClose={onClose} maxWidth="sm">
      <DialogContent><Alert severity="error">{apiError(query.error)}</Alert></DialogContent>
    </Dialog>
  )

  const inv = query.data!
  const handleDownload = async () => {
    setDownloading(true)
    try {
      await generateInvoicePDF(inv as InvoiceData)
    } finally {
      setDownloading(false)
    }
  }

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=700')
    if (!printWindow) return
    const companyName = inv.company?.company_name || inv.company_name_snapshot || 'LIBIN PRINTS'
    const companyAddr = inv.company?.address || inv.company_address_snapshot || ''
    const companyGstin = inv.company?.gstin || inv.company_gstin_snapshot || ''
    const companyContact = inv.company?.contact_number || inv.company_contact_snapshot || ''
    const companyEmail = inv.company?.email || inv.company_email_snapshot || ''
    const customerName = inv.customer_name_snapshot || inv.customer_name || ''
    const customerAddr = inv.customer_address_snapshot || ''
    const customerGstin = inv.customer_gstin_snapshot || ''
    const customerContact = inv.customer_contact_snapshot || ''
    const isIGST = inv.is_igst_applicable
    const gstPct = Number(inv.gst_percent || 0)
    const halfGst = gstPct / 2
    const formattedDate = formatInvoiceDate(inv.invoice_date)
    const formattedDueDate = formatInvoiceDate(inv.due_date || inv.invoice_date)
    const placeOfSupply = getPlaceOfSupply(customerGstin, companyGstin)
    const subtotalNum = Number(inv.subtotal || 0)
    const taxableNum = Number(inv.taxable_amount || 0)
    const taxScale = subtotalNum > 0 ? taxableNum / subtotalNum : 1
    const items = inv.line_items?.length
      ? inv.line_items
      : [{ description: 'Printing Services', details: inv.order_reference || '', hsn_sac: '998912', quantity: 1, unit_price: inv.subtotal, amount: inv.subtotal }]
    const termsText = inv.company?.terms_and_conditions || inv.terms_snapshot || ''
    const logoUrl = inv.company?.company_logo_url || inv.company_logo_url
    const sigUrl = inv.company?.digital_signature_url || inv.signature_url
    const sigName = inv.company?.authorized_person_name || inv.authorized_person_snapshot || 'Authorised Signatory'
    const sigDesig = inv.company?.authorized_person_designation || inv.authorized_designation_snapshot || ''
    const isPaid = inv.payment_status === 'paid'

    printWindow.document.write(`<!DOCTYPE html><html><head>
      <title>Invoice ${inv.invoice_no}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, sans-serif; font-size: 11px; color: #222; padding: 16px; }
        .invoice-frame { border: 1px solid #999; max-width: 820px; margin: 0 auto; }
        .header { display: flex; justify-content: space-between; align-items: flex-end; padding: 14px 16px; border-bottom: 1px solid #999; }
        .header-left { display: flex; gap: 14px; align-items: flex-start; }
        .logo { max-height: 74px; max-width: 80px; object-fit: contain; }
        .company-name { font-size: 16px; font-weight: bold; text-transform: uppercase; margin-bottom: 3px; }
        .company-detail { font-size: 10.5px; color: #333; line-height: 1.45; white-space: pre-line; }
        .tax-title { font-family: Georgia, 'Times New Roman', serif; font-size: 26px; font-weight: normal; color: #111; letter-spacing: 0.5px; }
        .two-col { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid #999; }
        .col-box { padding: 8px 12px; }
        .col-box:first-child { border-right: 1px solid #999; }
        .meta-line { display: flex; font-size: 10.5px; line-height: 1.65; }
        .meta-label { width: 100px; color: #444; }
        .meta-val { font-weight: bold; color: #111; }
        .party-hdr-row { display: grid; grid-template-columns: 1fr 1fr; background: #f2f4f7; border-bottom: 1px solid #999; }
        .party-hdr { padding: 5px 12px; font-weight: bold; font-size: 10.5px; color: #333; }
        .party-hdr:first-child { border-right: 1px solid #999; }
        .party-name { font-size: 11.5px; font-weight: bold; color: #1a56db; margin-bottom: 2px; }
        .party-detail { font-size: 10.5px; color: #333; line-height: 1.45; white-space: pre-line; }
        table { width: 100%; border-collapse: collapse; }
        thead { background: #f2f4f7; }
        th, td { padding: 6px 8px; font-size: 10.5px; border-bottom: 1px solid #999; border-right: 1px solid #999; vertical-align: top; }
        th:last-child, td:last-child { border-right: none; }
        th { font-weight: bold; color: #222; }
        .right { text-align: right; }
        .center { text-align: center; }
        .bottom-split { display: grid; grid-template-columns: 56% 44%; }
        .bottom-left { padding: 10px 12px; border-right: 1px solid #999; font-size: 10.5px; line-height: 1.5; }
        .bottom-right { display: flex; flex-direction: column; justify-content: space-between; }
        .summary-wrap { padding: 8px 12px; }
        .summary-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 10.5px; }
        .summary-row.bold { font-weight: bold; font-size: 11.5px; color: #111; }
        .summary-row .red { color: #dc2626; }
        .sig-wrap { border-top: 1px solid #999; padding: 10px 12px; text-align: center; }
        .sig-img { max-width: 150px; max-height: 48px; margin-bottom: 4px; }
        .sig-name { font-size: 10.5px; font-weight: bold; }
        .sig-desig { font-size: 9.5px; color: #666; }
        .sec-label { color: #444; margin-top: 6px; }
        @media print { body { padding: 0; } }
      </style>
    </head><body>
      <div class="invoice-frame">
        <div class="header">
          <div class="header-left">
            ${logoUrl ? `<img class="logo" src="${resolveMediaUrl(logoUrl)}" />` : ''}
            <div>
              <div class="company-name">${companyName}</div>
              ${companyAddr ? `<div class="company-detail">${companyAddr}</div>` : ''}
              ${companyGstin ? `<div class="company-detail">GSTIN ${companyGstin}</div>` : ''}
              ${companyContact ? `<div class="company-detail">${companyContact}</div>` : ''}
              ${companyEmail ? `<div class="company-detail">${companyEmail}</div>` : ''}
            </div>
          </div>
          <div class="tax-title">TAX INVOICE</div>
        </div>
        <div class="two-col">
          <div class="col-box">
            <div class="meta-line"><span class="meta-label">#</span><span class="meta-val">: ${inv.invoice_no}</span></div>
            <div class="meta-line"><span class="meta-label">Invoice Date</span><span class="meta-val">: ${formattedDate}</span></div>
            <div class="meta-line"><span class="meta-label">Terms</span><span class="meta-val">: ${inv.terms || (inv.order_reference ? `Order Ref: ${inv.order_reference}` : 'Due on Receipt')}</span></div>
            <div class="meta-line"><span class="meta-label">Due Date</span><span class="meta-val">: ${formattedDueDate}</span></div>
            ${inv.order_reference && inv.terms ? `<div class="meta-line"><span class="meta-label">Order Number</span><span class="meta-val">: ${inv.order_reference}</span></div>` : ''}
          </div>
          <div class="col-box">
            <div class="meta-line"><span class="meta-label">Place Of Supply</span><span class="meta-val">: ${placeOfSupply}</span></div>
          </div>
        </div>
        <div class="party-hdr-row">
          <div class="party-hdr">Bill To</div>
          <div class="party-hdr">Ship To</div>
        </div>
        <div class="two-col">
          <div class="col-box">
            <div class="party-name">${customerName}</div>
            ${customerAddr ? `<div class="party-detail">${customerAddr}</div>` : ''}
            ${customerContact ? `<div class="party-detail">${customerContact}</div>` : ''}
            ${customerGstin ? `<div class="party-detail">GSTIN ${customerGstin}</div>` : ''}
          </div>
          <div class="col-box">
            ${customerAddr ? `<div class="party-detail">${customerAddr}</div>` : `<div class="party-detail">${customerName}</div>`}
            ${customerGstin ? `<div class="party-detail">GSTIN ${customerGstin}</div>` : ''}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th rowspan="2" class="center" style="width:28px">#</th>
              <th rowspan="2">Item &amp; Description</th>
              <th rowspan="2" class="center" style="width:64px">HSN/SAC</th>
              <th rowspan="2" class="right" style="width:58px">Qty</th>
              <th rowspan="2" class="right" style="width:58px">Rate</th>
              ${isIGST
                ? `<th colspan="2" class="center">IGST</th>`
                : `<th colspan="2" class="center">CGST</th><th colspan="2" class="center">SGST</th>`}
              <th rowspan="2" class="right" style="width:74px">Amount</th>
            </tr>
            <tr>
              ${isIGST
                ? `<th class="right" style="width:42px">%</th><th class="right" style="width:60px">Amt</th>`
                : `<th class="right" style="width:38px">%</th><th class="right" style="width:54px">Amt</th><th class="right" style="width:38px">%</th><th class="right" style="width:54px">Amt</th>`}
            </tr>
          </thead>
          <tbody>
            ${items.map((item, i) => {
              const lineAmt = Number(item.amount || 0)
              const taxableLine = lineAmt * taxScale
              const igstAmt = (taxableLine * gstPct) / 100
              const cgstAmt = (taxableLine * halfGst) / 100
              const sgstAmt = (taxableLine * halfGst) / 100
              return `<tr>
                <td class="center">${i + 1}</td>
                <td>${item.description}${item.details ? `<br/>${item.details}` : ''}</td>
                <td class="center">${item.hsn_sac || '998912'}</td>
                <td class="right">${fmtNum(item.quantity)}</td>
                <td class="right">${fmtNum(item.unit_price)}</td>
                ${isIGST
                  ? `<td class="right">${gstPct}%</td><td class="right">${fmtNum(igstAmt)}</td>`
                  : `<td class="right">${halfGst}%</td><td class="right">${fmtNum(cgstAmt)}</td><td class="right">${halfGst}%</td><td class="right">${fmtNum(sgstAmt)}</td>`}
                <td class="right">${fmtNum(lineAmt)}</td>
              </tr>`
            }).join('')}
          </tbody>
        </table>
        <div class="bottom-split">
          <div class="bottom-left">
            <div>Total In Words</div>
            <div style="font-weight:bold; font-style:italic; margin-bottom:8px;">${inv.amount_in_words}</div>
            <div class="sec-label">Notes</div>
            <div style="margin-bottom:8px;">${inv.notes || 'Thanks for your business.'}</div>
            ${termsText ? `<div class="sec-label">Terms &amp; Conditions</div><div style="margin-bottom:8px; white-space:pre-line;">${termsText}</div>` : ''}
            ${(inv.company?.bank_name || inv.company?.bank_account_number || inv.company?.bank_ifsc) ? `
              <div class="sec-label">Company Bank Details:</div>
              <div>ACCOUNT NAME : ${companyName.toUpperCase()}</div>
              ${inv.company?.bank_name ? `<div>BANK NAME : ${inv.company.bank_name}</div>` : ''}
              ${inv.company?.bank_account_number ? `<div>A/c Number : ${inv.company.bank_account_number}</div>` : ''}
              ${inv.company?.bank_ifsc ? `<div>IFSC CODE : ${inv.company.bank_ifsc}</div>` : ''}
            ` : ''}
          </div>
          <div class="bottom-right">
            <div class="summary-wrap">
              <div class="summary-row"><span>Sub Total</span><span>${fmtNum(inv.subtotal)}</span></div>
              ${Number(inv.discount) > 0 ? `<div class="summary-row"><span>Discount</span><span>(-) ${fmtNum(inv.discount)}</span></div>` : ''}
              ${isIGST
                ? `<div class="summary-row"><span>IGST (${gstPct}%)</span><span>${fmtNum(inv.gst_amount)}</span></div>`
                : `<div class="summary-row"><span>CGST${halfGst} (${halfGst}%)</span><span>${fmtNum(inv.cgst_amount)}</span></div>
                   <div class="summary-row"><span>SGST${halfGst} (${halfGst}%)</span><span>${fmtNum(inv.sgst_amount)}</span></div>`}
              ${Number(inv.round_off || 0) !== 0 ? `<div class="summary-row"><span>Round Off</span><span>${fmtNum(inv.round_off || 0)}</span></div>` : ''}
              <div class="summary-row bold"><span>Total</span><span>${fmt(inv.grand_total)}</span></div>
              ${isPaid
                ? `<div class="summary-row"><span>Payment Made</span><span class="red">(-) ${fmtNum(inv.grand_total)}</span></div>
                   <div class="summary-row bold"><span>Balance Due</span><span>${fmt(0)}</span></div>`
                : `<div class="summary-row"><span>Payment Status</span><span>${(inv.payment_status || 'UNPAID').toUpperCase()}</span></div>
                   <div class="summary-row bold"><span>Balance Due</span><span>${fmt(inv.grand_total)}</span></div>`}
            </div>
            <div class="sig-wrap">
              ${sigUrl ? `<img class="sig-img" src="${resolveMediaUrl(sigUrl)}" />` : '<div style="height:38px"></div>'}
              <div class="sig-name">${sigName}</div>
              ${sigDesig ? `<div class="sig-desig">${sigDesig}</div>` : ''}
            </div>
          </div>
        </div>
      </div>
    </body></html>`)
    printWindow.document.close()
    setTimeout(() => { printWindow.print() }, 500)
  }

  return (
    <Dialog open onClose={onClose} maxWidth="lg" fullWidth PaperProps={{ sx: { maxHeight: '95vh' } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <ReceiptLongRounded color="primary" />
          <Box>
            <Typography variant="h6" fontWeight={700}>{inv.invoice_no}</Typography>
            <Typography variant="caption" color="text.secondary">{inv.invoice_date} · {inv.customer_name_snapshot || inv.customer_name}</Typography>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Download PDF">
            <span>
              <IconButton onClick={handleDownload} disabled={downloading} color="primary">
                {downloading ? <CircularProgress size={20} /> : <DownloadRounded />}
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Print">
            <IconButton onClick={handlePrint}><PrintRounded /></IconButton>
          </Tooltip>
          <Tooltip title="Close">
            <IconButton onClick={onClose}><CloseRounded /></IconButton>
          </Tooltip>
        </Box>
      </DialogTitle>
      <Divider />
      <DialogContent sx={{ p: 0, overflow: 'auto', bgcolor: '#fafafa' }}>
        {/* Invoice Preview */}
        {(() => {
          const companyName = inv.company?.company_name || inv.company_name_snapshot || 'LIBIN PRINTS'
          const companyAddr = inv.company?.address || inv.company_address_snapshot || ''
          const companyGstin = inv.company?.gstin || inv.company_gstin_snapshot || ''
          const companyContact = inv.company?.contact_number || inv.company_contact_snapshot || ''
          const companyEmail = inv.company?.email || inv.company_email_snapshot || ''
          const customerName = inv.customer_name_snapshot || inv.customer_name || ''
          const customerAddr = inv.customer_address_snapshot || ''
          const customerGstin = inv.customer_gstin_snapshot || ''
          const customerContact = inv.customer_contact_snapshot || ''
          const formattedDate = formatInvoiceDate(inv.invoice_date)
          const formattedDueDate = formatInvoiceDate(inv.due_date || inv.invoice_date)
          const placeOfSupply = getPlaceOfSupply(customerGstin, companyGstin)
          const gstPct = Number(inv.gst_percent || 0)
          const halfGst = gstPct / 2
          const isIGST = inv.is_igst_applicable
          const subtotalNum = Number(inv.subtotal || 0)
          const taxableNum = Number(inv.taxable_amount || 0)
          const taxScale = subtotalNum > 0 ? taxableNum / subtotalNum : 1
          const items = inv.line_items?.length
            ? inv.line_items
            : [{ description: 'Printing Services', details: inv.order_reference || '', hsn_sac: '998912', quantity: 1, unit_price: inv.subtotal, amount: inv.subtotal }]
          const termsText = inv.company?.terms_and_conditions || inv.terms_snapshot || ''
          const isPaid = inv.payment_status === 'paid'

          return (
            <Box sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 880, mx: 'auto' }}>
              <Box sx={{ bgcolor: 'white', border: '1px solid #999', color: '#222' }}>
                {/* Header */}
                <Box sx={{ p: 2, borderBottom: '1px solid #999', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 2 }}>
                  <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
                    {(inv.company?.company_logo_url || inv.company_logo_url) && (
                      <Box
                        component="img"
                        src={resolveMediaUrl(inv.company?.company_logo_url || inv.company_logo_url)}
                        alt="Logo"
                        sx={{ maxHeight: 76, maxWidth: 82, objectFit: 'contain' }}
                      />
                    )}
                    <Box>
                      <Typography fontWeight={800} fontSize={17} textTransform="uppercase">{companyName}</Typography>
                      {companyAddr && <Typography fontSize={11.5} color="#333" sx={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>{companyAddr}</Typography>}
                      {companyGstin && <Typography fontSize={11.5} color="#333">GSTIN {companyGstin}</Typography>}
                      {companyContact && <Typography fontSize={11.5} color="#333">{companyContact}</Typography>}
                      {companyEmail && <Typography fontSize={11.5} color="#333">{companyEmail}</Typography>}
                    </Box>
                  </Box>
                  <Typography sx={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 28, fontWeight: 400, lineHeight: 1 }}>
                    TAX INVOICE
                  </Typography>
                </Box>

                {/* Meta & Place of Supply */}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, borderBottom: '1px solid #999' }}>
                  <Box sx={{ p: 1.5, borderRight: { sm: '1px solid #999' }, borderBottom: { xs: '1px solid #999', sm: 'none' } }}>
                    {[
                      ['#', inv.invoice_no],
                      ['Invoice Date', formattedDate],
                      ['Terms', inv.terms || (inv.order_reference ? `Order Ref: ${inv.order_reference}` : 'Due on Receipt')],
                      ['Due Date', formattedDueDate],
                      ...(inv.order_reference && inv.terms ? [['Order Number', inv.order_reference]] : []),
                    ].map(([label, val]) => (
                      <Box key={label} sx={{ display: 'flex', fontSize: 11.5, lineHeight: 1.65 }}>
                        <Box sx={{ width: 105, color: '#444' }}>{label}</Box>
                        <Box sx={{ fontWeight: 700, color: '#111' }}>: {val}</Box>
                      </Box>
                    ))}
                  </Box>
                  <Box sx={{ p: 1.5 }}>
                    <Box sx={{ display: 'flex', fontSize: 11.5, lineHeight: 1.65 }}>
                      <Box sx={{ width: 115, color: '#444' }}>Place Of Supply</Box>
                      <Box sx={{ fontWeight: 700, color: '#111' }}>: {placeOfSupply}</Box>
                    </Box>
                  </Box>
                </Box>

                {/* Bill To / Ship To */}
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', bgcolor: '#f2f4f7', borderBottom: '1px solid #999' }}>
                  <Typography sx={{ px: 1.5, py: 0.7, fontSize: 11.5, fontWeight: 700, borderRight: '1px solid #999' }}>Bill To</Typography>
                  <Typography sx={{ px: 1.5, py: 0.7, fontSize: 11.5, fontWeight: 700 }}>Ship To</Typography>
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, borderBottom: '1px solid #999' }}>
                  <Box sx={{ p: 1.5, borderRight: { sm: '1px solid #999' }, borderBottom: { xs: '1px solid #999', sm: 'none' } }}>
                    <Typography fontWeight={700} fontSize={12.5} color="#1a56db" mb={0.3}>{customerName}</Typography>
                    {customerAddr && <Typography fontSize={11.5} color="#333" sx={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>{customerAddr}</Typography>}
                    {customerContact && <Typography fontSize={11.5} color="#333">{customerContact}</Typography>}
                    {customerGstin && <Typography fontSize={11.5} color="#333">GSTIN {customerGstin}</Typography>}
                  </Box>
                  <Box sx={{ p: 1.5 }}>
                    <Typography fontSize={11.5} color="#333" sx={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>
                      {customerAddr || customerName}
                    </Typography>
                    {customerGstin && <Typography fontSize={11.5} color="#333">GSTIN {customerGstin}</Typography>}
                  </Box>
                </Box>

                {/* Line items */}
                <Box sx={{ overflowX: 'auto' }}>
                  <Table size="small" sx={{
                    '& th, & td': { borderColor: '#999', borderBottom: '1px solid #999', borderRight: '1px solid #999', fontSize: 11.5, py: 0.8, px: 1 },
                    '& th:last-of-type, & td:last-of-type': { borderRight: 'none' },
                    '& thead th': { bgcolor: '#f2f4f7', fontWeight: 700, color: '#222' },
                  }}>
                    <TableHead>
                      <TableRow>
                        <TableCell rowSpan={2} align="center" sx={{ width: 32 }}>#</TableCell>
                        <TableCell rowSpan={2}>Item &amp; Description</TableCell>
                        <TableCell rowSpan={2} align="center" sx={{ width: 72 }}>HSN/SAC</TableCell>
                        <TableCell rowSpan={2} align="right" sx={{ width: 64 }}>Qty</TableCell>
                        <TableCell rowSpan={2} align="right" sx={{ width: 64 }}>Rate</TableCell>
                        {isIGST ? (
                          <TableCell colSpan={2} align="center">IGST</TableCell>
                        ) : (
                          <>
                            <TableCell colSpan={2} align="center">CGST</TableCell>
                            <TableCell colSpan={2} align="center">SGST</TableCell>
                          </>
                        )}
                        <TableCell rowSpan={2} align="right" sx={{ width: 82 }}>Amount</TableCell>
                      </TableRow>
                      <TableRow>
                        {isIGST ? (
                          <>
                            <TableCell align="right" sx={{ width: 44 }}>%</TableCell>
                            <TableCell align="right" sx={{ width: 64 }}>Amt</TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell align="right" sx={{ width: 40 }}>%</TableCell>
                            <TableCell align="right" sx={{ width: 58 }}>Amt</TableCell>
                            <TableCell align="right" sx={{ width: 40 }}>%</TableCell>
                            <TableCell align="right" sx={{ width: 58 }}>Amt</TableCell>
                          </>
                        )}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {items.map((item, i) => {
                        const lineAmt = Number(item.amount || 0)
                        const taxableLine = lineAmt * taxScale
                        const igstAmt = (taxableLine * gstPct) / 100
                        const cgstAmt = (taxableLine * halfGst) / 100
                        const sgstAmt = (taxableLine * halfGst) / 100
                        return (
                          <TableRow key={i}>
                            <TableCell align="center">{i + 1}</TableCell>
                            <TableCell>
                              <Typography fontSize={11.5} fontWeight={500}>{item.description}</Typography>
                              {item.details && <Typography fontSize={11} color="#555">{item.details}</Typography>}
                            </TableCell>
                            <TableCell align="center">{item.hsn_sac || '998912'}</TableCell>
                            <TableCell align="right">{fmtNum(item.quantity)}</TableCell>
                            <TableCell align="right">{fmtNum(item.unit_price)}</TableCell>
                            {isIGST ? (
                              <>
                                <TableCell align="right">{gstPct}%</TableCell>
                                <TableCell align="right">{fmtNum(igstAmt)}</TableCell>
                              </>
                            ) : (
                              <>
                                <TableCell align="right">{halfGst}%</TableCell>
                                <TableCell align="right">{fmtNum(cgstAmt)}</TableCell>
                                <TableCell align="right">{halfGst}%</TableCell>
                                <TableCell align="right">{fmtNum(sgstAmt)}</TableCell>
                              </>
                            )}
                            <TableCell align="right">{fmtNum(lineAmt)}</TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </Box>

                {/* Bottom Split: Words / Notes / Bank | Totals / Signature */}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '56% 44%' } }}>
                  <Box sx={{ p: 1.5, borderRight: { sm: '1px solid #999' }, borderBottom: { xs: '1px solid #999', sm: 'none' }, fontSize: 11.5, lineHeight: 1.5 }}>
                    <Typography fontSize={11.5} color="#444">Total In Words</Typography>
                    <Typography fontSize={11.5} fontWeight={700} fontStyle="italic" mb={1}>{inv.amount_in_words}</Typography>

                    <Typography fontSize={11.5} color="#444">Notes</Typography>
                    <Typography fontSize={11.5} mb={1} sx={{ whiteSpace: 'pre-line' }}>{inv.notes || 'Thanks for your business.'}</Typography>

                    {termsText && (
                      <>
                        <Typography fontSize={11.5} color="#444">Terms &amp; Conditions</Typography>
                        <Typography fontSize={11} mb={1} sx={{ whiteSpace: 'pre-line' }}>{termsText}</Typography>
                      </>
                    )}

                    {(inv.company?.bank_name || inv.company?.bank_account_number || inv.company?.bank_ifsc) && (
                      <Box mt={0.5}>
                        <Typography fontSize={11.5} color="#444">Company Bank Details:</Typography>
                        <Typography fontSize={11.5}>ACCOUNT NAME : {companyName.toUpperCase()}</Typography>
                        {inv.company?.bank_name && <Typography fontSize={11.5}>BANK NAME : {inv.company.bank_name}</Typography>}
                        {inv.company?.bank_account_number && <Typography fontSize={11.5}>A/c Number : {inv.company.bank_account_number}</Typography>}
                        {inv.company?.bank_ifsc && <Typography fontSize={11.5}>IFSC CODE : {inv.company.bank_ifsc}</Typography>}
                      </Box>
                    )}
                  </Box>

                  <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <Box sx={{ p: 1.5 }}>
                      {[
                        { label: 'Sub Total', value: fmtNum(inv.subtotal) },
                        ...(Number(inv.discount) > 0 ? [{ label: 'Discount', value: `(-) ${fmtNum(inv.discount)}` }] : []),
                        ...(isIGST
                          ? [{ label: `IGST (${gstPct}%)`, value: fmtNum(inv.gst_amount) }]
                          : [
                              { label: `CGST${halfGst} (${halfGst}%)`, value: fmtNum(inv.cgst_amount) },
                              { label: `SGST${halfGst} (${halfGst}%)`, value: fmtNum(inv.sgst_amount) },
                            ]
                        ),
                        ...(Number(inv.round_off || 0) !== 0 ? [{ label: 'Round Off', value: fmtNum(inv.round_off || 0) }] : []),
                        { label: 'Total', value: fmt(inv.grand_total), bold: true },
                        ...(isPaid
                          ? [
                              { label: 'Payment Made', value: `(-) ${fmtNum(inv.grand_total)}`, red: true },
                              { label: 'Balance Due', value: fmt(0), bold: true },
                            ]
                          : [
                              { label: 'Payment Status', value: (inv.payment_status || 'UNPAID').toUpperCase() },
                              { label: 'Balance Due', value: fmt(inv.grand_total), bold: true },
                            ]
                        ),
                      ].map((row) => (
                        <Box key={row.label} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.35, fontSize: row.bold ? 12.5 : 11.5, fontWeight: row.bold ? 700 : 400 }}>
                          <Typography fontSize="inherit" fontWeight="inherit" color="#444">{row.label}</Typography>
                          <Typography fontSize="inherit" fontWeight="inherit" color={row.red ? '#dc2626' : '#111'}>{row.value}</Typography>
                        </Box>
                      ))}
                    </Box>

                    <Box sx={{ borderTop: '1px solid #999', p: 1.5, textAlign: 'center' }}>
                      {(inv.company?.digital_signature_url || inv.signature_url) ? (
                        <Box
                          component="img"
                          src={resolveMediaUrl(inv.company?.digital_signature_url || inv.signature_url)}
                          alt="Signature"
                          sx={{ maxWidth: 150, maxHeight: 50, mb: 0.5, objectFit: 'contain' }}
                        />
                      ) : (
                        <Box sx={{ height: 38 }} />
                      )}
                      <Typography fontWeight={700} fontSize={11.5}>
                        {inv.company?.authorized_person_name || inv.authorized_person_snapshot || 'Authorised Signatory'}
                      </Typography>
                      {(inv.company?.authorized_person_designation || inv.authorized_designation_snapshot) && (
                        <Typography fontSize={10.5} color="#666">
                          {inv.company?.authorized_person_designation || inv.authorized_designation_snapshot}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                </Box>
              </Box>
            </Box>
          )
        })()}
      </DialogContent>
    </Dialog>
  )
}

type PendingOrder = {
  id: number
  kind: 'in' | 'out'
  job_number: string
  customer_name: string
  total_amount: string
  advance: string
  delivery_status: string
  delivery_id: number | null
}

type CustomerOption = {
  id: number
  name: string
  mobile?: string
  gst_number?: string
  billing_address?: string
  address?: string
}

type ManualLineItem = {
  description: string
  details: string
  hsn_sac: string
  quantity: string
  rate: string
  discount: string
  discount_type: 'pct' | 'amt'
}

const TERMS_OPTIONS = [
  { label: 'Due on Receipt', days: 0 },
  { label: 'Net 15', days: 15 },
  { label: 'Net 30', days: 30 },
  { label: 'Net 45', days: 45 },
  { label: 'Net 60', days: 60 },
]

function addDaysToDate(dateStr: string, days: number): string {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return dateStr
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function GenerateInvoiceDialog({ onClose, onGenerated }: { onClose: () => void; onGenerated: (id: number) => void }) {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'manual' | 'orders'>('manual')
  const { data: orders = [], isLoading, error } = useQuery({
    queryKey: ['pending-orders'],
    queryFn: async () => (await api.get<PendingOrder[]>('/invoices/pending-orders/')).data,
  })
  const { data: customers = [] } = useQuery({
    queryKey: ['invoice-customers'],
    queryFn: async () => {
      const res = await api.get<{ results?: CustomerOption[] } | CustomerOption[]>('/customers/', { params: { page_size: 200 } })
      return Array.isArray(res.data) ? res.data : (res.data.results ?? [])
    },
  })

  const [generatingId, setGeneratingId] = useState<number | null>(null)
  const [genError, setGenError] = useState('')
  const [creatingManual, setCreatingManual] = useState(false)

  const today = new Date().toISOString().slice(0, 10)
  const [customerName, setCustomerName] = useState('')
  const [customerContact, setCustomerContact] = useState('')
  const [customerGstin, setCustomerGstin] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [orderReference, setOrderReference] = useState('')
  const [invoiceDate, setInvoiceDate] = useState(today)
  const [terms, setTerms] = useState('Due on Receipt')
  const [dueDate, setDueDate] = useState(today)
  const [subject, setSubject] = useState('')
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'partial' | 'unpaid'>('paid')
  const [gstPercent, setGstPercent] = useState('18')
  const [roundOff, setRoundOff] = useState('0')
  const [notes, setNotes] = useState('Thanks for your business.')
  const [items, setItems] = useState<ManualLineItem[]>([
    { description: '', details: '', hsn_sac: '998912', quantity: '1', rate: '0', discount: '0', discount_type: 'pct' },
  ])

  const updateItem = (idx: number, patch: Partial<ManualLineItem>) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)))
  }

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      { description: '', details: '', hsn_sac: '998912', quantity: '1', rate: '0', discount: '0', discount_type: 'pct' },
    ])
  }

  const removeItemRow = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
  }

  const computedItems = items.map((row) => {
    const qty = Math.max(0, Number(row.quantity) || 0)
    const rate = Math.max(0, Number(row.rate) || 0)
    const lineGross = qty * rate
    const rawDisc = Math.max(0, Number(row.discount) || 0)
    const lineDisc = row.discount_type === 'pct' ? (lineGross * Math.min(rawDisc, 100)) / 100 : Math.min(rawDisc, lineGross)
    const lineNet = Math.max(0, lineGross - lineDisc)
    return { ...row, qty, rate, lineGross, lineDisc, lineNet }
  })

  const subtotalNum = Number(computedItems.reduce((sum, r) => sum + r.lineGross, 0).toFixed(2))
  const discountNum = Number(computedItems.reduce((sum, r) => sum + r.lineDisc, 0).toFixed(2))
  const gstNum = Math.max(0, Number(gstPercent) || 0)
  const taxableNum = Math.max(0, subtotalNum - discountNum)
  const gstAmountNum = Number(((taxableNum * gstNum) / 100).toFixed(2))
  const roundOffNum = Number(roundOff) || 0
  const grandTotalNum = Number((taxableNum + gstAmountNum + roundOffNum).toFixed(2))

  const handleTermsChange = (newTerms: string) => {
    setTerms(newTerms)
    const opt = TERMS_OPTIONS.find((t) => t.label === newTerms)
    if (opt && invoiceDate) {
      setDueDate(addDaysToDate(invoiceDate, opt.days))
    }
  }

  const handleInvoiceDateChange = (newDate: string) => {
    setInvoiceDate(newDate)
    const opt = TERMS_OPTIONS.find((t) => t.label === terms)
    if (opt && newDate) {
      setDueDate(addDaysToDate(newDate, opt.days))
    }
  }

  const handleAutoRoundOff = () => {
    const rawTotal = taxableNum + gstAmountNum
    const rounded = Math.round(rawTotal)
    setRoundOff((rounded - rawTotal).toFixed(2))
  }

  const handleGenerate = async (order: PendingOrder) => {
    setGeneratingId(order.id)
    setGenError('')
    try {
      const payload = order.kind === 'in' ? { in_job_id: order.id } : { out_job_id: order.id }
      const res = await api.post<{ id: number }>('/invoices/generate-for-job/', payload)
      await queryClient.invalidateQueries({ queryKey: ['invoices'] })
      await queryClient.invalidateQueries({ queryKey: ['pending-orders'] })
      onGenerated(res.data.id)
    } catch (err) {
      setGenError(apiError(err))
    } finally {
      setGeneratingId(null)
    }
  }

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customerName.trim()) {
      setGenError('Customer name is required.')
      return
    }
    if (computedItems.every((r) => !r.description.trim() && r.lineGross <= 0)) {
      setGenError('Add at least one item with a description or rate.')
      return
    }
    if (discountNum > subtotalNum) {
      setGenError('Discount cannot exceed subtotal.')
      return
    }
    setCreatingManual(true)
    setGenError('')
    try {
      const serializedItems = computedItems
        .filter((r) => r.description.trim() || r.lineGross > 0)
        .map((r) => ({
          description: r.description.trim() || 'Printing Services',
          details: r.details.trim(),
          hsn_sac: r.hsn_sac.trim() || '998912',
          quantity: r.qty,
          unit_price: r.rate.toFixed(2),
          amount: r.lineGross.toFixed(2),
        }))

      const res = await api.post<{ id: number }>('/invoices/', {
        customer_name_snapshot: customerName.trim(),
        customer_contact_snapshot: customerContact.trim(),
        customer_gstin_snapshot: customerGstin.trim().toUpperCase(),
        customer_address_snapshot: customerAddress.trim(),
        invoice_date: invoiceDate || today,
        ...(invoiceNo.trim() ? { invoice_no: invoiceNo.trim() } : {}),
        order_reference: orderReference.trim(),
        terms,
        due_date: dueDate || invoiceDate || today,
        subject: subject.trim(),
        subtotal: subtotalNum.toFixed(2),
        discount: discountNum.toFixed(2),
        gst_percent: gstNum.toFixed(2),
        round_off: roundOffNum.toFixed(2),
        payment_status: paymentStatus,
        notes: notes.trim(),
        line_items: serializedItems,
      })
      await queryClient.invalidateQueries({ queryKey: ['invoices'] })
      onGenerated(res.data.id)
    } catch (err) {
      setGenError(apiError(err))
    } finally {
      setCreatingManual(false)
    }
  }

  return (
    <Dialog open onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
        <Typography variant="h6" fontWeight={700}>New Invoice</Typography>
        <IconButton size="small" onClick={onClose}><CloseRounded /></IconButton>
      </DialogTitle>
      <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 3 }}>
        <Tabs value={tab} onChange={(_, v) => { setGenError(''); setTab(v) }}>
          <Tab value="manual" label="Manual Invoice" />
          <Tab value="orders" label={`From Pending Orders (${orders.length})`} />
        </Tabs>
      </Box>
      <DialogContent dividers sx={{ bgcolor: tab === 'manual' ? '#fafafa' : undefined }}>
        {genError && <Alert severity="error" sx={{ mb: 2 }}>{genError}</Alert>}
        {tab === 'manual' ? (
          <Box component="form" id="manual-invoice-form" onSubmit={handleCreateManual} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            {/* Top Customer & Invoice Metadata */}
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr' }, gap: 2 }}>
                <Autocomplete
                  freeSolo
                  options={customers}
                  getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.name)}
                  inputValue={customerName}
                  onInputChange={(_, newValue) => setCustomerName(newValue)}
                  onChange={(_, selected) => {
                    if (selected && typeof selected !== 'string') {
                      setCustomerName(selected.name)
                      setCustomerContact(selected.mobile || '')
                      setCustomerGstin(selected.gst_number || '')
                      setCustomerAddress(selected.billing_address || selected.address || '')
                    }
                  }}
                  sx={{ gridColumn: { md: '1 / 3' } }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Customer Name *"
                      placeholder="Select or type a customer name"
                      size="small"
                      required
                    />
                  )}
                />
                <TextField
                  select
                  label="Payment Status"
                  size="small"
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'partial' | 'unpaid')}
                >
                  <MenuItem value="paid">Paid</MenuItem>
                  <MenuItem value="partial">Partial</MenuItem>
                  <MenuItem value="unpaid">Unpaid</MenuItem>
                </TextField>

                <TextField
                  label="Invoice#"
                  placeholder="Auto-generated if blank"
                  size="small"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                />
                <TextField
                  label="Order Number"
                  size="small"
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                />
                <TextField
                  label="Customer GSTIN"
                  size="small"
                  inputProps={{ maxLength: 15 }}
                  value={customerGstin}
                  onChange={(e) => setCustomerGstin(e.target.value)}
                />

                <TextField
                  label="Invoice Date *"
                  type="date"
                  required
                  size="small"
                  slotProps={{ inputLabel: { shrink: true } }}
                  value={invoiceDate}
                  onChange={(e) => handleInvoiceDateChange(e.target.value)}
                />
                <TextField
                  select
                  label="Terms"
                  size="small"
                  value={terms}
                  onChange={(e) => handleTermsChange(e.target.value)}
                >
                  {TERMS_OPTIONS.map((t) => (
                    <MenuItem key={t.label} value={t.label}>{t.label}</MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="Due Date"
                  type="date"
                  size="small"
                  slotProps={{ inputLabel: { shrink: true } }}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />

                <TextField
                  label="Subject"
                  placeholder="Let your customer know what this Invoice is for"
                  size="small"
                  sx={{ gridColumn: { md: '1 / 3' } }}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
                <TextField
                  label="Customer Contact"
                  size="small"
                  value={customerContact}
                  onChange={(e) => setCustomerContact(e.target.value)}
                />

                <TextField
                  label="Billing / Shipping Address"
                  size="small"
                  multiline
                  rows={2}
                  sx={{ gridColumn: { md: '1 / -1' } }}
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                />
              </Box>
            </Paper>

            {/* Item Table */}
            <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
              <Box sx={{ px: 2, py: 1.25, bgcolor: '#f4f5f7', borderBottom: 1, borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography fontWeight={700} fontSize={14}>Item Table</Typography>
                <TextField
                  select
                  label="GST Rate"
                  size="small"
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  sx={{ width: 140, bgcolor: 'white' }}
                >
                  {['0', '5', '12', '18', '28'].map((rate) => (
                    <MenuItem key={rate} value={rate}>GST {rate}%</MenuItem>
                  ))}
                </TextField>
              </Box>
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#fafafa' }}>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, minWidth: 220 }}>ITEM DETAILS</TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 105 }}>HSN/SAC</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11, width: 95 }}>QUANTITY</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11, width: 110 }}>RATE (₹)</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11, width: 135 }}>DISCOUNT</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, fontSize: 11, width: 110 }}>AMOUNT (₹)</TableCell>
                      <TableCell sx={{ width: 42 }} />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {computedItems.map((row, idx) => (
                      <TableRow key={idx} sx={{ '& td': { verticalAlign: 'top', py: 1 } }}>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            placeholder="Item name or description"
                            value={row.description}
                            onChange={(e) => updateItem(idx, { description: e.target.value })}
                            sx={{ mb: 0.75 }}
                          />
                          <TextField
                            fullWidth
                            size="small"
                            placeholder="Additional details (optional)"
                            value={row.details}
                            onChange={(e) => updateItem(idx, { details: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            value={row.hsn_sac}
                            onChange={(e) => updateItem(idx, { hsn_sac: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            inputProps={{ min: 0, step: '0.01', style: { textAlign: 'right' } }}
                            value={row.quantity}
                            onChange={(e) => updateItem(idx, { quantity: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            inputProps={{ min: 0, step: '0.01', style: { textAlign: 'right' } }}
                            value={row.rate}
                            onChange={(e) => updateItem(idx, { rate: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', gap: 0.5 }}>
                            <TextField
                              size="small"
                              type="number"
                              inputProps={{ min: 0, step: '0.01', style: { textAlign: 'right' } }}
                              value={row.discount}
                              onChange={(e) => updateItem(idx, { discount: e.target.value })}
                              sx={{ flex: 1 }}
                            />
                            <TextField
                              select
                              size="small"
                              value={row.discount_type}
                              onChange={(e) => updateItem(idx, { discount_type: e.target.value as 'pct' | 'amt' })}
                              sx={{ width: 56 }}
                            >
                              <MenuItem value="pct">%</MenuItem>
                              <MenuItem value="amt">₹</MenuItem>
                            </TextField>
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ pt: 2, fontWeight: 700, fontSize: 13 }}>
                          {fmtNum(row.lineNet)}
                        </TableCell>
                        <TableCell align="center" sx={{ pt: 1.5 }}>
                          <IconButton
                            size="small"
                            color="error"
                            disabled={items.length <= 1}
                            onClick={() => removeItemRow(idx)}
                          >
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
              <Box sx={{ p: 1.5, borderTop: 1, borderColor: 'divider', bgcolor: '#fafafa' }}>
                <Button size="small" variant="outlined" startIcon={<AddRounded />} onClick={addItemRow}>
                  Add New Row
                </Button>
              </Box>
            </Paper>

            {/* Bottom Split: Customer Notes | Summary */}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 380px' }, gap: 2.5, alignItems: 'start' }}>
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                <TextField
                  label="Customer Notes"
                  fullWidth
                  size="small"
                  multiline
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  helperText="Will be displayed on the invoice"
                />
              </Paper>

              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#f8f9fb' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75, fontSize: 13 }}>
                  <Typography fontSize={13} color="text.secondary">Sub Total</Typography>
                  <Typography fontSize={13} fontWeight={600}>{fmtNum(subtotalNum)}</Typography>
                </Box>
                {discountNum > 0 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75, fontSize: 13 }}>
                    <Typography fontSize={13} color="text.secondary">Discount</Typography>
                    <Typography fontSize={13} color="error.main">(-) {fmtNum(discountNum)}</Typography>
                  </Box>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75, fontSize: 13 }}>
                  <Typography fontSize={13} color="text.secondary">GST ({gstNum}%)</Typography>
                  <Typography fontSize={13} fontWeight={500}>{fmtNum(gstAmountNum)}</Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.75, gap: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography fontSize={13} color="text.secondary">Round off</Typography>
                    <Button size="small" variant="text" onClick={handleAutoRoundOff} sx={{ minWidth: 0, px: 0.75, py: 0, fontSize: 11 }}>
                      Auto
                    </Button>
                  </Box>
                  <TextField
                    size="small"
                    type="number"
                    inputProps={{ step: '0.01', style: { textAlign: 'right', padding: '4px 8px' } }}
                    value={roundOff}
                    onChange={(e) => setRoundOff(e.target.value)}
                    sx={{ width: 96, bgcolor: 'white' }}
                  />
                </Box>
                <Divider sx={{ my: 1 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pt: 0.5 }}>
                  <Typography fontSize={15} fontWeight={800}>Total ( ₹ )</Typography>
                  <Typography fontSize={16} fontWeight={800} color="primary.main">{fmt(grandTotalNum)}</Typography>
                </Box>
              </Paper>
            </Box>
          </Box>
        ) : (
          <>
            {error && <Alert severity="error" sx={{ mb: 2 }}>{apiError(error)}</Alert>}
            {isLoading ? (
              <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
            ) : orders.length === 0 ? (
              <Box sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>
                <ReceiptLongRounded sx={{ fontSize: 44, opacity: 0.3, mb: 1 }} />
                <Typography fontWeight={600}>No pending orders to invoice</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>All completed production orders have already been invoiced.</Typography>
              </Box>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Job No</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Type</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Customer</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Delivery</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orders.map((o) => (
                    <TableRow key={`${o.kind}-${o.id}`}>
                      <TableCell sx={{ fontWeight: 700 }}>{o.job_number}</TableCell>
                      <TableCell><Chip size="small" label={o.kind === 'in' ? 'In Job' : 'Out Job'} /></TableCell>
                      <TableCell>{o.customer_name || '—'}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>₹{Number(o.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell><Chip size="small" variant="outlined" label={o.delivery_status.toUpperCase()} /></TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="contained"
                          disabled={generatingId === o.id}
                          onClick={() => handleGenerate(o)}
                        >
                          {generatingId === o.id ? 'Generating…' : 'Generate Invoice'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </DialogContent>
      {tab === 'manual' && (
        <DialogActions sx={{ px: 3, py: 1.5 }}>
          <Button onClick={onClose} disabled={creatingManual}>Cancel</Button>
          <Button type="submit" form="manual-invoice-form" variant="contained" disabled={creatingManual}>
            {creatingManual ? 'Creating…' : 'Create Invoice'}
          </Button>
        </DialogActions>
      )}
    </Dialog>
  )
}

const PAGE_SIZE = 15

export function InvoiceManagementPage() {
  const [search, setSearch] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [deliveryStatus, setDeliveryStatus] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [previewId, setPreviewId] = useState<number | null>(null)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [exportingExcel, setExportingExcel] = useState(false)
  const [exportError, setExportError] = useState('')

  const params: Record<string, string | number> = { page, page_size: PAGE_SIZE }
  if (search) params.search = search
  if (paymentStatus) params.payment_status = paymentStatus
  if (deliveryStatus) params.delivery_status = deliveryStatus
  if (dateFrom) params.date_from = dateFrom
  if (dateTo) params.date_to = dateTo

  const query = useQuery({
    queryKey: ['invoices', params],
    queryFn: async () => {
      const res = await api.get<Invoice[] | { results: Invoice[]; count: number }>('/invoices/', { params })
      const data = res.data
      if (Array.isArray(data)) {
        return { results: data, count: data.length, isRawArray: true }
      }
      return { results: data?.results ?? [], count: data?.count ?? 0, isRawArray: false }
    },
  })

  const allInvoices = query.data?.results ?? []
  const totalCount = query.data?.count ?? 0
  const displayedInvoices = query.data?.isRawArray
    ? allInvoices.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : allInvoices

  const activeFilters = [paymentStatus, deliveryStatus].filter(Boolean).length

  const handleExportGstExcel = async () => {
    setExportingExcel(true)
    setExportError('')
    try {
      const collected: Invoice[] = []
      let currentPage = 1
      let hasMore = true
      while (hasMore) {
        const exportParams: Record<string, string | number> = { page: currentPage, page_size: 200 }
        if (search) exportParams.search = search
        if (paymentStatus) exportParams.payment_status = paymentStatus
        if (deliveryStatus) exportParams.delivery_status = deliveryStatus
        if (dateFrom) exportParams.date_from = dateFrom
        if (dateTo) exportParams.date_to = dateTo

        const res = await api.get<Invoice[] | { results: Invoice[]; count: number; next: string | null }>('/invoices/', { params: exportParams })
        const data = res.data
        if (Array.isArray(data)) {
          collected.push(...data)
          hasMore = false
        } else {
          collected.push(...(data?.results ?? []))
          hasMore = Boolean(data?.next)
          currentPage += 1
        }
      }

      if (collected.length === 0) {
        setExportError('No invoices found for the selected date range and filters.')
        return
      }

      let totSubtotal = 0
      let totDiscount = 0
      let totTaxable = 0
      let totCgst = 0
      let totSgst = 0
      let totIgst = 0
      let totGst = 0
      let totRoundOff = 0
      let totGrand = 0

      const rows = collected.map((inv) => {
        const subtotal = Number(inv.subtotal || 0)
        const discount = Number(inv.discount || 0)
        const taxable = Number(inv.taxable_amount || 0)
        const gstAmt = Number(inv.gst_amount || 0)
        const cgst = inv.is_igst_applicable ? 0 : Number(inv.cgst_amount || 0)
        const sgst = inv.is_igst_applicable ? 0 : Number(inv.sgst_amount || 0)
        const igst = inv.is_igst_applicable ? gstAmt : 0
        const roundOff = Number(inv.round_off || 0)
        const grand = Number(inv.grand_total || 0)

        totSubtotal += subtotal
        totDiscount += discount
        totTaxable += taxable
        totCgst += cgst
        totSgst += sgst
        totIgst += igst
        totGst += gstAmt
        totRoundOff += roundOff
        totGrand += grand

        const custGstin = inv.customer_gstin_snapshot || ''
        return {
          invoice_no: inv.invoice_no,
          invoice_date: formatInvoiceDate(inv.invoice_date),
          customer_name: inv.customer_name_snapshot || inv.customer_name || '—',
          customer_gstin: custGstin || 'Unregistered',
          supply_type: custGstin ? 'B2B' : 'B2C',
          place_of_supply: getPlaceOfSupply(custGstin, inv.company_gstin_snapshot),
          order_ref: inv.order_reference || '—',
          subtotal: Number(subtotal.toFixed(2)),
          discount: Number(discount.toFixed(2)),
          taxable_value: Number(taxable.toFixed(2)),
          gst_rate: Number(inv.gst_percent || 0),
          cgst: Number(cgst.toFixed(2)),
          sgst: Number(sgst.toFixed(2)),
          igst: Number(igst.toFixed(2)),
          total_tax: Number(gstAmt.toFixed(2)),
          round_off: Number(roundOff.toFixed(2)),
          grand_total: Number(grand.toFixed(2)),
          payment_status: (inv.payment_status || '').toUpperCase(),
        }
      })

      const periodText = dateFrom || dateTo
        ? `${dateFrom ? formatInvoiceDate(dateFrom) : 'Start'} to ${dateTo ? formatInvoiceDate(dateTo) : 'Today'}`
        : 'All Dates'

      exportReportToExcel({
        title: 'GST Sales Register (Tax Invoices)',
        subtitle: `Total Invoices: ${collected.length}`,
        periodText,
        filenamePrefix: `GST_Invoices_${dateFrom || 'all'}_to_${dateTo || 'all'}`,
        columns: [
          { header: 'Invoice No', key: 'invoice_no' },
          { header: 'Invoice Date', key: 'invoice_date' },
          { header: 'Customer Name', key: 'customer_name' },
          { header: 'Customer GSTIN', key: 'customer_gstin' },
          { header: 'Supply Type', key: 'supply_type' },
          { header: 'Place of Supply', key: 'place_of_supply' },
          { header: 'Order Ref', key: 'order_ref' },
          { header: 'Subtotal (₹)', key: 'subtotal' },
          { header: 'Discount (₹)', key: 'discount' },
          { header: 'Taxable Value (₹)', key: 'taxable_value' },
          { header: 'GST %', key: 'gst_rate' },
          { header: 'CGST (₹)', key: 'cgst' },
          { header: 'SGST (₹)', key: 'sgst' },
          { header: 'IGST (₹)', key: 'igst' },
          { header: 'Total Tax (₹)', key: 'total_tax' },
          { header: 'Round Off (₹)', key: 'round_off' },
          { header: 'Invoice Value (₹)', key: 'grand_total' },
          { header: 'Payment Status', key: 'payment_status' },
        ],
        rows,
        summaryRow: {
          subtotal: Number(totSubtotal.toFixed(2)),
          discount: Number(totDiscount.toFixed(2)),
          taxable_value: Number(totTaxable.toFixed(2)),
          cgst: Number(totCgst.toFixed(2)),
          sgst: Number(totSgst.toFixed(2)),
          igst: Number(totIgst.toFixed(2)),
          total_tax: Number(totGst.toFixed(2)),
          round_off: Number(totRoundOff.toFixed(2)),
          grand_total: Number(totGrand.toFixed(2)),
        },
      })
    } catch (err) {
      setExportError(apiError(err))
    } finally {
      setExportingExcel(false)
    }
  }

  return (
    <Box>
      {previewId && <InvoicePreviewDialog invoiceId={previewId} onClose={() => setPreviewId(null)} />}
      {generateOpen && (
        <GenerateInvoiceDialog
          onClose={() => setGenerateOpen(false)}
          onGenerated={(id) => {
            setGenerateOpen(false)
            setPreviewId(id)
          }}
        />
      )}

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ p: 1.2, borderRadius: 2, bgcolor: 'primary.main', color: 'white', display: 'flex' }}>
            <ReceiptLongRounded />
          </Box>
          <Box>
            <Typography variant="h5" fontWeight={700}>Invoice Management</Typography>
            <Typography variant="body2" color="text.secondary">All generated invoices · auto-created on delivery</Typography>
          </Box>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => setGenerateOpen(true)}
          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}
        >
          Generate Invoice
        </Button>
      </Box>

      {/* Toolbar */}
      <Box sx={{ display: 'flex', gap: 1.5, mb: 2, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField
          size="small" placeholder="Search invoices, orders, customers…"
          value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
          sx={{ minWidth: 260, flex: { sm: '1 1 260px', md: '0 1 280px' } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment> } }}
        />
        <TextField
          label="From Date"
          type="date"
          size="small"
          value={dateFrom}
          onChange={e => { setDateFrom(e.target.value); setPage(1) }}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label="To Date"
          type="date"
          size="small"
          value={dateTo}
          onChange={e => { setDateTo(e.target.value); setPage(1) }}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        {(dateFrom || dateTo) && (
          <Button size="small" variant="text" onClick={() => { setDateFrom(''); setDateTo(''); setPage(1) }}>
            Clear Dates
          </Button>
        )}
        <Tooltip title="More Filters (Payment / Delivery)">
          <IconButton
            onClick={() => setShowFilters(v => !v)}
            sx={{ border: '1px solid', borderColor: activeFilters ? 'primary.main' : 'divider', borderRadius: 1.5 }}
          >
            <Badge badgeContent={activeFilters} color="primary">
              <FilterListRounded />
            </Badge>
          </IconButton>
        </Tooltip>
        <Button
          variant="outlined"
          color="success"
          startIcon={exportingExcel ? <CircularProgress size={16} color="inherit" /> : <TableViewRounded />}
          onClick={handleExportGstExcel}
          disabled={exportingExcel}
          sx={{ ml: { md: 'auto' }, textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
        >
          {exportingExcel ? 'Exporting…' : 'Download Excel (GST)'}
        </Button>
      </Box>

      {/* Filters panel */}
      {showFilters && (
        <Box sx={{ display: 'flex', gap: 2, mb: 2, flexWrap: 'wrap', p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
          <TextField select label="Payment Status" size="small" value={paymentStatus} onChange={e => { setPaymentStatus(e.target.value); setPage(1) }} sx={{ minWidth: 150 }}>
            <MenuItem value="">All Payments</MenuItem>
            <MenuItem value="paid">Paid</MenuItem>
            <MenuItem value="partial">Partial</MenuItem>
            <MenuItem value="unpaid">Unpaid</MenuItem>
          </TextField>
          <TextField select label="Delivery Status" size="small" value={deliveryStatus} onChange={e => { setDeliveryStatus(e.target.value); setPage(1) }} sx={{ minWidth: 150 }}>
            <MenuItem value="">All Deliveries</MenuItem>
            <MenuItem value="delivered">Delivered</MenuItem>
            <MenuItem value="dispatched">Dispatched</MenuItem>
            <MenuItem value="ready">Ready</MenuItem>
            <MenuItem value="pending">Pending</MenuItem>
          </TextField>
          <Button variant="text" onClick={() => { setPaymentStatus(''); setDeliveryStatus(''); setDateFrom(''); setDateTo(''); setPage(1) }}>Clear All</Button>
        </Box>
      )}

      {exportError && <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setExportError('')}>{exportError}</Alert>}

      {/* Table */}
      {query.isError && <Alert severity="error">{apiError(query.error)}</Alert>}

      <Paper elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <Table>
          <TableHead sx={{ bgcolor: '#f5f3ef' }}>
            <TableRow>
              {['Invoice No', 'Date', 'Order Ref', 'Customer', 'Amount', 'GST', 'Grand Total', 'Payment', 'Delivery', 'Actions'].map(h => (
                <TableCell key={h} sx={{ fontWeight: 700, fontSize: 12, py: 1.5 }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {query.isPending ? (
              <TableRow>
                <TableCell colSpan={10} align="center" sx={{ py: 6 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : displayedInvoices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                  <ReceiptLongRounded sx={{ fontSize: 40, mb: 1, display: 'block', mx: 'auto', opacity: 0.3 }} />
                  No invoices found
                </TableCell>
              </TableRow>
            ) : displayedInvoices.map((inv) => (
              <TableRow key={inv.id} hover sx={{ cursor: 'pointer' }} onClick={() => setPreviewId(inv.id)}>
                <TableCell sx={{ fontWeight: 700, color: 'primary.main' }}>{inv.invoice_no}</TableCell>
                <TableCell>{inv.invoice_date}</TableCell>
                <TableCell sx={{ color: 'text.secondary', fontSize: 12 }}>{inv.order_reference || '—'}</TableCell>
                <TableCell>{inv.customer_name_snapshot || inv.customer_name || '—'}</TableCell>
                <TableCell>{fmt(inv.subtotal)}</TableCell>
                <TableCell>{fmt(inv.gst_amount)} <Typography component="span" fontSize={10} color="text.secondary">({inv.gst_percent}%)</Typography></TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{fmt(inv.grand_total)}</TableCell>
                <TableCell>
                  <Chip label={inv.payment_status?.toUpperCase()} color={statusColors[inv.payment_status] || 'default'} size="small" sx={{ fontWeight: 700 }} />
                </TableCell>
                <TableCell>
                  <Chip
                    label={(inv.delivery_status || 'delivered').toUpperCase()}
                    color={deliveryStatusColors[inv.delivery_status || 'delivered'] || 'default'}
                    size="small"
                    variant="outlined"
                    sx={{ fontWeight: 700 }}
                  />
                </TableCell>
                <TableCell onClick={e => e.stopPropagation()}>
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <Tooltip title="Preview / Print">
                      <IconButton size="small" color="primary" onClick={() => setPreviewId(inv.id)}><VisibilityRounded fontSize="small" /></IconButton>
                    </Tooltip>
                    <Tooltip title="Download PDF">
                      <IconButton size="small" color="secondary" onClick={async () => {
                        const data = await api.get<InvoiceData>(`/invoices/${inv.id}/preview-data/`)
                        await generateInvoicePDF(data.data)
                      }}><DownloadRounded fontSize="small" /></IconButton>
                    </Tooltip>
                    <Tooltip title="Print">
                      <IconButton size="small" onClick={() => setPreviewId(inv.id)}><PrintRounded fontSize="small" /></IconButton>
                    </Tooltip>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>

      {/* Pagination */}
      {totalCount > PAGE_SIZE && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Pagination
            count={Math.ceil(totalCount / PAGE_SIZE)} page={page}
            onChange={(_, v) => setPage(v)} color="primary"
          />
        </Box>
      )}
    </Box>
  )
}
