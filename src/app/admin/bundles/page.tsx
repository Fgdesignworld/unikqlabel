'use client'

import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { bundleService, resolveBundleMediaUrl, type Bundle, type BundleComponentItem } from '@/services/bundleService'
import { productService, type ApiProduct } from '@/services/productService'
import { inventoryService, type InventoryRow } from '@/services/inventoryService'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent } from '@/components/ui/card'
import { AdminSelect } from '@/components/admin/AdminSelect'
import {
  PackagePlus, Plus, Search, Edit2, Trash2, Power, RefreshCw,
  AlertTriangle, CheckCircle2, Layers, Tag, Ticket, X, Boxes, Filter
} from 'lucide-react'
import { cn } from '@/lib/utils'

export default function AdminBundlesPage() {
  const navigate = useNavigate()
  const { toast } = useToast()

  const [bundles, setBundles] = useState<Bundle[]>([])
  const [products, setProducts] = useState<ApiProduct[]>([])
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')

  const [deleteTarget, setDeleteTarget] = useState<Bundle | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [replaceModal, setReplaceModal] = useState<{
    bundle: Bundle
    component: BundleComponentItem
    newVariant: string
  } | null>(null)
  const [replacing, setReplacing] = useState(false)

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true)
    else setRefreshing(true)
    try {
      const [bundleList, prodList, invList] = await Promise.all([
        bundleService.getAdminAll(),
        productService.adminGetAll(),
        inventoryService.getAllInventory(),
      ])
      setBundles(bundleList)
      setProducts(prodList)
      setInventoryRows(invList)
    } catch {
      toast({ title: 'Failed to load Combo Packs', variant: 'destructive' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const stats = useMemo(() => {
    const total = bundles.length
    const active = bundles.filter((b) => b.status === 'active').length
    const totalAvail = bundles.reduce((s, b) => s + (b.available_stock || 0), 0)
    const avgSavings = total > 0
      ? Math.round(bundles.reduce((s, b) => s + (b.savings_percent || 0), 0) / total)
      : 0
    return { total, active, totalAvail, avgSavings }
  }, [bundles])

  const filteredBundles = useMemo(() => {
    return bundles.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        const matchName = b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q) || (b.brand_name || '').toLowerCase().includes(q)
        const matchComp = b.items?.some((it) => it.product_name?.toLowerCase().includes(q))
        if (!matchName && !matchComp) return false
      }
      return true
    })
  }, [bundles, statusFilter, search])

  const handleToggle = async (bundle: Bundle) => {
    try {
      const updated = await bundleService.toggleStatus(bundle.id)
      setBundles((prev) => prev.map((b) => (b.id === bundle.id ? updated : b)))
      toast({
        title: `Combo Pack ${updated.status === 'active' ? 'activated' : 'deactivated'}`,
      })
    } catch {
      toast({ title: 'Failed to update status', variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await bundleService.delete(deleteTarget.id)
      setBundles((prev) => prev.filter((b) => b.id !== deleteTarget.id))
      setDeleteTarget(null)
      toast({ title: 'Combo Pack deleted' })
    } catch (err: any) {
      toast({
        title: 'Delete failed',
        description: err?.response?.data?.error || 'Could not delete combo pack.',
        variant: 'destructive',
      })
    } finally {
      setDeleting(false)
    }
  }

  const getTrackedVariantsForProduct = (productId: number): string[] => {
    return inventoryRows
      .filter((r) => r.product_id === productId && (!r.color || r.color.trim() === ''))
      .map((r) => (r.size ? r.size.trim() : ''))
  }

  const replaceVariantOptions = useMemo(() => {
    if (!replaceModal) return []
    const prod = products.find((p) => p.id === replaceModal.component.product_id)
    const tracked = getTrackedVariantsForProduct(replaceModal.component.product_id)
    const labels = prod?.variants_json?.length
      ? prod.variants_json
          .map((v) => v.label)
          .filter((lbl) => tracked.some((t) => t.toLowerCase() === lbl.toLowerCase()))
      : ['__default__']

    return labels.map((lbl) => {
      if (lbl === '__default__') {
        return { value: '__default__', label: 'Default (No Variant)' }
      }
      const inv = inventoryRows.find(
        (r) =>
          r.product_id === replaceModal.component.product_id &&
          (r.size || '').trim().toLowerCase() === lbl.toLowerCase() &&
          (!r.color || r.color.trim() === '')
      )
      return {
        value: lbl,
        label: `${lbl} (${inv ? `${inv.available ?? inv.stock} avail` : 'tracked'})`,
      }
    })
  }, [replaceModal, products, inventoryRows])

  const handleReplaceVariantSubmit = async () => {
    if (!replaceModal) return
    setReplacing(true)
    try {
      const nextVal = replaceModal.newVariant === '__default__' ? null : replaceModal.newVariant.trim() || null
      const updated = await bundleService.replaceVariant(replaceModal.bundle.id, {
        product_id: replaceModal.component.product_id,
        old_variant_label: replaceModal.component.variant_label,
        new_variant_label: nextVal,
      })
      setBundles((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
      setReplaceModal(null)
      toast({ title: 'Component variant replaced safely' })
    } catch (err: any) {
      toast({
        title: 'Replacement failed',
        description: err?.response?.data?.error || 'Selected variant must have configured inventory.',
        variant: 'destructive',
      })
    } finally {
      setReplacing(false)
    }
  }

  if (loading && bundles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="animate-spin w-9 h-9 border-2 border-amber-500 border-t-transparent rounded-full mb-3" />
        <p className="text-sm text-slate-500 font-medium">Loading Combo Packs…</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <div className="h-px w-6 bg-amber-500" />
            <p className="text-[#B8903E] text-[10px] font-semibold uppercase tracking-[0.2em]">Value Bundles</p>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
            Combo <span className="text-[#B8903E]">Packs</span>
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Package tracked product variants into value sets with live derived stock.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            aria-label="Refresh combo packs"
            className="inline-flex items-center justify-center gap-2 px-4 h-10 bg-white border border-slate-200 hover:border-amber-500/40 text-slate-700 font-semibold text-xs rounded-xl transition-all cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin text-amber-500')} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/bundles/new')}
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-2 px-5 h-10 bg-amber-500 text-black font-semibold text-[13px] rounded-xl hover:bg-amber-400 transition-all shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Create Combo Pack</span>
          </button>
        </div>
      </div>

      {/* Stats Dashboard */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: 'Total Combos', value: stats.total, icon: PackagePlus, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Active Sale', value: stats.active, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Packs Available', value: stats.totalAvail, icon: Boxes, color: 'text-[#B8903E]', bg: 'bg-amber-50' },
          { label: 'Avg. Savings', value: `${stats.avgSavings}%`, icon: Tag, color: 'text-purple-600', bg: 'bg-purple-50' },
        ].map((stat, i) => (
          <Card key={i} className="bg-white border-slate-200/90 hover:border-slate-300 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-colors">
            <CardContent className="p-4 flex items-center gap-3.5">
              <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', stat.bg)}>
                <stat.icon className={cn('w-5 h-5', stat.color)} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-0.5 truncate">{stat.label}</p>
                <p className="text-xl font-bold text-slate-900 truncate tabular-nums leading-tight">{stat.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Main Catalog Container */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        {/* Toolbar */}
        <div className="p-4 md:p-5 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-between bg-[#F8FAFC]">
          <div className="relative w-full sm:w-96">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search combo packs or component products…"
              className="w-full h-10 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-slate-800 text-[13px] font-medium focus:outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 transition-all placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-center gap-1 bg-white p-1 border border-slate-200 rounded-xl self-start sm:self-auto">
            <div className="pl-2 pr-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <Filter className="w-3 h-3" /> Status:
            </div>
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-[11px] font-semibold capitalize transition-all cursor-pointer',
                  statusFilter === st
                    ? 'bg-amber-500 text-black shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                )}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        {filteredBundles.length === 0 ? (
          <div className="p-14 text-center space-y-3">
            <PackagePlus className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="text-base font-semibold text-slate-800">No Combo Packs found</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Create your first Combo Pack to bundle tracked Home Care variants at a special package price.
            </p>
            <button
              type="button"
              onClick={() => navigate('/admin/bundles/new')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Combo Pack
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {filteredBundles.map((bundle) => {
              const avail = bundle.available_stock
              const stockTone =
                bundle.has_missing_inventory || bundle.has_inactive_product || avail === 0
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : avail <= 5
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'

              return (
                <div key={bundle.id} className="p-5 hover:bg-slate-50/60 transition-colors">
                  <div className="flex flex-col lg:flex-row gap-5">
                    <img
                      src={resolveBundleMediaUrl(bundle.image || bundle.items[0]?.product_image)}
                      alt={bundle.name}
                      className="w-full sm:w-24 h-24 rounded-xl object-cover bg-[#F8FAFC] border border-slate-200 shrink-0"
                    />

                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold text-slate-900">{bundle.name}</h2>
                            <span
                              className={cn(
                                'px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border',
                                bundle.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              )}
                            >
                              {bundle.status}
                            </span>
                            {bundle.bestseller && (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-50 text-[#926B22] border border-amber-200">
                                Bestseller
                              </span>
                            )}
                            {bundle.brand_name && (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                                {bundle.brand_name}
                              </span>
                            )}
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium',
                                bundle.allow_coupons
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-slate-100 text-slate-500'
                              )}
                            >
                              <Ticket className="w-3 h-3" />
                              {bundle.allow_coupons ? 'Coupons Allowed' : 'No Coupons'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5 font-mono">
                            /combos/{bundle.slug} &middot; {bundle.category}
                          </p>
                        </div>

                        <span className={cn('inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shrink-0', stockTone)}>
                          {avail > 0 && !bundle.has_missing_inventory ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          {bundle.has_missing_inventory
                            ? 'Untracked Component'
                            : bundle.has_inactive_product
                              ? 'Inactive Component'
                              : `${avail} Pack${avail === 1 ? '' : 's'} Available`}
                        </span>
                      </div>

                      {/* Pricing row */}
                      <div className="flex flex-wrap items-center gap-4 text-[13px]">
                        <div>
                          <span className="text-slate-500 text-xs mr-1.5">Bundle Price:</span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ₹{bundle.effective_price.toLocaleString('en-IN')}
                          </span>
                          {bundle.offer_price && bundle.offer_price < bundle.bundle_price && (
                            <span className="text-xs text-slate-400 line-through ml-1.5 tabular-nums">
                              ₹{bundle.bundle_price.toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          Combined Value:{' '}
                          <span className="line-through text-slate-600 tabular-nums">
                            ₹{bundle.combined_price.toLocaleString('en-IN')}
                          </span>
                        </div>
                        {bundle.savings > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                            <Tag className="w-3 h-3" />
                            Save ₹{bundle.savings.toLocaleString('en-IN')} ({bundle.savings_percent}%)
                          </span>
                        )}
                      </div>

                      {/* Component chips */}
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {bundle.items.map((comp, idx) => (
                          <div
                            key={comp.id || idx}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs"
                          >
                            <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="font-semibold text-slate-800">{comp.product_name}</span>
                            {comp.variant_label && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-[#926B22]">
                                {comp.variant_label}
                              </span>
                            )}
                            <span className="text-slate-500 font-medium">&times;{comp.quantity_required}</span>
                            <span
                              className={cn(
                                'font-medium text-[11px]',
                                !comp.has_inventory || (comp.available_stock ?? 0) === 0
                                  ? 'text-red-600'
                                  : 'text-emerald-600'
                              )}
                            >
                              ({comp.has_inventory ? `${comp.available_stock ?? 0} avail` : 'untracked'})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReplaceModal({
                                  bundle,
                                  component: comp,
                                  newVariant: comp.variant_label || '__default__',
                                })
                              }
                              className="text-[11px] text-[#B8903E] hover:underline font-semibold ml-0.5 cursor-pointer"
                            >
                              Replace
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex lg:flex-col items-center lg:items-end justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/bundles/${bundle.id}`)}
                        aria-label={`Edit ${bundle.name}`}
                        className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-amber-500/50 hover:bg-amber-50 text-xs font-semibold transition-all cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-[#B8903E]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(bundle)}
                        aria-label={`${bundle.status === 'active' ? 'Disable' : 'Enable'} ${bundle.name}`}
                        className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-all cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                        {bundle.status === 'active' ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(bundle)}
                        aria-label={`Delete ${bundle.name}`}
                        className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 text-xs font-semibold transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[6px] flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Delete Combo Pack?</h3>
            <p className="text-[13px] text-slate-600 leading-relaxed">
              Are you sure you want to delete <strong className="font-semibold text-slate-900">{deleteTarget.name}</strong>? Component individual products and their inventory remain untouched, and past order snapshots are preserved.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete Combo Pack'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Variant Replacement Modal */}
      {replaceModal && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[6px] flex items-center justify-center p-4"
          onClick={() => !replacing && setReplaceModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Replace Component Variant</h3>
              <button
                type="button"
                onClick={() => setReplaceModal(null)}
                aria-label="Close replace variant modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs text-slate-600 space-y-1">
              <p>Combo Pack: <strong className="font-semibold text-slate-900">{replaceModal.bundle.name}</strong></p>
              <p>
                Component: <strong className="font-semibold text-slate-900">{replaceModal.component.product_name}</strong>{' '}
                (Current: <span className="font-semibold text-[#B8903E]">{replaceModal.component.variant_label || 'Default'}</span>)
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Select Tracked Replacement Variant
              </label>
              <AdminSelect
                value={replaceModal.newVariant}
                onChange={(val) => setReplaceModal({ ...replaceModal, newVariant: val })}
                options={replaceVariantOptions}
                placeholder="Select variant…"
                className="!h-11 !px-3.5 !rounded-xl !bg-[#F8FAFC] !text-[13px] !font-medium !shadow-none"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReplaceModal(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReplaceVariantSubmit}
                disabled={replacing || replaceVariantOptions.length === 0}
                className="px-5 py-2.5 rounded-xl bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {replacing ? 'Replacing…' : 'Confirm Replacement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
