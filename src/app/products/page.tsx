"use client"

import { useState, useEffect, useMemo } from "react"
import { useSearchParams } from "react-router-dom"
import { Leaf } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { PageHeader } from "@/components/page-header"
import { ProductFilters } from "@/components/product-filters"
import { useSeo } from "@/hooks/use-seo"
import { productService } from "@/services/productService"
import { categoryService } from "@/services/categoryService"
import type { Category as ApiCategory } from "@/services/categoryService"
import { brandService, type Brand } from "@/services/brandService"
import { categories as staticCategories } from "@/data/products"
import type { Product } from "@/data/products"

export default function ProductsPage() {
  useSeo({ pageType: 'page', pageSlug: 'products', fallbackTitle: 'Collections — Deepthi Living & Wellness' })

  const [searchParams] = useSearchParams()
  const cachedProducts = productService.peekPublicProducts()
  const cachedBrands = brandService.peekActive()
  const cachedTree = categoryService.peekTree()
  const [allProducts, setAllProducts] = useState<Product[]>(cachedProducts ?? [])
  const [loading, setLoading]         = useState(!cachedProducts)
  const [category,  setCategory]  = useState(searchParams.get('category') || 'all')
  const [brand,     setBrand]     = useState(searchParams.get('brand') || 'all')
  const [subcategory, setSubcategory] = useState(searchParams.get('sub') || '')
  const [categoryTree, setCategoryTree] = useState<ApiCategory[]>(cachedTree ?? [])
  const [brands, setBrands] = useState<Brand[]>(cachedBrands ?? [])

  // Load category tree + active brands from API
  useEffect(() => {
    brandService.getActive()
      .then(list => setBrands(list))
      .catch(() => {})
    categoryService.getTree()
      .then(tree => {
        if (tree && tree.length > 0) setCategoryTree(tree)
        else setCategoryTree(staticCategories.map((c, i) => ({ id: i + 1, name: c.name, slug: c.id, image: null, status: 'active' as const, sort_order: i, parent_id: null })))
      })
      .catch(() => {
        setCategoryTree(staticCategories.map((c, i) => ({ id: i + 1, name: c.name, slug: c.id, image: null, status: 'active' as const, sort_order: i, parent_id: null })))
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
    Promise.race([productService.getPublicProducts(), t])
      .then(data => {
        setAllProducts(data as Product[])
      })
      .catch(() => import("@/data/products").then(m => setAllProducts(m.products)))
      .finally(() => setLoading(false))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Pre-filter products for selected main category and brand
  const categoryFiltered = useMemo(() => {
    let list = allProducts
    if (brand !== 'all') {
      list = list.filter(p => p.brandSlug === brand)
    }
    if (category === 'all') return list
    const mainCat = categoryTree.find(c => c.slug === category)
    const slugs = new Set<string>([category])
    mainCat?.subcategories?.forEach(s => slugs.add(s.slug))
    return list.filter(p => slugs.has(p.category))
  }, [allProducts, brand, category, categoryTree])

  // Subcategories of the currently selected main category
  const activeSubs = useMemo(() => {
    if (category === 'all') return []
    return categoryTree.find(c => c.slug === category)?.subcategories ?? []
  }, [category, categoryTree])

  return (
    <main className="min-h-screen" style={{ background: '#FDFBF7' }}>
      <Navbar />
      
      <PageHeader 
        backgroundImage="/images/heroes/shop-hero.png"
      />

      <div className="max-w-7xl mx-auto px-6 lg:px-8 pb-12 pt-4">

        {/* ── Main Category Tabs ── */}
        <section className="pb-4 pt-2 border-b" style={{ borderColor: 'rgba(200,169,107,0.15)' }}>
          <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-hide pb-1">
            <button 
              onClick={() => { setCategory('all'); setSubcategory('') }}
              className="shrink-0 flex items-center gap-1.5 px-6 py-3 font-semibold text-[10px] tracking-widest uppercase transition-all duration-300 cursor-pointer rounded-full border"
              style={category === 'all'
                ? { background: '#1F4D3A', color: '#FDFBF7', borderColor: '#1F4D3A' }
                : { background: 'transparent', color: '#1F4D3A', borderColor: 'rgba(200,169,107,0.25)' }}
            >
              <Leaf className="w-3.5 h-3.5" /> All
            </button>
            {categoryTree.map(cat => (
              <button 
                key={cat.slug}
                onClick={() => { setCategory(cat.slug); setSubcategory('') }}
                className="shrink-0 px-6 py-3 font-semibold text-[10px] tracking-widest uppercase transition-all duration-300 cursor-pointer rounded-full border"
                style={category === cat.slug
                  ? { background: '#1F4D3A', color: '#FDFBF7', borderColor: '#1F4D3A' }
                  : { background: 'transparent', color: '#1F4D3A', borderColor: 'rgba(200,169,107,0.25)' }}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </section>

        {/* ── Brand Filter Strip ── */}
        {brands.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-3 border-b" style={{ borderColor: 'rgba(200,169,107,0.12)' }}>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#888888] shrink-0 pr-1">Brand:</span>
            <button
              type="button"
              onClick={() => setBrand('all')}
              className="shrink-0 px-4 py-1.5 rounded-full text-[10px] font-semibold tracking-wider uppercase border transition-all cursor-pointer"
              style={brand === 'all'
                ? { background: '#C8A96B', color: '#1F4D3A', borderColor: '#C8A96B' }
                : { background: 'transparent', color: '#1F4D3A', borderColor: 'rgba(200,169,107,0.3)' }}
            >
              All Brands
            </button>
            {brands.map(b => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrand(b.slug)}
                className="shrink-0 px-4 py-1.5 rounded-full text-[10px] font-semibold tracking-wider uppercase border transition-all cursor-pointer"
                style={brand === b.slug
                  ? { background: '#C8A96B', color: '#1F4D3A', borderColor: '#C8A96B' }
                  : { background: 'transparent', color: '#1F4D3A', borderColor: 'rgba(200,169,107,0.3)' }}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        {/* ── Shared Filters + Grid ── */}
        <ProductFilters
          products={categoryFiltered}
          loading={loading}
          searchPlaceholder="Search products, collections, ingredients…"
          subcategories={activeSubs}
          allLabel={category === 'all' ? 'All' : `All ${categoryTree.find(c => c.slug === category)?.name}`}
          activeSubcategory={subcategory}
          onSubcategoryChange={setSubcategory}
        />

      </div>
      <Footer />
    </main>
  )
}
