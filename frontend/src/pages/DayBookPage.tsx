import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, FormControl, Grid, IconButton, InputLabel, MenuItem,
  Paper, Select, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import AddRounded from '@mui/icons-material/AddRounded'
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded'
import CalendarTodayRounded from '@mui/icons-material/CalendarTodayRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import EditRounded from '@mui/icons-material/EditRounded'
import AccountBalanceWalletRounded from '@mui/icons-material/AccountBalanceWalletRounded'
import PrintRounded from '@mui/icons-material/PrintRounded'
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded'
import TrendingDownRounded from '@mui/icons-material/TrendingDownRounded'

import { api, apiError } from '../api/client'
import { PageHeader } from '../components/PageHeader'

interface DayBookItem {
  id: string
  raw_id: number
  sno: number
  source_type: string
  date: string
  iso_date: string
  particulars: string
  payment_method: 'Cash' | 'GPay'
  amount: number
  account_name: string
  reference_no?: string
  recorded_by?: string
  can_delete: boolean
}

interface DayBookResponse {
  date: string
  date_display: string
  incomes: DayBookItem[]
  expenses: DayBookItem[]
  total_income: number
  total_expenses: number
  net_earned: number
  summary: {
    cash_income: number
    gpay_income: number
    cash_expense: number
    gpay_expense: number
    net_cash: number
    net_gpay: number
  }
}

function formatINR(val: number | string) {
  return `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function shiftDate(dateStr: string, days: number): string {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export function DayBookPage() {
  const queryClient = useQueryClient()
  const todayStr = new Date().toISOString().slice(0, 10)
  const [selectedDate, setSelectedDate] = useState<string>(todayStr)
  const [methodFilter, setMethodFilter] = useState<'all' | 'Cash' | 'GPay'>('all')

  // Manual entry modal state
  const [modalOpen, setModalOpen] = useState(false)
  const [entryType, setEntryType] = useState<'income' | 'expense'>('income')
  const [particulars, setParticulars] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'GPay'>('Cash')
  const [entryDate, setEntryDate] = useState(selectedDate)
  const [referenceNo, setReferenceNo] = useState('')
  const [category, setCategory] = useState('')
  const [formError, setFormError] = useState('')

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<DayBookItem | null>(null)
  const [deleteError, setDeleteError] = useState('')

  // Edit vendor payment state
  interface EditingVendorItem {
    id: number
    particulars: string
    amount: string
    method: 'Cash' | 'GPay'
    paymentDate: string
    referenceNo: string
  }
  const [editingVendor, setEditingVendor] = useState<EditingVendorItem | null>(null)
  const [editVendorError, setEditVendorError] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['daybook', selectedDate, methodFilter],
    queryFn: async () => {
      const params: Record<string, string> = { date: selectedDate }
      if (methodFilter !== 'all') params.method = methodFilter
      return (await api.get<DayBookResponse>('/daybook/', { params })).data
    },
    refetchInterval: 15_000,
  })

  // Create entry mutation
  const createMutation = useMutation({
    mutationFn: async () => {
      if (!particulars.trim()) throw new Error('Enter particulars / description.')
      if (!amount || Number(amount) <= 0) throw new Error('Enter a valid positive amount.')
      if (!['Cash', 'GPay'].includes(paymentMethod)) throw new Error('Payment method must be Cash or GPay.')

      await api.post('/daybook/', {
        entry_type: entryType,
        particulars: particulars.trim(),
        amount: Number(amount),
        payment_method: paymentMethod,
        date: entryDate || selectedDate,
        category: category.trim() || null,
        reference_no: referenceNo.trim() || null,
      })
    },
    onSuccess: async () => {
      setModalOpen(false)
      setParticulars('')
      setAmount('')
      setReferenceNo('')
      setCategory('')
      setFormError('')
      await queryClient.invalidateQueries({ queryKey: ['daybook'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-unified-ledger'] })
      await queryClient.invalidateQueries({ queryKey: ['resource', 'finance-summary'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => setFormError(apiError(err)),
  })

  // Delete entry mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/daybook/${id}/`)
    },
    onSuccess: async () => {
      setDeleteTarget(null)
      setDeleteError('')
      await queryClient.invalidateQueries({ queryKey: ['daybook'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-unified-ledger'] })
      await queryClient.invalidateQueries({ queryKey: ['resource', 'finance-summary'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => setDeleteError(apiError(err)),
  })

  // Edit Vendor Payment mutation
  const editVendorMutation = useMutation({
    mutationFn: async () => {
      if (!editingVendor) return
      const amt = Number(editingVendor.amount)
      if (isNaN(amt) || amt <= 0) throw new Error('Enter a valid payment amount.')
      await api.patch(`/vendor-payments/${editingVendor.id}/`, {
        amount: amt,
        payment_date: editingVendor.paymentDate,
        method: editingVendor.method,
        reference_no: editingVendor.referenceNo.trim(),
      })
    },
    onSuccess: async () => {
      setEditingVendor(null)
      setEditVendorError('')
      await queryClient.invalidateQueries({ queryKey: ['daybook'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-unified-ledger'] })
      await queryClient.invalidateQueries({ queryKey: ['resource', 'finance-summary'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => setEditVendorError(apiError(err)),
  })

  // Delete Vendor Payment mutation
  const deleteVendorPaymentMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/vendor-payments/${id}/`)
    },
    onSuccess: async () => {
      setEditingVendor(null)
      setEditVendorError('')
      await queryClient.invalidateQueries({ queryKey: ['daybook'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-unified-ledger'] })
      await queryClient.invalidateQueries({ queryKey: ['resource', 'finance-summary'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => setEditVendorError(apiError(err)),
  })

  const handleOpenEditVendor = (item: DayBookItem) => {
    setEditVendorError('')
    setEditingVendor({
      id: item.raw_id,
      particulars: item.particulars,
      amount: String(item.amount),
      method: item.payment_method,
      paymentDate: item.iso_date || selectedDate,
      referenceNo: item.reference_no || '',
    })
  }

  const openAddModal = (type: 'income' | 'expense') => {
    setEntryType(type)
    setEntryDate(selectedDate)
    setParticulars('')
    setAmount('')
    setPaymentMethod('Cash')
    setReferenceNo('')
    setCategory('')
    setFormError('')
    setModalOpen(true)
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <Box sx={{ maxWidth: 1400, mx: 'auto', p: { xs: 1.5, sm: 2.5 } }}>
      <PageHeader
        title="Day Book (Daily Report)"
        description="Daily register of customer & manual incomes, supplier & manual expenses, with Cash and GPay tracking."
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 1 }}>
            <Button
              variant="contained"
              color="success"
              startIcon={<AddRounded />}
              onClick={() => openAddModal('income')}
              sx={{ fontWeight: 650, borderRadius: 2 }}
            >
              + Add Income
            </Button>
            <Button
              variant="contained"
              color="error"
              startIcon={<AddRounded />}
              onClick={() => openAddModal('expense')}
              sx={{ fontWeight: 650, borderRadius: 2 }}
            >
              + Add Expense
            </Button>
            <Button
              variant="outlined"
              startIcon={<PrintRounded />}
              onClick={handlePrint}
              sx={{ fontWeight: 600, borderRadius: 2 }}
            >
              Print Report
            </Button>
          </Stack>
        }
      />

      {/* Date & Filter Controls Bar */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 3,
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 2.5,
          bgcolor: 'background.paper',
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          alignItems={{ xs: 'stretch', md: 'center' }}
          justifyContent="space-between"
        >
          {/* Date Picker & Quick Shift Buttons */}
          <Stack direction="row" spacing={1} alignItems="center">
            <IconButton
              size="small"
              onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
              title="Previous Day"
              sx={{ border: '1px solid', borderColor: 'divider' }}
            >
              <ArrowBackRounded fontSize="small" />
            </IconButton>

            <TextField
              type="date"
              size="small"
              label="Report Date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ width: 170 }}
            />

            <IconButton
              size="small"
              onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
              title="Next Day"
              sx={{ border: '1px solid', borderColor: 'divider' }}
            >
              <ArrowForwardRounded fontSize="small" />
            </IconButton>

            <Button
              size="small"
              variant={selectedDate === todayStr ? 'contained' : 'outlined'}
              onClick={() => setSelectedDate(todayStr)}
              startIcon={<CalendarTodayRounded sx={{ fontSize: 16 }} />}
              sx={{ textTransform: 'none', fontWeight: 600, ml: 0.5 }}
            >
              Today
            </Button>
          </Stack>

          {/* Payment Method Filter */}
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, mr: 0.5 }}>
              Payment Mode:
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={methodFilter}
              onChange={(_, val) => val && setMethodFilter(val)}
              sx={{ height: 36 }}
            >
              <ToggleButton value="all" sx={{ px: 1.5, textTransform: 'none', fontWeight: 600 }}>
                All Modes
              </ToggleButton>
              <ToggleButton value="Cash" sx={{ px: 1.5, textTransform: 'none', fontWeight: 600 }}>
                💵 Cash
              </ToggleButton>
              <ToggleButton value="GPay" sx={{ px: 1.5, textTransform: 'none', fontWeight: 600 }}>
                📱 GPay
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Stack>
      </Paper>

      {/* Loading & Error States */}
      {isLoading && (
        <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}>
          <CircularProgress />
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {apiError(error)}
        </Alert>
      )}

      {data && (
        <>
          {/* Quick Metrics Strip */}
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Card elevation={0} sx={{ border: '1px solid #bbf7d0', bgcolor: '#f0fdf4', borderRadius: 2 }}>
                <CardContent sx={{ py: 1.8, '&:last-child': { pb: 1.8 } }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="caption" sx={{ color: '#166534', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Total Income
                      </Typography>
                      <Typography variant="h5" sx={{ color: '#15803d', fontWeight: 750, mt: 0.3 }}>
                        {formatINR(data.total_income)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Cash: {formatINR(data.summary.cash_income)} · GPay: {formatINR(data.summary.gpay_income)}
                      </Typography>
                    </Box>
                    <TrendingUpRounded sx={{ fontSize: 36, color: '#22c55e', opacity: 0.8 }} />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 12, sm: 4 }}>
              <Card elevation={0} sx={{ border: '1px solid #fecaca', bgcolor: '#fef2f2', borderRadius: 2 }}>
                <CardContent sx={{ py: 1.8, '&:last-child': { pb: 1.8 } }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="caption" sx={{ color: '#991b1b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Total Expenses
                      </Typography>
                      <Typography variant="h5" sx={{ color: '#b91c1c', fontWeight: 750, mt: 0.3 }}>
                        {formatINR(data.total_expenses)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Cash: {formatINR(data.summary.cash_expense)} · GPay: {formatINR(data.summary.gpay_expense)}
                      </Typography>
                    </Box>
                    <TrendingDownRounded sx={{ fontSize: 36, color: '#ef4444', opacity: 0.8 }} />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 12, sm: 4 }}>
              <Card
                elevation={0}
                sx={{
                  border: '1px solid',
                  borderColor: data.net_earned >= 0 ? '#bbf7d0' : '#fecaca',
                  bgcolor: data.net_earned >= 0 ? '#ecfdf5' : '#fff1f2',
                  borderRadius: 2,
                }}
              >
                <CardContent sx={{ py: 1.8, '&:last-child': { pb: 1.8 } }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography
                        variant="caption"
                        sx={{
                          color: data.net_earned >= 0 ? '#065f46' : '#9f1239',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                        }}
                      >
                        {data.date_display} Net Earned
                      </Typography>
                      <Typography
                        variant="h5"
                        sx={{
                          color: data.net_earned >= 0 ? '#047857' : '#be123c',
                          fontWeight: 800,
                          mt: 0.3,
                        }}
                      >
                        {formatINR(data.net_earned)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Net Cash: {formatINR(data.summary.net_cash)} · Net GPay: {formatINR(data.summary.net_gpay)}
                      </Typography>
                    </Box>
                    <AccountBalanceWalletRounded
                      sx={{
                        fontSize: 36,
                        color: data.net_earned >= 0 ? '#10b981' : '#f43f5e',
                        opacity: 0.8,
                      }}
                    />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {/* MAIN TWO-COLUMN DAILY REPORT (Matching User-Uploaded Image Format) */}
          <Paper
            elevation={1}
            sx={{
              border: '2px solid #0f172a',
              borderRadius: 2,
              overflow: 'hidden',
              bgcolor: 'background.paper',
              mb: 3,
            }}
          >
            {/* Top Sheet Title */}
            <Box
              sx={{
                py: 1.5,
                px: 2,
                bgcolor: '#0f172a',
                color: '#ffffff',
                textAlign: 'center',
                letterSpacing: 1,
              }}
            >
              <Typography variant="h6" sx={{ fontWeight: 750, textTransform: 'uppercase', fontSize: { xs: 15, sm: 17 } }}>
                Daily Report — {data.date_display}
              </Typography>
            </Box>

            {/* Side-by-Side Tables: Left = Income, Right = Expenses */}
            <Grid container sx={{ minHeight: 320 }}>
              {/* Left Column: Income */}
              <Grid
                size={{ xs: 12, md: 6 }}
                sx={{
                  borderRight: { xs: 'none', md: '2px solid #0f172a' },
                  borderBottom: { xs: '2px solid #0f172a', md: 'none' },
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <Box sx={{ bgcolor: '#f0fdf4', px: 2, py: 1, borderBottom: '1.5px solid #22c55e' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 750, color: '#166534', textTransform: 'uppercase' }}>
                    INCOME (CREDITS)
                  </Typography>
                </Box>
                <TableContainer sx={{ flexGrow: 1 }}>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: '#f8fafc' }}>
                      <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 12, borderBottom: '1.5px solid #cbd5e1' } }}>
                        <TableCell width={50} align="center">Sno</TableCell>
                        <TableCell width={90}>Date</TableCell>
                        <TableCell>Income (Particulars)</TableCell>
                        <TableCell width={80}>Method</TableCell>
                        <TableCell width={90} align="right">Amt</TableCell>
                        <TableCell width={40} align="center"></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.incomes.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                            No income recorded for this date.
                          </TableCell>
                        </TableRow>
                      ) : (
                        data.incomes.map((item) => (
                          <TableRow key={item.id} hover sx={{ '&:last-child td': { borderBottom: 0 } }}>
                            <TableCell align="center" sx={{ fontWeight: 600 }}>{item.sno}</TableCell>
                            <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>{item.date}</TableCell>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 650 }}>
                                {item.particulars}
                              </Typography>
                              {item.source_type === 'customer_payment' ? (
                                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                                  Customer Receipt · {item.account_name}
                                </Typography>
                              ) : (
                                <Typography variant="caption" sx={{ color: 'primary.main', display: 'block' }}>
                                  Manual Entry · {item.account_name}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={item.payment_method === 'Cash' ? '💵 Cash' : '📱 GPay'}
                                color={item.payment_method === 'Cash' ? 'default' : 'primary'}
                                variant="outlined"
                                sx={{ fontSize: 11, height: 22, fontWeight: 650 }}
                              />
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700, color: '#15803d' }}>
                              {item.amount.toFixed(2)}
                            </TableCell>
                            <TableCell align="center" sx={{ px: 0 }}>
                              {item.can_delete && (
                                <Tooltip title="Delete manual entry">
                                  <IconButton size="small" color="error" onClick={() => setDeleteTarget(item)}>
                                    <DeleteOutlineRounded fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>

                {/* Left Total */}
                <Box
                  sx={{
                    px: 2,
                    py: 1.2,
                    bgcolor: '#f8fafc',
                    borderTop: '2px solid #0f172a',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Typography variant="subtitle2" sx={{ fontWeight: 750, textTransform: 'uppercase' }}>
                    Total Income
                  </Typography>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#15803d' }}>
                    {data.total_income.toFixed(2)}
                  </Typography>
                </Box>
              </Grid>

              {/* Right Column: Expenses */}
              <Grid
                size={{ xs: 12, md: 6 }}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <Box sx={{ bgcolor: '#fef2f2', px: 2, py: 1, borderBottom: '1.5px solid #ef4444' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 750, color: '#991b1b', textTransform: 'uppercase' }}>
                    EXPENSES (DEBITS)
                  </Typography>
                </Box>
                <TableContainer sx={{ flexGrow: 1 }}>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: '#f8fafc' }}>
                      <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 12, borderBottom: '1.5px solid #cbd5e1' } }}>
                        <TableCell width={50} align="center">Sno</TableCell>
                        <TableCell width={90}>Date</TableCell>
                        <TableCell>Expenses (Particulars)</TableCell>
                        <TableCell width={80}>Method</TableCell>
                        <TableCell width={90} align="right">Amt</TableCell>
                        <TableCell width={40} align="center"></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.expenses.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                            No expenses recorded for this date.
                          </TableCell>
                        </TableRow>
                      ) : (
                        data.expenses.map((item) => (
                          <TableRow key={item.id} hover sx={{ '&:last-child td': { borderBottom: 0 } }}>
                            <TableCell align="center" sx={{ fontWeight: 600 }}>{item.sno}</TableCell>
                            <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>{item.date}</TableCell>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 650 }}>
                                {item.particulars}
                              </Typography>
                              {item.source_type === 'vendor_payment' ? (
                                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                                  Supplier Payment · {item.account_name}
                                </Typography>
                              ) : (
                                <Typography variant="caption" sx={{ color: 'error.main', display: 'block' }}>
                                  Manual Expense · {item.account_name}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={item.payment_method === 'Cash' ? '💵 Cash' : '📱 GPay'}
                                color={item.payment_method === 'Cash' ? 'default' : 'primary'}
                                variant="outlined"
                                sx={{ fontSize: 11, height: 22, fontWeight: 650 }}
                              />
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700, color: '#b91c1c' }}>
                              {item.amount.toFixed(2)}
                            </TableCell>
                            <TableCell align="center" sx={{ px: 0, whiteSpace: 'nowrap' }}>
                              {item.source_type === 'vendor_payment' && (
                                <Tooltip title="Edit Supplier Payment">
                                  <IconButton size="small" color="primary" onClick={() => handleOpenEditVendor(item)}>
                                    <EditRounded fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              )}
                              {item.can_delete && (
                                <Tooltip title="Delete manual entry">
                                  <IconButton size="small" color="error" onClick={() => setDeleteTarget(item)}>
                                    <DeleteOutlineRounded fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>

                {/* Right Total */}
                <Box
                  sx={{
                    px: 2,
                    py: 1.2,
                    bgcolor: '#f8fafc',
                    borderTop: '2px solid #0f172a',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Typography variant="subtitle2" sx={{ fontWeight: 750, textTransform: 'uppercase' }}>
                    Total Expenses
                  </Typography>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#b91c1c' }}>
                    {data.total_expenses.toFixed(2)}
                  </Typography>
                </Box>
              </Grid>
            </Grid>

            {/* Full-Width Bottom Bar: [Date] Earned | [Net Amount] */}
            <Box
              sx={{
                borderTop: '2.5px solid #0f172a',
                bgcolor: data.net_earned >= 0 ? '#ecfdf5' : '#fff1f2',
                p: { xs: 1.5, sm: 2 },
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                justifyContent: 'space-between',
                alignItems: { xs: 'flex-start', sm: 'center' },
                gap: 1,
              }}
            >
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  color: data.net_earned >= 0 ? '#065f46' : '#9f1239',
                  letterSpacing: 0.5,
                }}
              >
                {data.date_display} Earned
              </Typography>
              <Typography
                variant="h5"
                sx={{
                  fontWeight: 850,
                  color: data.net_earned >= 0 ? '#047857' : '#be123c',
                }}
              >
                {data.net_earned.toFixed(2)}
              </Typography>
            </Box>
          </Paper>
        </>
      )}

      {/* DIALOG: Record Manual Entry (Income or Expense) */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 750, pb: 1 }}>
          {entryType === 'income' ? '➕ Record Manual Income' : '➖ Record Manual Expense'}
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2.5 }}>
          <Stack spacing={2.5}>
            {formError && <Alert severity="error">{formError}</Alert>}

            {/* Entry Type Toggle */}
            <FormControl fullWidth>
              <Typography variant="caption" sx={{ fontWeight: 700, mb: 0.8, color: 'text.secondary' }}>
                ENTRY TYPE
              </Typography>
              <ToggleButtonGroup
                exclusive
                fullWidth
                value={entryType}
                onChange={(_, val) => val && setEntryType(val)}
                sx={{ height: 44 }}
              >
                <ToggleButton
                  value="income"
                  sx={{
                    fontWeight: 700,
                    textTransform: 'none',
                    '&.Mui-selected': { bgcolor: '#f0fdf4', color: '#166534', borderColor: '#22c55e' },
                  }}
                >
                  📈 Income (Credit)
                </ToggleButton>
                <ToggleButton
                  value="expense"
                  sx={{
                    fontWeight: 700,
                    textTransform: 'none',
                    '&.Mui-selected': { bgcolor: '#fef2f2', color: '#991b1b', borderColor: '#ef4444' },
                  }}
                >
                  📉 Expense (Debit)
                </ToggleButton>
              </ToggleButtonGroup>
            </FormControl>

            {/* Particulars / Description */}
            <TextField
              required
              fullWidth
              label="Particulars / Description"
              placeholder={entryType === 'income' ? 'e.g. Luxe, Design charge, Scrap sale' : 'e.g. Madha, Square, Porter, Office supplies'}
              value={particulars}
              onChange={(e) => setParticulars(e.target.value)}
              helperText="The name of the customer, vendor, or purpose of transaction"
            />

            {/* Amount */}
            <TextField
              required
              fullWidth
              label="Amount (₹)"
              type="number"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputProps={{ min: '0.01', step: '0.01' }}
            />

            {/* Payment Method (ONLY Cash and GPay) */}
            <FormControl fullWidth required>
              <InputLabel id="payment-method-label">Payment Method</InputLabel>
              <Select
                labelId="payment-method-label"
                label="Payment Method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'GPay')}
              >
                <MenuItem value="Cash">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <span>💵</span>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 650 }}>Cash</Typography>
                      <Typography variant="caption" color="text.secondary">Routes to Cash 2 - Petty Cash Drawer</Typography>
                    </Box>
                  </Stack>
                </MenuItem>
                <MenuItem value="GPay">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <span>📱</span>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 650 }}>GPay</Typography>
                      <Typography variant="caption" color="text.secondary">Routes to Cash 1 - Net Bank / UPI Cash</Typography>
                    </Box>
                  </Stack>
                </MenuItem>
              </Select>
            </FormControl>

            {/* Date */}
            <TextField
              required
              fullWidth
              type="date"
              label="Transaction Date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />

            {/* Reference No / Bill No (optional) */}
            <TextField
              fullWidth
              label="Reference / Bill / UPI Ref No. (Optional)"
              placeholder="e.g. UPI-12345678, Bill #45"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
            />

            {/* Category (optional) */}
            <TextField
              fullWidth
              label="Category / Tag (Optional)"
              placeholder="e.g. Logistics, Tea/Snacks, Printing, Client Receipt"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setModalOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            color={entryType === 'income' ? 'success' : 'error'}
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
            sx={{ fontWeight: 700, px: 3 }}
          >
            {createMutation.isPending ? 'Saving…' : `Save ${entryType === 'income' ? 'Income' : 'Expense'}`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* DIALOG: Confirm Delete Entry */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 750 }}>Delete Manual Entry?</DialogTitle>
        <DialogContent>
          {deleteError && <Alert severity="error" sx={{ mb: 2 }}>{deleteError}</Alert>}
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to delete this entry?
          </Typography>
          {deleteTarget && (
            <Paper elevation={0} sx={{ p: 1.5, mt: 1.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {deleteTarget.particulars}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {deleteTarget.payment_method} · {formatINR(deleteTarget.amount)}
              </Typography>
            </Paper>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            This will reverse the amount from the cash account and remove the entry from Finance & Day Book.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* DIALOG: Edit Supplier Payment */}
      <Dialog open={Boolean(editingVendor)} onClose={() => setEditingVendor(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Edit Supplier Payment</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          {editVendorError && <Alert severity="error" sx={{ mb: 2 }}>{editVendorError}</Alert>}
          {editingVendor && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Paper variant="outlined" sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 2 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>PARTICULARS / SUPPLIER</Typography>
                <Typography variant="subtitle2" fontWeight={800}>{editingVendor.particulars}</Typography>
              </Paper>

              <TextField
                label="Payment Amount (₹)"
                type="number"
                fullWidth
                size="small"
                required
                value={editingVendor.amount}
                onChange={(e) => setEditingVendor({ ...editingVendor, amount: e.target.value })}
                slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
              />

              <FormControl fullWidth size="small">
                <InputLabel>Payment Mode</InputLabel>
                <Select
                  value={editingVendor.method}
                  label="Payment Mode"
                  onChange={(e) => setEditingVendor({ ...editingVendor, method: e.target.value as 'Cash' | 'GPay' })}
                >
                  <MenuItem value="Cash">💵 Cash (Petty Cash Drawer)</MenuItem>
                  <MenuItem value="GPay">📱 GPay (Net Bank / UPI)</MenuItem>
                </Select>
              </FormControl>

              <TextField
                label="Payment Date"
                type="date"
                fullWidth
                size="small"
                required
                value={editingVendor.paymentDate}
                onChange={(e) => setEditingVendor({ ...editingVendor, paymentDate: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />

              <TextField
                label="Reference / Transaction Note"
                placeholder="UPI ID, Cheque No, Voucher #..."
                fullWidth
                size="small"
                value={editingVendor.referenceNo}
                onChange={(e) => setEditingVendor({ ...editingVendor, referenceNo: e.target.value })}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'space-between' }}>
          {editingVendor && (
            <Button
              color="error"
              startIcon={<DeleteOutlineRounded />}
              onClick={() => {
                if (window.confirm('Delete this supplier payment? This will reverse the cash account deduction and restore the supplier pending balance.')) {
                  deleteVendorPaymentMutation.mutate(editingVendor.id)
                }
              }}
              disabled={deleteVendorPaymentMutation.isPending || editVendorMutation.isPending}
            >
              Delete Payment
            </Button>
          )}
          <Stack direction="row" spacing={1}>
            <Button onClick={() => setEditingVendor(null)} color="inherit">
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={() => editVendorMutation.mutate()}
              disabled={deleteVendorPaymentMutation.isPending || editVendorMutation.isPending}
            >
              {editVendorMutation.isPending ? 'Saving...' : 'Save Changes'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
