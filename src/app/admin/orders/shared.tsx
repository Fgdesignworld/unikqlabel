'use client'

import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import {
  CreditCard, Smartphone, Banknote, Wallet, Check, Clock,
  Package, Truck, XCircle, IndianRupee, AlertTriangle, X, Copy,
} from 'lucide-react'
import { orderService } from '@/services/orderService'
import { generateInvoice } from '@/components/invoice/generateInvoice'
import { AdminSelect } from '@/components/admin/AdminSelect'
import { cn } from '@/lib/utils'

// ─── Configs ────────────────────────────────────────────────────────────────────

export const STATUS_CONFIG: Record<string, { bg: string; text: string; dot: string; border: string; label: string; icon: React.ElementType }> = {
  pending:    { bg: 'bg-amber-50',   text: 'text-amber-800',   dot: 'bg-amber-500',   border: 'border-amber-200',   label: 'Pending',    icon: Clock },
  confirmed:  { bg: 'bg-blue-50',    text: 'text-blue-700',    dot: 'bg-blue-500',    border: 'border-blue-200',    label: 'Confirmed',  icon: Check },
  processing: { bg: 'bg-purple-50',  text: 'text-purple-700',  dot: 'bg-purple-500',  border: 'border-purple-200',  label: 'Processing', icon: Package },
  shipped:    { bg: 'bg-sky-50',     text: 'text-sky-700',     dot: 'bg-sky-500',     border: 'border-sky-200',     label: 'Shipped',    icon: Truck },
  delivered:  { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500', border: 'border-emerald-200', label: 'Delivered',  icon: Check },
  cancelled:  { bg: 'bg-rose-50',    text: 'text-rose-700',    dot: 'bg-rose-500',    border: 'border-rose-200',    label: 'Cancelled',  icon: XCircle },
}

export const PAYMENT_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  cod:        { label: 'Cash on Delivery',  icon: Banknote,    color: 'text-amber-700' },
  pay_later:  { label: 'Order & Pay Later', icon: Wallet,      color: 'text-amber-700' },
  upi_qr:     { label: 'Scan UPI QR',       icon: Smartphone,  color: 'text-emerald-700' },
  upi:        { label: 'UPI',               icon: Smartphone,  color: 'text-purple-700' },
  gpay:       { label: 'Google Pay',        icon: Wallet,      color: 'text-blue-700' },
  phonepay:   { label: 'PhonePe',           icon: Smartphone,  color: 'text-indigo-700' },
  card:       { label: 'Card',              icon: CreditCard,  color: 'text-sky-700' },
  netbanking: { label: 'Net Banking',       icon: CreditCard,  color: 'text-emerald-700' },
  razorpay:   { label: 'Razorpay',          icon: CreditCard,  color: 'text-blue-700' },
  other:      { label: 'Other',             icon: IndianRupee, color: 'text-slate-600' },
  unknown:    { label: 'Not set',           icon: IndianRupee, color: 'text-slate-400' },
}

export const VALID_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'] as const

export const PERIOD_FILTERS = [
  { label: 'All',   value: 'all' },
  { label: 'Today', value: 'today' },
  { label: 'Week',  value: 'week' },
  { label: 'Month', value: 'month' },
] as const

// ─── Date & Currency Helpers ────────────────────────────────────────────────────

export function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function fmtTime(d: string) {
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export function getDateGroupMeta(createdAt: string): { key: string; heading: string; sub: string; isToday: boolean } {
  const d = new Date(createdAt)
  if (Number.isNaN(d.getTime())) {
    return { key: 'unknown', heading: 'Unknown Date', sub: '', isToday: false }
  }
  const toDayKey = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  const now = new Date()
  const key = toDayKey(d)
  const todayKey = toDayKey(now)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const yesterdayKey = toDayKey(yesterday)
  const fullDate = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  if (key === todayKey) return { key, heading: 'Today', sub: fullDate, isToday: true }
  if (key === yesterdayKey) return { key, heading: 'Yesterday', sub: fullDate, isToday: false }
  return {
    key,
    heading: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    sub: d.toLocaleDateString('en-IN', { weekday: 'long' }),
    isToday: false,
  }
}

export async function downloadOrderInvoicePdf(detail: any, settings: any): Promise<void> {
  await generateInvoice('', detail.invoice_number, true, {
    customerDetails: {
      name: detail.customer_name || '',
      phone: detail.phone || '',
      address: detail.address || '',
      city: detail.city || '',
      pincode: detail.pincode || '',
    },
    items: (detail.items || []).map((item: any) => ({
      name: item.product_name || '',
      weight: item.weight || '',
      size: item.size_label || undefined,
      color: item.color_name || undefined,
      quantity: Number(item.qty) || 1,
      price: Number(item.price) || 0,
      originalPrice: item.original_price ? Number(item.original_price) : undefined,
      discountPercent: item.discount_percent ? Number(item.discount_percent) : undefined,
      image: item.image_url || undefined,
      isBundle: item.item_type === 'bundle',
      bundleComponents: Array.isArray(item.bundle_components)
        ? item.bundle_components.map((c: any) => ({
            productName: c.product_name,
            variantLabel: c.variant_label,
            qtyPerBundle: Number(c.qty_per_bundle),
            totalQty: Number(c.total_qty),
          }))
        : undefined,
    })),
    subtotal: Number(detail.subtotal) || 0,
    delivery: Number(detail.delivery) === 0 ? 'Free' : Number(detail.delivery) || 0,
    discount: Number(detail.discount_amount) || 0,
    couponCode: detail.coupon_code || null,
    total: Number(detail.total) || 0,
    date: fmtDate(detail.created_at),
    settings: {
      site_name: settings?.site_name,
      logo_url: settings?.logo_url,
      whatsapp: settings?.whatsapp,
      phone: settings?.phone,
      currency_symbol: settings?.currency_symbol,
      theme_color: settings?.theme_color,
    },
  })
}

// ─── Shared Badges & Modals ─────────────────────────────────────────────────────

export function PaymentBadge({ method }: { method?: string | null }) {
  if (!method) return null
  const cfg = PAYMENT_CONFIG[method] ?? PAYMENT_CONFIG.other
  const Icon = cfg.icon
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold', cfg.color)}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {cfg.label}
    </span>
  )
}

export function PaymentStatusPill({
  status,
  paymentId,
  copyable = false,
}: {
  status?: string | null
  paymentId?: string | null
  copyable?: boolean
}) {
  const [copied, setCopied] = useState(false)
  if (!status && !paymentId) return null

  const cfg =
    status === 'paid'
      ? { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Paid Online' }
      : status === 'pending'
      ? { pill: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500', label: 'Payment Pending' }
      : status === 'paid_stock_conflict'
      ? { pill: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500', label: 'Stock Conflict — Refund' }
      : status === 'failed'
      ? { pill: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', label: 'Payment Failed' }
      : null

  const handleCopy = (e: React.MouseEvent) => {
    if (!paymentId) return
    e.stopPropagation()
    navigator.clipboard?.writeText(paymentId)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      {cfg && (
        <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full border', cfg.pill)}>
          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.dot)} />
          {cfg.label}
        </span>
      )}
      {paymentId && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-mono font-medium select-all">
          {paymentId}
          {copyable && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy payment ID"
              className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
        </span>
      )}
    </div>
  )
}

export function ConfirmModal({
  title,
  message,
  confirmText = 'Confirm',
  isDangerous = false,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmText?: string
  isDangerous?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  if (!mounted) return null

  return createPortal(
    <motion.div
      data-admin="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[6px]"
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ type: 'spring', damping: 25, stiffness: 350 }}
        className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center mb-4', isDangerous ? 'bg-red-50' : 'bg-amber-50')}>
          <AlertTriangle className={cn('w-5 h-5', isDangerous ? 'text-red-600' : 'text-[#B8903E]')} />
        </div>
        <h2 className="text-slate-900 font-bold text-base mb-1.5">{title}</h2>
        <p className="text-slate-500 text-sm mb-6 leading-relaxed">{message}</p>
        <div className="flex gap-2.5">
          <button
            onClick={onCancel}
            className="flex-1 h-10 rounded-xl text-sm font-semibold border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-all cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={cn(
              'flex-1 h-10 rounded-xl text-sm font-semibold transition-all cursor-pointer',
              isDangerous ? 'bg-red-600 hover:bg-red-500 text-white' : 'bg-amber-500 hover:bg-amber-400 text-black'
            )}
          >
            {confirmText}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}

export function ReturnModal({
  detail,
  onClose,
  onSubmitted,
}: {
  detail: any
  onClose: () => void
  onSubmitted: () => void
}) {
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState('')

  const rows = React.useMemo(() => {
    const out: Array<{
      key: string
      order_item_id: number
      order_bundle_item_id: number | null
      label: string
      remaining: number
    }> = []
    for (const item of detail.items || []) {
      if (item.item_type === 'bundle' && Array.isArray(item.bundle_components)) {
        for (const comp of item.bundle_components) {
          const rem = Math.max(0, Number(comp.total_qty) - Number(comp.returned_qty || 0) - Number(comp.cancel_restored_qty || 0))
          if (rem > 0) {
            out.push({
              key: `b-${comp.id}`,
              order_item_id: item.id,
              order_bundle_item_id: comp.id,
              label: `${comp.product_name}${comp.variant_label ? ` (${comp.variant_label})` : ''} — [${item.product_name}]`,
              remaining: rem,
            })
          }
        }
      } else {
        const rem = Math.max(0, Number(item.qty) - Number(item.returned_qty || 0) - Number(item.cancel_restored_qty || 0))
        if (rem > 0) {
          out.push({
            key: `p-${item.id}`,
            order_item_id: item.id,
            order_bundle_item_id: null,
            label: `${item.product_name}${item.size_label ? ` (${item.size_label})` : ''}`,
            remaining: rem,
          })
        }
      }
    }
    return out
  }, [detail])

  const [selections, setSelections] = useState<Record<string, { qty: number; condition_type: 'restockable' | 'damaged' }>>({})

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const selectedItems = rows
      .map(r => {
        const sel = selections[r.key]
        if (!sel || sel.qty <= 0) return null
        return {
          order_item_id: r.order_item_id,
          order_bundle_item_id: r.order_bundle_item_id,
          qty: Math.min(sel.qty, r.remaining),
          condition_type: sel.condition_type,
        }
      })
      .filter(Boolean) as Array<{
        order_item_id: number
        order_bundle_item_id: number | null
        qty: number
        condition_type: 'restockable' | 'damaged'
      }>

    if (selectedItems.length === 0) {
      setErr('Enter quantity > 0 for at least one item to return.')
      return
    }

    setSubmitting(true)
    setErr('')
    try {
      const idemKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `ret-${detail.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      await orderService.recordReturn(detail.id, {
        idempotency_key: idemKey,
        reason: reason.trim() || undefined,
        items: selectedItems,
      })
      onSubmitted()
    } catch (e: any) {
      setErr(e?.response?.data?.error || 'Failed to record return')
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      data-admin="true"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[6px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={e => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl max-h-[85vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
          <div>
            <h3 className="text-slate-900 font-bold text-base">Record Partial / Full Return</h3>
            <p className="text-xs text-slate-500 mt-0.5">Order #{detail.invoice_number} — damaged returns do not restock inventory</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-3">
          {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">{err}</div>}

          {rows.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">All items on this order have already been returned or restored.</p>
          ) : (
            rows.map(r => {
              const cur = selections[r.key] ?? { qty: 0, condition_type: 'restockable' as const }
              return (
                <div key={r.key} className="p-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{r.label}</span>
                    <span className="text-slate-500 font-medium shrink-0 tabular-nums">Max: {r.remaining}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={String(cur.qty)}
                      onChange={e => {
                        const digits = e.target.value.replace(/[^0-9]/g, '')
                        const q = Math.max(0, Math.min(r.remaining, parseInt(digits || '0', 10) || 0))
                        setSelections(prev => ({ ...prev, [r.key]: { ...cur, qty: q } }))
                      }}
                      aria-label={`Return quantity for ${r.label}`}
                      className="w-20 h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white text-center font-bold text-slate-900 tabular-nums focus:outline-none focus:border-amber-500/60"
                    />
                    <div className="flex-1 min-w-0">
                      <AdminSelect
                        value={cur.condition_type}
                        onChange={val =>
                          setSelections(prev => ({
                            ...prev,
                            [r.key]: { ...cur, condition_type: val as 'restockable' | 'damaged' },
                          }))
                        }
                        options={[
                          { value: 'restockable', label: 'Restockable (Add back to stock)' },
                          { value: 'damaged', label: 'Damaged / Sealed Broken (Do NOT restock)' },
                        ]}
                        variant="small"
                        className="h-9 rounded-lg border-slate-200 bg-white font-semibold"
                      />
                    </div>
                  </div>
                </div>
              )
            })
          )}

          <div className="pt-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">Return Reason (optional)</label>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g., Bottle leaked in transit / Customer exchange"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-amber-500/60"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="px-4 h-9 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || rows.length === 0}
            className="px-4 h-9 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold shadow-sm transition-all disabled:opacity-40 cursor-pointer"
          >
            {submitting ? 'Processing...' : 'Confirm Return'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  )
}
