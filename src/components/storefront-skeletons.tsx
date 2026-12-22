/**
 * Storefront loading skeletons matching the actual card grid and detail layout
 * to prevent jarring full-screen spinner flashes and layout shift (CLS).
 */

export function CardGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-6">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl overflow-hidden border border-[#1F4D3A]/5 bg-[#F9F6F0] flex flex-col animate-pulse"
        >
          <div className="aspect-[3/4] max-h-[260px] w-full bg-[#1F4D3A]/[0.07]" />
          <div className="p-3 md:p-4 space-y-2.5">
            <div className="h-2.5 w-14 rounded-full bg-[#C8A96B]/25" />
            <div className="h-4 w-4/5 rounded bg-[#1F4D3A]/10" />
            <div className="h-3 w-2/3 rounded bg-[#1F4D3A]/[0.06]" />
            <div className="pt-2 border-t border-[#1F4D3A]/5 flex items-center justify-between">
              <div className="h-5 w-16 rounded bg-[#1F4D3A]/10" />
              <div className="h-7 w-16 rounded-full bg-[#1F4D3A]/15" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-20 animate-pulse">
      {/* Breadcrumb skeleton */}
      <div className="flex items-center gap-2 mb-5 sm:mb-6">
        <div className="h-3 w-12 rounded bg-[#1F4D3A]/10" />
        <div className="h-3 w-2 rounded bg-[#1F4D3A]/10" />
        <div className="h-3 w-20 rounded bg-[#1F4D3A]/10" />
        <div className="h-3 w-2 rounded bg-[#1F4D3A]/10" />
        <div className="h-3 w-32 rounded bg-[#1F4D3A]/15" />
      </div>

      {/* Main 2-column gallery + info skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,470px)_1fr] gap-8 xl:gap-14 items-start">
        <div className="flex gap-3 max-w-[420px] sm:max-w-[460px] lg:max-w-none mx-auto lg:mx-0 w-full">
          <div className="hidden lg:flex flex-col gap-2.5 w-16 shrink-0">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-full aspect-square rounded-xl bg-[#1F4D3A]/[0.06] border border-[#C8A96B]/15" />
            ))}
          </div>
          <div
            className="flex-1 w-full rounded-3xl bg-white border border-[#C8A96B]/15 shadow-sm flex items-center justify-center"
            style={{ maxHeight: '520px', aspectRatio: '4/5' }}
          >
            <div className="w-1/2 h-1/2 rounded-2xl bg-[#1F4D3A]/[0.06]" />
          </div>
        </div>

        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <div className="h-5 w-20 rounded-full bg-[#C8A96B]/25" />
            <div className="h-5 w-28 rounded-full bg-[#1F4D3A]/10" />
          </div>
          <div className="h-10 w-3/4 rounded-lg bg-[#1F4D3A]/15" />
          <div className="py-4 border-t border-b border-[#C8A96B]/20 space-y-2">
            <div className="flex items-baseline gap-3">
              <div className="h-9 w-24 rounded bg-[#1F4D3A]/15" />
              <div className="h-5 w-16 rounded bg-[#1F4D3A]/10" />
              <div className="h-5 w-28 rounded-full bg-[#C8A96B]/20" />
            </div>
            <div className="h-3 w-48 rounded bg-[#1F4D3A]/[0.08]" />
          </div>
          <div className="space-y-2.5">
            <div className="h-3 w-28 rounded bg-[#1F4D3A]/10" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-14 rounded-xl bg-white border border-[#C8A96B]/15" />
              <div className="h-14 rounded-xl bg-white border border-[#C8A96B]/15" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="h-12 rounded-full bg-[#1F4D3A]/20" />
            <div className="h-12 rounded-full bg-white border border-[#1F4D3A]/15" />
          </div>
        </div>
      </div>
    </div>
  );
}
