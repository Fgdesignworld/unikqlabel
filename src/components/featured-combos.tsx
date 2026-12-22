import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, PackagePlus } from 'lucide-react'
import { bundleService, type Bundle } from '@/services/bundleService'
import { BundleCard } from '@/components/bundle-card'

export function FeaturedCombosSection({
  title = 'Curated Combo Packs',
  subtitle = 'Complete home care routines bundled together for extra everyday savings.',
  categoryFilter,
  brandFilter,
  limit = 4,
}: {
  title?: string
  subtitle?: string
  categoryFilter?: string
  brandFilter?: string
  limit?: number
}) {
  const filtersKey = categoryFilter || brandFilter ? { ...(categoryFilter ? { category: categoryFilter } : {}), ...(brandFilter ? { brand: brandFilter } : {}) } : undefined
  const [bundles, setBundles] = useState<Bundle[]>(() => {
    const cached = bundleService.peekPublicBundles(filtersKey)
    return Array.isArray(cached) ? cached.slice(0, limit) : []
  })

  useEffect(() => {
    bundleService
      .getPublicBundles(filtersKey)
      .then((list) => {
        if (Array.isArray(list)) {
          setBundles(list.slice(0, limit))
        }
      })
      .catch(() => {})
  }, [categoryFilter, brandFilter, limit])

  if (bundles.length === 0) return null

  return (
    <section className="py-8 lg:py-10 bg-[#FDFBF7]">
      <div className="max-w-7xl mx-auto px-5 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8903E] mb-2">
              <PackagePlus className="w-3.5 h-3.5" />
              Value Sets
            </span>
            <h2 className="font-serif text-3xl md:text-4xl text-[#1F4D3A] font-light">{title}</h2>
            <p className="text-sm text-[#6A6A60] mt-1.5 max-w-xl">{subtitle}</p>
          </div>
          <Link
            to="/combos"
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#1F4D3A] hover:text-[#B8903E] transition-colors shrink-0"
          >
            View All Combo Packs
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
          {bundles.map((bundle, i) => (
            <BundleCard key={bundle.id} bundle={bundle} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}
