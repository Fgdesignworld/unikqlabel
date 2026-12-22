"use client"

import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { motion, AnimatePresence } from "framer-motion"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { useSeo } from "@/hooks/use-seo"

import { ProductCard } from "@/components/product-card"
import { FeaturedCombosSection } from "@/components/featured-combos"
import { productService } from "@/services/productService"
import { brandService } from "@/services/brandService"
import type { Product } from "@/data/products"
import { Leaf, Droplets, Heart } from "lucide-react"

export default function OrvivPage() {
  useSeo({ pageType: 'page', pageSlug: 'orviv', fallbackTitle: 'ORVIV — Home Wellness' })

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      brandService.getPublicBySlug('orviv').catch(() => null),
      productService.getPublicProducts().catch(() => [] as Product[]),
    ]).then(([brandRes, allProducts]) => {
      if (cancelled) return
      const brandProds = (brandRes?.products || []).map(p => productService.mapApiProduct(p))
      if (brandProds.length > 0) {
        setProducts(brandProds.slice(0, 8))
      } else {
        // Strict fallback: only unassigned Home Wellness category products (never show other brands' products)
        const orvivCategories = new Set(['home-wellness', 'cleaning-essentials', 'kitchen-care', 'laundry-care', 'home-fragrance', 'wellness-kits'])
        const matching = allProducts.filter(
          p => (!p.brandSlug || p.brandSlug === 'orviv') && orvivCategories.has(p.category)
        )
        setProducts(matching.slice(0, 8))
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [])

  return (
    <main className="min-h-screen relative overflow-x-hidden" style={{ background: '#FDFBF7' }}>
      <Navbar />

      <section className="relative h-[400px] md:h-[500px] w-full flex items-center overflow-hidden" style={{ background: '#FDFBF7' }}>
        <img src="/images/orviv.jpeg" alt="ORVIV" className="absolute inset-0 w-full h-full object-cover object-center" />
      </section>

      {/* About Brand */}
      <section className="relative py-28 lg:py-40 bg-gradient-to-b from-[#FDFBF7] to-[#F5F2EC] text-[#1F4D3A] text-center px-6 overflow-hidden">
        {/* Subtle decorative accent */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-24 bg-gradient-to-b from-transparent to-[#C8A96B]/40" />
        
        <div className="max-w-3xl mx-auto relative z-10 flex flex-col items-center">
          <motion.span
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="text-[11px] font-bold tracking-[0.5em] uppercase text-[#C8A96B] mb-8 block"
          >
            About ORVIV
          </motion.span>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.1, ease: "easeOut" }}
            className="text-4xl md:text-5xl lg:text-6xl font-serif font-light leading-[1.2] mb-10 text-[#1F4D3A]"
          >
            Inspired by Nature. <br/> <span className="italic text-[#C8A96B]">Crafted for Life.</span>
          </motion.h2>
          <motion.div 
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.3 }}
            className="w-12 h-[1px] bg-[#C8A96B]/50 mb-10 origin-center"
          />
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.4, ease: "easeOut" }}
            className="text-lg md:text-xl font-light font-sans leading-relaxed text-[#6A6A60]"
          >
            Helping create cleaner, healthier, and more beautiful homes through thoughtfully designed products. ORVIV brings the purity of botanical ingredients into your daily home rituals.
          </motion.p>
        </div>
      </section>

      {/* Philosophy */}
      <section className="py-20 lg:py-28 bg-[#FDFBF7]">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid md:grid-cols-3 gap-12 text-center">
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
              <Leaf className="w-8 h-8 text-[#1F4D3A] mx-auto mb-6" />
              <h3 className="font-serif text-2xl text-[#1F4D3A] mb-4">Plant Powered</h3>
              <p className="text-[#6A6A60] font-light">Harnessing the natural cleaning and purifying power of active botanicals.</p>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}>
              <Heart className="w-8 h-8 text-[#1F4D3A] mx-auto mb-6" />
              <h3 className="font-serif text-2xl text-[#1F4D3A] mb-4">Family Safe</h3>
              <p className="text-[#6A6A60] font-light">Gentle formulations free from harsh synthetics, ensuring a safe haven for your loved ones.</p>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 }}>
              <Droplets className="w-8 h-8 text-[#1F4D3A] mx-auto mb-6" />
              <h3 className="font-serif text-2xl text-[#1F4D3A] mb-4">Pure Fragrance</h3>
              <p className="text-[#6A6A60] font-light">Naturally scented with essential oils to uplift your home and mind.</p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Core Products */}
      <section className="py-20 lg:py-28 bg-[#F9F6F0]">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-serif text-[#1F4D3A] mb-4">Core Collection</h2>
            <p className="text-[#6A6A60]">Discover the essentials for a healthier home.</p>
          </div>
          
          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-none overflow-hidden animate-pulse" style={{ aspectRatio: '3/4', background: 'rgba(31,77,58,0.06)' }} />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-12 rounded-2xl border border-[#C8A96B]/20 bg-white">
              <p className="text-sm text-[#6A6A60] mb-4">New ORVIV home wellness products are arriving soon.</p>
              <Link
                to="/products"
                className="inline-flex items-center px-6 py-2.5 rounded-full text-xs font-semibold uppercase tracking-widest bg-[#1F4D3A] text-[#FDFBF7] hover:opacity-90 transition-opacity"
              >
                Explore Shop
              </Link>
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

      <FeaturedCombosSection
        brandFilter="orviv"
        title="ORVIV Combo Packs"
        subtitle="Curated plant-powered home care bundles for extra monthly savings."
      />

      <Footer />
    </main>
  )
}
