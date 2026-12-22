'use client'

import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { bundleService, resolveBundleMediaUrl, type BundleSavePayload } from '@/services/bundleService'
import { productService, type ApiProduct } from '@/services/productService'
import { inventoryService, type InventoryRow } from '@/services/inventoryService'
import { categoryService, type Category } from '@/services/categoryService'
import { brandService, type Brand } from '@/services/brandService'
import { useToast } from '@/hooks/use-toast'
import { useImageCompress } from '@/hooks/use-image-compress'
import { AdminSelect } from '@/components/admin/AdminSelect'
import RichTextEditor from '@/components/admin/RichTextEditor'
import {
  ArrowLeft, Plus, Minus, Trash2, Upload, AlertTriangle,
  Sparkles, Layers, Ticket, Info, Eye, Save, Loader2, Check, Search, X
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface DraftComponent {
  key: string
  product_id: number
  variant_label: string | null
  quantity_required: number
}

function QtyStepper({
  value,
  onChange,
  inputId,
  label,
  className = 'h-10',
  allowEmptyOnType = false,
}: {
  value: string
  onChange: (next: string) => void
  inputId?: string
  label: string
  className?: string
  allowEmptyOnType?: boolean
}) {
  const numericVal = Math.max(1, parseInt(value, 10) || 1)
  return (
    <div className={cn('flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden', className)}>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => onChange(String(Math.max(1, numericVal - 1)))}
        className="w-8 h-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        value={value}
        onChange={(e) => {
          const cleaned = sanitizeDigitsInput(e.target.value)
          if (cleaned === '') {
            onChange(allowEmptyOnType ? '' : '1')
          } else {
            onChange(String(Math.max(1, parseInt(cleaned, 10) || 1)))
          }
        }}
        onBlur={() => {
          if (!value || parseInt(value, 10) < 1) onChange('1')
        }}
        className="w-full min-w-[28px] px-1 py-1 text-[13px] font-semibold text-slate-900 bg-transparent text-center focus:outline-none"
      />
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => onChange(String(numericVal + 1))}
        className="w-8 h-full flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

function sanitizeDecimalInput(raw: string): string {
  let cleaned = raw.replace(/[^0-9.]/g, '')
  const firstDot = cleaned.indexOf('.')
  if (firstDot !== -1) {
    cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '')
  }
  return cleaned
}

function sanitizeDigitsInput(raw: string): string {
  return raw.replace(/[^0-9]/g, '')
}

function computeProductUnitPrice(p: ApiProduct, variantLabel: string | null): { unit: number; base: number } {
  const basePrice = Number(p.price) || 0
  const offerPrice = p.discount_price && p.discount_price > 0 && p.discount_price < basePrice
    ? Number(p.discount_price)
    : null

  let effectiveBase = basePrice
  if (variantLabel && Array.isArray(p.variants_json)) {
    const matched = p.variants_json.find(
      (v) => v.label.trim().toLowerCase() === variantLabel.trim().toLowerCase()
    )
    if (matched && Number(matched.price) > 0) {
      effectiveBase = Number(matched.price)
    }
  }

  let unit = effectiveBase
  if (offerPrice !== null) {
    const pct = (basePrice - offerPrice) / basePrice
    unit = effectiveBase === basePrice
      ? Math.round(offerPrice * 100) / 100
      : Math.round(effectiveBase * (1 - pct) * 100) / 100
  }
  return { unit, base: effectiveBase }
}

const INPUT_CLS =
  'w-full h-11 px-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl text-slate-800 text-[13px] font-medium focus:outline-none focus:bg-white focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 transition-all placeholder:text-slate-400'

const LABEL_CLS =
  'block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5'

export default function AdminBundleFormPage() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id && id !== 'new')
  const navigate = useNavigate()
  const { toast } = useToast()

  const imgCompress = useImageCompress({ maxSizeKB: 300, maxWidthPx: 2000 })
  const galleryCompress = useImageCompress({ maxSizeKB: 300, maxWidthPx: 2000 })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savedBanner, setSavedBanner] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)
  const [uploadingGallery, setUploadingGallery] = useState(false)

  const [products, setProducts] = useState<ApiProduct[]>([])
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [brands, setBrands] = useState<Brand[]>([])

  // Form fields
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('home-wellness')
  const [brandId, setBrandId] = useState('none')
  const [bundlePrice, setBundlePrice] = useState('')
  const [offerPrice, setOfferPrice] = useState('')
  const [allowCoupons, setAllowCoupons] = useState(false)
  const [bestseller, setBestseller] = useState(false)
  const [status, setStatus] = useState<'active' | 'inactive'>('active')
  const [sortOrder, setSortOrder] = useState('0')
  const [image, setImage] = useState('')
  const [galleryImages, setGalleryImages] = useState<string[]>([])
  const [metaTitle, setMetaTitle] = useState('')
  const [metaDescription, setMetaDescription] = useState('')
  const [components, setComponents] = useState<DraftComponent[]>([])

  // Product Picker state
  const [prodSearch, setProdSearch] = useState('')
  const [selectedProdId, setSelectedProdId] = useState<string>('')
  const [selectedVariant, setSelectedVariant] = useState<string>('')
  const [pickerQty, setPickerQty] = useState<string>('1')

  useEffect(() => {
    const init = async () => {
      setLoading(true)
      try {
        const [prodList, invList, catList, brandList] = await Promise.all([
          productService.adminGetAll(),
          inventoryService.getAllInventory(),
          categoryService.getAll().catch(() => []),
          brandService.getAll().catch(() => []),
        ])
        setProducts(prodList.filter((p) => p.status === 'active'))
        setInventoryRows(invList)
        setCategories(catList)
        setBrands(brandList)

        if (isEdit && id) {
          const b = await bundleService.getAdminById(Number(id))
          setName(b.name)
          setSlug(b.slug)
          setDescription(b.description || '')
          setCategory(b.category || 'home-wellness')
          setBrandId(b.brand_id ? String(b.brand_id) : 'none')
          setBundlePrice(String(b.bundle_price))
          setOfferPrice(b.offer_price != null ? String(b.offer_price) : '')
          setAllowCoupons(Boolean(b.allow_coupons))
          setBestseller(Boolean(b.bestseller))
          setStatus(b.status)
          setSortOrder(String(b.sort_order ?? 0))
          setImage(b.image || '')
          setGalleryImages(Array.isArray(b.gallery_images) ? b.gallery_images : [])
          setMetaTitle(b.meta_title || '')
          setMetaDescription(b.meta_description || '')
          setComponents(
            (b.items || []).map((it, idx) => ({
              key: `${it.product_id}-${it.variant_label || 'default'}-${idx}`,
              product_id: it.product_id,
              variant_label: it.variant_label,
              quantity_required: it.quantity_required,
            }))
          )
        }
      } catch {
        toast({ title: 'Failed to load Combo Pack data', variant: 'destructive' })
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [id, isEdit])

  const getInventoryMatch = (productId: number, variantLabel: string | null): InventoryRow | null => {
    const vNorm = (variantLabel || '').trim().toLowerCase()
    return (
      inventoryRows.find((r) => {
        if (r.product_id !== productId) return false
        const rs = (r.size || '').trim().toLowerCase()
        const rc = (r.color || '').trim().toLowerCase()
        return rs === vNorm && rc === ''
      }) || null
    )
  }

  const pickerProduct = useMemo(
    () => products.find((p) => String(p.id) === selectedProdId) || null,
    [products, selectedProdId]
  )

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase()
    if (!q) return products
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q)
    )
  }, [products, prodSearch])

  const pickerHasVariants = Boolean(pickerProduct?.variants_json && pickerProduct.variants_json.length > 0)
  const pickerEffectiveVariant = pickerHasVariants ? (selectedVariant || null) : null
  const pickerInventory = pickerProduct
    ? getInventoryMatch(pickerProduct.id, pickerEffectiveVariant)
    : null

  const pickerUntracked = Boolean(
    pickerProduct && (!pickerHasVariants || pickerEffectiveVariant !== null) && !pickerInventory
  )

  const handleSelectProduct = (pid: string) => {
    setSelectedProdId(pid)
    const prod = products.find((p) => String(p.id) === pid)
    if (prod?.variants_json && prod.variants_json.length > 0) {
      const trackedFirst = prod.variants_json.find((v) => getInventoryMatch(prod.id, v.label) !== null)
      setSelectedVariant(trackedFirst ? trackedFirst.label : prod.variants_json[0].label)
    } else {
      setSelectedVariant('')
    }
  }

  const handleAddComponent = () => {
    if (!pickerProduct) return
    if (pickerHasVariants && !pickerEffectiveVariant) {
      toast({ title: 'Select a variant', variant: 'destructive' })
      return
    }
    if (!pickerInventory) {
      toast({
        title: 'Untracked Inventory Blocked',
        description: 'Set stock in Inventory Management before adding this product/variant to a Combo Pack.',
        variant: 'destructive',
      })
      return
    }
    const qty = Math.max(1, parseInt(pickerQty, 10) || 1)
    const existsIdx = components.findIndex(
      (c) =>
        c.product_id === pickerProduct.id &&
        (c.variant_label || '').toLowerCase() === (pickerEffectiveVariant || '').toLowerCase()
    )
    if (existsIdx >= 0) {
      setComponents((prev) =>
        prev.map((c, idx) =>
          idx === existsIdx ? { ...c, quantity_required: c.quantity_required + qty } : c
        )
      )
    } else {
      setComponents((prev) => [
        ...prev,
        {
          key: `${pickerProduct.id}-${pickerEffectiveVariant || 'default'}-${Date.now()}`,
          product_id: pickerProduct.id,
          variant_label: pickerEffectiveVariant,
          quantity_required: qty,
        },
      ])
    }
    setPickerQty('1')
  }

  const hydratedComponents = useMemo(() => {
    return components.map((c) => {
      const prod = products.find((p) => p.id === c.product_id)
      const inv = getInventoryMatch(c.product_id, c.variant_label)
      const avail = inv ? Math.max(0, inv.available ?? inv.stock) : 0
      const unitPricing = prod ? computeProductUnitPrice(prod, c.variant_label) : { unit: 0, base: 0 }
      const possible = inv ? Math.floor(avail / Math.max(1, c.quantity_required)) : 0
      return {
        ...c,
        product: prod,
        hasInventory: Boolean(inv),
        availableStock: avail,
        physicalStock: inv ? inv.stock : 0,
        reservedStock: inv?.reserved ?? 0,
        unitPrice: unitPricing.unit,
        lineValue: unitPricing.unit * c.quantity_required,
        possibleBundles: possible,
      }
    })
  }, [components, products, inventoryRows])

  const combinedPrice = useMemo(
    () => Math.round(hydratedComponents.reduce((sum, c) => sum + c.lineValue, 0) * 100) / 100,
    [hydratedComponents]
  )

  const parsedBundlePrice = parseFloat(bundlePrice) || 0
  const parsedOfferPrice = offerPrice.trim() ? parseFloat(offerPrice) : null
  const effectivePrice =
    parsedOfferPrice && parsedOfferPrice > 0 && parsedOfferPrice < parsedBundlePrice
      ? parsedOfferPrice
      : parsedBundlePrice
  const savingsAmount = Math.max(0, Math.round((combinedPrice - effectivePrice) * 100) / 100)
  const savingsPercent =
    combinedPrice > 0 && effectivePrice > 0
      ? Math.max(0, Math.round((savingsAmount / combinedPrice) * 100))
      : 0

  const derivedAvailability = useMemo(() => {
    if (hydratedComponents.length === 0) return 0
    if (hydratedComponents.some((c) => !c.hasInventory)) return 0
    return Math.min(...hydratedComponents.map((c) => c.possibleBundles))
  }, [hydratedComponents])

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setUploadingCover(true)
    try {
      const compressed = await imgCompress.compress(file)
      imgCompress.markUploading()
      const res = await bundleService.uploadImage(compressed)
      imgCompress.markDone()
      setImage(res.url || res.path || '')
      toast({ title: 'Cover image uploaded' })
    } catch {
      imgCompress.markError()
      toast({ title: 'Image upload failed', variant: 'destructive' })
    } finally {
      setUploadingCover(false)
    }
  }

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    e.target.value = ''
    setUploadingGallery(true)
    try {
      const uploaded: string[] = []
      for (const file of files) {
        const compressed = await galleryCompress.compress(file)
        galleryCompress.markUploading()
        const res = await bundleService.uploadImage(compressed)
        galleryCompress.markDone()
        if (res.url || res.path) uploaded.push(res.url || res.path || '')
      }
      setGalleryImages((prev) => [...prev, ...uploaded])
      toast({ title: `Uploaded ${uploaded.length} gallery image(s)` })
    } catch {
      galleryCompress.markError()
      toast({ title: 'Gallery upload failed', variant: 'destructive' })
    } finally {
      setUploadingGallery(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast({ title: 'Combo Pack name is required', variant: 'destructive' })
      return
    }
    if (components.length === 0) {
      toast({ title: 'Add at least one component product', variant: 'destructive' })
      return
    }
    if (hydratedComponents.some((c) => !c.hasInventory)) {
      toast({
        title: 'Untracked Component Blocked',
        description: 'Remove components without configured inventory before saving.',
        variant: 'destructive',
      })
      return
    }
    if (parsedBundlePrice <= 0) {
      toast({ title: 'Enter a valid Bundle Selling Price', variant: 'destructive' })
      return
    }
    if (parsedOfferPrice !== null && (parsedOfferPrice <= 0 || parsedOfferPrice >= parsedBundlePrice)) {
      toast({
        title: 'Invalid Offer Price',
        description: 'Offer price must be greater than 0 and lower than Bundle Price.',
        variant: 'destructive',
      })
      return
    }

    const payload: BundleSavePayload = {
      name: name.trim(),
      slug: slug.trim() || undefined,
      description: description.trim(),
      category: category.trim() || 'home-wellness',
      brand_id: brandId && brandId !== 'none' ? Number(brandId) : null,
      bundle_price: parsedBundlePrice,
      offer_price: parsedOfferPrice,
      allow_coupons: allowCoupons,
      bestseller,
      status,
      sort_order: parseInt(sortOrder, 10) || 0,
      image: image.trim() || null,
      gallery_images: galleryImages,
      meta_title: metaTitle.trim() || undefined,
      meta_description: metaDescription.trim() || undefined,
      items: components.map((c, idx) => ({
        product_id: c.product_id,
        variant_label: c.variant_label,
        quantity_required: Math.max(1, c.quantity_required),
        display_order: idx,
      })),
    }

    setSaving(true)
    try {
      const savedBundle = isEdit && id
        ? await bundleService.update(Number(id), payload)
        : await bundleService.create(payload)

      if (payload.brand_id != null && Number(savedBundle?.brand_id) !== Number(payload.brand_id)) {
        toast({
          title: 'Brand did not save',
          description: 'The server saved the Combo Pack without updating its Brand (database column bundles.brand_id may be missing on the server). Run the brands migration on the server.',
          variant: 'destructive',
        })
        return
      }

      toast({ title: isEdit ? 'Combo Pack updated' : 'Combo Pack created' })
      setSavedBanner(true)
      setTimeout(() => navigate('/admin/bundles'), 600)
    } catch (err: any) {
      toast({
        title: 'Save failed',
        description: err?.response?.data?.error || 'Could not save Combo Pack.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const brandOptions = useMemo(() => [
    { value: 'none', label: 'No Brand (Unassigned)' },
    ...brands.map((b) => ({
      value: String(b.id),
      label: b.tagline ? `${b.name} (${b.tagline})` : b.name,
    })),
  ], [brands])

  const categoryOptions = useMemo(() => {
    const slugs = Array.from(
      new Set([
        'home-wellness',
        'kitchen-care',
        'essential-care',
        'orviv',
        ...categories.map((c) => c.slug).filter(Boolean),
      ])
    )
    return slugs.map((c) => ({ value: c, label: c }))
  }, [categories])

  const productOptions = useMemo(
    () =>
      filteredProducts.map((p) => ({
        value: String(p.id),
        label: p.name,
      })),
    [filteredProducts]
  )

  const variantOptions = useMemo(() => {
    if (!pickerProduct || !pickerHasVariants) return []
    return (pickerProduct.variants_json || []).map((v) => {
      const inv = getInventoryMatch(pickerProduct.id, v.label)
      return {
        value: v.label,
        label: `${v.label} — ${inv ? `${inv.available ?? inv.stock} avail` : 'Untracked'}`,
      }
    })
  }, [pickerProduct, pickerHasVariants, inventoryRows])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Loader2 className="w-9 h-9 text-amber-500 animate-spin mb-3" />
        <p className="text-sm text-slate-500 font-medium">Loading Combo Pack editor…</p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-6xl mx-auto pb-24 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/admin/bundles"
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 transition-colors mb-1.5 text-xs font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Combo Packs
          </Link>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
            {isEdit ? 'Edit' : 'Create'} <span className="text-[#B8903E]">Combo Pack</span>
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Availability syncs automatically from real-time tracked product stock.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {savedBanner && (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs font-semibold">
              <Check className="w-4 h-4" /> Saved
            </div>
          )}
          <button
            type="submit"
            disabled={saving}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-amber-500 text-black text-[13px] font-semibold rounded-xl hover:bg-amber-400 disabled:opacity-50 transition-all shadow-sm cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving…' : isEdit ? 'Update Combo Pack' : 'Publish Combo Pack'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. General Information */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
            <h2 className="text-[15px] font-semibold text-slate-900 flex items-center gap-2.5">
              <span className="w-1 h-5 bg-amber-500 rounded-full" />
              General Information
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Combo Pack Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Complete Home Care Combo"
                  className={INPUT_CLS}
                />
              </div>

              <div>
                <label className={LABEL_CLS}>URL Slug (Optional)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="auto-generated-from-name"
                  className={cn(INPUT_CLS, 'font-mono')}
                />
              </div>

              <div>
                <label className={LABEL_CLS}>Brand</label>
                <AdminSelect
                  value={brandId}
                  onChange={setBrandId}
                  options={brandOptions}
                  placeholder="Select brand..."
                  className="!h-11 !px-3.5 !rounded-xl !bg-[#F8FAFC] !text-[13px] !font-medium !shadow-none"
                />
              </div>

              <div>
                <label className={LABEL_CLS}>Category</label>
                <AdminSelect
                  value={category}
                  onChange={setCategory}
                  options={categoryOptions}
                  placeholder="Select category..."
                  className="!h-11 !px-3.5 !rounded-xl !bg-[#F8FAFC] !text-[13px] !font-medium !shadow-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Description</label>
                <RichTextEditor
                  value={description}
                  onChange={(html) => setDescription(html)}
                  placeholder="Write a clear description — supports formatting, bullet points, links and more…"
                />
              </div>
            </div>
          </section>

          {/* 2. Included Products & Variants */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-slate-900 flex items-center gap-2.5">
                <span className="w-1 h-5 bg-amber-500 rounded-full" />
                Included Products &amp; Variants *
              </h2>
              <span className="text-xs text-slate-500">
                Only products with tracked stock can be bundled
              </span>
            </div>

            {/* Product Picker */}
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-3.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Filter active products by name…"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-[13px] text-slate-800 bg-white focus:outline-none focus:border-amber-500/60"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-5">
                  <label className={LABEL_CLS}>Product</label>
                  <AdminSelect
                    value={selectedProdId}
                    onChange={handleSelectProduct}
                    options={productOptions}
                    placeholder="-- Select Product --"
                    variant="small"
                    className="!h-10 !rounded-xl !text-xs !font-semibold"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className={LABEL_CLS}>Variant</label>
                  {pickerHasVariants ? (
                    <AdminSelect
                      value={selectedVariant}
                      onChange={setSelectedVariant}
                      options={variantOptions}
                      placeholder="Select variant…"
                      variant="small"
                      className="!h-10 !rounded-xl !text-xs !font-semibold"
                    />
                  ) : (
                    <div className="h-10 px-3 flex items-center rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-500 truncate">
                      {pickerProduct
                        ? pickerInventory
                          ? `Default (${pickerInventory.available ?? pickerInventory.stock} avail)`
                          : 'Untracked'
                        : 'Select product first'}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="picker-qty-input" className={LABEL_CLS}>
                    Qty / Pack
                  </label>
                  <QtyStepper
                    inputId="picker-qty-input"
                    label="picker quantity"
                    value={pickerQty}
                    onChange={setPickerQty}
                    allowEmptyOnType
                  />
                </div>

                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddComponent}
                    disabled={!pickerProduct || pickerUntracked}
                    className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-semibold tracking-wide transition-all cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed bg-amber-500 text-black hover:bg-amber-400 shadow-sm"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {pickerUntracked && pickerProduct && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-semibold">
                      Inventory not configured for {pickerProduct.name}
                      {pickerEffectiveVariant ? ` (${pickerEffectiveVariant})` : ''}.
                    </strong>{' '}
                    Untracked products cannot be bundled.{' '}
                    <Link to="/admin/inventory" className="underline font-semibold">
                      Configure stock in Inventory
                    </Link>
                    .
                  </div>
                </div>
              )}
            </div>

            {/* Selected Components */}
            {hydratedComponents.length === 0 ? (
              <div className="text-center py-8 text-xs font-medium text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No components added yet. Use the selector above to add tracked product variants.
              </div>
            ) : (
              <div className="space-y-2.5">
                {hydratedComponents.map((c, idx) => (
                  <div
                    key={c.key}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC]"
                  >
                    <img
                      src={resolveBundleMediaUrl(c.product?.image)}
                      alt={c.product?.name || 'Product'}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-slate-900 truncate">
                        {c.product?.name || `Product #${c.product_id}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/70 text-[#926B22] font-medium text-[11px]">
                          {c.variant_label || 'Default'}
                        </span>
                        <span>&middot; Unit: <strong className="font-semibold text-slate-700">₹{c.unitPrice}</strong></span>
                        <span className={cn('font-medium', c.hasInventory && c.availableStock > 0 ? 'text-emerald-600' : 'text-red-600')}>
                          &middot; {c.hasInventory ? `${c.availableStock} avail (${c.possibleBundles} max)` : 'UNTRACKED'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-medium text-slate-500">Qty:</span>
                      <QtyStepper
                        label={`quantity for ${c.product?.name || 'component'}`}
                        value={String(c.quantity_required)}
                        className="h-9 w-24"
                        onChange={(next) => {
                          const q = Math.max(1, parseInt(next, 10) || 1)
                          setComponents((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, quantity_required: q } : row))
                          )
                        }}
                      />
                      <span className="text-[13px] font-semibold text-slate-800 w-20 text-right tabular-nums">
                        ₹{c.lineValue.toLocaleString('en-IN')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setComponents((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove component"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Pricing & Coupon Policy */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
            <h2 className="text-[15px] font-semibold text-slate-900 flex items-center gap-2.5">
              <span className="w-1 h-5 bg-amber-500 rounded-full" />
              Pricing &amp; Coupon Policy
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={LABEL_CLS}>Combined Value</label>
                <div className="h-11 px-3.5 flex items-center rounded-xl border border-slate-200 bg-[#F8FAFC] text-[13px] font-semibold text-slate-700 tabular-nums">
                  ₹{combinedPrice.toLocaleString('en-IN')}
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>Bundle Price (₹) *</label>
                <input
                  type="text"
                  inputMode="decimal"
                  pattern="^[0-9]*\.?[0-9]*$"
                  required
                  value={bundlePrice}
                  onChange={(e) => setBundlePrice(sanitizeDecimalInput(e.target.value))}
                  placeholder="e.g. 1199"
                  className={cn(INPUT_CLS, 'tabular-nums')}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Offer Price (₹ Optional)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  pattern="^[0-9]*\.?[0-9]*$"
                  value={offerPrice}
                  onChange={(e) => setOfferPrice(sanitizeDecimalInput(e.target.value))}
                  placeholder="Lower than Bundle Price"
                  className={cn(INPUT_CLS, 'tabular-nums')}
                />
              </div>
            </div>

            {effectivePrice > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[13px]">
                <div className="text-emerald-900">
                  <strong className="font-semibold">Effective Selling Price: ₹{effectivePrice.toLocaleString('en-IN')}</strong>
                  {combinedPrice > effectivePrice && (
                    <span className="ml-2 text-xs text-emerald-700">
                      Customer saves <strong className="font-semibold">₹{savingsAmount.toLocaleString('en-IN')} ({savingsPercent}% OFF)</strong> vs buying individually
                    </span>
                  )}
                </div>
              </div>
            )}

            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 bg-[#F8FAFC] cursor-pointer hover:bg-slate-100/70 transition-colors">
              <input
                type="checkbox"
                checked={allowCoupons}
                onChange={(e) => setAllowCoupons(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 accent-amber-500"
              />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-amber-500" />
                  Allow Extra Coupon Discounts (Default: OFF)
                </div>
                <p className="text-slate-500 mt-0.5">
                  When disabled, promo codes at checkout only discount eligible individual products or coupon-enabled Combo Packs.
                </p>
              </div>
            </label>
          </section>

          {/* 4. SEO */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
            <h2 className="text-[15px] font-semibold text-slate-900 flex items-center gap-2.5">
              <span className="w-1 h-5 bg-amber-500 rounded-full" />
              SEO Metadata (Optional)
            </h2>
            <div className="space-y-4">
              <div>
                <label className={LABEL_CLS}>Meta Title</label>
                <input
                  type="text"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Meta Description</label>
                <textarea
                  rows={2}
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8FAFC] border border-slate-200 rounded-xl text-slate-800 text-[13px] focus:outline-none focus:bg-white focus:border-amber-500/60"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Sidebar Column */}
        <div className="lg:col-span-4 space-y-5">
          {/* Derived Availability */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-amber-500" />
              Derived Availability
            </h2>
            <div
              className={cn(
                'p-4 rounded-xl border',
                derivedAvailability > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              )}
            >
              <div className="text-3xl font-bold tabular-nums leading-none">{derivedAvailability}</div>
              <div className="text-xs font-semibold mt-1.5">
                {derivedAvailability === 1 ? 'Combo Pack Available' : 'Combo Packs Available'}
              </div>
              <p className="text-[11px] opacity-80 mt-1.5 leading-relaxed">
                Automatically calculated from tracked component inventory.
              </p>
            </div>
          </section>

          {/* Visibility & Status */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Visibility &amp; Status
            </h2>
            <div>
              <label className={LABEL_CLS}>Status</label>
              <AdminSelect
                value={status}
                onChange={(v) => setStatus(v as 'active' | 'inactive')}
                options={[
                  { value: 'active', label: 'Active (Visible on Storefront)' },
                  { value: 'inactive', label: 'Inactive (Hidden)' },
                ]}
                className="!h-11 !px-3.5 !rounded-xl !bg-[#F8FAFC] !text-[13px] !font-medium !shadow-none"
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Sort Order</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={sortOrder}
                onChange={(e) => setSortOrder(sanitizeDigitsInput(e.target.value))}
                placeholder="0"
                className={INPUT_CLS}
              />
            </div>
            <label className="flex items-center gap-2.5 pt-1 min-h-[36px] text-[13px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={bestseller}
                onChange={(e) => setBestseller(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-amber-500 shrink-0"
              />
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Mark as Featured / Bestseller</span>
            </label>
          </section>

          {/* Images & Gallery */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Images &amp; Gallery
            </h2>
            <div>
              <label className={LABEL_CLS}>Cover Image</label>
              {image && (
                <div className="relative mb-2.5">
                  <img
                    src={resolveBundleMediaUrl(image)}
                    alt="Cover"
                    className="w-full h-40 object-cover rounded-xl border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setImage('')}
                    aria-label="Remove cover image"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-red-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="/api/uploads/... or upload"
                  className="flex-1 h-10 px-3 bg-[#F8FAFC] border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:border-amber-500/60"
                />
                <label className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingCover ? '…' : 'Upload'}
                  <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                </label>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className={cn(LABEL_CLS, 'mb-0')}>Gallery Images</label>
                <label className="text-xs font-semibold text-[#B8903E] cursor-pointer hover:underline">
                  {uploadingGallery ? 'Uploading…' : '+ Add Images'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleGalleryUpload}
                  />
                </label>
              </div>
              {galleryImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {galleryImages.map((gUrl, idx) => (
                    <div key={`${gUrl}-${idx}`} className="relative group">
                      <img
                        src={resolveBundleMediaUrl(gUrl)}
                        alt={`Gallery ${idx + 1}`}
                        className="w-full h-16 object-cover rounded-xl border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setGalleryImages((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove gallery image ${idx + 1}`}
                        className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-1 text-[10px] opacity-0 group-hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Compact Storefront Preview */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-amber-500" />
              Storefront Preview
            </h2>
            <div className="rounded-xl border border-[#C8A96B]/30 overflow-hidden bg-[#F9F6F0]">
              <img
                src={resolveBundleMediaUrl(image || hydratedComponents[0]?.product?.image)}
                alt="Preview"
                className="w-full h-36 object-cover"
              />
              <div className="p-3.5 space-y-1.5">
                <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#B8903E]">
                  <Layers className="w-3 h-3" />
                  Combo Pack &middot; {hydratedComponents.length} items
                </div>
                <div className="font-semibold text-[#1F4D3A] text-sm">
                  {name.trim() || 'Combo Pack Title'}
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-semibold text-[#1F4D3A]">
                    ₹{effectivePrice > 0 ? effectivePrice.toLocaleString('en-IN') : '0'}
                  </span>
                  {combinedPrice > effectivePrice && effectivePrice > 0 && (
                    <>
                      <span className="text-xs text-slate-400 line-through">
                        ₹{combinedPrice.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        Save {savingsPercent}%
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </form>
  )
}
