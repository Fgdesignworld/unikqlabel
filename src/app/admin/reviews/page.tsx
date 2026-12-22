'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { createPortal } from 'react-dom'
import {
  Star, Trash2, Check, X, Loader2, Filter,
  ShieldCheck, Clock, CheckCircle, XCircle, Plus, Pencil,
  ChevronLeft, ChevronRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  reviewService,
  type AdminReview,
  type AdminReviewPayload,
} from '@/services/reviewService'
import { productService, type ApiProduct } from '@/services/productService'
import { useToast } from '@/hooks/use-toast'
import { AdminSelect } from '@/components/admin/AdminSelect'

const STATUS_FILTERS = ['all', 'pending', 'approved', 'rejected'] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]

const EMPTY_FORM: AdminReviewPayload = {
  product_id: 0,
  name: '',
  email: '',
  rating: 5,
  comment: '',
  status: 'approved',
  is_verified: 1,
}

function StarRow({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map(i => (
        <Star
          key={i}
          className={cn(
            'w-3.5 h-3.5',
            i <= rating ? 'text-amber-400 fill-amber-400' : 'text-gray-700 fill-gray-800',
          )}
        />
      ))}
    </div>
  )
}

function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0)
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map(i => (
        <button
          key={i}
          type="button"
          onClick={() => onChange(i)}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(0)}
        >
          <Star
            className={cn(
              'w-7 h-7 transition-all',
              i <= (hover || value) ? 'text-amber-400 fill-amber-400 scale-110' : 'text-gray-600',
            )}
          />
        </button>
      ))}
    </div>
  )
}

function statusBadge(status: string) {
  if (status === 'approved')
    return (
      <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
        <CheckCircle className="w-3 h-3" />Approved
      </span>
    )
  if (status === 'rejected')
    return (
      <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">
        <XCircle className="w-3 h-3" />Rejected
      </span>
    )
  return (
    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
      <Clock className="w-3 h-3" />Pending
    </span>
  )
}

// ------- Confirmation Dialog -------
interface ConfirmDialogProps {
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  isDangerous?: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ConfirmationDialog({
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDangerous = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  if (!mounted) return null

  return createPortal(
    <motion.div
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
        className="w-full max-w-sm bg-slate-50/95 border border-[#C9A45C]/20 rounded-2xl p-6 shadow-2xl shadow-[#C9A45C]/5 backdrop-blur-md"
        onClick={e => e.stopPropagation()}
      >
        <h2 className="text-slate-900 font-bold text-base mb-2">{title}</h2>
        <p className="text-gray-400 text-sm mb-6 leading-relaxed">{message}</p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold border border-slate-200 text-gray-400 hover:text-slate-900 hover:border-gray-750 transition-all hover:bg-white/5"
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            className={cn(
              'flex-1 py-2.5 rounded-xl text-sm font-black transition-all shadow-lg',
              isDangerous
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-[#C9A45C] hover:bg-[#D4B16A] text-black shadow-[#C9A45C]/10',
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

// ------- Review Form Modal -------
interface ReviewFormProps {
  mode: 'create' | 'edit'
  initial?: AdminReview | null
  products: ApiProduct[]
  onClose: () => void
  onSaved: (r: AdminReview) => void
}

function ReviewFormModal({ mode, initial, products, onClose, onSaved }: ReviewFormProps) {
  const { toast } = useToast()
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<AdminReviewPayload>(() =>
    initial
      ? {
          product_id: initial.product_id,
          name: initial.name,
          email: initial.email,
          rating: initial.rating,
          comment: initial.comment,
          status: initial.status,
          is_verified: initial.is_verified ? 1 : 0,
        }
      : { ...EMPTY_FORM },
  )

  const set = (k: keyof AdminReviewPayload, v: AdminReviewPayload[typeof k]) =>
    setForm(f => ({ ...f, [k]: v }))

  const productOptions = useMemo(() => {
    return products.map(p => ({
      value: p.id,
      label: p.name,
    }))
  }, [products])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.product_id || !form.name.trim() || !form.email.trim() || !form.comment.trim()) {
      toast({ title: 'Missing fields', description: 'Fill in all required fields.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      let saved: AdminReview
      if (mode === 'create') {
        saved = await reviewService.adminCreate(form)
      } else {
        saved = await reviewService.adminUpdate(initial!.id, form)
      }
      onSaved(saved)
      toast({ title: mode === 'create' ? 'Review created' : 'Review updated', description: 'Changes saved successfully.' })
      onClose()
    } catch (err: any) {
      toast({ title: 'Error', description: err?.response?.data?.error ?? 'Save failed.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-slate-800 text-sm placeholder-slate-400 focus:outline-none focus:border-amber-500/50 transition-all appearance-none'

  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  if (!mounted) return null

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[6px]"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ type: 'spring', damping: 25, stiffness: 350 }}
        className="w-full max-w-lg bg-slate-50/95 border border-[#C9A45C]/20 rounded-2xl p-6 shadow-2xl shadow-[#C9A45C]/5 backdrop-blur-md"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-slate-900 font-bold text-base">
            {mode === 'create' ? 'Add Review' : 'Edit Review'}
          </h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-400 transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Product */}
          <div>
            <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Product *</label>
            <AdminSelect
              value={form.product_id || ''}
              onChange={val => set('product_id', Number(val))}
              options={productOptions}
              placeholder="Select product..."
            />
          </div>

          {/* Name + Email */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Name *</label>
              <input type="text" value={form.name} onChange={e => set('name', e.target.value)} placeholder="Reviewer name" className={inputCls} />
            </div>
            <div>
              <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Email *</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="email@example.com" className={inputCls} />
            </div>
          </div>

          {/* Rating */}
          <div>
            <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Rating *</label>
            <StarPicker value={form.rating ?? 5} onChange={v => set('rating', v)} />
          </div>

          {/* Comment */}
          <div>
            <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Comment *</label>
            <textarea
              value={form.comment}
              onChange={e => set('comment', e.target.value)}
              placeholder="Review text..."
              rows={3}
              className={inputCls + ' resize-none'}
            />
          </div>

          {/* Status + Verified */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Status</label>
              <AdminSelect
                value={form.status}
                onChange={val => set('status', val as 'pending' | 'approved' | 'rejected')}
                options={[
                  { value: 'approved', label: 'Approved' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'rejected', label: 'Rejected' },
                ]}
              />
            </div>
            <div>
              <label className="text-gray-400 text-xs font-bold uppercase tracking-wider block mb-1.5">Verified</label>
              <AdminSelect
                value={form.is_verified}
                onChange={val => set('is_verified', Number(val) as 0 | 1)}
                options={[
                  { value: 1, label: 'Yes' },
                  { value: 0, label: 'No' },
                ]}
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm font-bold border border-slate-300 text-gray-400 hover:text-slate-900 hover:border-gray-600 transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-black bg-[#C9A45C] hover:bg-[#D4B16A] text-black transition-all disabled:opacity-50 shadow-lg shadow-[#C9A45C]/10">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {saving ? 'Saving...' : (mode === 'create' ? 'Add Review' : 'Save Changes')}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>,
    document.body
  )
}

// ------- Skeleton -------
function ReviewSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="bg-white border border-slate-200 rounded-2xl p-5 animate-pulse">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-gray-800 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-28 bg-gray-800 rounded" />
              <div className="h-3 w-44 bg-gray-800/60 rounded" />
              <div className="h-3 w-full bg-gray-800/40 rounded mt-3" />
              <div className="h-3 w-3/4 bg-gray-800/30 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

// ------- Pagination -------
function RevPagination({ page, lastPage, total, perPage, onPage }: {
  page: number; lastPage: number; total: number; perPage: number; onPage: (p: number) => void
}) {
  if (lastPage <= 1) return null
  const from = (page - 1) * perPage + 1
  const to = Math.min(page * perPage, total)
  const start = Math.max(0, Math.min(page - 3, lastPage - 5))
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1).slice(start, start + 5)
  return (
    <div className="flex items-center justify-between pt-3 border-t border-slate-200/80">
      <p className="text-xs text-gray-600">Showing {from}\u2013{to} of {total}</p>
      <div className="flex items-center gap-1">
        <button onClick={() => onPage(page - 1)} disabled={page === 1}
          className="w-8 h-8 flex items-center justify-center rounded-xl border border-slate-200 text-gray-500 hover:text-slate-900 hover:border-gray-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all">
          <ChevronLeft className="w-4 h-4" />
        </button>
        {pages.map(p => (
          <button key={p} onClick={() => onPage(p)}
            className={cn('w-8 h-8 rounded-xl text-xs font-black transition-all',
              p === page ? 'bg-amber-500 text-black' : 'border border-slate-200 text-gray-500 hover:text-slate-900 hover:border-gray-600')}>
            {p}
          </button>
        ))}
        <button onClick={() => onPage(page + 1)} disabled={page === lastPage}
          className="w-8 h-8 flex items-center justify-center rounded-xl border border-slate-200 text-gray-500 hover:text-slate-900 hover:border-gray-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}

// ------- Main Page -------
export default function AdminReviewsPage() {
  const { toast } = useToast()
  const [reviews, setReviews] = useState<AdminReview[]>([])
  const [products, setProducts] = useState<ApiProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [processing, setProcessing] = useState<number | null>(null)
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; review?: AdminReview } | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: number } | null>(null)
  const [revPage, setRevPage] = useState(1)
  const REV_PER_PAGE = 8

  const load = (status?: string) => {
    setLoading(true)
    reviewService
      .adminGetAll(status && status !== 'all' ? { status } : undefined)
      .then(setReviews)
      .catch(() => toast({ title: 'Error', description: 'Failed to load reviews.', variant: 'destructive' }))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load(filter) }, [filter])

  useEffect(() => {
    productService.adminGetAll().then(setProducts).catch(() => {})
  }, [])

  const handleApprove = async (id: number) => {
    setProcessing(id)
    try {
      await reviewService.approve(id)
      // Update local state to reflect approval + verification
      const now = new Date().toISOString()
      setReviews(rs => rs.map(r => r.id === id ? { ...r, status: 'approved', is_verified: true, verified_at: now } : r))
      toast({ title: 'Approved', description: 'Review is now visible to customers.' })
    } catch {
      toast({ title: 'Error', description: 'Action failed.', variant: 'destructive' })
    } finally { setProcessing(null) }
  }

  const handleReject = async (id: number) => {
    setProcessing(id)
    try {
      await reviewService.reject(id)
      setReviews(rs => rs.map(r => r.id === id ? { ...r, status: 'rejected' } : r))
      toast({ title: 'Rejected', description: 'Review has been rejected.' })
    } catch {
      toast({ title: 'Error', description: 'Action failed.', variant: 'destructive' })
    } finally { setProcessing(null) }
  }

  const handleDelete = async (id: number) => {
    setDeleteConfirm({ id })
  }

  const confirmDelete = async () => {
    if (!deleteConfirm) return
    const id = deleteConfirm.id
    setDeleteConfirm(null)
    setProcessing(id)
    try {
      await reviewService.delete(id)
      setReviews(rs => rs.filter(r => r.id !== id))
      toast({ title: 'Deleted', description: 'Review removed.' })
    } catch {
      toast({ title: 'Error', description: 'Delete failed.', variant: 'destructive' })
    } finally { setProcessing(null) }
  }

  const handleSaved = (saved: AdminReview) => {
    setReviews(rs => {
      const exists = rs.find(r => r.id === saved.id)
      if (exists) return rs.map(r => r.id === saved.id ? saved : r)
      return [saved, ...rs]
    })
  }

  const counts = {
    all:      reviews.length,
    pending:  reviews.filter(r => r.status === 'pending').length,
    approved: reviews.filter(r => r.status === 'approved').length,
    rejected: reviews.filter(r => r.status === 'rejected').length,
  }

  const revLastPage = Math.max(1, Math.ceil(reviews.length / REV_PER_PAGE))
  const revPaginated = reviews.slice((revPage - 1) * REV_PER_PAGE, revPage * REV_PER_PAGE)

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Reviews</h1>
          <p className="text-slate-500 text-[13px] mt-0.5">Manage customer product reviews</p>
        </div>
        <div className="flex items-center gap-3">
          {counts.pending > 0 && (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl font-medium">
              <Filter className="w-3.5 h-3.5" />
              {counts.pending} pending
            </div>
          )}
          <button
            onClick={() => setModal({ mode: 'create' })}
            className="inline-flex items-center gap-2 px-4 h-10 bg-amber-500 hover:bg-amber-400 text-black font-semibold text-[13px] rounded-xl transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Review
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 bg-white border border-slate-200 rounded-2xl p-1 w-fit flex-wrap">
        {STATUS_FILTERS.map(s => (
          <button
            key={s}
            onClick={() => { setFilter(s); setRevPage(1) }}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all',
              filter === s ? 'bg-amber-500 text-black' : 'text-gray-500 hover:text-white',
            )}
          >
            {s} {filter !== s && <span className="opacity-60">({counts[s]})</span>}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <ReviewSkeleton />
      ) : reviews.length === 0 ? (
        <div className="text-center py-16 text-gray-600">
          <Star className="w-10 h-10 mx-auto mb-3 opacity-20" />
          <p className="text-sm">No reviews for this filter.</p>
        </div>
      ) : (
        <>
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {revPaginated.map(review => (
              <motion.div
                key={review.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                className="bg-white border border-slate-200 rounded-2xl p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                  {/* Reviewer info */}
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 text-xs font-black shrink-0">
                      {review.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-slate-800 text-sm font-bold">{review.name}</span>
                        {review.is_verified && (
                          <span className="flex items-center gap-0.5 text-[9px] text-emerald-400 font-bold uppercase">
                            <ShieldCheck className="w-3 h-3" /> Verified
                          </span>
                        )}
                      </div>
                      <p className="text-gray-600 text-xs truncate">{review.email}</p>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <StarRow rating={review.rating} />
                        <span className="text-gray-600 text-xs">
                          {new Date(review.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        {review.product_name && (
                          <span className="text-xs text-amber-400/70 bg-amber-500/5 border border-amber-500/10 px-2 py-0.5 rounded-full">
                            {review.product_name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {statusBadge(review.status)}

                    {/* Edit */}
                    <button
                      onClick={() => setModal({ mode: 'edit', review })}
                      className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-800 hover:bg-amber-500/15 text-gray-500 hover:text-amber-400 transition-all border border-slate-300"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    {review.status !== 'approved' && (
                      <button onClick={() => handleApprove(review.id)} disabled={processing === review.id}
                        className="w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 transition-all border border-emerald-500/20 disabled:opacity-40">
                        {processing === review.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {review.status !== 'rejected' && (
                      <button onClick={() => handleReject(review.id)} disabled={processing === review.id}
                        className="w-8 h-8 flex items-center justify-center rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-all border border-red-500/20 disabled:opacity-40">
                        {processing === review.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button onClick={() => handleDelete(review.id)} disabled={processing === review.id}
                      className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-800 hover:bg-red-500/20 text-gray-500 hover:text-red-400 transition-all disabled:opacity-40">
                      {processing === review.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {review.comment && (
                  <p className="mt-3 text-gray-400 text-sm leading-relaxed border-t border-slate-200 pt-3">
                    {review.comment}
                  </p>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <RevPagination page={revPage} lastPage={revLastPage} total={reviews.length} perPage={REV_PER_PAGE} onPage={setRevPage} />
        </>
      )}

      {/* Modal */}
      <AnimatePresence>
        {modal && (
          <ReviewFormModal
            mode={modal.mode}
            initial={modal.review ?? null}
            products={products}
            onClose={() => setModal(null)}
            onSaved={handleSaved}
          />
        )}
      </AnimatePresence>

      {/* Delete Confirmation */}
      <AnimatePresence>
        {deleteConfirm && (
          <ConfirmationDialog
            title="Delete Review?"
            message="This action cannot be undone. The review will be permanently removed."
            confirmText="Delete"
            cancelText="Cancel"
            isDangerous={true}
            onConfirm={confirmDelete}
            onCancel={() => setDeleteConfirm(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}