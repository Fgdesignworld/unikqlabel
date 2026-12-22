'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { brandService, resolveBrandMediaUrl, type Brand, type BrandPayload } from '@/services/brandService'
import { useToast } from '@/hooks/use-toast'
import { useImageCompress } from '@/hooks/use-image-compress'
import {
  Award, Plus, Search, Edit2, Trash2, Power, RefreshCw, Upload, X, Check,
  Loader2, ExternalLink, Package, PackagePlus, CheckCircle2, Layers,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { AdminSelect } from '@/components/admin/AdminSelect'
import { cn } from '@/lib/utils'

function toSlug(val: string) {
  return val.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '')
}

function getBrandPublicPath(slug: string): string {
  if (slug === 'orviv') return '/orviv'
  if (slug === 'aarvia') return '/aarvia'
  return `/brands/${slug}`
}

const THEME_PRESETS = [
  { label: 'Deep Forest', hex: '#1F4D3A' },
  { label: 'Warm Cream', hex: '#F5F2EC' },
  { label: 'Charcoal Pine', hex: '#10221A' },
  { label: 'Antique Gold', hex: '#C8A96B' },
]

function StatCard({ label, value, icon: Icon, color, bg }: {
  label: string; value: number | string; icon: React.ElementType; color: string; bg: string
}) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', bg)}>
        <Icon className={cn('w-5 h-5', color)} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-xl font-bold text-slate-900 tracking-tight tabular-nums leading-tight mt-0.5">{value}</p>
      </div>
    </div>
  )
}

// ─── Brand Slide-Over Form ────────────────────────────────────────────────────
function BrandForm({
  brand,
  onSave,
  onClose,
}: {
  brand?: Brand
  onSave: () => void
  onClose: () => void
}) {
  const { toast } = useToast()
  const bannerRef = useRef<HTMLInputElement>(null)
  const logoRef = useRef<HTMLInputElement>(null)
  const compressHelper = useImageCompress({ maxSizeKB: 350, maxWidthPx: 1800 })
  const isEditing = Boolean(brand)

  const [form, setForm] = useState<BrandPayload>({
    name: brand?.name ?? '',
    slug: brand?.slug ?? '',
    tagline: brand?.tagline ?? '',
    headline: brand?.headline ?? '',
    description: brand?.description ?? '',
    logo_url: brand?.logo_url ?? '',
    banner_image: brand?.banner_image ?? '',
    theme_color: brand?.theme_color ?? '#1F4D3A',
    status: brand?.status ?? 'active',
    sort_order: brand?.sort_order ?? 0,
  })
  const [slugEdited, setSlugEdited] = useState(Boolean(brand))
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [saving, setSaving] = useState(false)

  const setField = (key: keyof BrandPayload, val: unknown) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val }
      if (key === 'name' && !slugEdited) {
        next.slug = toSlug(String(val || ''))
      }
      return next
    })
    if (key === 'slug') setSlugEdited(true)
  }

  const handleUpload = async (file: File | undefined, target: 'banner_image' | 'logo_url') => {
    if (!file) return
    if (target === 'banner_image') setUploadingBanner(true)
    else setUploadingLogo(true)
    try {
      const compressed = await compressHelper.compress(file)
      compressHelper.markUploading()
      const url = await brandService.uploadImage(compressed)
      compressHelper.markDone()
      setField(target, url)
    } catch {
      compressHelper.markError()
      toast({ title: 'Image upload failed', variant: 'destructive' })
    } finally {
      setUploadingBanner(false)
      setUploadingLogo(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      toast({ title: 'Brand name is required', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      const payload: BrandPayload = {
        name: form.name.trim(),
        slug: form.slug?.trim() || toSlug(form.name),
        tagline: form.tagline?.trim() || null,
        headline: form.headline?.trim() || null,
        description: form.description?.trim() || null,
        logo_url: form.logo_url?.trim() || null,
        banner_image: form.banner_image?.trim() || null,
        theme_color: form.theme_color?.trim() || null,
        status: form.status ?? 'active',
        sort_order: Number(form.sort_order) || 0,
      }
      if (isEditing && brand) {
        await brandService.update(brand.id, payload)
        toast({ title: `Updated ${payload.name}` })
      } else {
        await brandService.create(payload)
        toast({ title: `Created ${payload.name}` })
      }
      onSave()
    } catch (err: any) {
      toast({
        title: err?.response?.data?.message || 'Failed to save brand',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div data-admin="true" className="fixed inset-0 z-60 flex justify-end p-3 sm:p-4 bg-slate-900/45 backdrop-blur-[2px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        style={{ maxHeight: 'calc(100vh - 1.5rem)' }}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[#F8FAFC] border-b border-slate-200 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isEditing ? `Edit ${brand?.name}` : 'Add New Brand'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing ? `URL: ${getBrandPublicPath(form.slug || brand?.slug || '')}` : 'Create a new brand storefront and catalog group'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brand editor"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Brand Name *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                placeholder="e.g. ORVIV"
                className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                URL Slug
              </label>
              <input
                type="text"
                value={form.slug || ''}
                onChange={(e) => setField('slug', toSlug(e.target.value))}
                placeholder="e.g. orviv"
                className="w-full h-9 px-3 rounded-lg text-xs font-mono bg-[#F8FAFC] border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-amber-500/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Tagline / Subtitle
              </label>
              <input
                type="text"
                value={form.tagline || ''}
                onChange={(e) => setField('tagline', e.target.value)}
                placeholder="e.g. Home Wellness"
                className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Headline
              </label>
              <input
                type="text"
                value={form.headline || ''}
                onChange={(e) => setField('headline', e.target.value)}
                placeholder="e.g. Inspired by Nature."
                className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Brand Story / Description
            </label>
            <textarea
              rows={3}
              value={form.description || ''}
              onChange={(e) => setField('description', e.target.value)}
              placeholder="Short description shown on the homepage brand card and brand storefront..."
              className="w-full px-3 py-2 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 resize-none"
            />
          </div>

          {/* Banner Image */}
          <div className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Banner / Card Image
              </label>
              <button
                type="button"
                onClick={() => bannerRef.current?.click()}
                disabled={uploadingBanner}
                className="h-7 px-2.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                {uploadingBanner ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                Upload
              </button>
              <input
                ref={bannerRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => { handleUpload(e.target.files?.[0], 'banner_image'); e.target.value = '' }}
              />
            </div>
            {form.banner_image && (
              <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-white">
                <img src={resolveBrandMediaUrl(form.banner_image)} alt="Banner preview" className="w-full h-32 object-cover" />
                <button
                  type="button"
                  onClick={() => setField('banner_image', '')}
                  className="absolute top-2 right-2 p-1 rounded-full bg-slate-900/70 text-white hover:bg-red-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <input
              type="text"
              value={form.banner_image || ''}
              onChange={(e) => setField('banner_image', e.target.value)}
              placeholder="/images/heroes/... or /api/uploads/brands/..."
              className="w-full h-8 px-2.5 rounded-lg text-xs font-mono bg-white border border-slate-200 text-slate-700"
            />
          </div>

          {/* Logo Image */}
          <div className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Brand Logo (Optional)
              </label>
              <button
                type="button"
                onClick={() => logoRef.current?.click()}
                disabled={uploadingLogo}
                className="h-7 px-2.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                {uploadingLogo ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                Upload
              </button>
              <input
                ref={logoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => { handleUpload(e.target.files?.[0], 'logo_url'); e.target.value = '' }}
              />
            </div>
            <input
              type="text"
              value={form.logo_url || ''}
              onChange={(e) => setField('logo_url', e.target.value)}
              placeholder="Optional logo image path or URL"
              className="w-full h-8 px-2.5 rounded-lg text-xs font-mono bg-white border border-slate-200 text-slate-700"
            />
          </div>

          {/* Theme Color, Status, Sort Order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Card Background
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={form.theme_color || ''}
                  onChange={(e) => setField('theme_color', e.target.value)}
                  placeholder="#1F4D3A"
                  className="w-full h-9 px-2.5 rounded-lg text-xs font-mono bg-white border border-slate-200 text-slate-800"
                />
                <span
                  className="w-7 h-7 rounded-lg border border-slate-300 shrink-0"
                  style={{ background: form.theme_color || '#1F4D3A' }}
                />
              </div>
              <div className="flex gap-1.5 mt-1.5">
                {THEME_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.label}
                    onClick={() => setField('theme_color', p.hex)}
                    className={cn(
                      'w-5 h-5 rounded-full border transition-transform hover:scale-110',
                      form.theme_color === p.hex ? 'ring-2 ring-amber-500 ring-offset-1 border-slate-400' : 'border-slate-300'
                    )}
                    style={{ background: p.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Status
              </label>
              <AdminSelect
                value={form.status || 'active'}
                onChange={(v) => setField('status', v as 'active' | 'inactive')}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
                variant="small"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Sort Order
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={String(form.sort_order ?? 0)}
                onChange={(e) => setField('sort_order', parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0)}
                className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800"
              />
            </div>
          </div>

          <div className="pt-2 flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-xl text-sm font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-10 rounded-xl text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {isEditing ? 'Update Brand' : 'Create Brand'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Main Admin Brands Page ───────────────────────────────────────────────────
export default function AdminBrandsPage() {
  const { toast } = useToast()
  const [brands, setBrands] = useState<Brand[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [formTarget, setFormTarget] = useState<{ open: boolean; brand?: Brand }>({ open: false })
  const [deleteTarget, setDeleteTarget] = useState<Brand | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = async (silent = false) => {
    if (!silent) setLoading(true)
    else setRefreshing(true)
    try {
      setBrands(await brandService.getAll())
    } catch {
      toast({ title: 'Failed to load brands', variant: 'destructive' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const stats = useMemo(() => {
    const total = brands.length
    const active = brands.filter((b) => b.status === 'active').length
    const products = brands.reduce((s, b) => s + (b.product_count || 0), 0)
    const bundles = brands.reduce((s, b) => s + (b.bundle_count || 0), 0)
    return { total, active, products, bundles }
  }, [brands])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return brands.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false
      if (!q) return true
      return (
        b.name.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.tagline || '').toLowerCase().includes(q)
      )
    })
  }, [brands, search, statusFilter])

  const handleToggle = async (brand: Brand) => {
    try {
      const res = await brandService.toggle(brand.id)
      setBrands((prev) => prev.map((b) => (b.id === brand.id ? res.brand : b)))
      toast({ title: `${brand.name} is now ${res.status}` })
    } catch {
      toast({ title: 'Failed to toggle status', variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await brandService.delete(deleteTarget.id)
      setBrands((prev) => prev.filter((b) => b.id !== deleteTarget.id))
      toast({ title: `Deleted ${deleteTarget.name}` })
      setDeleteTarget(null)
    } catch {
      toast({ title: 'Failed to delete brand', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-16 lg:pb-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-5 h-[1.5px] bg-[#C59B3E]" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#B8903E]">Admin Panel</span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Brands</h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Manage ORVIV, AARVIA, and add unlimited storefront brands
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => load(true)}
            aria-label="Refresh brands"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={() => setFormTarget({ open: true })}
            className="h-9 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 inline-flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" /> Add Brand
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Brands" value={stats.total} icon={Award} color="text-[#B8903E]" bg="bg-amber-50" />
        <StatCard label="Active" value={stats.active} icon={CheckCircle2} color="text-emerald-600" bg="bg-emerald-50" />
        <StatCard label="Linked Products" value={stats.products} icon={Package} color="text-blue-600" bg="bg-blue-50" />
        <StatCard label="Linked Combos" value={stats.bundles} icon={PackagePlus} color="text-purple-600" bg="bg-purple-50" />
      </div>

      {/* Toolbar & Grid */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="p-3.5 bg-[#F8FAFC] border-b border-slate-200/80 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand name, slug, tagline…"
              className="w-full h-9 pl-9 pr-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-semibold capitalize transition-all',
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Layers className="w-10 h-10 mb-3 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No brands found</p>
            <p className="text-xs text-slate-500 mt-1">Create a brand to organize products and combo packs.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
            {filtered.map((brand) => {
              const liveUrl = getBrandPublicPath(brand.slug)
              return (
                <div
                  key={brand.id}
                  className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white hover:border-amber-300 transition-colors flex flex-col"
                >
                  {/* Banner */}
                  <div className="relative h-36 bg-slate-100 overflow-hidden border-b border-slate-200/80">
                    {brand.banner_image ? (
                      <img
                        src={resolveBrandMediaUrl(brand.banner_image)}
                        alt={brand.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center text-lg font-serif font-bold tracking-widest opacity-80"
                        style={{ background: brand.theme_color || '#1F4D3A', color: brand.theme_color === '#F5F2EC' ? '#1F4D3A' : '#FDFBF7' }}
                      >
                        {brand.name}
                      </div>
                    )}
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      <span className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border backdrop-blur-sm',
                        brand.status === 'active'
                          ? 'bg-emerald-50/95 border-emerald-200 text-emerald-700'
                          : 'bg-slate-100/95 border-slate-200 text-slate-600'
                      )}>
                        {brand.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>

                  {/* Info */}
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 truncate">{brand.name}</h3>
                        {brand.tagline && (
                          <p className="text-xs font-medium text-[#926B22] mt-0.5">{brand.tagline}</p>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                        /{brand.slug}
                      </span>
                    </div>

                    {brand.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 mt-2 leading-relaxed">
                        {brand.description}
                      </p>
                    )}

                    <div className="flex items-center gap-3 mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Package className="w-3.5 h-3.5 text-slate-400" />
                        {brand.product_count} Product{brand.product_count === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium">
                        <PackagePlus className="w-3.5 h-3.5 text-slate-400" />
                        {brand.bundle_count} Combo{brand.bundle_count === 1 ? '' : 's'}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-slate-100">
                      <a
                        href={liveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-[#F8FAFC] border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" /> View
                      </a>
                      <button
                        type="button"
                        onClick={() => handleToggle(brand)}
                        title={brand.status === 'active' ? 'Deactivate brand' : 'Activate brand'}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-[#F8FAFC] border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormTarget({ open: true, brand })}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-amber-50 border border-amber-200 text-[#926B22] hover:bg-amber-100/70 inline-flex items-center gap-1 ml-auto"
                      >
                        <Edit2 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(brand)}
                        aria-label={`Delete ${brand.name}`}
                        className="w-8 h-8 rounded-lg inline-flex items-center justify-center bg-red-50 border border-red-200 text-red-600 hover:bg-red-100/70"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {formTarget.open && (
        <BrandForm
          brand={formTarget.brand}
          onSave={() => { setFormTarget({ open: false }); load(true) }}
          onClose={() => setFormTarget({ open: false })}
        />
      )}

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => { if (!o) setDeleteTarget(null) }}>
        <AlertDialogContent data-admin="true" className="bg-white border border-slate-200 shadow-2xl text-slate-900 rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              {deleteTarget && (deleteTarget.product_count > 0 || deleteTarget.bundle_count > 0)
                ? `This brand is linked to ${deleteTarget.product_count} product(s) and ${deleteTarget.bundle_count} combo pack(s). Deleting the brand will unlink them safely without deleting any products or combos.`
                : 'This brand will be permanently removed.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-white border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl"
            >
              {deleting ? 'Deleting…' : 'Delete Brand'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
