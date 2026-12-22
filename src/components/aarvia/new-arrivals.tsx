import { useEffect, useState, useRef, useMemo } from "react"
import { Link } from "react-router-dom"
import { motion, AnimatePresence } from "framer-motion"
import { ChevronLeft, ChevronRight, ArrowRight, PackagePlus } from "lucide-react"
import { productService } from "@/services/productService"
import { bundleService, type Bundle } from "@/services/bundleService"
import { ProductCard } from "@/components/product-card"
import { BundleCard } from "@/components/bundle-card"
import type { Product } from "@/data/products"

type ArrivalItem =
  | { kind: "product"; key: string; product: Product }
  | { kind: "bundle"; key: string; bundle: Bundle }

export function NewArrivals() {
  const cachedProds = productService.peekPublicProducts()
  const cachedBundles = bundleService.peekPublicBundles()
  const [products, setProducts] = useState<Product[]>(() =>
    cachedProds ? [...cachedProds].reverse().slice(0, 8) : []
  )
  const [bundles, setBundles] = useState<Bundle[]>(() =>
    cachedBundles ? [...cachedBundles].sort((a, b) => b.id - a.id).slice(0, 6) : []
  )
  const [loading, setLoading] = useState(!(cachedProds || cachedBundles))
  const [startIdx, setStartIdx] = useState(0)
  const [activeType, setActiveType] = useState<"all" | "products" | "combos">("all")
  const sliderRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    Promise.allSettled([
      productService.getPublicProducts(),
      bundleService.getPublicBundles(),
    ])
      .then(([prodRes, bundleRes]) => {
        if (prodRes.status === "fulfilled" && Array.isArray(prodRes.value)) {
          // For "New Arrivals", reverse to show the most recently added products
          setProducts([...prodRes.value].reverse().slice(0, 8))
        }
        if (bundleRes.status === "fulfilled" && Array.isArray(bundleRes.value)) {
          // Show newest active bundles (higher ID first)
          const latestBundles = [...bundleRes.value].sort((a, b) => b.id - a.id).slice(0, 6)
          setBundles(latestBundles)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  const combinedFeed = useMemo<ArrivalItem[]>(() => {
    const bundleItems: ArrivalItem[] = bundles.map((b) => ({
      kind: "bundle",
      key: `bundle-${b.id}`,
      bundle: b,
    }))
    const prodItems: ArrivalItem[] = products.map((p) => ({
      kind: "product",
      key: `prod-${p.id}`,
      product: p,
    }))

    if (activeType === "combos") return bundleItems
    if (activeType === "products") return prodItems
    // "all": show newest combo packs + latest individual products seamlessly
    return [...bundleItems, ...prodItems].slice(0, 12)
  }, [bundles, products, activeType])

  const VISIBLE = 4
  const canPrev = startIdx > 0
  const canNext = startIdx + VISIBLE < combinedFeed.length

  const prev = () => { if (canPrev) setStartIdx((i) => i - 1) }
  const next = () => { if (canNext) setStartIdx((i) => i + 1) }

  const handleTabChange = (tab: "all" | "products" | "combos") => {
    setActiveType(tab)
    setStartIdx(0)
  }

  const displayedItems = combinedFeed.slice(startIdx, startIdx + VISIBLE)

  return (
    <section className="pt-4 pb-8 lg:pt-6 lg:pb-10" style={{ background: "#FFFFFF" }}>
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex flex-wrap items-center gap-4">
            <motion.h2
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="text-3xl md:text-4xl"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 700, color: "#1F4D3A" }}
            >
              New Arrivals
            </motion.h2>

            {bundles.length > 0 && (
              <div className="inline-flex items-center gap-1.5 p-1 rounded-full bg-[#F9F6F0] border border-[#C8A96B]/25">
                {([
                  { id: "all", label: "All" },
                  { id: "combos", label: "Combo Packs" },
                  { id: "products", label: "Products" },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className="px-3.5 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer"
                    style={
                      activeType === tab.id
                        ? { background: "#1F4D3A", color: "#FDFBF7" }
                        : { background: "transparent", color: "#1F4D3A" }
                    }
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={prev}
              disabled={!canPrev}
              aria-label="Previous new arrivals"
              className="w-10 h-10 rounded-full flex items-center justify-center transition-all disabled:opacity-30 hover:bg-[#1F4D3A]/5 active:scale-95 cursor-pointer"
              style={{ border: "1px solid rgba(200,169,107,0.4)", color: "#1F4D3A" }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={next}
              disabled={!canNext}
              aria-label="Next new arrivals"
              className="w-10 h-10 rounded-full flex items-center justify-center transition-all disabled:opacity-30 hover:bg-[#1F4D3A]/5 active:scale-95 cursor-pointer"
              style={{ border: "1px solid rgba(200,169,107,0.4)", color: "#1F4D3A" }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-none overflow-hidden animate-pulse" style={{ aspectRatio: "3/4", background: "rgba(31,77,58,0.06)" }} />
            ))}
          </div>
        ) : combinedFeed.length === 0 ? null : (
          <div ref={sliderRef} className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            <AnimatePresence mode="popLayout">
              {displayedItems.map((entry, i) =>
                entry.kind === "bundle" ? (
                  <BundleCard key={entry.key} bundle={entry.bundle} index={i} />
                ) : (
                  <ProductCard key={entry.key} product={entry.product} index={i} />
                )
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Bottom Actions */}
        <div className="flex flex-col items-center gap-4 mt-7">
          <div className="flex items-center justify-center gap-3 md:hidden">
            <button
              type="button"
              onClick={prev}
              disabled={!canPrev}
              aria-label="Previous new arrivals"
              className="w-10 h-10 rounded-full flex items-center justify-center border disabled:opacity-30"
              style={{ borderColor: "rgba(200,169,107,0.35)", color: "#1F4D3A" }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={next}
              disabled={!canNext}
              aria-label="Next new arrivals"
              className="w-10 h-10 rounded-full flex items-center justify-center border disabled:opacity-30"
              style={{ borderColor: "rgba(200,169,107,0.35)", color: "#1F4D3A" }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5">
            <Link
              to="/products"
              className="inline-flex items-center gap-2 font-semibold tracking-widest uppercase transition-all hover:gap-3"
              style={{ color: "#1F4D3A", fontSize: "0.75rem", letterSpacing: "0.14em" }}
            >
              View All Products <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            {bundles.length > 0 && (
              <Link
                to="/combos"
                className="inline-flex items-center gap-2 font-semibold tracking-widest uppercase transition-all hover:gap-3"
                style={{ color: "#B8903E", fontSize: "0.75rem", letterSpacing: "0.14em" }}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                View All Combo Packs <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
