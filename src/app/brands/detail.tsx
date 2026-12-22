'use client'

import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Navbar } from '@/components/navbar'
import { Footer } from '@/components/footer'
import { ProductCard } from '@/components/product-card'
import { BundleCard } from '@/components/bundle-card'
import { useSeo } from '@/hooks/use-seo'
import { brandService, resolveBrandMediaUrl, type Brand } from '@/services/brandService'
import { productService } from '@/services/productService'
import type { Bundle } from '@/services/bundleService'
import type { Product } from '@/data/products'
import { ArrowLeft, Leaf, Loader2, PackagePlus, ShoppingBag } from 'lucide-react'

const GRN = '#1F4D3A'
const GOLD = '#C8A96B'
const CREAM = '#FDFBF7'

export default function BrandDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const [brand, setBrand] = useState<Brand | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [bundles, setBundles] = useState<Bundle[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useSeo({
    pageType: 'page',
    pageSlug: slug ? `brands-${slug}` : 'products',
    fallbackTitle: brand ? `${brand.name}${brand.tagline ? ` — ${brand.tagline}` : ''}` : 'Brand Collection',
    fallbackDescription: brand?.description || undefined,
    fallbackImage: brand?.banner_image ? resolveBrandMediaUrl(brand.banner_image) : undefined,
  })

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    setLoading(true)
    setNotFound(false)

    brandService
      .getPublicBySlug(slug)
      .then((res) => {
        if (cancelled) return
        setBrand(res.brand)
        setProducts((res.products || []).map((p) => productService.mapApiProduct(p)))
        setBundles(res.bundles || [])
      })
      .catch(() => {
        if (!cancelled) setNotFound(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  if (loading) {
    return (
      <main className="min-h-screen" style={{ background: CREAM }}>
        <Navbar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="w-9 h-9 animate-spin" style={{ color: GRN }} />
        </div>
        <Footer />
      </main>
    )
  }

  if (notFound || !brand) {
    return (
      <main className="min-h-screen" style={{ background: CREAM }}>
        <Navbar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-5 px-4 text-center">
          <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: `${GRN}08`, border: `1px solid ${GOLD}30` }}>
            <Leaf className="w-7 h-7" style={{ color: GRN }} />
          </div>
          <h1 className="text-2xl font-serif font-light" style={{ color: GRN }}>Brand Not Found</h1>
          <p className="text-sm text-[#555555]">This brand collection may have moved or is currently unavailable.</p>
          <Link
            to="/products"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-xs font-semibold uppercase tracking-widest"
            style={{ background: GRN, color: CREAM }}
          >
            <ArrowLeft className="w-4 h-4" /> Browse Shop
          </Link>
        </div>
        <Footer />
      </main>
    )
  }

  return (
    <main className="min-h-screen relative overflow-x-hidden" style={{ background: CREAM }}>
      <Navbar />

      {/* Brand Hero */}
      {brand.banner_image ? (
        <section className="relative h-[360px] md:h-[460px] w-full flex items-center overflow-hidden" style={{ background: CREAM }}>
          <img
            src={resolveBrandMediaUrl(brand.banner_image)}
            alt={brand.name}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/20 to-transparent" />
          <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full text-white">
            {brand.tagline && (
              <p className="text-[11px] font-bold tracking-[0.4em] uppercase text-[#C8A96B] mb-3">{brand.tagline}</p>
            )}
            <h1 className="text-4xl md:text-6xl font-serif font-light">{brand.name}</h1>
          </div>
        </section>
      ) : null}

      {/* Brand Story */}
      <section className="py-20 lg:py-28 bg-gradient-to-b from-[#FDFBF7] to-[#F5F2EC] text-[#1F4D3A] text-center px-6">
        <div className="max-w-3xl mx-auto">
          <p className="text-[11px] font-bold tracking-[0.45em] uppercase text-[#C8A96B] mb-4">
            About {brand.name}
          </p>
          <h2 className="text-3xl md:text-5xl font-serif font-light leading-tight mb-6">
            {brand.headline || brand.name}
          </h2>
          {brand.description && (
            <p className="text-base md:text-lg font-light text-[#6A6A60] leading-relaxed">
              {brand.description}
            </p>
          )}
        </div>
      </section>

      {/* Brand Products */}
      <section className="py-16 lg:py-24 bg-[#FDFBF7]">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8903E] mb-2">
                <ShoppingBag className="w-3.5 h-3.5" /> {brand.name} Collection
              </span>
              <h2 className="font-serif text-3xl md:text-4xl text-[#1F4D3A] font-light">Products</h2>
            </div>
            <Link
              to={`/products?brand=${brand.slug}`}
              className="text-xs font-bold uppercase tracking-widest text-[#1F4D3A] hover:text-[#B8903E]"
            >
              Filter in Shop →
            </Link>
          </div>

          {products.length === 0 ? (
            <div className="text-center py-12 rounded-2xl border border-[#C8A96B]/20 bg-white">
              <p className="text-sm text-[#6A6A60]">New {brand.name} products are arriving soon.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-5 lg:gap-8">
              <AnimatePresence mode="popLayout">
                {products.map((product, i) => (
                  <ProductCard key={product.id} product={product} index={i} />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </section>

      {/* Brand Combo Packs */}
      {bundles.length > 0 && (
        <section className="py-16 lg:py-24 bg-[#F9F6F0] border-t border-[#C8A96B]/15">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8903E] mb-2">
                  <PackagePlus className="w-3.5 h-3.5" /> {brand.name} Value Sets
                </span>
                <h2 className="font-serif text-3xl md:text-4xl text-[#1F4D3A] font-light">Combo Packs</h2>
              </div>
              <Link
                to={`/combos?brand=${brand.slug}`}
                className="text-xs font-bold uppercase tracking-widest text-[#1F4D3A] hover:text-[#B8903E]"
              >
                View All Combos →
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
              {bundles.map((bundle, i) => (
                <BundleCard key={bundle.id} bundle={bundle} index={i} />
              ))}
            </div>
          </div>
        </section>
      )}

      <Footer />
    </main>
  )
}
