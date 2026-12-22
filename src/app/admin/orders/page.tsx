'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { orderService, type OrdersAnalytics, type ChartDay, type OrderFilters } from '@/services/orderService'
import { useSettings } from '@/context/settings-context'
import { useOrdersRefresh } from '@/context/orders-refresh-context'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import {
  ShoppingCart, TrendingUp, IndianRupee, Calendar,
  ChevronLeft, ChevronRight, RefreshCw, Search, X,
  Trash2, RotateCcw, CalendarDays, SlidersHorizontal,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { motion, AnimatePresence } from 'framer-motion'
import { AdminSelect } from '@/components/admin/AdminSelect'
import {
  STATUS_CONFIG, PAYMENT_CONFIG, VALID_STATUSES, PERIOD_FILTERS,
  getDateGroupMeta, PaymentBadge, PaymentStatusPill, ConfirmModal,
} from './shared'

// --- Custom Tooltip ---
function CustomTooltip({ active, payload, label, currency }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xl">
      <p className="text-gray-400 text-[10px] font-black uppercase tracking-widest mb-1">{label}</p>
      <p className="text-amber-500 font-black text-sm">{payload[0]?.value} orders</p>
      {payload[1] && <p className="text-green-400 font-bold text-xs">{currency || '₹'}{Number(payload[1]?.value).toLocaleString('en-IN')}</p>}
    </div>
  )
}

// --- Analytics Cards ---
function AnalyticsCards({ analytics, settings }: { analytics: OrdersAnalytics; settings: any }) {
  const cards = [
    { label: 'Today',      data: analytics.today, icon: Calendar,     color: 'text-blue-600',    bg: 'bg-blue-50',    border: 'border-slate-200/90' },
    { label: 'This Week',  data: analytics.week,  icon: TrendingUp,   color: 'text-[#B8903E]', bg: 'bg-amber-50',   border: 'border-slate-200/90' },
    { label: 'This Month', data: analytics.month, icon: ShoppingCart, color: 'text-purple-600',  bg: 'bg-purple-50',  border: 'border-slate-200/90' },
    { label: 'All Time',   data: analytics.total, icon: IndianRupee,  color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-slate-200/90' },
  ]
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {cards.map(card => (
        <div key={card.label} className={cn("bg-white border rounded-2xl p-4 flex items-center gap-3.5 hover:border-slate-300 transition-colors shadow-[0_1px_3px_rgba(15,23,42,0.03)]", card.border)}>
          <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", card.bg)}>
            <card.icon className={cn("w-5 h-5", card.color)} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">{card.label} Orders</p>
            <p className="text-xl font-bold text-slate-900 tracking-tight tabular-nums leading-tight">{card.data.count}</p>
            <p className="text-xs font-semibold text-slate-500 mt-0.5 tabular-nums">{settings?.currency_symbol || '₹'}{card.data.revenue.toLocaleString('en-IN')}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function StatusBreakdown({ byStatus }: { byStatus: Record<string, number> }) {
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0) || 1
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">Order Status Breakdown</p>
      <div className="space-y-2">
        {VALID_STATUSES.map(s => {
          const cfg = STATUS_CONFIG[s]
          const count = byStatus[s] ?? 0
          const pct = Math.round((count / total) * 100)
          const Icon = cfg.icon
          return (
            <div key={s} className="flex items-center gap-2.5">
              <div className={cn("w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border", cfg.bg, cfg.border)}>
                <Icon className={cn("w-3 h-3", cfg.text)} />
              </div>
              <span className="text-slate-600 text-xs font-medium w-20 capitalize">{cfg.label}</span>
              <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-700", cfg.dot)} style={{ width: `${pct}%` }} />
              </div>
              <span className="text-xs font-semibold text-slate-800 w-7 text-right tabular-nums">{count}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function PaymentBreakdown({ byPayment }: { byPayment: Record<string, number> }) {
  const entries = Object.entries(byPayment).sort((a, b) => b[1] - a[1])
  const total = entries.reduce((a, [, v]) => a + v, 0) || 1
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">Payment Methods</p>
      {entries.length === 0 ? (
        <p className="text-slate-400 text-xs text-center py-3">No payment data yet</p>
      ) : (
        <div className="space-y-2">
          {entries.map(([method, count]) => {
            const cfg = PAYMENT_CONFIG[method] ?? PAYMENT_CONFIG.other
            const pct = Math.round((count / total) * 100)
            const Icon = cfg.icon
            return (
              <div key={method} className="flex items-center gap-2.5">
                <Icon className={cn("w-4 h-4 shrink-0", cfg.color)} />
                <span className="text-slate-600 text-xs font-medium w-28 truncate">{cfg.label}</span>
                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-xs font-semibold text-slate-800 w-7 text-right tabular-nums">{count}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function OrdersChart({ chartData, currency }: { chartData: ChartDay[]; currency?: string }) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Orders &amp; Revenue</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">Last 14 days</p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-amber-500" />Orders</span>
          <span className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-emerald-500" />Revenue</span>
        </div>
      </div>
      <div className="p-4">
        <ResponsiveContainer width="100%" height={180}>
          <AreaChart data={chartData} margin={{ left: -20, right: 8 }}>
            <defs>
              <linearGradient id="orders" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.1} />
                <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
            <XAxis dataKey="day" stroke="#CBD5E1" tick={{ fill: '#64748B', fontSize: 10, fontWeight: 600 }} />
            <YAxis stroke="#CBD5E1" tick={{ fill: '#64748B', fontSize: 10 }} />
            <Tooltip content={<CustomTooltip currency={currency} />} />
            <Area type="monotone" dataKey="orders" name="orders" stroke="#f59e0b" strokeWidth={2} fill="url(#orders)" />
            <Area type="monotone" dataKey="revenue" name="revenue" stroke="#22c55e" strokeWidth={1.5} fill="url(#revenue)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ─── Order Row (Navigates to Dedicated Detail Page) ─────────────────────────────
function OrderRow({
  order, onOpen, onStatusChange, isTrash, onRestore, onForceDelete, settings,
}: {
  order: any
  onOpen: (id: number) => void
  onStatusChange: (id: number, status: string) => void
  isTrash: boolean
  onRestore: (id: number) => void
  onForceDelete: (id: number) => void
  settings: any
}) {
  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG['pending']
  const statusOptions = React.useMemo(
    () => VALID_STATUSES.map(s => ({ value: s, label: STATUS_CONFIG[s].label })),
    []
  )
  const timeStr = new Date(order.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })

  return (
    <div
      onClick={() => onOpen(order.id)}
      className="flex items-center justify-between px-4 py-3.5 bg-white hover:bg-slate-50/90 transition-colors cursor-pointer gap-3 group"
    >
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[#926B22] font-bold text-xs font-mono tracking-tight group-hover:underline">
            {order.invoice_number}
          </span>
          <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5', cfg.bg, cfg.text, cfg.border)}>
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.dot)} />
            {cfg.label}
          </span>
          {order.payment_method && <PaymentBadge method={order.payment_method} />}
          <PaymentStatusPill status={order.payment_status} paymentId={order.razorpay_payment_id} />
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <span className="text-slate-900 font-semibold text-sm truncate">{order.customer_name}</span>
          <span className="text-slate-300">·</span>
          <span className="text-slate-700 font-medium tabular-nums">{order.phone}</span>
          {order.city && (
            <>
              <span className="hidden sm:inline text-slate-300">·</span>
              <span className="hidden sm:inline text-slate-500">{order.city}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {isTrash ? (
          <div className="hidden sm:flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onRestore(order.id)}
              className="px-2.5 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={() => onForceDelete(order.id)}
              className="px-2.5 h-8 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 text-xs font-semibold cursor-pointer"
            >
              Delete
            </button>
          </div>
        ) : (
          <div
            onClick={e => e.stopPropagation()}
            onKeyDown={e => e.stopPropagation()}
            className="hidden sm:block w-32"
            title="Quick update order status"
          >
            <AdminSelect
              value={order.status}
              onChange={val => onStatusChange(order.id, val)}
              options={statusOptions}
              variant="small"
              className="h-8 py-1 px-2.5 text-xs font-semibold rounded-lg border-slate-200 bg-white hover:border-slate-300"
            />
          </div>
        )}

        <div className="text-right min-w-[78px]">
          <p className="text-slate-900 font-bold text-sm tabular-nums">
            {settings?.currency_symbol || '₹'}{Number(order.total).toLocaleString('en-IN')}
          </p>
          <p className="text-slate-500 text-[11px] font-medium tabular-nums">{timeStr}</p>
        </div>

        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#B8903E] group-hover:translate-x-0.5 transition-all" />
      </div>
    </div>
  )
}

// --- Date Range Picker (simple) ---
function DateRangePicker({ from, to, onChange, onClear }: {
  from: string; to: string
  onChange: (from: string, to: string) => void
  onClear: () => void
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <CalendarDays className="w-4 h-4 text-gray-500 shrink-0" />
      <input
        type="date"
        value={from}
        onChange={e => onChange(e.target.value, to)}
        className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-slate-800 text-xs focus:outline-none focus:border-amber-500/50 transition-colors"
        style={{ colorScheme: 'light' }}
      />
      <span className="text-gray-600 text-xs">to</span>
      <input
        type="date"
        value={to}
        min={from}
        onChange={e => onChange(from, e.target.value)}
        className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-slate-800 text-xs focus:outline-none focus:border-amber-500/50 transition-colors"
        style={{ colorScheme: 'light' }}
      />
      {(from || to) && (
        <button onClick={onClear} className="text-gray-500 hover:text-red-400 transition-colors">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}

// --- Main Orders Page ---
export default function AdminOrdersPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { settings } = useSettings()
  const { triggerRefresh } = useOrdersRefresh()
  const initialSearch = searchParams.get('search') || ''
  const highlightId = searchParams.get('highlight') ? Number(searchParams.get('highlight')) : null
  const highlightRef = useRef<HTMLDivElement>(null)

  const [orders, setOrders]               = useState<any[]>([])
  const [analytics, setAnalytics]         = useState<OrdersAnalytics | null>(null)
  const [chartData, setChartData]         = useState<ChartDay[]>([])
  const [loading, setLoading]             = useState(true)
  const [refreshing, setRefreshing]       = useState(false)

  // Filter state
  const [periodFilter, setPeriodFilter]   = useState('all')
  const [statusFilter, setStatusFilter]   = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')
  const [search, setSearch]               = useState(initialSearch)
  const [searchInput, setSearchInput]     = useState(initialSearch)
  const [dateFrom, setDateFrom]           = useState('')
  const [dateTo, setDateTo]               = useState('')
  const [isTrash, setIsTrash]             = useState(false)
  const [showFilters, setShowFilters]     = useState(false)

  // Pagination
  const [page, setPage]         = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [total, setTotal]       = useState(0)

  // Confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    id: number; type: 'delete' | 'force'
  } | null>(null)

  const buildFilters = useCallback((overrides: Partial<OrderFilters> = {}): OrderFilters => ({
    filter: periodFilter,
    status: statusFilter || undefined,
    payment_method: paymentFilter || undefined,
    search: search || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    page,
    trash: isTrash,
    ...overrides,
  }), [periodFilter, statusFilter, paymentFilter, search, dateFrom, dateTo, page, isTrash])

  const loadOrders = useCallback(async (filters?: OrderFilters) => {
    try {
      const data = await orderService.getAll(filters ?? buildFilters())
      setOrders(data.orders ?? [])
      setLastPage(data.last_page ?? 1)
      setTotal(data.total ?? 0)
    } catch {}
  }, [buildFilters])

  const loadAnalytics = useCallback(async () => {
    try {
      const [a, c] = await Promise.all([orderService.getAnalytics(), orderService.getChart(14)])
      setAnalytics(a)
      setChartData(c)
    } catch {}
  }, [])

  // Initial load
  useEffect(() => {
    const init = async () => {
      setLoading(true)
      await Promise.all([loadAnalytics(), loadOrders(buildFilters({ page: 1 }))])
      setLoading(false)
    }
    init()
  }, []) // eslint-disable-line

  // Scroll to highlighted order
  useEffect(() => {
    if (highlightId && highlightRef.current) {
      setTimeout(() => highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 400)
    }
  }, [highlightId, orders])

  // Search debounce
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  // Re-fetch when filters/page change (after initial)
  const isFirstLoad = useRef(true)
  useEffect(() => {
    if (isFirstLoad.current) { isFirstLoad.current = false; return }
    loadOrders(buildFilters({ page }))
  }, [periodFilter, statusFilter, paymentFilter, search, dateFrom, dateTo, isTrash, page]) // eslint-disable-line

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([loadAnalytics(), loadOrders()])
    setRefreshing(false)
  }

  const resetFilters = () => {
    setPeriodFilter('all'); setStatusFilter(''); setPaymentFilter('')
    setSearchInput(''); setSearch(''); setDateFrom(''); setDateTo(''); setIsTrash(false); setPage(1)
  }

  const hasActiveFilters = statusFilter || paymentFilter || search || dateFrom || dateTo || isTrash || periodFilter !== 'all'

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await orderService.updateStatus(id, status)
      setOrders(prev => prev.map(o => o.id === id ? { ...o, status } : o))
      triggerRefresh()
    } catch { alert('Failed to update status') }
  }

  const handlePaymentChange = async (id: number, method: string) => {
    if (!method) return
    try {
      await orderService.updatePayment(id, method)
      setOrders(prev => prev.map(o => o.id === id ? { ...o, payment_method: method } : o))
      loadAnalytics()
      triggerRefresh()
    } catch { alert('Failed to update payment') }
  }

  const handleDelete = (id: number) => setConfirmModal({ id, type: 'delete' })
  const handleForceDelete = (id: number) => setConfirmModal({ id, type: 'force' })

  const confirmAction = async () => {
    if (!confirmModal) return
    const { id, type } = confirmModal
    setConfirmModal(null)
    try {
      if (type === 'delete') {
        await orderService.softDelete(id)
        setOrders(prev => prev.filter(o => o.id !== id))
        setTotal(t => t - 1)
        loadAnalytics()
        triggerRefresh()
      } else {
        await orderService.forceDelete(id)
        setOrders(prev => prev.filter(o => o.id !== id))
        setTotal(t => t - 1)
        triggerRefresh()
      }
    } catch { alert('Action failed') }
  }

  const handleRestore = async (id: number) => {
    try {
      await orderService.restore(id)
      setOrders(prev => prev.filter(o => o.id !== id))
      setTotal(t => t - 1)
      loadAnalytics()
      triggerRefresh()
    } catch { alert('Restore failed') }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full" />
      </div>
    )
  }

  // Pagination
  const pages: number[] = []
  for (let i = 1; i <= lastPage; i++) pages.push(i)
  const visiblePages = pages.filter(p => lastPage <= 7 || p === 1 || p === lastPage || Math.abs(p - page) <= 2)

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-16 lg:pb-0 animate-in fade-in duration-500">
      {/* Page Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#B8903E] mb-0.5">Admin Panel</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
            {isTrash ? 'Trash – Orders' : 'Orders'}
          </h1>
          <p className="text-gray-500 text-xs mt-0.5">
            {total} {isTrash ? 'trashed' : 'total'} records
            {analytics?.trashed != null && analytics.trashed > 0 && !isTrash && (
              <button onClick={() => { setIsTrash(true); setPage(1) }} className="ml-2 text-red-400 hover:text-red-300 font-bold underline underline-offset-2 transition-colors">
                {analytics.trashed} in trash
              </button>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isTrash && (
            <button onClick={() => { setIsTrash(false); setPage(1) }} className="flex items-center gap-2 px-3 py-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl text-xs font-black transition-all hover:bg-emerald-500/20">
              <RotateCcw className="w-3.5 h-3.5" /> Active Orders
            </button>
          )}
          <button
            onClick={handleRefresh} disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 h-9 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Analytics Cards */}
      {analytics && <AnalyticsCards analytics={analytics} settings={settings} />}

      {/* Status + Payment breakdown (collapsible) */}
      {analytics && (analytics.by_status || analytics.by_payment) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {analytics.by_status && <StatusBreakdown byStatus={analytics.by_status} />}
          {analytics.by_payment && <PaymentBreakdown byPayment={analytics.by_payment} />}
        </div>
      )}

      {/* Chart */}
      {chartData.length > 0 && <OrdersChart chartData={chartData} currency={settings?.currency_symbol} />}

      {/* Orders Container (Integrated Toolbar + Compact List) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 bg-[#F8FAFC] space-y-3">
          {/* Top row: search + quick period tabs + filter toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
            <div className="flex-1 min-w-52 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search customer name, phone, invoice…"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                className="w-full h-9 pl-10 pr-8 bg-white border border-slate-200 rounded-lg text-slate-800 text-[13px] font-medium placeholder:text-slate-400 focus:outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 transition-colors"
              />
              {searchInput && (
                <button onClick={() => { setSearchInput(''); setSearch('') }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* 1-Click Date Period Tabs */}
              <div className="flex items-center gap-1 bg-white p-1 border border-slate-200 rounded-lg">
                {PERIOD_FILTERS.map(f => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => { setPeriodFilter(f.value); setPage(1) }}
                    className={cn(
                      "px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
                      periodFilter === f.value
                        ? "bg-amber-500 text-black shadow-sm"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setShowFilters(v => !v)}
                className={cn("inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-xs font-semibold border transition-all cursor-pointer",
                  showFilters || (statusFilter || paymentFilter || dateFrom || dateTo || isTrash) ? "bg-amber-50 border-amber-300 text-[#926B22]" : "bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300"
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
                {hasActiveFilters && <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />}
              </button>
              {hasActiveFilters && (
                <button onClick={resetFilters} className="text-xs text-slate-500 hover:text-red-600 transition-colors font-semibold flex items-center gap-1 px-2 h-9 cursor-pointer">
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          {/* Expanded filters */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  {/* Period + Status + Payment */}
                  <div className="flex flex-wrap gap-3">
                    {/* Period */}
                    <div>
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider mb-1.5">Period</p>
                      <div className="flex gap-1 bg-white p-1 border border-slate-200 rounded-lg">
                        {PERIOD_FILTERS.map(f => (
                          <button key={f.value} onClick={() => { setPeriodFilter(f.value); setPage(1) }}
                            className={cn("px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer",
                              periodFilter === f.value ? "bg-amber-500 text-black shadow-sm" : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                            )}>
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Status */}
                    <div>
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider mb-1.5">Status</p>
                      <div className="flex gap-1 flex-wrap bg-white p-1 border border-slate-200 rounded-lg">
                        {['', ...VALID_STATUSES].map(s => (
                          <button key={s} onClick={() => { setStatusFilter(s); setPage(1) }}
                            className={cn("px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer",
                              statusFilter === s
                                ? "bg-amber-500 text-black shadow-sm"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                            )}>
                            {s === '' ? 'All' : STATUS_CONFIG[s]?.label ?? s}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Payment */}
                    <div>
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider mb-1.5">Payment</p>
                      <div className="flex gap-1 flex-wrap bg-white p-1 border border-slate-200 rounded-lg">
                        {['', 'cod', 'upi', 'gpay', 'phonepay', 'card', 'netbanking'].map(pm => (
                          <button key={pm} onClick={() => { setPaymentFilter(pm); setPage(1) }}
                            className={cn("px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer",
                              paymentFilter === pm
                                ? "bg-amber-500 text-black shadow-sm"
                                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                            )}>
                            {pm === '' ? 'All' : PAYMENT_CONFIG[pm]?.label ?? pm}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Date Range */}
                  <div>
                    <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider mb-1.5">Date Range</p>
                    <DateRangePicker
                      from={dateFrom} to={dateTo}
                      onChange={(f, t) => { setDateFrom(f); setDateTo(t); setPage(1) }}
                      onClear={() => { setDateFrom(''); setDateTo(''); setPage(1) }}
                    />
                  </div>

                  {/* Trash toggle */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => { setIsTrash(v => !v); setPage(1) }}
                      className={cn("inline-flex items-center gap-2 px-3 h-8 rounded-lg text-xs font-semibold border transition-all cursor-pointer",
                        isTrash ? "bg-red-50 border-red-200 text-red-700" : "bg-white border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200"
                      )}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isTrash ? 'Viewing Trash' : 'View Trash'}
                      {analytics?.trashed != null && analytics.trashed > 0 && (
                        <span className="bg-red-100 text-red-700 text-[10px] font-semibold px-1.5 py-0.5 rounded-full">{analytics.trashed}</span>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Date-grouped Orders List */}
        {orders.length === 0 ? (
          <div className="p-12 text-center">
            <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium text-sm">
              {isTrash ? 'Trash is empty' : 'No orders found'}
            </p>
            {hasActiveFilters && (
              <button onClick={resetFilters} className="mt-2 text-[#B8903E] text-sm font-semibold hover:text-[#926B22] transition-colors">
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div>
            {(() => {
              const groups: Array<{
                key: string
                heading: string
                sub: string
                isToday: boolean
                revenue: number
                items: any[]
              }> = []
              for (const o of orders) {
                const meta = getDateGroupMeta(o.created_at)
                const last = groups[groups.length - 1]
                if (!last || last.key !== meta.key) {
                  groups.push({
                    ...meta,
                    revenue: Number(o.total) || 0,
                    items: [o],
                  })
                } else {
                  last.items.push(o)
                  last.revenue += Number(o.total) || 0
                }
              }

              return groups.map((group) => (
                <div key={group.key} className="border-b border-slate-200 last:border-b-0">
                  {/* Date Heading */}
                  <div className={cn(
                    "px-4 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap",
                    group.isToday ? "bg-amber-50/60" : "bg-[#F8FAFC]"
                  )}>
                    <div className="flex items-center gap-2">
                      <CalendarDays className={cn("w-3.5 h-3.5", group.isToday ? "text-[#B8903E]" : "text-slate-400")} />
                      <span className="text-xs font-bold text-slate-900">{group.heading}</span>
                      {group.sub && <span className="text-xs font-medium text-slate-500">· {group.sub}</span>}
                    </div>
                    <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                      <span className="text-slate-600">{group.items.length} {group.items.length === 1 ? 'order' : 'orders'}</span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-800">
                        {settings?.currency_symbol || '₹'}{group.revenue.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {/* Orders for this date */}
                  <div className="divide-y divide-slate-200/70">
                    <AnimatePresence initial={false}>
                      {group.items.map(order => (
                        <motion.div
                          key={order.id}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          ref={order.id === highlightId ? highlightRef : undefined}
                          className={cn("transition-all duration-500", order.id === highlightId && 'ring-2 ring-inset ring-amber-500/60 bg-amber-50/30')}
                        >
                          <OrderRow
                            order={order}
                            onOpen={(orderId) => navigate(`/admin/orders/${orderId}`)}
                            onStatusChange={handleStatusChange}
                            isTrash={isTrash}
                            onRestore={handleRestore}
                            onForceDelete={handleForceDelete}
                            settings={settings}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              ))
            })()}
          </div>
        )}
      </div>

      {/* Pagination */}
      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          <button onClick={() => setPage(p => p - 1)} disabled={page === 1}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-gray-400 hover:text-slate-900 hover:border-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          {visiblePages.map((p, i) => {
            const prev = visiblePages[i - 1]
            const showEllipsis = prev && p - prev > 1
            return (
              <span key={p} className="flex items-center gap-1.5">
                {showEllipsis && <span className="text-gray-600 text-xs px-1">…</span>}
                <button onClick={() => setPage(p)}
                  className={cn("w-8 h-8 flex items-center justify-center rounded-xl text-xs font-black transition-all",
                    p === page ? "bg-amber-500 text-black shadow-lg shadow-amber-500/20" : "bg-white border border-slate-200 text-gray-400 hover:text-slate-900 hover:border-slate-300"
                  )}>
                  {p}
                </button>
              </span>
            )
          })}
          <button onClick={() => setPage(p => p + 1)} disabled={page === lastPage}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-gray-400 hover:text-slate-900 hover:border-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      <AnimatePresence>
        {confirmModal && (
          <ConfirmModal
            title={confirmModal.type === 'force' ? 'Permanently Delete Order?' : 'Move to Trash?'}
            message={confirmModal.type === 'force'
              ? 'This cannot be undone. The order and all its items will be permanently deleted from the database.'
              : 'The order will be moved to trash. You can restore it later from the Trash view.'}
            confirmText={confirmModal.type === 'force' ? 'Delete Forever' : 'Move to Trash'}
            isDangerous={confirmModal.type === 'force'}
            onConfirm={confirmAction}
            onCancel={() => setConfirmModal(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
