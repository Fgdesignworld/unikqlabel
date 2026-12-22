"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { motion, AnimatePresence } from "framer-motion"
import { Leaf, Search, X, ArrowUpDown, ChevronDown, Star, Ticket, Loader2, Crown } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { PageHeader } from "@/components/page-header"
import { BundleCard } from "@/components/bundle-card"
import { CardGridSkeleton } from "@/components/storefront-skeletons"
import { bundleService, type Bundle } from "@/services/bundleService"
import { brandService, type Brand } from "@/services/brandService"
import { useSeo } from "@/hooks/use-seo"

type BundleSort = "relevance" | "price_asc" | "price_desc" | "savings" | "name_asc"

const SORT_OPTIONS: { value: BundleSort; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "savings", label: "Highest Savings" },
  { value: "name_asc", label: "Name: A to Z" },
]

export default function CombosPage() {
  useSeo({
    pageType: "page",
    pageSlug: "combos",
    fallbackTitle: "Combo Packs & Value Bundles — Deepthi Living & Wellness",
  })

  const [searchParams] = useSearchParams()
  const cachedBundles = bundleService.peekPublicBundles()
  const cachedBrands = brandService.peekActive()
  const [bundles, setBundles] = useState<Bundle[]>(cachedBundles ?? [])
  const [brands, setBrands] = useState<Brand[]>(cachedBrands ?? [])
  const [loading, setLoading] = useState(!cachedBundles)
  const [category, setCategory] = useState("all")
  const [brand, setBrand] = useState(searchParams.get("brand") || "all")
  const [search, setSearch] = useState("")
  const [sortBy, setSortBy] = useState<BundleSort>("relevance")
  const [onlyInStock, setOnlyInStock] = useState(false)
  const [onlyCouponEligible, setOnlyCouponEligible] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    brandService.getActive().then(setBrands).catch(() => {})
    bundleService
      .getPublicBundles()
      .then((list) => setBundles(list))
      .catch(() => setBundles([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  const categories = useMemo(() => {
    const unique = Array.from(new Set(bundles.map((b) => b.category).filter(Boolean)))
    return unique
  }, [bundles])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = bundles.filter((b) => {
      if (brand !== "all" && b.brand_slug !== brand) return false
      if (category !== "all" && b.category !== category) return false
      if (onlyInStock && (b.available_stock <= 0 || b.has_missing_inventory)) return false
      if (onlyCouponEligible && !b.allow_coupons) return false
      if (q) {
        const matchName = b.name.toLowerCase().includes(q) || (b.description || "").toLowerCase().includes(q) || (b.brand_name || "").toLowerCase().includes(q)
        const matchComp = b.items?.some((it) => it.product_name?.toLowerCase().includes(q))
        if (!matchName && !matchComp) return false
      }
      return true
    })

    const sorted = [...list]
    switch (sortBy) {
      case "price_asc":
        sorted.sort((a, b) => a.effective_price - b.effective_price)
        break
      case "price_desc":
        sorted.sort((a, b) => b.effective_price - a.effective_price)
        break
      case "savings":
        sorted.sort((a, b) => b.savings_percent - a.savings_percent)
        break
      case "name_asc":
        sorted.sort((a, b) => a.name.localeCompare(b.name))
        break
      default:
        break
    }
    return sorted
  }, [bundles, brand, category, onlyInStock, onlyCouponEligible, search, sortBy])

  const hasFilters = Boolean(search.trim() || brand !== "all" || category !== "all" || onlyInStock || onlyCouponEligible || sortBy !== "relevance")

  const clearFilters = () => {
    setSearch("")
    setBrand("all")
    setCategory("all")
    setOnlyInStock(false)
    setOnlyCouponEligible(false)
    setSortBy("relevance")
  }

  return (
    <main className="min-h-screen" style={{ background: "#FDFBF7" }}>
      <Navbar />

      <PageHeader
        backgroundImage="/images/heroes/shop-hero.png"
        title="Combo Packs"
        subtitle="Curated home wellness packages designed to save more every month"
      />

      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pb-8 pt-2">
        {/* Category Tabs */}
        <section className="pb-2.5 pt-1 border-b mb-2.5" style={{ borderColor: "rgba(200,169,107,0.15)" }}>
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
            <button
              type="button"
              onClick={() => setCategory("all")}
              className="shrink-0 flex items-center gap-1.5 px-4 py-2 font-semibold text-[10px] tracking-widest uppercase transition-all duration-300 cursor-pointer rounded-full border"
              style={
                category === "all"
                  ? { background: "#1F4D3A", color: "#FDFBF7", borderColor: "#1F4D3A" }
                  : { background: "transparent", color: "#1F4D3A", borderColor: "rgba(200,169,107,0.25)" }
              }
            >
              <Leaf className="w-3.5 h-3.5" /> All Combos
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className="shrink-0 px-4 py-2 font-semibold text-[10px] tracking-widest uppercase transition-all duration-300 cursor-pointer rounded-full border"
                style={
                  category === cat
                    ? { background: "#1F4D3A", color: "#FDFBF7", borderColor: "#1F4D3A" }
                    : { background: "transparent", color: "#1F4D3A", borderColor: "rgba(200,169,107,0.25)" }
                }
              >
                {cat.replace(/-/g, " ")}
              </button>
            ))}
          </div>
        </section>

        {brands.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-2.5 mb-2.5 border-b" style={{ borderColor: "rgba(200,169,107,0.12)" }}>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#888888] shrink-0 pr-0.5">Brand:</span>
            <button
              type="button"
              onClick={() => setBrand("all")}
              className="shrink-0 px-3.5 py-1.5 rounded-full text-[10px] font-semibold tracking-wider uppercase border transition-all cursor-pointer"
              style={
                brand === "all"
                  ? { background: "#C8A96B", color: "#1F4D3A", borderColor: "#C8A96B" }
                  : { background: "transparent", color: "#1F4D3A", borderColor: "rgba(200,169,107,0.3)" }
              }
            >
              All Brands
            </button>
            {brands.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBrand(b.slug)}
                className="shrink-0 px-3.5 py-1.5 rounded-full text-[10px] font-semibold tracking-wider uppercase border transition-all cursor-pointer"
                style={
                  brand === b.slug
                    ? { background: "#C8A96B", color: "#1F4D3A", borderColor: "#C8A96B" }
                    : { background: "transparent", color: "#1F4D3A", borderColor: "rgba(200,169,107,0.3)" }
                }
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        {/* Search + Sort Bar */}
        <div className="flex items-center gap-2.5 mb-2.5">
          <div className="relative group flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors text-[#1F4D3A]/40 group-focus-within:text-[#C8A96B]" />
            <input
              type="text"
              placeholder="Search combo packs or products…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-9 rounded-xl text-sm transition-all outline-none bg-white/60 backdrop-blur-sm border border-[#C8A96B]/20 focus:border-[#1F4D3A] focus:bg-white text-[#1F4D3A] placeholder-[#888888]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors text-[#1F4D3A]/40 hover:text-[#1F4D3A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div ref={sortRef} className="relative">
            <button
              type="button"
              onClick={() => setSortOpen(!sortOpen)}
              className="h-10 flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition-all duration-300 hover:bg-[#1F4D3A]/5 hover:border-[#1F4D3A]/30 cursor-pointer whitespace-nowrap"
              style={{ background: "rgba(31,77,58,0.03)", border: "1px solid rgba(200,169,107,0.25)", color: "#1F4D3A" }}
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#C8A96B]" />
              <span className="hidden sm:inline">Sort:</span> {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-300 ${sortOpen ? "rotate-180" : ""}`} />
            </button>
            <AnimatePresence>
              {sortOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-full mt-2 w-52 rounded-xl overflow-hidden shadow-xl z-50"
                  style={{ background: "#FDFBF7", border: "1px solid rgba(200,169,107,0.25)" }}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.value)
                        setSortOpen(false)
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        color: sortBy === opt.value ? "#1F4D3A" : "#6F6A63",
                        background: sortBy === opt.value ? "rgba(31,77,58,0.06)" : "transparent",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Quick Filters + Results Count on one unified row */}
        <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setOnlyInStock(!onlyInStock)}
              className="h-9 flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition-all duration-300 cursor-pointer active:scale-95 border"
              style={{
                background: onlyInStock ? "rgba(31,77,58,0.08)" : "rgba(31,77,58,0.03)",
                borderColor: onlyInStock ? "#1F4D3A" : "rgba(200,169,107,0.25)",
                color: "#1F4D3A",
              }}
            >
              <Star className="w-3.5 h-3.5 text-[#C8A96B]" /> In Stock
            </button>

            <button
              type="button"
              onClick={() => setOnlyCouponEligible(!onlyCouponEligible)}
              className="h-9 flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition-all duration-300 cursor-pointer active:scale-95 border"
              style={{
                background: onlyCouponEligible ? "rgba(31,77,58,0.08)" : "rgba(31,77,58,0.03)",
                borderColor: onlyCouponEligible ? "#1F4D3A" : "rgba(200,169,107,0.25)",
                color: "#1F4D3A",
              }}
            >
              <Ticket className="w-3.5 h-3.5 text-[#C8A96B]" /> Coupon Eligible
            </button>

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-[11px] font-semibold transition-colors hover:opacity-80 ml-0.5 text-[#B8903E] cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {!loading && (
            <span className="font-body text-xs" style={{ color: "#555555" }}>
              {filtered.length} combo pack{filtered.length !== 1 ? "s" : ""} found
            </span>
          )}
        </div>

        {/* Grid (matching /shop responsive 2/3/4 column grid) */}
        {loading ? (
          <CardGridSkeleton count={4} />
        ) : bundles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 px-6 text-center">
            <div className="relative mb-5">
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center"
                style={{ background: "linear-gradient(135deg, rgba(31,77,58,0.06) 0%, rgba(200,169,107,0.08) 100%)", border: "1px solid rgba(200,169,107,0.2)" }}
              >
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center"
                  style={{ background: "linear-gradient(135deg, rgba(31,77,58,0.08) 0%, rgba(200,169,107,0.12) 100%)", border: "1px solid rgba(200,169,107,0.25)" }}
                >
                  <Leaf className="w-5 h-5" style={{ color: "#1F4D3A", opacity: 0.6 }} />
                </div>
              </div>
              <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full" style={{ background: "#C8A96B", opacity: 0.7 }} />
            </div>

            <p className="text-[11px] font-bold tracking-[0.28em] uppercase mb-2.5" style={{ color: "#C8A96B", fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
              Coming Soon
            </p>
            <h2 className="text-2xl md:text-3xl leading-tight mb-2" style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 600, color: "#1F4D3A" }}>
              Curated Value Packs<br />
              <span style={{ fontStyle: "italic", color: "#C8A96B" }}>Are on Their Way</span>
            </h2>
            <p className="text-xs leading-relaxed max-w-sm mb-6" style={{ color: "#555555", fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
              Explore our individual plant-based home essentials while new Combo Packs are published.
            </p>
            <Link
              to="/products"
              className="inline-flex items-center gap-2 px-8 py-3.5 text-[11px] font-bold tracking-[0.14em] uppercase transition-all hover:opacity-90 active:scale-[0.98]"
              style={{ background: "#1F4D3A", color: "#FDFBF7" }}
            >
              Browse All Products
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <Crown className="w-8 h-8 mx-auto mb-3" style={{ color: "rgba(200,169,107,0.35)" }} />
            <p style={{ fontFamily: "'Plus Jakarta Sans', sans-serif", color: "#555555", fontSize: "0.875rem" }} className="mb-4">
              No combo packs match your filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="px-6 py-2.5 text-[11px] font-semibold tracking-widest uppercase transition-all hover:opacity-80 cursor-pointer"
              style={{ background: "#1F4D3A", color: "#FDFBF7" }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-6">
            {filtered.map((bundle, i) => (
              <BundleCard key={bundle.id} bundle={bundle} index={i} />
            ))}
          </div>
        )}
      </div>

      <Footer />
    </main>
  )
}
