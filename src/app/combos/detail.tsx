"use client"

import { useState, useEffect } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"
import { motion, AnimatePresence } from "framer-motion"
import {
  ShoppingBag, Check, Leaf, ChevronLeft, ChevronRight,
  Loader2, ZoomIn, Zap, AlertCircle, ShieldCheck,
  ArrowLeft, Truck, Layers, Ticket, Share2, X, Package
} from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Footer } from "@/components/footer"
import { BundleCard } from "@/components/bundle-card"
import { DetailPageSkeleton } from "@/components/storefront-skeletons"
import { bundleService, resolveBundleMediaUrl, toBundleCartItem, type Bundle } from "@/services/bundleService"
import { useCart } from "@/context/cart-context"
import { useSettings } from "@/context/settings-context"
import { useSeo } from "@/hooks/use-seo"
import { cn } from "@/lib/utils"
import DOMPurify from "dompurify"

const GRN = "#1F4D3A"
const GOLD = "#C8A96B"
const CREAM = "#FDFBF7"

export default function ComboDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const { addItem, items: cartItems } = useCart()
  const { settings } = useSettings()
  const currency = settings?.currency_symbol || "₹"

  const initialBundle = slug ? bundleService.peekPublicBySlug(slug) : null
  const [bundle, setBundle] = useState<Bundle | null>(initialBundle)
  const [relatedBundles, setRelatedBundles] = useState<Bundle[]>(() => {
    if (!initialBundle) return []
    const cachedAll = bundleService.peekPublicBundles()
    if (!cachedAll) return []
    return cachedAll
      .filter(
        (x) =>
          x.id !== initialBundle.id &&
          (!initialBundle.brand_slug || !x.brand_slug || x.brand_slug === initialBundle.brand_slug)
      )
      .slice(0, 4)
  })
  const [loading, setLoading] = useState(!initialBundle)
  const [notFound, setNotFound] = useState(false)

  const [activeImg, setActiveImg] = useState(0)
  const [quantity, setQuantity] = useState(1)
  const [isAdded, setIsAdded] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })

  useSeo({
    pageType: "page",
    pageSlug: slug ? `combos-${slug}` : "combos",
    fallbackTitle: bundle?.meta_title || (bundle ? `${bundle.name} — ${settings?.site_name || "Deepthi Living"}` : "Combo Pack Details"),
    fallbackDescription: bundle?.meta_description || (bundle?.description ? bundle.description.replace(/<[^>]*>/g, "").slice(0, 160) : undefined),
    fallbackImage: bundle ? resolveBundleMediaUrl(bundle.image || bundle.items[0]?.product_image) : undefined,
    ogType: "product",
  })

  useEffect(() => {
    if (!zoomed) return
    const scrollY = window.scrollY || window.pageYOffset || 0
    document.body.style.position = "fixed"
    document.body.style.top = `-${scrollY}px`
    document.body.style.left = "0"
    document.body.style.right = "0"
    document.body.dataset.lockedScroll = String(scrollY)
    return () => {
      const stored = Number(document.body.dataset.lockedScroll) || 0
      document.body.style.position = ""
      document.body.style.top = ""
      document.body.style.left = ""
      document.body.style.right = ""
      delete document.body.dataset.lockedScroll
      window.scrollTo(0, stored)
    }
  }, [zoomed])

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    const cached = bundleService.peekPublicBySlug(slug)

    setNotFound(false)
    setActiveImg(0)
    setQuantity(1)

    if (cached) {
      setBundle(cached)
      setLoading(false)
      const cachedAll = bundleService.peekPublicBundles()
      if (cachedAll) {
        setRelatedBundles(
          cachedAll
            .filter(
              (x) =>
                x.id !== cached.id &&
                (!cached.brand_slug || !x.brand_slug || x.brand_slug === cached.brand_slug)
            )
            .slice(0, 4)
        )
      }
    } else {
      setLoading(true)
      setBundle(null)
    }

    bundleService
      .getPublicBySlug(slug)
      .then((b) => {
        if (cancelled) return
        setBundle(b)

        bundleService
          .getPublicBundles()
          .then((all) => {
            if (!cancelled) {
              setRelatedBundles(
                all
                  .filter(
                    (x) =>
                      x.id !== b.id &&
                      (!b.brand_slug || !x.brand_slug || x.brand_slug === b.brand_slug)
                  )
                  .slice(0, 4)
              )
            }
          })
          .catch(() => {})
      })
      .catch(() => {
        if (!cancelled && !cached) setNotFound(true)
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
        <DetailPageSkeleton />
        <Footer />
      </main>
    )
  }

  if (notFound || !bundle) {
    return (
      <main className="min-h-screen" style={{ background: CREAM }}>
        <Navbar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 text-center px-4">
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center"
            style={{ background: `${GRN}08`, border: `1px solid ${GOLD}30` }}
          >
            <Leaf className="w-8 h-8" style={{ color: GRN }} />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-light mb-2" style={{ color: GRN }}>
              Combo Pack Not Found
            </h1>
            <p className="text-sm" style={{ color: "#555555" }}>
              This bundle may have been removed or is currently unavailable.
            </p>
          </div>
          <Link
            to="/combos"
            className="flex items-center gap-2 px-7 py-3 rounded-full text-sm font-semibold transition-all duration-300"
            style={{ background: GRN, color: CREAM }}
          >
            <ArrowLeft className="w-4 h-4" /> Back to Combo Packs
          </Link>
        </div>
        <Footer />
      </main>
    )
  }

  const galleryImages = Array.from(
    new Set(
      [
        bundle.image,
        ...(Array.isArray(bundle.gallery_images) ? bundle.gallery_images : []),
        ...bundle.items.map((it) => it.product_image),
      ].filter(Boolean) as string[]
    )
  )
  if (galleryImages.length === 0) {
    galleryImages.push("/images/placeholder.jpg")
  }

  const cartId = `bundle-${bundle.id}`
  const cartQty = cartItems.find((i) => i.id === cartId)?.quantity ?? 0
  const totalAvail = bundle.has_missing_inventory ? 0 : bundle.available_stock
  const remainingStock = Math.max(0, totalAvail - cartQty)
  const outOfStock = remainingStock <= 0
  const maxQty = Math.max(1, Math.min(10, remainingStock))
  const effectiveQty = Math.min(quantity, maxQty)

  const showDiscount = bundle.savings > 0 && bundle.combined_price > bundle.effective_price

  const prevImg = () => setActiveImg((i) => (i - 1 + galleryImages.length) % galleryImages.length)
  const nextImg = () => setActiveImg((i) => (i + 1) % galleryImages.length)

  const addBundleToCart = (openCheckout: boolean) => {
    if (outOfStock) return
    const qtyToAdd = Math.min(effectiveQty, remainingStock)
    if (qtyToAdd <= 0) return

    const cartItem = toBundleCartItem(bundle, totalAvail)
    for (let i = 0; i < qtyToAdd; i++) {
      addItem(cartItem)
    }
    setQuantity(1)
    if (openCheckout) {
      navigate("/checkout")
    } else {
      setIsAdded(true)
      setTimeout(() => setIsAdded(false), 2000)
    }
  }

  const handleShare = async () => {
    const url = window.location.href
    const siteName = settings?.site_name || "Deepthi Living"
    const shareData = {
      title: `${bundle.name} — ${siteName}`,
      text: bundle.description || `Save with the ${bundle.name} Combo Pack at ${siteName}!`,
      url,
    }
    if (navigator.share) {
      try {
        await navigator.share(shareData)
      } catch {
        /* cancelled */
      }
    } else {
      try {
        await navigator.clipboard.writeText(url)
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <main className="min-h-screen" style={{ background: CREAM }}>
      <Navbar />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-20">
        {/* Breadcrumb (matching ProductDetailPage) */}
        <nav className="flex items-center gap-1.5 text-[11px] mb-5 sm:mb-6 flex-wrap" style={{ color: "#555555" }}>
          <Link to="/" className="hover:text-[#C8A96B] transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3 h-3 shrink-0" />
          <Link to="/combos" className="hover:text-[#C8A96B] transition-colors">
            Combo Packs
          </Link>
          <ChevronRight className="w-3 h-3 shrink-0" />
          <span className="capitalize">{bundle.category.replace(/-/g, " ")}</span>
          <ChevronRight className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[200px] font-semibold" style={{ color: GRN }}>
            {bundle.name}
          </span>
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share combo pack"
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer"
            style={{ background: `${GRN}08`, border: `1px solid ${GOLD}30`, color: "#333333" }}
          >
            <Share2 className="w-3 h-3" /> Share
          </button>
        </nav>

        {/* Main Combo Detail Grid (matching ProductDetailPage) */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,470px)_1fr] gap-8 xl:gap-14 lg:items-start">
          {/* LEFT: Image Gallery with vertical desktop strip, hover zoom & lightbox */}
          <div className="lg:sticky lg:top-24 lg:self-start flex gap-3 max-w-[420px] sm:max-w-[460px] lg:max-w-none mx-auto lg:mx-0 w-full">
            {galleryImages.length > 1 && (
              <div className="hidden lg:flex flex-col gap-2.5 w-16 shrink-0 max-h-[500px] overflow-y-auto scrollbar-none">
                {galleryImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImg(idx)}
                    aria-label={`View image ${idx + 1}`}
                    className={cn(
                      "relative w-full aspect-square rounded-xl overflow-hidden border-2 transition-all duration-300 shrink-0 cursor-pointer bg-[#F9F6F0]",
                      activeImg === idx ? "shadow-md" : "opacity-55 hover:opacity-85"
                    )}
                    style={{ borderColor: activeImg === idx ? GOLD : "transparent" }}
                  >
                    <img src={resolveBundleMediaUrl(img)} alt="" className="w-full h-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 flex flex-col gap-3 w-full">
              <div
                className="relative w-full rounded-3xl overflow-hidden cursor-zoom-in group transition-all duration-300 bg-[#F9F6F0] shadow-sm"
                style={{ maxHeight: "520px", aspectRatio: "4/5", border: `1px solid ${GOLD}20` }}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setMousePos({
                    x: ((e.clientX - rect.left) / rect.width) * 100,
                    y: ((e.clientY - rect.top) / rect.height) * 100,
                  })
                }}
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeImg}
                    src={resolveBundleMediaUrl(galleryImages[activeImg])}
                    alt={`${bundle.name} - image ${activeImg + 1}`}
                    className="w-full h-full object-cover select-none"
                    style={{
                      transformOrigin: isHovered ? `${mousePos.x}% ${mousePos.y}%` : "center center",
                      transform: isHovered ? "scale(2.2)" : "scale(1)",
                      transition: isHovered ? "transform 0.05s ease-out" : "transform 0.3s ease-out",
                    }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  />
                </AnimatePresence>

                {galleryImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        prevImg()
                      }}
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 backdrop-blur-sm rounded-full flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 cursor-pointer z-10 shadow-sm"
                      style={{ background: `${GRN}90`, color: CREAM }}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        nextImg()
                      }}
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 backdrop-blur-sm rounded-full flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 cursor-pointer z-10 shadow-sm"
                      style={{ background: `${GRN}90`, color: CREAM }}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setZoomed(true)
                  }}
                  aria-label="Zoom image"
                  className="absolute bottom-3.5 right-3.5 w-9 h-9 bg-white/90 backdrop-blur-md rounded-full flex items-center justify-center transition-all duration-300 cursor-pointer z-10 hover:scale-105 shadow-sm"
                  style={{ border: `1px solid ${GOLD}40`, color: GRN }}
                >
                  <ZoomIn className="w-4 h-4" />
                </button>

                {showDiscount && (
                  <div
                    className="absolute top-3.5 left-3.5 z-20 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/95 backdrop-blur-sm shadow-sm"
                    style={{ color: GRN, border: `1px solid ${GOLD}55` }}
                  >
                    {bundle.savings_percent}% OFF
                  </div>
                )}

                {bundle.bestseller && (
                  <div
                    className={cn(
                      "absolute top-3.5 z-20 px-3 py-1 rounded-full text-[10px] font-semibold tracking-widest uppercase shadow-sm",
                      showDiscount ? "right-3.5" : "left-3.5"
                    )}
                    style={{ background: GRN, color: CREAM }}
                  >
                    Trending
                  </div>
                )}

                {outOfStock && (
                  <div
                    className="absolute inset-0 backdrop-blur-[2px] flex items-center justify-center z-20"
                    style={{ background: "rgba(253,251,247,0.75)" }}
                  >
                    <span
                      className="px-5 py-2.5 font-semibold text-sm rounded-full shadow-lg"
                      style={{ background: "#dc2626", color: "white", border: "1px solid rgba(220,38,38,0.3)" }}
                    >
                      {cartQty > 0 && totalAvail > 0 ? "Max Available in Cart" : "Out of Stock"}
                    </span>
                  </div>
                )}
              </div>

              {galleryImages.length > 1 && (
                <div className="flex lg:hidden gap-2 overflow-x-auto scrollbar-none pb-1">
                  {galleryImages.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImg(idx)}
                      className={cn(
                        "shrink-0 w-14 aspect-square rounded-xl overflow-hidden border-2 transition-all bg-[#F9F6F0] cursor-pointer",
                        activeImg === idx ? "opacity-100" : "opacity-45 hover:opacity-75"
                      )}
                      style={{ borderColor: activeImg === idx ? GOLD : "transparent" }}
                    >
                      <img src={resolveBundleMediaUrl(img)} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Bundle Info Panel */}
          <div className="lg:sticky lg:top-24 lg:self-start flex flex-col gap-3.5">
            {/* Labels + Heading */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {bundle.brand_name && bundle.brand_slug && (
                  <Link
                    to={bundle.brand_slug === "orviv" ? "/orviv" : bundle.brand_slug === "aarvia" ? "/aarvia" : `/brands/${bundle.brand_slug}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-[0.2em] w-fit hover:opacity-80 transition-opacity"
                    style={{ background: `${GOLD}18`, color: GRN, border: `1px solid ${GOLD}40` }}
                  >
                    <Leaf className="w-2.5 h-2.5" /> {bundle.brand_name}
                  </Link>
                )}
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-[0.18em] w-fit"
                  style={{ background: `${GRN}08`, color: GRN, border: `1px solid ${GRN}20` }}
                >
                  <Layers className="w-2.5 h-2.5" /> Combo Pack &middot; {bundle.items.length} Products
                </span>
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-[0.12em] w-fit"
                  style={
                    bundle.allow_coupons
                      ? { background: `${GOLD}15`, color: GRN, border: `1px solid ${GOLD}35` }
                      : { background: "rgba(0,0,0,0.04)", color: "#555555", border: "1px solid rgba(0,0,0,0.08)" }
                  }
                >
                  <Ticket className="w-2.5 h-2.5" />
                  {bundle.allow_coupons ? "Coupons Eligible" : "Special Bundle Price"}
                </span>
              </div>

              <h1
                className="text-2xl sm:text-3xl lg:text-[2.15rem] font-serif font-medium leading-[1.16] tracking-tight"
                style={{ color: GRN }}
              >
                {bundle.name}
              </h1>
            </div>

            {/* Price Block */}
            <div className="py-3 border-t border-b" style={{ borderColor: `${GOLD}20` }}>
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-2xl sm:text-3xl font-serif font-semibold leading-none tabular-nums" style={{ color: GRN }}>
                  {currency}{bundle.effective_price.toLocaleString("en-IN")}
                </span>
                {showDiscount && (
                  <>
                    <span className="text-base line-through tabular-nums" style={{ color: "#888888" }}>
                      {currency}{bundle.combined_price.toLocaleString("en-IN")}
                    </span>
                    <span
                      className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                      style={{ background: `${GOLD}18`, border: `1px solid ${GOLD}40`, color: GRN }}
                    >
                      Save {currency}{Math.round(bundle.savings).toLocaleString("en-IN")} ({bundle.savings_percent}% OFF)
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] uppercase tracking-wider mt-1.5 font-medium" style={{ color: "#666666" }}>
                Inclusive of all taxes &middot; {totalAvail === 0 ? "Out of stock" : totalAvail <= 5 ? "Limited stock" : "In stock"}
              </p>
            </div>

            {/* Low-stock / Out-of-stock indicator */}
            {remainingStock > 0 && remainingStock <= 5 ? (
              <p className="text-xs font-semibold" style={{ color: "#dc2626" }}>
                Only {remainingStock} pack{remainingStock === 1 ? "" : "s"} remaining — order soon!
              </p>
            ) : outOfStock ? (
              <div
                className="inline-flex items-center gap-2 text-xs rounded-xl px-3.5 py-2 font-bold w-fit"
                style={{ background: "rgba(220,38,38,0.06)", border: "1px solid rgba(220,38,38,0.15)", color: "#dc2626" }}
              >
                <AlertCircle className="w-3.5 h-3.5" />
                {cartQty > 0 && totalAvail > 0 ? "All available packs are already in your bag" : "Currently Out of Stock"}
              </div>
            ) : null}

            {/* Included Products Breakdown */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "#444444" }}>
                What&apos;s Included Inside This Pack
              </p>
              <div className="space-y-1.5">
                {bundle.items.map((comp, idx) => (
                  <div
                    key={comp.id || idx}
                    className="flex items-center gap-2.5 p-2 px-2.5 rounded-xl bg-white border transition-colors"
                    style={{ borderColor: `${GOLD}22` }}
                  >
                    <img
                      src={resolveBundleMediaUrl(comp.product_image)}
                      alt={comp.product_name || "Product"}
                      className="w-10 h-10 rounded-lg object-cover border shrink-0 bg-[#F9F6F0]"
                      style={{ borderColor: `${GOLD}18` }}
                    />
                    <div className="flex-1 min-w-0">
                      {comp.product_slug ? (
                        <Link
                          to={`/products/${comp.product_slug}`}
                          className="font-serif text-[15px] font-medium hover:underline truncate block leading-tight"
                          style={{ color: GRN }}
                        >
                          {comp.product_name}
                        </Link>
                      ) : (
                        <p className="font-serif text-[15px] font-medium truncate leading-tight" style={{ color: GRN }}>
                          {comp.product_name}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] mt-1" style={{ color: "#666666" }}>
                        {comp.variant_label && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold leading-none"
                            style={{ background: `${GRN}08`, color: GRN }}
                          >
                            {comp.variant_label}
                          </span>
                        )}
                        <span>Qty: <strong style={{ color: GRN }}>{comp.quantity_required}</strong></span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 pl-2">
                      <span className="text-[13px] font-semibold tabular-nums" style={{ color: GRN }}>
                        {currency}{(comp.line_total ?? 0).toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Qty stepper + Twin CTA buttons */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider w-9" style={{ color: "#555555" }}>
                  Qty
                </span>
                <div
                  className="flex items-center rounded-full overflow-hidden border"
                  style={{ background: "white", borderColor: `${GOLD}25` }}
                >
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={outOfStock || effectiveQty <= 1}
                    className="w-9 h-9 flex items-center justify-center transition-colors text-base leading-none disabled:opacity-25 cursor-pointer"
                    style={{ color: "#444444" }}
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-semibold text-sm select-none" style={{ color: GRN }}>
                    {outOfStock ? 0 : effectiveQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                    disabled={outOfStock || effectiveQty >= maxQty}
                    className="w-9 h-9 flex items-center justify-center transition-colors text-base leading-none disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer"
                    style={{ color: "#444444" }}
                  >
                    +
                  </button>
                </div>
                {effectiveQty > 1 && !outOfStock && (
                  <span className="text-xs font-medium" style={{ color: "#555555" }}>
                    = {currency}{(bundle.effective_price * effectiveQty).toLocaleString("en-IN")}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: outOfStock ? 1 : 0.97 }}
                  onClick={() => addBundleToCart(false)}
                  disabled={isAdded || outOfStock}
                  className="flex items-center justify-center gap-2 py-3 rounded-full font-semibold text-sm tracking-wide transition-all duration-300 border-2 cursor-pointer"
                  style={
                    outOfStock
                      ? { background: `${GRN}08`, borderColor: `${GRN}20`, color: "#888888", cursor: "not-allowed" }
                      : isAdded
                        ? { background: "#16a34a", borderColor: "#16a34a", color: "white" }
                        : { background: GRN, borderColor: GRN, color: CREAM }
                  }
                >
                  {outOfStock ? (
                    "Out of Stock"
                  ) : isAdded ? (
                    <>
                      <Check className="w-4 h-4" /> Added to Bag!
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" /> Add to Bag
                    </>
                  )}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: outOfStock ? 1 : 0.97 }}
                  onClick={() => addBundleToCart(true)}
                  disabled={outOfStock}
                  className="flex items-center justify-center gap-2 py-3 rounded-full font-semibold text-sm tracking-wide transition-all duration-300 border-2 cursor-pointer"
                  style={
                    outOfStock
                      ? { borderColor: `${GRN}20`, color: "#999999", cursor: "not-allowed" }
                      : { borderColor: GRN, color: GRN, background: "transparent" }
                  }
                >
                  <Zap className="w-4 h-4" style={{ color: GOLD }} /> Buy Now
                </motion.button>
              </div>
            </div>
          </div>
        </div>

        {/* Feature Pillars (matching ProductDetailPage) */}
        <div className="mt-14 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 px-1 border-t border-b" style={{ borderColor: `${GOLD}20` }}>
            {[
              { icon: Truck, color: GRN, title: "Express Delivery", desc: "Pan India in 2–3 business days" },
              { icon: ShieldCheck, color: GOLD, title: "Guaranteed Combo Savings", desc: "Packed directly with fresh stock" },
              { icon: Package, color: GRN, title: "Synced Inventory", desc: "Real-time availability across items" },
            ].map((item) => (
              <div key={item.title} className="flex items-center gap-4 px-3 py-2">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                  style={{ background: `${item.color}10`, border: `1px solid ${item.color}25` }}
                >
                  <item.icon className="w-4 h-4" style={{ color: item.color }} />
                </div>
                <div>
                  <p className="text-xs font-semibold" style={{ color: GRN }}>
                    {item.title}
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: "#555555" }}>
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Description Card */}
        {bundle.description && (
          <div className="mt-10 max-w-4xl">
            <div className="bg-white border rounded-2xl p-6 sm:p-8 shadow-sm" style={{ borderColor: `${GOLD}20` }}>
              <h2
                className="text-xs font-bold uppercase tracking-wider pb-3 mb-5 border-b"
                style={{ color: GOLD, borderColor: `${GOLD}20` }}
              >
                About this Combo Pack
              </h2>
              <div
                className="rich-text-content"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(bundle.description) }}
              />
            </div>
          </div>
        )}

        {/* Related Combo Packs */}
        {relatedBundles.length > 0 && (
          <section className="mt-16 pt-10 border-t" style={{ borderColor: `${GOLD}20` }}>
            <div className="flex items-center justify-between mb-8">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: GOLD }}>
                  More Value Sets
                </p>
                <h2 className="text-2xl font-serif font-light" style={{ color: GRN }}>
                  Explore Other <span className="italic">Combo Packs</span>
                </h2>
              </div>
              <Link
                to="/combos"
                className="text-xs font-semibold transition-colors px-5 py-2 rounded-full border"
                style={{ color: GRN, borderColor: `${GOLD}30` }}
              >
                View all →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
              {relatedBundles.map((rb, i) => (
                <BundleCard key={rb.id} bundle={rb} index={i} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Lightbox Modal (matching ProductDetailPage) */}
      <AnimatePresence>
        {zoomed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 cursor-zoom-out"
            style={{ background: "rgba(31,77,58,0.92)" }}
            onClick={() => setZoomed(false)}
          >
            <motion.img
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.92 }}
              src={resolveBundleMediaUrl(galleryImages[activeImg])}
              alt={bundle.name}
              className="max-w-full max-h-full object-contain rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              type="button"
              aria-label="Close zoom preview"
              className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              style={{ background: "rgba(253,251,247,0.15)", color: CREAM }}
              onClick={() => setZoomed(false)}
            >
              <X className="w-5 h-5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
    </main>
  )
}
