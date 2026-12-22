"use client"

import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { productService, type ApiProduct } from '@/services/productService'
import { categoryService, type Category } from '@/services/categoryService'
import { useToast } from '@/hooks/use-toast'
import DOMPurify from 'dompurify'
import { Image } from '@/components/ui/image'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue,
  SelectGroup,
  SelectLabel,
  SelectSeparator,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { 
  Plus, 
  Edit2, 
  Trash2, 
  Search, 
  Package, 
  Tag, 
  Layers, 
  TrendingUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Filter,
  Eye,
  Info,
  BadgeInfo,
  IndianRupee,
  Scale,
  Utensils,
  GripVertical,
  X,
  RotateCcw
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  TouchSensor,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

type ProductSizeInfo = {
  label: string
  price: number
  discount_price: number | null
  stock: number | null
}

function matchVariantStock(p: ApiProduct, label: string): number | null {
  if (!Array.isArray(p.variant_inventory) || p.variant_inventory.length === 0) return null
  const norm = label.trim().toLowerCase()
  const matches = p.variant_inventory.filter(
    (r) => (r.size || '').trim().toLowerCase() === norm
  )
  if (matches.length === 0) return null
  return matches.reduce((sum, r) => sum + Number(r.stock || 0), 0)
}

function getProductSizeAndPriceSummary(p: ApiProduct) {
  let sizes: ProductSizeInfo[] = []

  if (Array.isArray(p.variants_json) && p.variants_json.length > 0) {
    const baseHasDiscount = p.discount_price != null && Number(p.discount_price) > 0 && Number(p.discount_price) < Number(p.price || 0)
    sizes = p.variants_json
      .filter((v) => v?.label && String(v.label).trim() !== '')
      .map((v) => {
        const hasCustomPrice = v.price != null && Number(v.price) > 0
        return {
          label: String(v.label).trim(),
          price: hasCustomPrice ? Number(v.price) : Number(p.price || 0),
          discount_price: !hasCustomPrice && baseHasDiscount ? Number(p.discount_price) : null,
          stock: matchVariantStock(p, String(v.label)),
        }
      })
  } else if (Array.isArray(p.variants) && p.variants.length > 0) {
    sizes = p.variants
      .filter((v) => v?.weight && String(v.weight).trim() !== '')
      .map((v) => ({
        label: String(v.weight).trim(),
        price: Number(v.price) > 0 ? Number(v.price) : Number(p.price || 0),
        discount_price: null,
        stock: matchVariantStock(p, String(v.weight)),
      }))
  } else if (p.weight && p.weight.trim() !== '') {
    sizes = [{
      label: p.weight.trim(),
      price: Number(p.price || 0),
      discount_price: p.discount_price && Number(p.discount_price) > 0 ? Number(p.discount_price) : null,
      stock: p.total_stock ?? null,
    }]
  } else if (Array.isArray(p.variant_inventory) && p.variant_inventory.some((r) => r.size)) {
    const seen = new Set<string>()
    for (const r of p.variant_inventory) {
      if (!r.size) continue
      const lbl = r.size.trim()
      const key = lbl.toLowerCase()
      if (!lbl || seen.has(key)) continue
      seen.add(key)
      sizes.push({
        label: lbl,
        price: Number(p.price || 0),
        discount_price: p.discount_price && Number(p.discount_price) > 0 ? Number(p.discount_price) : null,
        stock: matchVariantStock(p, lbl),
      })
    }
  }

  const effectivePrices = sizes.length > 0
    ? sizes.map((s) => (s.discount_price && s.discount_price < s.price ? s.discount_price : s.price)).filter((n) => n > 0)
    : [p.discount_price && p.discount_price > 0 && p.discount_price < p.price ? Number(p.discount_price) : Number(p.price || 0)]

  const minPrice = effectivePrices.length > 0 ? Math.min(...effectivePrices) : Number(p.price || 0)
  const maxPrice = effectivePrices.length > 0 ? Math.max(...effectivePrices) : minPrice
  const hasRange = maxPrice > minPrice
  const showSingleMrp =
    !hasRange &&
    sizes.length <= 1 &&
    ((sizes[0]?.discount_price && sizes[0].discount_price < sizes[0].price) ||
      (!sizes.length && p.discount_price != null && p.discount_price > 0 && p.discount_price < p.price))
  const singleMrp = sizes[0]?.price ?? p.price

  return { sizes, minPrice, maxPrice, hasRange, showSingleMrp, singleMrp }
}

const PRODUCT_TABLE_GRID = 'md:grid-cols-[36px_minmax(220px,2.1fr)_minmax(115px,1fr)_minmax(165px,1.5fr)_minmax(115px,0.95fr)_minmax(125px,1.05fr)_110px]'

function SortableProductRow({ 
  product: p, 
  onView, 
  onEdit, 
  onDelete 
}: { 
  product: ApiProduct, 
  onView: (p: ApiProduct) => void, 
  onEdit: (id: number) => void, 
  onDelete: (id: number) => void 
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id })
  const summary = useMemo(() => getProductSizeAndPriceSummary(p), [p])
  const visibleSizes = summary.sizes.slice(0, 4)
  const extraSizesCount = Math.max(0, summary.sizes.length - visibleSizes.length)
  const stockCount = p.total_stock ?? null
  
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    ...(isDragging ? { position: 'relative', zIndex: 50, backgroundColor: '#1a1a1a', opacity: 0.9 } : {})
  } as React.CSSProperties

  return (
    <div ref={setNodeRef} style={style} className={cn(
      "group bg-white md:bg-transparent border border-slate-200 md:border-b md:border-x-0 md:border-t-0 p-3 md:p-0 rounded-2xl md:rounded-none mb-2.5 md:mb-0 hover:bg-slate-50/70 transition-all duration-200 relative",
      isDragging && "shadow-lg ring-1 ring-amber-500/50 bg-white"
    )}>
      <div className={cn("flex flex-col md:grid md:items-center gap-3 md:gap-0 h-full", PRODUCT_TABLE_GRID)}>
        {/* Drag Handle & Mobile Top Bar */}
        <div className="flex items-center justify-between md:justify-center md:py-3.5 md:pl-2">
          <button {...attributes} {...listeners} className="p-1.5 text-slate-400 hover:text-amber-600 cursor-grab active:cursor-grabbing rounded-lg bg-slate-50 md:bg-transparent touch-none">
            <GripVertical className="w-4 h-4" />
          </button>
          
          <div className="md:hidden flex items-center gap-2">
            {stockCount !== null && (
              <span className={cn(
                "text-[10px] font-semibold px-2 py-0.5 rounded-full border tabular-nums",
                stockCount === 0
                  ? "text-rose-700 border-rose-200 bg-rose-50"
                  : stockCount <= 10
                    ? "text-amber-700 border-amber-200 bg-amber-50"
                    : "text-slate-600 border-slate-200 bg-slate-50"
              )}>
                {stockCount === 0 ? 'Out of stock' : `${stockCount} in stock`}
              </span>
            )}
            <span className={cn(
               "text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border",
               p.status === 'active' ? "text-emerald-700 border-emerald-200 bg-emerald-50" : "text-slate-500 border-slate-200 bg-slate-100"
             )}>
              {p.status}
             </span>
          </div>
        </div>

        <div className="flex items-center gap-3 md:py-3.5 md:px-3 min-w-0 bg-slate-50/70 md:bg-transparent p-2.5 rounded-xl md:rounded-none border border-slate-200/80 md:border-none">
          <div className="w-11 h-11 rounded-xl bg-[#F4F6FB] border border-slate-200 overflow-hidden flex-shrink-0 relative group-hover:border-amber-500/40 transition-all">
            {p.image ? (
              <Image src={p.image} alt={p.name} fill className="object-cover group-hover:scale-105 transition-transform duration-300" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Package className="w-5 h-5 text-slate-400" />
              </div>
            )}
            {p.bestseller && (
              <div className="absolute top-1 left-1 z-10">
                <div className="w-2 h-2 bg-amber-500 rounded-full border border-white shadow-sm" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-slate-900 font-semibold text-[13px] tracking-tight truncate group-hover:text-[#B8903E] transition-colors leading-snug" title={p.name}>{p.name}</p>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
               <span className="text-slate-500 text-[10px] font-semibold uppercase tracking-wide bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">SKU: UNI-P{p.id}</span>
               {p.brand_name && (
                 <span className="text-[10px] font-semibold uppercase tracking-wide bg-amber-50 border border-amber-200 text-[#926B22] px-1.5 py-0.5 rounded">
                   {p.brand_name}
                 </span>
               )}
            </div>
          </div>
        </div>

        {/* Desktop Category */}
        <div className="hidden md:flex md:py-3.5 md:px-3 items-center min-w-0">
          <Badge variant="outline" className="border-slate-200 text-slate-600 font-semibold tracking-wider text-[10px] uppercase px-2 py-0.5 bg-slate-50 truncate max-w-full" title={p.category}>
            {p.category}
          </Badge>
        </div>

        {/* Desktop Sizes / Variants */}
        <div className="hidden md:flex md:py-3.5 md:px-3 items-center min-w-0">
          {visibleSizes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleSizes.map((s) => {
                const effPrice = s.discount_price && s.discount_price < s.price ? s.discount_price : s.price
                const isOos = s.stock === 0
                return (
                  <span
                    key={s.label}
                    title={`${s.label} — ₹${effPrice}${s.stock !== null ? ` · ${s.stock} in stock` : ''}`}
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap",
                      isOos
                        ? "bg-rose-50 border-rose-200 text-rose-700"
                        : "bg-slate-50 border-slate-200 text-slate-700"
                    )}
                  >
                    <span>{s.label}</span>
                    {s.stock !== null && (
                      <span className={cn("text-[10px] tabular-nums", isOos ? "text-rose-600 font-semibold" : "text-slate-400")}>
                        ({s.stock})
                      </span>
                    )}
                  </span>
                )
              })}
              {extraSizesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 border border-amber-200 text-[#926B22]">
                  +{extraSizesCount}
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs text-slate-400 font-medium">Standard</span>
          )}
        </div>

        {/* Mobile Price/Category/Sizes Card / Desktop Financials */}
        <div className="grid grid-cols-2 md:grid-cols-1 gap-2 md:gap-0 md:py-3.5 md:px-3 bg-slate-50/70 md:bg-transparent p-2.5 rounded-xl md:rounded-none border border-slate-200/80 md:border-none">
          <div className="flex flex-col">
            <span className="text-slate-500 text-[10px] md:hidden font-semibold uppercase tracking-wider mb-0.5">Price</span>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-slate-900 font-bold text-[13px] tracking-tight tabular-nums whitespace-nowrap">
                {summary.hasRange
                  ? `₹${summary.minPrice} – ₹${summary.maxPrice}`
                  : `₹${summary.minPrice}`}
              </span>
              {summary.showSingleMrp && (
                <span className="text-slate-400 text-[11px] line-through tabular-nums">₹{summary.singleMrp}</span>
              )}
            </div>
          </div>
          <div className="flex flex-col md:hidden">
            <span className="text-slate-500 text-[10px] font-semibold uppercase tracking-wider mb-0.5">Category</span>
            <span className="text-slate-600 font-semibold text-xs uppercase tracking-tight truncate">{p.category}</span>
          </div>
          {summary.sizes.length > 0 && (
            <div className="col-span-2 flex flex-wrap items-center gap-1.5 pt-1.5 mt-0.5 border-t border-slate-200/70 md:hidden">
              <span className="text-slate-500 text-[10px] font-semibold uppercase tracking-wider mr-1">Sizes:</span>
              {summary.sizes.map((s) => (
                <span
                  key={s.label}
                  className={cn(
                    "px-2 py-0.5 rounded-md text-[11px] font-medium border",
                    s.stock === 0
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : "bg-white border-slate-200 text-slate-700"
                  )}
                >
                  {s.label}{s.stock !== null ? ` (${s.stock})` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Desktop Status & Stock */}
        <div className="hidden md:flex flex-col justify-center gap-0.5 md:py-3.5 md:px-3">
          <div className="flex items-center gap-1.5">
            <div className={cn(
              "w-1.5 h-1.5 rounded-full shrink-0",
              p.status === 'active' ? "bg-emerald-500" : "bg-rose-400"
            )} />
            <span className={cn(
              "text-[11px] font-semibold uppercase tracking-wider",
              p.status === 'active' ? "text-emerald-700" : "text-slate-500"
            )}>
              {p.status}
            </span>
          </div>
          {stockCount !== null ? (
            <span className={cn(
              "text-[11px] font-medium tabular-nums pl-3",
              stockCount === 0
                ? "text-rose-600 font-semibold"
                : stockCount <= 10
                  ? "text-amber-600 font-semibold"
                  : "text-slate-500"
            )}>
              {stockCount === 0 ? 'Out of stock' : `${stockCount} in stock`}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400 pl-3">Untracked</span>
          )}
        </div>

        {/* Actions Menu */}
        <div className="flex items-center justify-end gap-1.5 md:opacity-70 group-hover:opacity-100 transition-opacity md:py-3.5 md:px-3 mt-1 md:mt-0 pt-2 border-t border-slate-200 md:border-t-0 md:pt-0">
          <button 
            onClick={() => onView(p)} 
            className="flex-1 md:flex-none flex justify-center items-center py-2 px-2.5 md:p-2 text-slate-500 bg-slate-50 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
            title="Quick View"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button 
            onClick={() => onEdit(p.id)} 
            className="flex-1 md:flex-none flex justify-center items-center py-2 px-2.5 md:p-2 text-slate-500 bg-slate-50 hover:text-amber-600 hover:bg-amber-50 rounded-xl transition-all"
            title="Edit Details"
          >
            <Edit2 className="w-4 h-4" />
          </button>
          <button 
            onClick={() => onDelete(p.id)} 
            className="flex-1 md:flex-none flex justify-center items-center py-2 px-2.5 md:p-2 text-slate-500 bg-slate-50 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
            title="Delete Product"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

type SortConfig = {
  key: keyof ApiProduct | null;
  direction: 'asc' | 'desc';
}

export default function AdminProductsPage() {
  const navigate = useNavigate()
  const [products, setProducts] = useState<ApiProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [categoryTree, setCategoryTree] = useState<Category[]>([])
  
  // Drawer State
  const [selectedProduct, setSelectedProduct] = useState<ApiProduct | null>(null)
  const isDrawerOpen = !!selectedProduct
  
  // Filters & Search
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  
  // Sorting & Pagination
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: null, direction: 'asc' })
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)
  const { toast } = useToast()

  // Deletion Modal State
  const [productToDelete, setProductToDelete] = useState<number | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  
  const resetFilters = () => {
    setSearch('')
    setCategoryFilter('all')
    setStatusFilter('all')
    setCurrentPage(1)
    toast({
      title: "Filters Reset",
      description: "Showing all products in the catalog.",
      duration: 2000
    })
  }

  useEffect(() => {
    loadProducts()
    categoryService.getTree()
      .then(tree => setCategoryTree(tree))
      .catch(() => {})
  }, [])

  const loadProducts = async () => {
    try {
      setLoading(true)
      const data = await productService.adminGetAll()
      setProducts(data)
    } catch (err) {
      setError('Failed to load products')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = (id: number) => {
    setProductToDelete(id)
  }

  const confirmDelete = async () => {
    if (!productToDelete) return
    
    try {
      setIsDeleting(true)
      await productService.delete(productToDelete)
      await loadProducts()
      toast({
        title: "Product Deleted",
        description: "The product has been successfully removed from the catalog.",
        variant: "default",
      })
      setProductToDelete(null)
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to delete the product. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsDeleting(false)
    }
  }

  // Statistics
  const stats = useMemo(() => {
    return {
      total: products.length,
      active: products.filter(p => p.status === 'active').length,
      bestsellers: products.filter(p => p.bestseller).length,
      avgPrice: products.length > 0 ? (products.reduce((acc, p) => acc + p.price, 0) / products.length).toFixed(0) : 0
    }
  }, [products])

  // Filtered & Sorted Data
  const filteredAndSorted = useMemo(() => {
    // Build a map: parentSlug → Set of subcategory slugs for efficient lookup
    const parentSubSlugs = new Map<string, Set<string>>()
    categoryTree.forEach(parent => {
      if (parent.subcategories && parent.subcategories.length > 0) {
        parentSubSlugs.set(parent.slug, new Set(parent.subcategories.map(s => s.slug)))
      }
    })

    let result = products.filter(p => {
      const sizeText = [
        p.weight || '',
        ...(Array.isArray(p.variants_json) ? p.variants_json.map(v => v.label || '') : []),
        ...(Array.isArray(p.variants) ? p.variants.map(v => v.weight || '') : []),
      ].join(' ').toLowerCase()
      const q = search.toLowerCase()
      const matchesSearch = p.name.toLowerCase().includes(q) || 
                          p.category.toLowerCase().includes(q) ||
                          (p.brand_name || '').toLowerCase().includes(q) ||
                          `uni-p${p.id}`.includes(q) ||
                          sizeText.includes(q)
      const matchesCategory = categoryFilter === 'all' ||
        p.category === categoryFilter ||
        (parentSubSlugs.has(categoryFilter) && parentSubSlugs.get(categoryFilter)!.has(p.category))
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter
      return matchesSearch && matchesCategory && matchesStatus
    })

    if (sortConfig.key) {
      result.sort((a, b) => {
        const aValue = a[sortConfig.key!]
        const bValue = b[sortConfig.key!]
        
        if (aValue == null && bValue == null) return 0
        if (aValue == null) return sortConfig.direction === 'asc' ? -1 : 1
        if (bValue == null) return sortConfig.direction === 'asc' ? 1 : -1
        
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1
        return 0
      })
    }
    return result
  }, [products, search, categoryFilter, statusFilter, sortConfig])

  // Pagination Logic
  const totalPages = Math.ceil(filteredAndSorted.length / itemsPerPage)
  const paginatedProducts = filteredAndSorted.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  )

  const handleSort = (key: keyof ApiProduct) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }))
  }

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 10,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    setProducts((items: ApiProduct[]) => {
      const oldIndex = items.findIndex(p => p.id === active.id)
      const newIndex = items.findIndex(p => p.id === over.id)
      const newItems = arrayMove(items, oldIndex, newIndex)

      const updates = newItems.map((item, index) => ({
        id: item.id,
        sort_order: index
      }))
      productService.reorderProducts(updates).catch(console.error)
      
      return newItems
    })
  }

  if (loading && products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="animate-spin w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full mb-4" />
        <p className="text-gray-500 font-medium italic">Syncing inventory database...</p>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 animate-in fade-in duration-500 pb-16">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="h-px w-6 bg-amber-500" />
            <p className="text-[#B8903E] text-[10px] font-semibold uppercase tracking-[0.2em]">Inventory Management</p>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">Product <span className="text-[#B8903E]">Catalog</span></h1>
          <p className="text-slate-500 text-[13px] mt-0.5">Manage your digital storefront and product inventory.</p>
        </div>
        
        <button 
          onClick={() => navigate('/admin/products/new')} 
          className="inline-flex items-center justify-center gap-2 px-5 h-10 bg-amber-500 text-black font-semibold text-[13px] rounded-xl hover:bg-amber-400 transition-all shadow-sm w-full md:w-auto cursor-pointer"
        >
          <Plus className="w-4 h-4 flex-shrink-0" />
          <span className="whitespace-nowrap">Create New Product</span>
        </button>
      </div>

      {/* Stats Dashboard */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: 'Total Items', value: stats.total, icon: Package, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Active Sale', value: stats.active, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Bestsellers', value: stats.bestsellers, icon: TrendingUp, color: 'text-[#B8903E]', bg: 'bg-amber-50' },
          { label: 'Avg. Price', value: `₹${stats.avgPrice}`, icon: Tag, color: 'text-purple-600', bg: 'bg-purple-50' },
        ].map((stat, i) => (
          <Card key={i} className="bg-white border-slate-200/90 hover:border-slate-300 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-colors">
            <CardContent className="p-4 flex items-center gap-3.5">
              <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0", stat.bg)}>
                <stat.icon className={cn("w-5 h-5", stat.color)} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-0.5 truncate">{stat.label}</p>
                <p className="text-xl font-bold text-slate-900 truncate tabular-nums leading-tight">{stat.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Main Table Interface */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row items-stretch xl:items-center gap-3 justify-between bg-[#F8FAFC]">
          <div className="relative w-full xl:w-96 group">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-amber-500 transition-colors" />
            <input 
              value={search} 
              onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} 
              placeholder="Search by name or category..." 
              className="w-full h-10 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-slate-800 text-[13px] font-medium focus:outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 transition-all placeholder:text-slate-400" 
            />
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
            <div className="flex items-center gap-1 bg-white p-1 h-10 border border-slate-200 rounded-xl flex-1 sm:w-auto overflow-x-auto scrollbar-hide">
              <div className="pl-2 pr-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                <Filter className="w-3 h-3" /> Filter:
              </div>
              
              <Select value={categoryFilter} onValueChange={v => { setCategoryFilter(v); setCurrentPage(1); }}>
                <SelectTrigger className="h-7 bg-transparent border-none text-[10px] font-bold text-slate-800 focus:ring-0 focus:ring-offset-0 px-2 gap-1 group/trigger hover:bg-slate-50 transition-colors rounded-lg">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200 text-slate-800 min-w-[160px]">
                  <SelectItem value="all" className="text-xs focus:bg-amber-500 focus:text-black">All Categories</SelectItem>
                  {categoryTree.length > 0 ? (
                    categoryTree.map(parent => (
                      parent.subcategories && parent.subcategories.length > 0 ? (
                        <SelectGroup key={parent.id}>
                          <SelectLabel className="text-[9px] font-black uppercase tracking-widest text-gray-500 px-2 pb-0.5">{parent.name}</SelectLabel>
                          <SelectItem value={parent.slug} className="text-xs focus:bg-amber-500 focus:text-black pl-3">
                            All {parent.name}
                          </SelectItem>
                          {parent.subcategories.map(sub => (
                            <SelectItem key={sub.id} value={sub.slug} className="text-xs focus:bg-amber-500 focus:text-black pl-5 text-slate-600">
                              ↳ {sub.name}
                            </SelectItem>
                          ))}
                          <SelectSeparator className="bg-gray-800/60 my-1" />
                        </SelectGroup>
                      ) : (
                        <SelectItem key={parent.id} value={parent.slug} className="text-xs focus:bg-amber-500 focus:text-black capitalize">{parent.name}</SelectItem>
                      )
                    ))
                  ) : null}
                </SelectContent>
              </Select>
              
              <div className="w-px h-4 bg-gray-800 mx-1" />
              
              <Select value={statusFilter} onValueChange={v => { setStatusFilter(v); setCurrentPage(1); }}>
                <SelectTrigger className="h-7 bg-transparent border-none text-[10px] font-bold text-slate-800 focus:ring-0 focus:ring-offset-0 px-2 gap-1 group/trigger hover:bg-slate-50 transition-colors rounded-lg">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200 text-slate-800 min-w-[120px]">
                  <SelectItem value="all" className="text-xs focus:bg-amber-500 focus:text-black">Any Status</SelectItem>
                  <SelectItem value="active" className="text-xs focus:bg-amber-500 focus:text-black">Active</SelectItem>
                  <SelectItem value="inactive" className="text-xs focus:bg-amber-500 focus:text-black">Inactive</SelectItem>
                </SelectContent>
              </Select>
              
              {/* Rows per page - Desktop Only in this bar */}
              <div className="hidden sm:flex items-center">
                <div className="w-px h-4 bg-gray-800 mx-1" />
                <Select value={String(itemsPerPage)} onValueChange={v => { setItemsPerPage(Number(v)); setCurrentPage(1); }}>
                  <SelectTrigger className="h-7 bg-transparent border-none text-[10px] font-bold text-slate-800 focus:ring-0 focus:ring-offset-0 px-2 gap-1 group/trigger hover:bg-slate-50 transition-colors rounded-lg">
                    <SelectValue placeholder="Rows" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-slate-200 text-slate-800 min-w-[100px]">
                    <SelectItem value="10" className="text-xs focus:bg-amber-500 focus:text-black">10 Rows</SelectItem>
                    <SelectItem value="50" className="text-xs focus:bg-amber-500 focus:text-black">50 Rows</SelectItem>
                    <SelectItem value="100" className="text-xs focus:bg-amber-500 focus:text-black">100 Rows</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="flex items-center gap-2 flex-1">
                <button 
                  onClick={resetFilters}
                  className="flex-1 h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-all flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
                  title="Reset Filters"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
                <button 
                  onClick={loadProducts}
                  className="flex-1 h-10 px-3.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-all flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
                  title="Refresh Data"
                >
                  <ArrowUpDown className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
              </div>

              {/* Rows per page - Mobile Only in this bar */}
              <div className="sm:hidden flex-1 max-w-[100px]">
                <Select value={String(itemsPerPage)} onValueChange={v => { setItemsPerPage(Number(v)); setCurrentPage(1); }}>
                  <SelectTrigger className="h-10 w-full bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-0 focus:ring-offset-0 px-3 gap-1 group/trigger hover:bg-slate-50 transition-all">
                    <SelectValue placeholder="Rows" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-slate-200 text-slate-800 min-w-[100px]">
                    <SelectItem value="10" className="text-xs focus:bg-amber-500 focus:text-black">10 Rows</SelectItem>
                    <SelectItem value="50" className="text-xs focus:bg-amber-500 focus:text-black">50 Rows</SelectItem>
                    <SelectItem value="100" className="text-xs focus:bg-amber-500 focus:text-black">100 Rows</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Header & Unified List Body */}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <div className="w-full">
          {/* Desktop Table Header (Hidden on Mobile) */}
          <div className={cn("hidden md:grid bg-[#F8FAFC] border-b border-slate-200", PRODUCT_TABLE_GRID)}>
            <div className="py-3"></div>
            {[
              { label: 'Product Details', key: 'name', sortable: true },
              { label: 'Category', key: 'category', sortable: true },
              { label: 'Sizes / Variants', key: null, sortable: false },
              { label: 'Financials', key: 'price', sortable: true },
              { label: 'Inventory', key: 'total_stock', sortable: true },
              { label: 'Actions', key: null, sortable: false, align: 'right' },
            ].map((col, i) => (
              <div key={i} className={cn(
                "py-3 px-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center",
                col.align === 'right' && "justify-end pr-4"
              )}>
                {col.sortable ? (
                  <button 
                    onClick={() => col.key && handleSort(col.key as keyof ApiProduct)}
                    className="flex items-center gap-1.5 hover:text-[#B8903E] transition-colors uppercase tracking-wider"
                  >
                    {col.label}
                    <ArrowUpDown className={cn("w-3 h-3 transition-opacity", sortConfig.key === col.key ? "opacity-100" : "opacity-0")} />
                  </button>
                ) : col.label}
              </div>
            ))}
          </div>
          
          {/* Sortable List Container */}
          <div className="p-4 md:p-0 flex flex-col md:block">
            <SortableContext items={paginatedProducts.map(p => p.id)} strategy={verticalListSortingStrategy}>
            {paginatedProducts.map(p => (
              <SortableProductRow 
                 key={p.id} 
                 product={p} 
                 onView={(p) => setSelectedProduct(p)} 
                 onEdit={(id) => navigate(`/admin/products/${id}`)}
                 onDelete={handleDelete}
              />
            ))}
            </SortableContext>
          </div>
        </div>
        </DndContext>

        {/* Empty State */}
        {filteredAndSorted.length === 0 && (
          <div className="flex flex-col items-center justify-center py-5 px-6 text-center">
            <div className="w-20 h-20 bg-[#F4F6FB] border border-slate-200 rounded-[2rem] flex items-center justify-center mb-6 shadow-inner">
              <Layers className="w-10 h-10 text-gray-800" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">No products found</h3>
            <p className="text-gray-500 text-sm max-w-sm">Try adjusting your search criteria, clearing filters, or create a new product to add to the inventory.</p>
          </div>
        )}

        {/* Pagination Footer */}
        {filteredAndSorted.length > 0 && (
          <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-slate-500 text-xs font-medium">
              Showing <span className="text-slate-800 font-semibold">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="text-slate-800 font-semibold">{Math.min(currentPage * itemsPerPage, filteredAndSorted.length)}</span> of <span className="text-slate-800 font-semibold">{filteredAndSorted.length}</span> items
            </p>
            
            <div className="flex items-center gap-1.5">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-2 text-gray-500 hover:text-slate-900 disabled:opacity-20 transition-all hover:bg-slate-50 rounded-lg"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                  // Logic to show a limited number of pages if totalPages is large
                  const isCurrent = page === currentPage;
                  const isNear = Math.abs(page - currentPage) <= 1;
                  const isEdge = page === 1 || page === totalPages;

                  if (!isNear && !isEdge && totalPages > 5) {
                    if (page === 2 || page === totalPages - 1) {
                      return <span key={page} className="text-gray-700 px-1">...</span>;
                    }
                    return null;
                  }

                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={cn(
                        "w-8 h-8 rounded-lg text-xs font-semibold transition-all flex items-center justify-center border",
                        isCurrent 
                          ? "bg-amber-500 border-amber-500 text-black shadow-sm" 
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900"
                      )}
                    >
                      {page}
                    </button>
                  );
                })}
              </div>

              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-2 text-gray-500 hover:text-slate-900 disabled:opacity-20 transition-all hover:bg-slate-50 rounded-lg"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Drawer for Quick View Details */}
      <Sheet open={isDrawerOpen} onOpenChange={(open) => !open && setSelectedProduct(null)} modal={true}>
        <SheetContent className="bg-white border-l border-slate-200 text-slate-900 w-full sm:max-w-xl p-0 overflow-hidden flex flex-col shadow-2xl">
          {/* Sticky Header */}
          <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
            <div>
              <p className="text-[#B8903E] text-[10px] font-semibold uppercase tracking-[0.18em] mb-0.5">Specifications</p>
              <SheetTitle className="text-slate-900 text-lg font-bold tracking-tight">Product <span className="text-slate-500">Overview</span></SheetTitle>
            </div>
            <button 
              onClick={() => setSelectedProduct(null)}
              className="p-2 rounded-xl hover:bg-slate-100 transition-colors text-slate-500 hover:text-slate-900"
              aria-label="Close drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
            {selectedProduct && (() => {
              const drawerSummary = getProductSizeAndPriceSummary(selectedProduct)
              return (
              <div className="p-6 space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
                {/* Hero Section: Image & Key Highlight */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5 aspect-[4/5] relative rounded-2xl overflow-hidden bg-slate-50 border border-slate-200 group shadow-sm">
                    {selectedProduct.image ? (
                      <Image src={selectedProduct.image} alt={selectedProduct.name} fill className="object-cover group-hover:scale-105 transition-transform duration-1000" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                        <Package className="w-12 h-12 text-slate-300 lg:w-16 lg:h-16" />
                        <span className="text-slate-400 text-[10px] font-bold uppercase tracking-widest">No Media Asset</span>
                      </div>
                    )}
                    
                    {/* Floating Badges on Image */}
                    <div className="absolute top-4 left-4 flex flex-col gap-2">
                      {selectedProduct.bestseller && (
                        <div className="px-3 py-1 bg-amber-500 text-black text-[9px] font-black uppercase tracking-widest rounded-full shadow-sm">Bestseller</div>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="border-slate-200 text-slate-600 bg-slate-50 text-[10px] tracking-wider uppercase px-2.5 py-0.5">
                        {selectedProduct.category}
                      </Badge>
                      {selectedProduct.brand_name && (
                        <Badge variant="outline" className="border-amber-200 text-[#926B22] bg-amber-50 text-[10px] tracking-wider uppercase px-2.5 py-0.5">
                          {selectedProduct.brand_name}
                        </Badge>
                      )}
                      <div className={cn(
                        "flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider",
                        selectedProduct.status === 'active' ? "text-emerald-700 border-emerald-200 bg-emerald-50" : "text-slate-500 border-slate-200 bg-slate-100"
                      )}>
                        <div className={cn("w-1.5 h-1.5 rounded-full", selectedProduct.status === 'active' ? "bg-emerald-500" : "bg-slate-400")} />
                        {selectedProduct.status}
                      </div>
                    </div>

                    <h2 className="text-2xl font-bold tracking-tight text-slate-900 leading-snug">{selectedProduct.name}</h2>
                    
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-500 border-t border-slate-200 pt-3">
                      <div className="flex items-center gap-1.5"><Tag className="w-3.5 h-3.5 text-amber-500" /> <span className="uppercase tracking-wider text-[10px] font-semibold">SKU:</span> UNI-P{selectedProduct.id}</div>
                      <div className="flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-amber-500" />
                        <span className="uppercase tracking-wider text-[10px] font-semibold">Sizes:</span>
                        <span className="text-slate-700 font-semibold">
                          {drawerSummary.sizes.length > 0 ? drawerSummary.sizes.map((s) => s.label).join(', ') : 'Standard'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1">
                      <div className="inline-flex items-baseline gap-2 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl">
                        <span className="text-xl font-bold text-slate-900 tabular-nums">
                          {drawerSummary.hasRange
                            ? `₹${drawerSummary.minPrice} – ₹${drawerSummary.maxPrice}`
                            : `₹${drawerSummary.minPrice}`}
                        </span>
                        {drawerSummary.showSingleMrp && (
                          <span className="text-slate-400 text-xs line-through tabular-nums">₹{drawerSummary.singleMrp}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sub-Details Grid */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Rating', value: `${selectedProduct.rating} ★`, icon: TrendingUp, color: 'text-amber-500' },
                    { label: 'Category', value: selectedProduct.category, icon: Tag, color: 'text-blue-600' },
                    {
                      label: 'Total Stock',
                      value: selectedProduct.total_stock != null ? `${selectedProduct.total_stock} units` : 'Untracked',
                      icon: Package,
                      color: 'text-emerald-600',
                    },
                  ].map((item, i) => (
                    <div key={i} className="bg-slate-50 border border-slate-200 p-3 rounded-xl flex flex-col items-start justify-between gap-1.5">
                      <item.icon className={cn("w-4 h-4", item.color)} />
                      <div className="min-w-0 w-full">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider leading-none mb-1">{item.label}</p>
                        <p className="text-xs font-bold text-slate-800 truncate">{item.value}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Sizes & Variants Support */}
                {drawerSummary.sizes.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                       <Layers className="w-3.5 h-3.5 text-amber-500" /> Available Sizes &amp; Variants
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {drawerSummary.sizes.map((v, i) => {
                        const eff = v.discount_price && v.discount_price < v.price ? v.discount_price : v.price
                        return (
                          <div key={i} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl hover:border-amber-500/40 transition-colors">
                            <div className="flex flex-col">
                              <span className="text-xs font-semibold text-slate-800">{v.label}</span>
                              {v.stock !== null && (
                                <span className={cn("text-[10px] font-medium", v.stock === 0 ? "text-rose-600" : "text-slate-500")}>
                                  {v.stock === 0 ? 'Out of stock' : `${v.stock} in stock`}
                                </span>
                              )}
                            </div>
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-xs font-bold text-[#B8903E] tabular-nums">₹{eff}</span>
                              {v.discount_price && v.discount_price < v.price && (
                                <span className="text-[10px] text-slate-400 line-through tabular-nums">₹{v.price}</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Description Card */}
                {selectedProduct.description && (
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                       <Info className="w-3.5 h-3.5 text-amber-500" /> Product Description
                    </h4>
                    <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200">
                      <div 
                        className="rich-text-content"
                        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(selectedProduct.description) }}
                      />
                    </div>
                  </div>
                )}
              </div>
              )
            })()}
          </div>
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation Modal */}
      <AlertDialog open={productToDelete !== null} onOpenChange={(open) => !open && setProductToDelete(null)}>
        <AlertDialogContent className="bg-white border-slate-200 shadow-xl text-slate-900 rounded-[2rem]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-black tracking-tight">Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-gray-500 font-medium">
              This will permanently delete the product from your catalog. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-6 flex gap-3">
            <AlertDialogCancel className="bg-transparent border-slate-200 text-gray-400 hover:text-slate-900 hover:bg-slate-50 rounded-2xl transition-all">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => {
                e.preventDefault()
                confirmDelete()
              }}
              disabled={isDeleting}
              className="bg-red-500 text-white hover:bg-red-600 rounded-2xl font-black uppercase tracking-widest text-[10px] px-6 transition-all shadow-lg shadow-red-500/20"
            >
              {isDeleting ? 'Deleting...' : 'Delete Product'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}