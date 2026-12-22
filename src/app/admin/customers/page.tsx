'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, Search, X, Phone, MapPin, ShoppingCart, TrendingUp,
  ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  RefreshCw, ExternalLink, Crown,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSettings } from '@/context/settings-context'
import { AdminSelect } from '@/components/admin/AdminSelect'
import { STATUS_CONFIG, fmtDate } from '../orders/shared'
import { cn } from '@/lib/utils'
import api from '@/lib/axios'

// ─── WhatsApp SVG icon (inline, no external lib needed) ───────────────────────
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  )
}

// ─── Types ─────────────────────────────────────────────────────────────────────
interface Customer {
  phone: string
  customer_name: string
  city: string | null
  address: string | null
  pincode: string | null
  order_count: number
  total_spent: number
  last_order: string
  first_order: string
}

interface CustomerOrder {
  id: number
  invoice_number: string
  created_at: string
  status: string
  total: number
  payment_method: string | null
  city: string | null
}

const SORT_OPTIONS = [
  { value: 'recent', label: 'Most Recent' },
  { value: 'orders', label: 'Most Orders' },
  { value: 'spent',  label: 'Highest Spend' },
  { value: 'name',   label: 'Name A–Z' },
]

// ─── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: Icon, color, bg }: {
  label: string; value: string | number
  icon: React.ElementType; color: string; bg: string
}) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex items-center gap-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors">
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', bg)}>
        <Icon className={cn('w-5 h-5', color)} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">{label}</p>
        <p className="text-xl font-bold text-slate-900 tracking-tight tabular-nums leading-tight mt-0.5">{value}</p>
      </div>
    </div>
  )
}

// ─── Customer Orders Panel ──────────────────────────────────────────────────────
function CustomerOrdersPanel({ phone, currency }: { phone: string; currency: string }) {
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get(`/admin/customers/${phone}/orders`)
      .then(r => setOrders(r.data?.orders || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [phone])

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <div className="animate-spin w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full" />
      </div>
    )
  }

  if (!orders.length) {
    return <p className="text-slate-500 text-xs text-center py-4">No orders found</p>
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-[#F8FAFC]">
            <th className="text-left px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Invoice</th>
            <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
            <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hidden sm:table-cell">Date</th>
            <th className="text-right px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total</th>
            <th className="px-3 py-2.5"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {orders.map(order => {
            const sc = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending
            return (
              <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                <td className="px-3.5 py-2.5 text-[#926B22] font-mono font-bold">{order.invoice_number}</td>
                <td className="px-3 py-2.5 text-center">
                  <span className={cn('inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border', sc.text, sc.bg, sc.border)}>
                    <span className={cn('w-1.5 h-1.5 rounded-full', sc.dot)} />
                    {sc.label}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center text-slate-500 hidden sm:table-cell tabular-nums">{fmtDate(order.created_at)}</td>
                <td className="px-3.5 py-2.5 text-right text-slate-900 font-semibold tabular-nums">{currency}{Number(order.total).toLocaleString('en-IN')}</td>
                <td className="px-3 py-2.5 text-right">
                  <Link
                    to={`/admin/orders/${order.id}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#B8903E] hover:bg-amber-50 transition-all inline-flex"
                    title="View order details"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ─── Customer Row ──────────────────────────────────────────────────────────────
function CustomerCard({ customer, currency }: {
  customer: Customer; currency: string
}) {
  const [expanded, setExpanded] = useState(false)

  const waLink   = `https://wa.me/91${customer.phone}?text=${encodeURIComponent(`Hi ${customer.customer_name}, `)}`
  const callLink = `tel:+91${customer.phone}`

  const isTopCustomer = customer.order_count >= 3

  return (
    <div className={cn('transition-colors', expanded ? 'bg-[#F8FAFC]/50' : 'bg-white')}>
      {/* Compact Row */}
      <div
        className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer hover:bg-slate-50/90 transition-colors"
        onClick={() => setExpanded(e => !e)}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {/* Avatar */}
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 relative bg-amber-50 border border-amber-200/80">
            <span className="text-[#926B22] font-bold text-sm">
              {customer.customer_name?.charAt(0)?.toUpperCase() || '?'}
            </span>
            {isTopCustomer && (
              <div className="absolute -top-1 -right-1 w-4 h-4 bg-amber-500 rounded-full flex items-center justify-center border border-white shadow-xs" title="Top Customer (3+ orders)">
                <Crown className="w-2.5 h-2.5 text-black" />
              </div>
            )}
          </div>

          {/* Identity + Contact */}
          <div className="flex-1 min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-slate-900 font-semibold text-sm truncate">{customer.customer_name}</p>
              {isTopCustomer && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full text-[#926B22] bg-amber-50 border border-amber-200">
                  VIP · {customer.order_count} Orders
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="text-slate-700 font-medium tabular-nums">{customer.phone}</span>
              {customer.city && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    {customer.city}
                  </span>
                </>
              )}
              <span className="hidden md:inline text-slate-300">·</span>
              <span className="hidden md:inline text-slate-400 text-[11px] tabular-nums">
                Last order {fmtDate(customer.last_order || customer.first_order)}
              </span>
            </div>
          </div>
        </div>

        {/* Quick actions + spend */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition-colors"
              title={`WhatsApp ${customer.customer_name}`}
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
            </a>
            <a
              href={callLink}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors"
              title={`Call ${customer.customer_name}`}
            >
              <Phone className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="text-right min-w-[78px]">
            <p className="text-slate-900 font-bold text-sm tabular-nums">{currency}{Number(customer.total_spent).toLocaleString('en-IN')}</p>
            <p className="text-[11px] text-slate-500 font-medium tabular-nums">
              {customer.order_count} order{customer.order_count !== 1 ? 's' : ''}
            </p>
          </div>

          {expanded
            ? <ChevronUp className="w-4 h-4 text-slate-500" />
            : <ChevronDown className="w-4 h-4 text-slate-400" />
          }
        </div>
      </div>

      {/* Expanded panel */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="border-t border-slate-200 bg-[#F8FAFC] p-4 space-y-4">
              {/* Detail band */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {/* Address */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Shipping Address</p>
                  <p className="text-slate-800 text-xs font-medium leading-relaxed">{customer.address || '—'}</p>
                  {(customer.city || customer.pincode) && (
                    <p className="text-slate-500 text-xs">{[customer.city, customer.pincode].filter(Boolean).join(' – ')}</p>
                  )}
                  <p className="text-[11px] text-slate-400 pt-1 tabular-nums">Customer since {fmtDate(customer.first_order)}</p>
                </div>

                {/* Spend summary */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Spend Summary</p>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Total Spent</span>
                    <span className="text-[#926B22] font-bold tabular-nums">{currency}{Number(customer.total_spent).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Orders Placed</span>
                    <span className="text-slate-900 font-semibold tabular-nums">{customer.order_count}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Avg. Order</span>
                    <span className="text-slate-900 font-semibold tabular-nums">
                      {currency}{customer.order_count > 0 ? Math.round(customer.total_spent / customer.order_count).toLocaleString('en-IN') : 0}
                    </span>
                  </div>
                </div>

                {/* Contact actions */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Quick Actions</p>
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 w-full px-3 h-8 rounded-lg text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition-colors"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5" />
                    WhatsApp {customer.customer_name.split(' ')[0]}
                  </a>
                  <a
                    href={callLink}
                    className="flex items-center gap-2 w-full px-3 h-8 rounded-lg text-xs font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call +91 {customer.phone}
                  </a>
                  <Link
                    to={`/admin/orders?search=${encodeURIComponent(customer.phone)}`}
                    className="flex items-center gap-2 w-full px-3 h-8 rounded-lg text-xs font-semibold bg-amber-50 border border-amber-200 text-[#926B22] hover:bg-amber-100 transition-colors"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    View in Orders
                  </Link>
                </div>
              </div>

              {/* Order history */}
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Order History</p>
                <CustomerOrdersPanel phone={customer.phone} currency={currency} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function AdminCustomersPage() {
  const { settings } = useSettings()
  const currency = settings?.currency_symbol || '₹'

  const [customers, setCustomers]   = useState<Customer[]>([])
  const [loading, setLoading]       = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Stats
  const [totalCustomers, setTotalCustomers] = useState(0)

  // Filters
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch]           = useState('')
  const [sort, setSort]               = useState('recent')
  const [page, setPage]               = useState(1)
  const [lastPage, setLastPage]       = useState(1)

  const isFirstLoad = useRef(true)

  const load = useCallback(async (overrides: Record<string, any> = {}) => {
    try {
      const params: Record<string, any> = { search, sort, page, ...overrides }
      const res = await api.get('/admin/customers', { params })
      setCustomers(res.data?.customers || [])
      setTotalCustomers(res.data?.total || 0)
      setLastPage(res.data?.last_page || 1)
    } catch {}
  }, [search, sort, page])

  useEffect(() => {
    const init = async () => {
      setLoading(true)
      await load()
      setLoading(false)
    }
    init()
  }, []) // eslint-disable-line

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  // Reload on filter change (skip first)
  useEffect(() => {
    if (isFirstLoad.current) { isFirstLoad.current = false; return }
    setPage(1)
    load({ search, sort, page: 1 })
  }, [search, sort]) // eslint-disable-line

  useEffect(() => {
    if (isFirstLoad.current) return
    load({ search, sort, page })
  }, [page]) // eslint-disable-line

  const handleRefresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  // Derived stats
  const topBySpend = [...customers].sort((a, b) => b.total_spent - a.total_spent)[0]
  const topByOrders = [...customers].sort((a, b) => b.order_count - a.order_count)[0]

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full" />
      </div>
    )
  }

  const pages: number[] = Array.from({ length: lastPage }, (_, i) => i + 1)
  const visiblePages = pages.filter(p => lastPage <= 7 || p === 1 || p === lastPage || Math.abs(p - page) <= 2)

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-16 lg:pb-0 animate-in fade-in duration-500">

      {/* Page Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#B8903E] mb-0.5">Admin Panel</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Customers</h1>
          <p className="text-slate-500 text-xs mt-0.5">{totalCustomers} unique customers</p>
        </div>
        <button
          onClick={handleRefresh} disabled={refreshing}
          className="inline-flex items-center gap-2 px-3.5 h-9 bg-white border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Total Customers"  value={totalCustomers}
          icon={Users}        color="text-[#B8903E]"  bg="bg-amber-50" />
        <StatCard label="Loaded (this page)" value={customers.length}
          icon={ShoppingCart} color="text-blue-600"   bg="bg-blue-50" />
        <StatCard label="Top Spend"
          value={topBySpend ? `${currency}${Number(topBySpend.total_spent).toLocaleString('en-IN')}` : '—'}
          icon={TrendingUp}   color="text-emerald-600" bg="bg-emerald-50" />
        <StatCard label="Most Orders"
          value={topByOrders ? topByOrders.order_count : '—'}
          icon={Crown}        color="text-purple-600" bg="bg-purple-50" />
      </div>

      {/* Integrated Search + Sort + Customers List */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 sm:max-w-sm relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search customer name or phone…"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="w-full h-9 pl-10 pr-8 bg-white border border-slate-200 rounded-lg text-slate-800 text-[13px] font-medium placeholder:text-slate-400 focus:outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 transition-colors"
            />
            {searchInput && (
              <button onClick={() => { setSearchInput(''); setSearch('') }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="w-full sm:w-44">
            <AdminSelect
              value={sort}
              onChange={setSort}
              options={SORT_OPTIONS}
              variant="small"
              className="h-9 rounded-lg border-slate-200 bg-white text-xs font-semibold"
            />
          </div>
        </div>

        {/* Customer list */}
        {customers.length === 0 ? (
          <div className="text-center py-16 px-4">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-800 font-semibold">No customers found</p>
            <p className="text-slate-500 text-xs mt-1">Try a different search term</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {customers.map((customer) => (
              <CustomerCard
                key={customer.phone}
                customer={customer}
                currency={currency}
              />
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-1.5 flex-wrap pt-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
            className="flex items-center gap-1 px-3 h-8 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          {visiblePages.map((p, idx) => {
            const prevP = visiblePages[idx - 1]
            const gap = prevP && p - prevP > 1
            return (
              <span key={p} className="flex items-center gap-1">
                {gap && <span className="text-slate-400 text-xs px-1">…</span>}
                <button
                  onClick={() => setPage(p)}
                  className={cn(
                    'w-8 h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                    p === page
                      ? 'bg-amber-500 text-black shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300',
                  )}
                >
                  {p}
                </button>
              </span>
            )
          })}
          <button
            onClick={() => setPage(p => Math.min(lastPage, p + 1))} disabled={page === lastPage}
            className="flex items-center gap-1 px-3 h-8 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
