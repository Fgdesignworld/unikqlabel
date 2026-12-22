'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, FileText, Loader2, RotateCcw, Trash2, RefreshCw, Package,
  MapPin, Phone, MessageSquare, User, CreditCard, Boxes, History,
  Copy, Check, AlertTriangle, ExternalLink, Receipt, ShieldAlert,
} from 'lucide-react'
import api from '@/lib/axios'
import { orderService } from '@/services/orderService'
import { inventoryService, type InventoryMovementEntry } from '@/services/inventoryService'
import { useSettings } from '@/context/settings-context'
import { useOrdersRefresh } from '@/context/orders-refresh-context'
import { useToast } from '@/hooks/use-toast'
import { AdminSelect } from '@/components/admin/AdminSelect'
import { cn } from '@/lib/utils'
import {
  STATUS_CONFIG, PAYMENT_CONFIG, VALID_STATUSES,
  fmtDate, fmtTime, downloadOrderInvoicePdf,
  PaymentBadge, PaymentStatusPill, ConfirmModal, ReturnModal,
} from './shared'

interface CustomerHistoryOrder {
  id: number
  invoice_number: string
  created_at: string
  status: string
  total: number
  payment_method: string | null
  city: string
}

function CopyableValue({ label, value }: { label: string; value?: string | null }) {
  const [copied, setCopied] = useState(false)
  if (!value) return null

  const copy = () => {
    navigator.clipboard?.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex items-center justify-between gap-2 py-2 border-t border-slate-100 first:border-t-0 first:pt-0 last:pb-0">
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
        <span className="truncate max-w-[175px]">{value}</span>
        <button
          type="button"
          onClick={copy}
          title={`Copy ${label}`}
          className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
        </button>
      </span>
    </div>
  )
}

export default function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const orderId = Number(id)
  const navigate = useNavigate()
  const { settings } = useSettings()
  const { triggerRefresh } = useOrdersRefresh()
  const { toast } = useToast()

  const currency = settings?.currency_symbol || '₹'

  const [detail, setDetail] = useState<any>(null)
  const [movements, setMovements] = useState<InventoryMovementEntry[]>([])
  const [customerOrders, setCustomerOrders] = useState<CustomerHistoryOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const [savingStatus, setSavingStatus] = useState(false)
  const [savingPayment, setSavingPayment] = useState(false)
  const [downloadingInvoice, setDownloadingInvoice] = useState(false)
  const [returnModalOpen, setReturnModalOpen] = useState(false)
  const [confirmModal, setConfirmModal] = useState<{ type: 'delete' | 'force' } | null>(null)

  const statusOptions = useMemo(
    () => VALID_STATUSES.map(s => ({ value: s, label: STATUS_CONFIG[s].label })),
    []
  )

  const paymentOptions = useMemo(
    () =>
      Object.entries(PAYMENT_CONFIG)
        .filter(([k]) => k !== 'unknown')
        .map(([k, v]) => ({ value: k, label: v.label })),
    []
  )

  const loadOrderData = useCallback(async (silent = false) => {
    if (!Number.isFinite(orderId) || orderId <= 0) {
      setError('Invalid order ID.')
      setLoading(false)
      return
    }
    if (!silent) setLoading(true)
    else setRefreshing(true)
    setError('')

    try {
      const orderData = await orderService.getById(orderId)
      setDetail(orderData)

      const [movs, custHistory] = await Promise.all([
        inventoryService.getMovements({ order_id: orderId, limit: 100 }).catch(() => []),
        orderData?.phone
          ? api.get(`/admin/customers/${encodeURIComponent(orderData.phone)}/orders`)
              .then(r => r.data?.orders || [])
              .catch(() => [])
          : Promise.resolve([]),
      ])
      setMovements(movs)
      setCustomerOrders(custHistory)
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Order not found or failed to load.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [orderId])

  useEffect(() => {
    loadOrderData()
  }, [loadOrderData])

  const handleStatusChange = async (newStatus: string) => {
    if (!detail || newStatus === detail.status) return
    setSavingStatus(true)
    try {
      await orderService.updateStatus(detail.id, newStatus)
      toast({ title: `Order status updated to ${STATUS_CONFIG[newStatus]?.label || newStatus}` })
      triggerRefresh()
      await loadOrderData(true)
    } catch (err: any) {
      toast({
        title: 'Status update failed',
        description: err?.response?.data?.error || 'Could not update status.',
        variant: 'destructive',
      })
    } finally {
      setSavingStatus(false)
    }
  }

  const handlePaymentChange = async (method: string) => {
    if (!detail || !method) return
    setSavingPayment(true)
    try {
      await orderService.updatePayment(detail.id, method)
      toast({ title: 'Payment method updated' })
      triggerRefresh()
      await loadOrderData(true)
    } catch {
      toast({ title: 'Failed to update payment method', variant: 'destructive' })
    } finally {
      setSavingPayment(false)
    }
  }

  const handleDownloadInvoice = async () => {
    if (!detail || downloadingInvoice) return
    setDownloadingInvoice(true)
    try {
      await downloadOrderInvoicePdf(detail, settings)
    } finally {
      setDownloadingInvoice(false)
    }
  }

  const handleConfirmTrashAction = async () => {
    if (!detail || !confirmModal) return
    const actionType = confirmModal.type
    setConfirmModal(null)
    try {
      if (actionType === 'delete') {
        await orderService.softDelete(detail.id)
        toast({ title: 'Order moved to trash' })
        triggerRefresh()
        navigate('/admin/orders')
      } else {
        await orderService.forceDelete(detail.id)
        toast({ title: 'Order permanently deleted' })
        triggerRefresh()
        navigate('/admin/orders')
      }
    } catch {
      toast({ title: 'Action failed', variant: 'destructive' })
    }
  }

  const handleRestore = async () => {
    if (!detail) return
    try {
      await orderService.restore(detail.id)
      toast({ title: 'Order restored from trash' })
      triggerRefresh()
      await loadOrderData(true)
    } catch {
      toast({ title: 'Restore failed', variant: 'destructive' })
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="animate-spin w-9 h-9 border-2 border-amber-500 border-t-transparent rounded-full mb-3" />
        <p className="text-sm text-slate-500 font-medium">Loading order details…</p>
      </div>
    )
  }

  if (error || !detail) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6 text-red-600" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">{error || 'Order not found'}</h1>
        <Link
          to="/admin/orders"
          className="inline-flex items-center gap-2 px-4 h-10 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Orders
        </Link>
      </div>
    )
  }

  const isTrashed = Boolean(detail.deleted_at)
  const cfg = STATUS_CONFIG[detail.status] || STATUS_CONFIG.pending
  const otherOrders = customerOrders.filter(o => Number(o.id) !== Number(detail.id))
  const totalQty = (detail.items || []).reduce((sum: number, it: any) => sum + (Number(it.qty) || 0), 0)

  const waDigits = String(detail.phone || '').replace(/\D/g, '')
  const waNumber = waDigits.length === 10 ? `91${waDigits}` : waDigits
  const waMessage = encodeURIComponent(
    `Hello ${detail.customer_name || ''}, update regarding your Deepthi Living order #${detail.invoice_number} (Total: ${currency}${Number(detail.total).toLocaleString('en-IN')}).`
  )

  return (
    <div className="max-w-6xl mx-auto pb-20 space-y-5 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Orders
          </Link>

          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
              Order <span className="font-mono text-[#926B22]">#{detail.invoice_number}</span>
            </h1>
            <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5', cfg.bg, cfg.text, cfg.border)}>
              <span className={cn('w-1.5 h-1.5 rounded-full', cfg.dot)} />
              {cfg.label}
            </span>
            {detail.payment_method && <PaymentBadge method={detail.payment_method} />}
            <PaymentStatusPill status={detail.payment_status} paymentId={detail.razorpay_payment_id} copyable />
          </div>

          <p className="text-xs text-slate-500 tabular-nums">
            Placed on {fmtDate(detail.created_at)} at {fmtTime(detail.created_at)} · {totalQty} {totalQty === 1 ? 'item' : 'items'} · Order ID #{detail.id}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadOrderData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 h-9 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition-all cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin text-amber-500')} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleDownloadInvoice}
            disabled={downloadingInvoice}
            className="inline-flex items-center gap-1.5 px-4 h-9 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-semibold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
          >
            {downloadingInvoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            {downloadingInvoice ? 'Generating PDF…' : 'Download Invoice'}
          </button>

          {!isTrashed && Number(detail.stock_deducted) === 1 && detail.status !== 'cancelled' && (
            <button
              type="button"
              onClick={() => setReturnModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 rounded-lg text-xs font-semibold transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-blue-600" />
              Record Return
            </button>
          )}

          {isTrashed ? (
            <>
              <button
                type="button"
                onClick={handleRestore}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 rounded-lg text-xs font-semibold transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Order
              </button>
              <button
                type="button"
                onClick={() => setConfirmModal({ type: 'force' })}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 rounded-lg text-xs font-semibold transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Forever
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmModal({ type: 'delete' })}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 bg-white hover:bg-red-50 text-slate-600 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-lg text-xs font-semibold transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Move to Trash
            </button>
          )}
        </div>
      </div>

      {/* Warning Banners */}
      {isTrashed && (
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>This order is currently in <strong>Trash</strong>. Restore it to resume fulfillment or status updates.</span>
        </div>
      )}

      {detail.payment_status === 'paid_stock_conflict' && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Payment Received After Stock Conflict — Action Required</p>
            <p className="mt-0.5 text-red-700">
              Razorpay payment <span className="font-mono font-semibold">{detail.razorpay_payment_id}</span> succeeded after stock reservation expired and inventory was no longer available. Contact the customer to fulfill manually or issue a refund.
            </p>
          </div>
        </div>
      )}

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Main Content (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: Order Items & Financials */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#B8903E]" />
                Order Items ({(detail.items || []).length})
              </h2>
              {Number(detail.stock_deducted) === 1 ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Stock Deducted
                </span>
              ) : (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  Stock Not Deducted
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50">
                    <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Product / Combo</th>
                    <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Variant</th>
                    <th className="text-center px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Qty</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {(detail.items || []).map((item: any, idx: number) => {
                    const isBundle = item.item_type === 'bundle'
                    return (
                      <tr key={item.id ?? idx} className="align-top">
                        <td className="px-4 py-3.5">
                          <div className="flex items-start gap-3">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.product_name}
                                className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-50"
                                onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                                <Package className="w-4 h-4 text-slate-400" />
                              </div>
                            )}

                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-semibold text-slate-900">{item.product_name}</span>
                                {isBundle && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#926B22] text-[10px] font-semibold uppercase">
                                    Combo Pack
                                  </span>
                                )}
                                {isBundle && item.bundle_id && (
                                  <Link
                                    to={`/admin/bundles/${item.bundle_id}`}
                                    className="text-slate-400 hover:text-[#B8903E] transition-colors"
                                    title="Open Combo Pack in Admin"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </Link>
                                )}
                                {!isBundle && item.product_id && (
                                  <Link
                                    to={`/admin/products/${item.product_id}`}
                                    className="text-slate-400 hover:text-[#B8903E] transition-colors"
                                    title="Open Product in Admin"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </Link>
                                )}
                              </div>

                              {/* Item-level return/restock tracking */}
                              {(Number(item.returned_qty || 0) > 0 || Number(item.cancel_restored_qty || 0) > 0) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {Number(item.returned_qty || 0) > 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-semibold">
                                      Returned: {item.returned_qty} ({item.restocked_qty || 0} restocked)
                                    </span>
                                  )}
                                  {Number(item.cancel_restored_qty || 0) > 0 && (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold">
                                      Cancel Restored: {item.cancel_restored_qty}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Bundle component breakdown */}
                              {isBundle && Array.isArray(item.bundle_components) && item.bundle_components.length > 0 && (
                                <ul className="space-y-1 pl-2.5 border-l-2 border-amber-300/70 text-[11px] text-slate-600">
                                  {item.bundle_components.map((comp: any) => (
                                    <li key={comp.id} className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-medium text-slate-800">{comp.product_name}</span>
                                      {comp.variant_label && (
                                        <span className="px-1.5 py-0.2 bg-slate-100 rounded text-slate-600">{comp.variant_label}</span>
                                      )}
                                      <span className="tabular-nums text-slate-500">&times;{comp.total_qty}</span>
                                      {Number(comp.returned_qty || 0) > 0 && (
                                        <span className="text-blue-700 font-semibold">
                                          [Ret: {comp.returned_qty}, Restocked: {comp.restocked_qty || 0}]
                                        </span>
                                      )}
                                      {Number(comp.cancel_restored_qty || 0) > 0 && (
                                        <span className="text-slate-500">
                                          [Cancel restored: {comp.cancel_restored_qty}]
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3.5 text-center">
                          {(item.size_label || item.color_name || item.weight) ? (
                            <div className="flex flex-wrap gap-1 justify-center">
                              {(item.size_label || (!isBundle && item.weight)) && (
                                <span className="px-2 py-0.5 bg-amber-50 text-[#926B22] border border-amber-200 rounded-md font-semibold">
                                  {item.size_label || item.weight}
                                </span>
                              )}
                              {item.color_name && (
                                <span className="px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 rounded-md font-semibold">
                                  {item.color_name}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-3 py-3.5 text-center font-semibold text-slate-800 tabular-nums">
                          {item.qty}
                        </td>

                        <td className="px-4 py-3.5 text-right tabular-nums">
                          <p className="text-sm font-bold text-slate-900">{currency}{Number(item.total).toLocaleString('en-IN')}</p>
                          <p className="text-[11px] text-slate-500">{currency}{Number(item.price).toLocaleString('en-IN')} each</p>
                          {item.original_price && Number(item.original_price) > Number(item.price) && (
                            <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                              MRPs {currency}{Number(item.original_price * item.qty).toLocaleString('en-IN')} · Save {currency}
                              {Math.round((Number(item.original_price) - Number(item.price)) * Number(item.qty))}
                            </p>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals Footer */}
            <div className="px-5 py-4 bg-[#F8FAFC] border-t border-slate-200 flex flex-col items-end space-y-1.5 text-xs tabular-nums">
              <div className="flex items-center justify-between w-full max-w-xs text-slate-600">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-800">{currency}{Number(detail.subtotal).toLocaleString('en-IN')}</span>
              </div>
              {Number(detail.discount_amount) > 0 && (
                <div className="flex items-center justify-between w-full max-w-xs text-slate-600">
                  <span>
                    Coupon Discount
                    {detail.coupon_code && <span className="ml-1 font-mono text-[#926B22] font-semibold">({detail.coupon_code})</span>}
                  </span>
                  <span className="font-semibold text-emerald-700">-{currency}{Number(detail.discount_amount).toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex items-center justify-between w-full max-w-xs text-slate-600">
                <span>Delivery</span>
                <span className="font-semibold text-slate-800">
                  {Number(detail.delivery) === 0 ? 'FREE' : `${currency}${Number(detail.delivery).toLocaleString('en-IN')}`}
                </span>
              </div>
              <div className="flex items-center justify-between w-full max-w-xs pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="text-base">{currency}{Number(detail.total).toLocaleString('en-IN')}</span>
              </div>
            </div>
          </section>

          {/* Card 2: Returns History */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-blue-600" />
                Returns &amp; Restocking History ({(detail.returns || []).length})
              </h2>
              {!isTrashed && Number(detail.stock_deducted) === 1 && detail.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setReturnModalOpen(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  + Record Return
                </button>
              )}
            </div>

            {!detail.returns || detail.returns.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No returns have been recorded for this order.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70">
                {detail.returns.map((ret: any) => (
                  <div key={ret.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-800">{ret.summary || 'Return processed'}</p>
                      {ret.reason && <p className="text-slate-500">Reason: {ret.reason}</p>}
                      <p className="text-[10px] font-mono text-slate-400">Key: {ret.idempotency_key}</p>
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                      {fmtDate(ret.created_at)} · {fmtTime(ret.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Card 3: Inventory Audit Movements */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-[#B8903E]" />
                Stock Audit Ledger ({movements.length})
              </h2>
              <Link to="/admin/inventory" className="text-xs font-semibold text-[#B8903E] hover:text-[#926B22]">
                View Inventory →
              </Link>
            </div>

            {movements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No inventory ledger movements recorded for this order.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-left text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Product / Variant</th>
                      <th className="py-2.5 px-3 font-semibold">Type</th>
                      <th className="py-2.5 px-3 font-semibold text-center">Delta</th>
                      <th className="py-2.5 px-3 font-semibold text-center">Before → After</th>
                      <th className="py-2.5 px-4 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.map(m => (
                      <tr key={m.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(m.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-slate-800">{m.product_name || `#${m.product_id}`}</span>
                          {m.variant_label && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                              {m.variant_label}
                            </span>
                          )}
                          {m.bundle_name && (
                            <span className="ml-1.5 text-[11px] text-[#926B22] font-medium">[{m.bundle_name}]</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-slate-100 text-slate-700">
                            {m.movement_type.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className={cn('py-2.5 px-3 text-center font-bold tabular-nums', m.qty_delta > 0 ? 'text-emerald-700' : 'text-red-600')}>
                          {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}
                        </td>
                        <td className="py-2.5 px-3 text-center text-slate-600 tabular-nums">
                          {m.stock_before} → <strong>{m.stock_after}</strong>
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">{m.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Card 4: Order Status */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Boxes className="w-3.5 h-3.5 text-[#B8903E]" />
                Order Fulfillment
              </h2>
              {savingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />}
            </div>

            {!isTrashed ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Update Order Status</label>
                <AdminSelect
                  value={detail.status}
                  onChange={handleStatusChange}
                  options={statusOptions}
                  disabled={savingStatus}
                />
                <p className="text-[11px] text-slate-400 mt-2">
                  Cancelling restores remaining unreturned stock automatically once.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Restore this order from Trash to change its status.</p>
            )}

            {detail.stock_restored_at && (
              <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                Stock restored at: <span className="font-medium text-slate-700">{fmtDate(detail.stock_restored_at)} {fmtTime(detail.stock_restored_at)}</span>
              </div>
            )}
          </section>

          {/* Card 5: Payment Details */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#B8903E]" />
                Payment Details
              </h2>
              {savingPayment && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />}
            </div>

            {(detail.payment_status || detail.razorpay_payment_id) && (
              <div>
                <PaymentStatusPill status={detail.payment_status} paymentId={detail.razorpay_payment_id} copyable />
              </div>
            )}

            {!isTrashed && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Payment Method</label>
                <AdminSelect
                  value={detail.payment_method ?? ''}
                  onChange={handlePaymentChange}
                  options={paymentOptions}
                  placeholder="-- Not Set --"
                  disabled={savingPayment}
                />
              </div>
            )}

            <div className="pt-1">
              <CopyableValue label="Razorpay Payment ID" value={detail.razorpay_payment_id} />
              <CopyableValue label="Razorpay Order ID" value={detail.razorpay_order_id} />
              <CopyableValue label="Payment Ref" value={detail.payment_ref} />
            </div>
          </section>

          {/* Card 6: Customer & Shipping */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#B8903E]" />
              Customer &amp; Shipping
            </h2>

            <div className="space-y-2.5 text-xs">
              <div>
                <p className="text-sm font-bold text-slate-900">{detail.customer_name}</p>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <a
                    href={`tel:${detail.phone}`}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-[#B8903E] font-medium tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {detail.phone}
                  </a>
                  {waNumber && (
                    <a
                      href={`https://wa.me/${waNumber}?text=${waMessage}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-100 transition-colors"
                    >
                      <MessageSquare className="w-3 h-3" />
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <div className="text-slate-700 leading-relaxed">
                  <p>{detail.address}</p>
                  <p className="text-slate-500 font-medium">{detail.city} – {detail.pincode}</p>
                </div>
              </div>

              {detail.notes && (
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-slate-600 italic">
                  "{detail.notes}"
                </div>
              )}
            </div>
          </section>

          {/* Card 7: Customer's Other Orders */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Customer Order History ({customerOrders.length})
              </h2>
              <Link
                to={`/admin/orders?search=${encodeURIComponent(detail.phone || '')}`}
                className="text-[11px] font-semibold text-[#B8903E] hover:text-[#926B22]"
              >
                Filter All →
              </Link>
            </div>

            {otherOrders.length === 0 ? (
              <p className="p-4 text-xs text-slate-400 text-center">First order from this customer.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {otherOrders.map(o => {
                  const st = STATUS_CONFIG[o.status] || STATUS_CONFIG.pending
                  return (
                    <Link
                      key={o.id}
                      to={`/admin/orders/${o.id}`}
                      className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#926B22]">{o.invoice_number}</span>
                          <span className={cn('px-1.5 py-0.2 rounded-full text-[10px] font-semibold border', st.bg, st.text, st.border)}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{fmtDate(o.created_at)}</p>
                      </div>
                      <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                        {currency}{Number(o.total).toLocaleString('en-IN')}
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Return Modal */}
      {returnModalOpen && (
        <ReturnModal
          detail={detail}
          onClose={() => setReturnModalOpen(false)}
          onSubmitted={() => {
            setReturnModalOpen(false)
            triggerRefresh()
            loadOrderData(true)
          }}
        />
      )}

      {/* Trash Confirmation Modal */}
      {confirmModal && (
        <ConfirmModal
          title={confirmModal.type === 'force' ? 'Permanently Delete Order?' : 'Move to Trash?'}
          message={
            confirmModal.type === 'force'
              ? 'This cannot be undone. The order and all its items will be permanently deleted from the database.'
              : 'The order will be moved to trash. You can restore it later from the Trash view.'
          }
          confirmText={confirmModal.type === 'force' ? 'Delete Forever' : 'Move to Trash'}
          isDangerous={confirmModal.type === 'force'}
          onConfirm={handleConfirmTrashAction}
          onCancel={() => setConfirmModal(null)}
        />
      )}
    </div>
  )
}
