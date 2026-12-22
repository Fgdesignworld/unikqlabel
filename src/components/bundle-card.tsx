import { useState } from "react"
import { motion } from "framer-motion"
import { ShoppingBag, Check, Share2, Layers } from "lucide-react"
import { Link } from "react-router-dom"
import { useCart } from "@/context/cart-context"
import { useSettings } from "@/context/settings-context"
import { Image } from "@/components/ui/image"
import { bundleService, resolveBundleMediaUrl, toBundleCartItem, type Bundle } from "@/services/bundleService"

interface BundleCardProps {
  bundle: Bundle
  index?: number
}

export function BundleCard({ bundle, index = 0 }: BundleCardProps) {
  const { addItem, items: cartItems } = useCart()
  const { settings } = useSettings()
  const [isAdded, setIsAdded] = useState(false)
  const [imgHovered, setImgHovered] = useState(false)

  const currency = settings?.currency_symbol || "₹"
  const activeImage = resolveBundleMediaUrl(bundle.image || bundle.items[0]?.product_image)
  const secondImgRaw =
    bundle.gallery_images?.[0] ||
    (bundle.image ? bundle.items[0]?.product_image : bundle.items[1]?.product_image) ||
    null
  const hoverImage = secondImgRaw ? resolveBundleMediaUrl(secondImgRaw) : null

  const cartId = `bundle-${bundle.id}`
  const cartQty = cartItems.find((i) => i.id === cartId)?.quantity ?? 0
  const maxStock = bundle.has_missing_inventory ? 0 : bundle.available_stock
  const remainingStock = Math.max(0, maxStock - cartQty)
  const isOOS = remainingStock === 0

  const showDiscount = bundle.savings_percent > 0 && bundle.combined_price > bundle.effective_price

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (isOOS) return

    addItem(toBundleCartItem(bundle, maxStock))
    setIsAdded(true)
    setTimeout(() => setIsAdded(false), 1500)
  }

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const url = `${window.location.origin}/combos/${bundle.slug}`
    const shareData = {
      title: bundle.name,
      text: bundle.description || `Check out ${bundle.name} Combo Pack from ${settings.site_name || "Deepthi Living"}!`,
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

  const compactSummary = bundle.items
    .map((it) => `${it.product_name}${it.variant_label ? ` (${it.variant_label})` : ""}${it.quantity_required > 1 ? ` ×${it.quantity_required}` : ""}`)
    .join(" + ")

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.25), ease: "easeOut" }}
      className="group relative rounded-2xl overflow-hidden border border-[#1F4D3A]/5 hover:border-[#C8A96B]/30 transition-all duration-500 flex flex-col hover:-translate-y-1.5 bg-[#F9F6F0] hover:shadow-[0_20px_40px_rgba(200,169,107,0.08)]"
    >
      {/* Stretched Link for entire card clickability */}
      <Link
        to={`/combos/${bundle.slug}`}
        className="absolute inset-0 z-10"
        aria-label={`View details of ${bundle.name}`}
      />

      {/* Image (matching ProductCard aspect-[3/4] max-h-[260px]) */}
      <div
        className="relative aspect-[3/4] max-h-[260px] overflow-hidden cursor-pointer"
        onMouseEnter={() => hoverImage && setImgHovered(true)}
        onMouseLeave={() => setImgHovered(false)}
      >
        <Image
          src={activeImage}
          alt={bundle.name}
          fill
          className={`object-cover transition-all duration-500 ${
            imgHovered && hoverImage ? "opacity-0 scale-105" : "opacity-100 scale-100 group-hover:scale-105"
          }`}
        />
        {hoverImage && (
          <Image
            src={hoverImage}
            alt={`${bundle.name} - included item`}
            fill
            className={`object-cover transition-all duration-500 ${
              imgHovered ? "opacity-100 scale-105" : "opacity-0 scale-100"
            }`}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f0f] via-transparent to-transparent opacity-60" />

        {/* Top Left: Discount Badge */}
        {showDiscount && (
          <div className="absolute top-3 left-3 z-20 px-2.5 py-1 bg-white/95 backdrop-blur-sm text-[#8F7D59] rounded-full text-[10px] font-black tracking-wider border border-[#C8A96B]/30 shadow-sm">
            -{bundle.savings_percent}%
          </div>
        )}

        {/* Top Right: Share button */}
        <button
          type="button"
          onClick={handleShare}
          aria-label="Share combo pack"
          className="absolute top-3 right-3 z-20 w-7 h-7 md:w-8 md:h-8 flex items-center justify-center bg-[#1F4D3A]/40 text-[#FDFBF7]/80 hover:text-[#C8A96B] backdrop-blur-md rounded-full border border-white/10 hover:border-[#C8A96B]/40 hover:bg-[#1F4D3A]/90 transition-all duration-300 shadow-md cursor-pointer hover:shadow-[0_0_12px_rgba(200,169,107,0.2)]"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>

        {/* Bottom Right: Status Badge */}
        {isOOS ? (
          <div
            className="absolute bottom-3 right-3 z-20 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-sm bg-gray-500 whitespace-nowrap"
            style={{ fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", color: "#FFF", textTransform: "uppercase" }}
          >
            Out of Stock
          </div>
        ) : remainingStock > 0 && remainingStock < 10 ? (
          <div
            className="absolute bottom-3 right-3 z-20 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-sm whitespace-nowrap"
            style={{ background: "#C04C36", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", color: "#FFF", textTransform: "uppercase" }}
          >
            Limited Stock
          </div>
        ) : bundle.bestseller ? (
          <div
            className="absolute bottom-3 right-3 z-20 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-sm whitespace-nowrap"
            style={{ background: "#1F4D3A", fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", color: "#FFF", textTransform: "uppercase" }}
          >
            Trending
          </div>
        ) : null}
      </div>

      {/* Content */}
      <div className="p-3 md:p-4 flex flex-col flex-1 relative bg-[#F9F6F0]">
        <div className="flex items-center justify-between gap-1.5 mb-0.5">
          {bundle.brand_name ? (
            <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#B8903E] truncate">
              {bundle.brand_name}
            </span>
          ) : (
            <span />
          )}
          <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#1F4D3A]/75 shrink-0">
            <Layers className="w-2.5 h-2.5 text-[#B8903E]" />
            {bundle.items.length} Pack{bundle.items.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-start justify-between gap-1 md:gap-2 mb-1.5">
          <div className="flex-1 min-w-0">
            <h3 className="font-serif text-sm md:text-base font-medium text-[#1F4D3A] group-hover:text-[#C8A96B] transition-colors line-clamp-1">
              {bundle.name}
            </h3>
          </div>
        </div>

        {/* Included items compact line */}
        <p className="text-[11px] leading-relaxed text-[#666666] line-clamp-2 mb-2.5">
          {compactSummary}
        </p>

        {/* Bottom Footer: Stock urgency + Price + ADD CTA */}
        <div className="mt-auto pt-2 border-t border-[#1F4D3A]/5 space-y-1.5">
          {!isOOS && remainingStock <= 10 && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap bg-amber-50 text-[#926213] border border-amber-200/80">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              Only {remainingStock} left
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <p className="text-[#1F4D3A] text-base md:text-lg font-serif font-semibold leading-tight">
                  {currency}{bundle.effective_price.toLocaleString("en-IN")}
                </p>
                {showDiscount && (
                  <p className="text-[10px] md:text-xs line-through" style={{ color: "#888888" }}>
                    {currency}{bundle.combined_price.toLocaleString("en-IN")}
                  </p>
                )}
              </div>
              {bundle.savings > 0 && (
                <p className="text-[10px] font-semibold text-emerald-700 truncate mt-0.5">
                  Save {currency}{Math.round(bundle.savings).toLocaleString("en-IN")}
                </p>
              )}
            </div>

            <motion.button
              type="button"
              whileHover={isOOS ? {} : { scale: 1.05 }}
              whileTap={isOOS ? {} : { scale: 0.95 }}
              onClick={handleAddToCart}
              disabled={isAdded || isOOS}
              className={`shrink-0 whitespace-nowrap flex items-center justify-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 font-semibold rounded-full transition-all duration-300 text-[10px] tracking-wider uppercase relative z-20 cursor-pointer border ${
                isOOS
                  ? "bg-gray-500 border-gray-500 text-white cursor-not-allowed opacity-60"
                  : isAdded
                    ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/10 border-emerald-600"
                    : "bg-[#1F4D3A] hover:bg-[#C8A96B] text-[#FDFBF7] hover:text-[#1F4D3A] shadow-md shadow-[#1F4D3A]/10 border-[#1F4D3A] hover:border-[#C8A96B]"
              }`}
            >
              {isAdded ? (
                <>
                  <Check className="w-3 h-3" />
                  Added
                </>
              ) : isOOS ? (
                "SOLD OUT"
              ) : (
                <>
                  <ShoppingBag className="w-3 h-3" />
                  ADD
                </>
              )}
            </motion.button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
