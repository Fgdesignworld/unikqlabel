import { useState, useEffect } from "react"
import { motion } from "framer-motion"
import { Link } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import { brandService, resolveBrandMediaUrl, type Brand } from "@/services/brandService"

const FALLBACK_BRANDS: Brand[] = [
  {
    id: 1,
    name: "ORVIV",
    slug: "orviv",
    tagline: "Home Wellness",
    headline: "Inspired by Nature. Crafted for Life.",
    description: "Helping create cleaner, healthier, and more beautiful homes through thoughtfully designed products.",
    logo_url: null,
    banner_image: "/images/heroes/orviv-home-wellness.png",
    theme_color: "#1F4D3A",
    status: "active",
    sort_order: 0,
    product_count: 0,
    bundle_count: 0,
  },
  {
    id: 2,
    name: "AARVIA",
    slug: "aarvia",
    tagline: "Personal Care",
    headline: "Naturally You.",
    description: "Gentle personal care inspired by nature for everyday wellbeing.",
    logo_url: null,
    banner_image: "/images/heroes/aarvia-personal-care.png",
    theme_color: "#F5F2EC",
    status: "active",
    sort_order: 1,
    product_count: 0,
    bundle_count: 0,
  },
]

function brandRoute(slug: string): string {
  if (slug === "orviv") return "/orviv"
  if (slug === "aarvia") return "/aarvia"
  return `/brands/${slug}`
}

function isLightHex(hex?: string | null): boolean {
  if (!hex) return false
  const clean = hex.replace("#", "")
  if (clean.length !== 6) return hex.toUpperCase() === "#F5F2EC" || hex.toUpperCase() === "#FDFBF7"
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 165
}

export function OurBrandsSection() {
  const [brands, setBrands] = useState<Brand[]>(FALLBACK_BRANDS)

  useEffect(() => {
    brandService
      .getActive()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setBrands(list)
        }
      })
      .catch(() => {})
  }, [])

  const gridCols = brands.length >= 3 ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3" : "grid-cols-1 md:grid-cols-2"

  return (
    <section id="brands" className="py-12 lg:py-16 bg-[#FDFBF7] overflow-hidden border-t border-[#C8A96B]/15">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">

        <div className="text-center mb-10 md:mb-12">
          <span className="text-[10px] font-bold tracking-[0.4em] uppercase text-[#C8A96B] block mb-3">
            Our Brands
          </span>
          <h2 className="font-serif text-4xl md:text-5xl text-[#1F4D3A] font-light leading-tight">
            Thoughtfully Crafted <br className="hidden md:block" /> for Better Living
          </h2>
        </div>

        <div className={`grid ${gridCols} gap-6 lg:gap-8`}>
          {brands.map((brand, idx) => {
            const bg = brand.theme_color || (idx % 2 === 0 ? "#1F4D3A" : "#F5F2EC")
            const lightCard = isLightHex(bg)
            const textCls = lightCard ? "text-[#1F4D3A]" : "text-[#FDFBF7]"
            const imgSrc = brand.banner_image ? resolveBrandMediaUrl(brand.banner_image) : null

            return (
              <motion.div
                key={brand.id || brand.slug}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-100px" }}
                transition={{ duration: 0.8, delay: idx * 0.12, ease: "easeOut" }}
                className={`group relative overflow-hidden rounded-[2rem] shadow-xl flex flex-col h-full ${lightCard ? "border border-[#C8A96B]/20" : ""}`}
                style={{ background: bg }}
              >
                <div className="relative h-64 sm:h-72 overflow-hidden shrink-0">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`${brand.name}${brand.tagline ? ` ${brand.tagline}` : ""}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-serif text-4xl text-[#C8A96B]">
                      {brand.name}
                    </div>
                  )}
                  <div className={`absolute inset-0 ${lightCard ? "bg-black/10" : "bg-black/20"}`} />
                </div>

                <div className={`flex flex-col flex-1 p-6 sm:p-8 ${textCls}`}>
                  <div className="mb-5">
                    <h3 className="font-serif text-4xl lg:text-5xl mb-2 text-[#C8A96B]">{brand.name}</h3>
                    {brand.tagline && (
                      <p className="text-xs font-bold tracking-[0.3em] uppercase opacity-80">{brand.tagline}</p>
                    )}
                  </div>

                  <div className="flex-1 space-y-4">
                    {brand.headline && (
                      <h4 className="text-2xl font-serif italic text-[#C8A96B]">{brand.headline}</h4>
                    )}
                    {brand.description && (
                      <p className="text-base font-sans font-light leading-relaxed opacity-90">
                        {brand.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-6">
                    <Link
                      to={brandRoute(brand.slug)}
                      className={`inline-flex items-center gap-4 text-xs font-bold tracking-[0.2em] uppercase hover:text-[#C8A96B] transition-colors group/btn ${textCls}`}
                    >
                      Explore {brand.name}
                      <ArrowRight className="w-4 h-4 text-[#C8A96B] group-hover/btn:translate-x-2 transition-transform duration-500" strokeWidth={1.5} />
                    </Link>
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>

      </div>
    </section>
  )
}
