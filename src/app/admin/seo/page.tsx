'use client'

import { useState, useEffect, useMemo } from 'react'
import { seoService, type SeoRecord } from '@/services/seoService'
import { productService, type ApiProduct } from '@/services/productService'
import { categoryService, type Category } from '@/services/categoryService'
import { bundleService, type Bundle } from '@/services/bundleService'
import { useSettings } from '@/context/settings-context'
import { useToast } from '@/hooks/use-toast'
import {
  Globe, Loader2, Check, Trash2, Search, ExternalLink,
  CheckCircle2, AlertTriangle, XCircle, Monitor, Smartphone,
  Share2, RefreshCw, Sparkles, Home, ShoppingBag, PackagePlus,
  Droplets, Award, Layers, FileText, BookOpen, HelpCircle,
  Phone, Truck, CreditCard, RotateCcw, Image as ImageIcon,
} from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'

// ─── Storefront Pages Registry ────────────────────────────────────────────────
type ScopeTab = 'pages' | 'products' | 'categories' | 'combos'

interface SeoTarget {
  key: string
  scope: ScopeTab
  label: string
  sublabel: string
  path: string
  pageType: 'home' | 'product' | 'category' | 'page'
  pageId: number | null
  pageSlug: string | null
  defaultTitle: string
  defaultDesc: string
  defaultImage: string
  icon: React.ElementType
}

const STATIC_PAGES: Omit<SeoTarget, 'key' | 'scope' | 'pageId' | 'defaultImage'>[] = [
  { label: 'Home Page',        sublabel: 'Main storefront landing', path: '/',               pageType: 'home', pageSlug: 'home',           defaultTitle: 'Deepthi Living & Wellness',                                 defaultDesc: 'Plant-derived home care and personal wellness essentials crafted for everyday living.', icon: Home },
  { label: 'Collections',      sublabel: 'All products & shop',     path: '/products',       pageType: 'page', pageSlug: 'products',       defaultTitle: 'Collections — Deepthi Living & Wellness',                   defaultDesc: 'Browse plant-based home care cleaners, hair care, and body care collections.',       icon: ShoppingBag },
  { label: 'Combo Packs',      sublabel: 'Bundled value sets',      path: '/combos',         pageType: 'page', pageSlug: 'combos',         defaultTitle: 'Combo Packs & Value Bundles — Deepthi Living & Wellness',   defaultDesc: 'Save more with curated monthly home care and family refill combo packs.',           icon: PackagePlus },
  { label: 'ORVIV Home Care',  sublabel: 'Brand showcase',          path: '/orviv',          pageType: 'page', pageSlug: 'orviv',          defaultTitle: 'ORVIV — Home Wellness',                                     defaultDesc: 'Plant-derived surface, laundry, and dish care formulations by ORVIV.',               icon: Sparkles },
  { label: 'AARVIA Care',      sublabel: 'Personal care brand',     path: '/aarvia',         pageType: 'page', pageSlug: 'aarvia',         defaultTitle: 'AARVIA — Personal Care',                                    defaultDesc: 'Botanical hair and body care formulations crafted for gentle daily rituals.',         icon: Droplets },
  { label: 'Best Sellers',     sublabel: 'Top rated essentials',    path: '/best-sellers',   pageType: 'page', pageSlug: 'best-sellers',   defaultTitle: 'Best Sellers — Deepthi Living & Wellness',                  defaultDesc: 'Customer-favorite botanical cleaners and personal care essentials.',                   icon: Award },
  { label: 'Hair Care',        sublabel: 'Hair care category',      path: '/hair-care',      pageType: 'page', pageSlug: 'hair-care',      defaultTitle: 'Hair Care — Deepthi Living & Wellness',                     defaultDesc: 'Gentle botanical hair cleansers and nourishing oils.',                               icon: Layers },
  { label: 'Body Care',        sublabel: 'Body care category',      path: '/body-care',      pageType: 'page', pageSlug: 'body-care',      defaultTitle: 'Body Care — Deepthi Living & Wellness',                     defaultDesc: 'Soothing botanical body washes and soaps for everyday comfort.',                     icon: Layers },
  { label: 'About / Purpose',  sublabel: 'Brand story & values',    path: '/about',          pageType: 'page', pageSlug: 'about',          defaultTitle: 'Our Purpose — Deepthi Living & Wellness',                   defaultDesc: 'Learn about Deepthi Living & Wellness, our formulations, and commitment to purity.',   icon: FileText },
  { label: 'Sustainability',   sublabel: 'Eco commitments',         path: '/sustainability', pageType: 'page', pageSlug: 'sustainability', defaultTitle: 'Sustainability Commitment — Deepthi Living & Wellness',       defaultDesc: 'Discover our biodegradable ingredients and eco-conscious packaging initiatives.',     icon: Globe },
  { label: 'Wellness Journal', sublabel: 'Blog & articles',         path: '/blog',           pageType: 'page', pageSlug: 'blog',           defaultTitle: 'Wellness Library — Deepthi Living & Wellness',              defaultDesc: 'Guides on natural home care, botanical ingredients, and mindful living.',            icon: BookOpen },
  { label: 'FAQ',              sublabel: 'Common questions',        path: '/faq',            pageType: 'page', pageSlug: 'faq',            defaultTitle: 'Frequently Asked Questions — Deepthi Living & Wellness',    defaultDesc: 'Answers on orders, ingredients, delivery timelines, and returns.',                   icon: HelpCircle },
  { label: 'Contact Us',       sublabel: 'Inquiries & support',     path: '/contact',        pageType: 'page', pageSlug: 'contact',        defaultTitle: 'Contact Our Wellness Team — Deepthi Living & Wellness',     defaultDesc: 'Reach Deepthi Living & Wellness for orders, bulk inquiries, and product support.',   icon: Phone },
  { label: 'Track Order',      sublabel: 'Order tracking portal',   path: '/track',          pageType: 'page', pageSlug: 'track',          defaultTitle: 'Track Your Order — Deepthi Living & Wellness',              defaultDesc: 'Check real-time shipment status and download order invoices.',                      icon: Truck },
  { label: 'Checkout',         sublabel: 'Order checkout',          path: '/checkout',       pageType: 'page', pageSlug: 'checkout',       defaultTitle: 'Checkout — Deepthi Living & Wellness',                      defaultDesc: 'Complete your Deepthi Living order securely online.',                                icon: CreditCard },
]

function buildSeoKey(pageType: string, pageId?: number | null, pageSlug?: string | null): string {
  if (pageType === 'product' || pageType === 'category') {
    return `${pageType}#${pageId ?? 0}`
  }
  if (pageType === 'home') {
    return `home/${pageSlug || 'home'}`
  }
  return `page/${pageSlug || ''}`
}

function stripHtml(html: string | null | undefined): string {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

// ─── Real-Time Yoast / Rank Math Style SEO Evaluator ──────────────────────────
interface AuditItem {
  id: string
  label: string
  detail: string
  status: 'pass' | 'warn' | 'fail'
}

interface SeoAnalysis {
  score: number
  grade: 'Excellent' | 'Good' | 'Needs Work' | 'Not Set'
  items: AuditItem[]
}

function evaluateSeo(params: {
  title: string
  description: string
  keywords: string
  ogImage: string
  focusKeyword: string
  targetKey: string
  allRecords: SeoRecord[]
}): SeoAnalysis {
  const title = params.title.trim()
  const desc = params.description.trim()
  const kwList = params.keywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)
  const focus = (params.focusKeyword || kwList[0] || '').trim().toLowerCase()
  const og = params.ogImage.trim()

  if (!title && !desc && kwList.length === 0 && !og) {
    return {
      score: 0,
      grade: 'Not Set',
      items: [
        { id: 'empty', label: 'No custom SEO configured yet', detail: 'Add a Meta Title and Meta Description to optimize this URL.', status: 'fail' },
      ],
    }
  }

  let score = 0
  const items: AuditItem[] = []

  // 1. Title length (20 pts)
  if (title.length >= 35 && title.length <= 60) {
    score += 20
    items.push({ id: 'title_len', label: 'Meta title length is optimal', detail: `${title.length}/60 characters fits cleanly in Google search results.`, status: 'pass' })
  } else if (title.length > 0 && title.length < 35) {
    score += 11
    items.push({ id: 'title_len', label: 'Meta title is a bit short', detail: `${title.length} chars — aim for 35–60 characters with brand or key benefit.`, status: 'warn' })
  } else if (title.length > 60 && title.length <= 75) {
    score += 12
    items.push({ id: 'title_len', label: 'Meta title may truncate on mobile', detail: `${title.length} chars — keeping it under 60 chars avoids "..." cutoffs.`, status: 'warn' })
  } else if (title.length > 75) {
    score += 6
    items.push({ id: 'title_len', label: 'Meta title is too long', detail: `${title.length} chars — trim below 60 characters for stronger CTR.`, status: 'fail' })
  } else {
    items.push({ id: 'title_len', label: 'Meta title is missing', detail: 'Add a compelling 50–60 character title for search engines.', status: 'fail' })
  }

  // 2. Description length (20 pts)
  if (desc.length >= 110 && desc.length <= 160) {
    score += 20
    items.push({ id: 'desc_len', label: 'Meta description length is optimal', detail: `${desc.length}/160 characters provides rich search snippet context.`, status: 'pass' })
  } else if (desc.length > 0 && desc.length < 110) {
    score += 11
    items.push({ id: 'desc_len', label: 'Meta description could be richer', detail: `${desc.length} chars — 120–160 characters improves search click-through.`, status: 'warn' })
  } else if (desc.length > 160 && desc.length <= 200) {
    score += 12
    items.push({ id: 'desc_len', label: 'Meta description slightly over 160 chars', detail: `${desc.length} chars — Google typically displays up to ~155–160 chars.`, status: 'warn' })
  } else if (desc.length > 200) {
    score += 6
    items.push({ id: 'desc_len', label: 'Meta description is too long', detail: `${desc.length} chars — tighten to 120–160 characters.`, status: 'fail' })
  } else {
    items.push({ id: 'desc_len', label: 'Meta description is missing', detail: 'Write a clear 120–160 character summary with a call to action.', status: 'fail' })
  }

  // 3. Focus keyword in Title (15 pts)
  if (focus) {
    if (title.toLowerCase().includes(focus)) {
      score += 15
      items.push({ id: 'kw_title', label: `Focus keyword "${focus}" in title`, detail: 'Great keyword placement in the primary headline.', status: 'pass' })
    } else {
      score += 5
      items.push({ id: 'kw_title', label: 'Focus keyword missing from title', detail: `Include "${focus}" naturally in the Meta Title.`, status: 'warn' })
    }
  } else {
    score += 5
    items.push({ id: 'kw_title', label: 'Set a Focus Keyword', detail: 'Enter a target search phrase above to check title & snippet relevance.', status: 'warn' })
  }

  // 4. Focus keyword in Description (15 pts)
  if (focus) {
    if (desc.toLowerCase().includes(focus)) {
      score += 15
      items.push({ id: 'kw_desc', label: `Focus keyword "${focus}" in description`, detail: 'Google highlights matching search terms in bold.', status: 'pass' })
    } else {
      score += 5
      items.push({ id: 'kw_desc', label: 'Focus keyword missing from description', detail: `Mention "${focus}" naturally inside the Meta Description.`, status: 'warn' })
    }
  } else {
    score += 5
  }

  // 5. Keywords coverage (10 pts)
  if (kwList.length >= 2 && kwList.length <= 10) {
    score += 10
    items.push({ id: 'kw_count', label: `${kwList.length} meta keywords configured`, detail: 'Well-balanced keyword coverage.', status: 'pass' })
  } else if (kwList.length === 1) {
    score += 6
    items.push({ id: 'kw_count', label: 'Only 1 keyword configured', detail: 'Add 2–6 related comma-separated search keywords.', status: 'warn' })
  } else if (kwList.length > 10) {
    score += 6
    items.push({ id: 'kw_count', label: 'Many keywords listed', detail: `${kwList.length} keywords — keep focus to 3–8 relevant terms.`, status: 'warn' })
  } else {
    items.push({ id: 'kw_count', label: 'Meta keywords empty', detail: 'Add comma-separated keywords for structured coverage.', status: 'fail' })
  }

  // 6. OG / Social Image (10 pts)
  const ogValid = og.length > 0 && /^(https?:\/\/|\/(?!\/))/i.test(og)
  if (ogValid) {
    score += 10
    items.push({ id: 'og_img', label: 'Open Graph social image set', detail: 'WhatsApp, Facebook & X shares will render a rich preview card.', status: 'pass' })
  } else if (og.length > 0) {
    items.push({ id: 'og_img', label: 'Invalid OG image URL format', detail: 'Must start with https://, http://, or a relative / path.', status: 'fail' })
  } else {
    items.push({ id: 'og_img', label: 'No OG / social share image', detail: 'Add an image URL for rich WhatsApp and social previews.', status: 'warn' })
  }

  // 7. Uniqueness across other saved pages (10 pts)
  const dupTitle = title
    ? params.allRecords.find(
        (r) =>
          buildSeoKey(r.page_type, r.page_id, r.page_slug) !== params.targetKey &&
          (r.meta_title || '').trim().toLowerCase() === title.toLowerCase()
      )
    : undefined
  const dupDesc = desc
    ? params.allRecords.find(
        (r) =>
          buildSeoKey(r.page_type, r.page_id, r.page_slug) !== params.targetKey &&
          (r.meta_description || '').trim().toLowerCase() === desc.toLowerCase()
      )
    : undefined

  if (!dupTitle && !dupDesc) {
    score += 10
    items.push({ id: 'unique', label: 'Title & description are unique', detail: 'No duplicate metadata conflicts across your other saved pages.', status: 'pass' })
  } else {
    score += 3
    items.push({
      id: 'unique',
      label: 'Duplicate metadata detected',
      detail: dupTitle
        ? 'Another saved page already uses this exact Meta Title.'
        : 'Another saved page already uses this exact Meta Description.',
      status: 'warn',
    })
  }

  const grade: SeoAnalysis['grade'] =
    score >= 80 ? 'Excellent' : score >= 50 ? 'Good' : 'Needs Work'

  return { score, grade, items }
}

function scoreTone(score: number, grade: SeoAnalysis['grade']) {
  if (grade === 'Not Set') {
    return { text: 'text-slate-500', bg: 'bg-slate-100', border: 'border-slate-200', dot: 'bg-slate-400', stroke: '#94A3B8' }
  }
  if (score >= 80) {
    return { text: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500', stroke: '#059669' }
  }
  if (score >= 50) {
    return { text: 'text-[#926B22]', bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500', stroke: '#D97706' }
  }
  return { text: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-500', stroke: '#DC2626' }
}

// ─── Score Ring ───────────────────────────────────────────────────────────────
function ScoreRing({ score, grade }: { score: number; grade: SeoAnalysis['grade'] }) {
  const tone = scoreTone(score, grade)
  const r = 24
  const circ = 2 * Math.PI * r
  const offset = circ - (Math.max(0, Math.min(100, score)) / 100) * circ

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-14 h-14 shrink-0">
        <svg className="w-14 h-14 -rotate-90" viewBox="0 0 60 60">
          <circle cx="30" cy="30" r={r} fill="none" stroke="#E2E8F0" strokeWidth="5" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-all duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-slate-900 tabular-nums">{score}</span>
        </div>
      </div>
      <div>
        <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border', tone.bg, tone.border, tone.text)}>
          <span className={cn('w-1.5 h-1.5 rounded-full', tone.dot)} />
          {grade}
        </span>
        <p className="text-[11px] text-slate-500 mt-1">Real-time SEO Score</p>
      </div>
    </div>
  )
}

// ─── Main SEO Workspace Page ──────────────────────────────────────────────────
export default function AdminSeoPage() {
  const { toast } = useToast()
  const { settings } = useSettings()
  const brandName = (settings as any)?.brand_name || (settings as any)?.site_name || 'Deepthi Living & Wellness'

  const [seoRecords, setSeoRecords] = useState<SeoRecord[]>([])
  const [products, setProducts] = useState<ApiProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [bundles, setBundles] = useState<Bundle[]>([])
  const [loading, setLoading] = useState(true)

  const [scope, setScope] = useState<ScopeTab>('pages')
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [selectedKey, setSelectedKey] = useState<string>('home/home')

  // Live Form State
  const [focusKeyword, setFocusKeyword] = useState('')
  const [metaTitle, setMetaTitle] = useState('')
  const [metaDescription, setMetaDescription] = useState('')
  const [metaKeywords, setMetaKeywords] = useState('')
  const [ogImage, setOgImage] = useState('')

  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile' | 'social'>('desktop')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [seoList, prodList, catList, bundleList] = await Promise.all([
        seoService.getAll(),
        productService.adminGetAll().catch(() => []),
        categoryService.getAll().catch(() => []),
        bundleService.getAdminAll().catch(() => []),
      ])
      setSeoRecords(seoList)
      setProducts(prodList)
      setCategories(catList)
      setBundles(bundleList)
    } catch {
      toast({ title: 'Failed to load SEO records', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const seoMap = useMemo(() => {
    const map: Record<string, SeoRecord> = {}
    seoRecords.forEach((r) => {
      map[buildSeoKey(r.page_type, r.page_id, r.page_slug)] = r
    })
    return map
  }, [seoRecords])

  // Build unified targets list
  const allTargets = useMemo<SeoTarget[]>(() => {
    const pageTargets: SeoTarget[] = STATIC_PAGES.map((p) => ({
      ...p,
      key: buildSeoKey(p.pageType, null, p.pageSlug),
      scope: 'pages',
      pageId: null,
      defaultImage: (settings as any)?.site_logo || '/images/logo.png',
    }))

    const productTargets: SeoTarget[] = products.map((p) => ({
      key: buildSeoKey('product', p.id, null),
      scope: 'products',
      label: p.name,
      sublabel: p.category ? p.category.replace(/-/g, ' ') : 'Product',
      path: `/products/${p.slug || p.id}`,
      pageType: 'product',
      pageId: p.id,
      pageSlug: null,
      defaultTitle: `${p.name} — ${brandName}`,
      defaultDesc: stripHtml(p.description).slice(0, 160) || `Shop ${p.name} from ${brandName}.`,
      defaultImage: p.image || '',
      icon: ShoppingBag,
    }))

    const categoryTargets: SeoTarget[] = categories.map((c) => ({
      key: buildSeoKey('category', c.id, null),
      scope: 'categories',
      label: c.name,
      sublabel: c.parent_name ? `${c.parent_name} › Subcategory` : 'Category',
      path: `/products?category=${c.slug}`,
      pageType: 'category',
      pageId: c.id,
      pageSlug: null,
      defaultTitle: `${c.name} — ${brandName}`,
      defaultDesc: `Explore natural ${c.name.toLowerCase()} essentials at ${brandName}.`,
      defaultImage: c.image || '',
      icon: Layers,
    }))

    const comboTargets: SeoTarget[] = bundles.map((b) => ({
      key: buildSeoKey('page', null, `combos-${b.slug}`),
      scope: 'combos',
      label: b.name,
      sublabel: `${b.items?.length || 0} items · Combo Pack`,
      path: `/combos/${b.slug}`,
      pageType: 'page',
      pageId: null,
      pageSlug: `combos-${b.slug}`,
      defaultTitle: b.meta_title || `${b.name} — ${brandName}`,
      defaultDesc: b.meta_description || stripHtml(b.description).slice(0, 160) || `Save on ${b.name} combo pack at ${brandName}.`,
      defaultImage: b.image || b.items?.[0]?.product_image || '',
      icon: PackagePlus,
    }))

    return [...pageTargets, ...productTargets, ...categoryTargets, ...comboTargets]
  }, [products, categories, bundles, brandName, settings])

  const selectedTarget = useMemo(
    () => allTargets.find((t) => t.key === selectedKey) || allTargets[0] || null,
    [allTargets, selectedKey]
  )

  const existingRecord = selectedTarget ? seoMap[selectedTarget.key] : undefined

  // Sync editor form whenever target or saved map updates
  useEffect(() => {
    if (!selectedTarget) return
    const rec = seoMap[selectedTarget.key]
    const kws = rec?.meta_keywords ?? ''
    setMetaTitle(rec?.meta_title ?? '')
    setMetaDescription(rec?.meta_description ?? '')
    setMetaKeywords(kws)
    setOgImage(rec?.og_image ?? '')
    const firstKw = kws.split(',').map((s) => s.trim()).filter(Boolean)[0] || ''
    setFocusKeyword(firstKw)
  }, [selectedTarget?.key, existingRecord?.updated_at, existingRecord?.id])

  const isDirty = useMemo(() => {
    if (!selectedTarget) return false
    const rec = seoMap[selectedTarget.key]
    return (
      metaTitle !== (rec?.meta_title ?? '') ||
      metaDescription !== (rec?.meta_description ?? '') ||
      metaKeywords !== (rec?.meta_keywords ?? '') ||
      ogImage !== (rec?.og_image ?? '')
    )
  }, [selectedTarget, seoMap, metaTitle, metaDescription, metaKeywords, ogImage])

  const liveAnalysis = useMemo(
    () =>
      evaluateSeo({
        title: metaTitle,
        description: metaDescription,
        keywords: metaKeywords,
        ogImage,
        focusKeyword,
        targetKey: selectedTarget?.key || '',
        allRecords: seoRecords,
      }),
    [metaTitle, metaDescription, metaKeywords, ogImage, focusKeyword, selectedTarget?.key, seoRecords]
  )

  // Compute saved score for each sidebar row
  const targetScores = useMemo(() => {
    const out: Record<string, SeoAnalysis> = {}
    allTargets.forEach((t) => {
      const rec = seoMap[t.key]
      const kws = rec?.meta_keywords || ''
      const firstKw = kws.split(',').map((s) => s.trim()).filter(Boolean)[0] || ''
      out[t.key] = evaluateSeo({
        title: rec?.meta_title || '',
        description: rec?.meta_description || '',
        keywords: kws,
        ogImage: rec?.og_image || '',
        focusKeyword: firstKw,
        targetKey: t.key,
        allRecords: seoRecords,
      })
    })
    return out
  }, [allTargets, seoMap, seoRecords])

  const scopedTargets = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase()
    return allTargets.filter((t) => {
      if (t.scope !== scope) return false
      if (!q) return true
      return (
        t.label.toLowerCase().includes(q) ||
        t.path.toLowerCase().includes(q) ||
        t.sublabel.toLowerCase().includes(q)
      )
    })
  }, [allTargets, scope, sidebarSearch])

  const configuredPagesCount = useMemo(
    () => allTargets.filter((t) => t.scope === 'pages' && Boolean(seoMap[t.key])).length,
    [allTargets, seoMap]
  )
  const totalPagesCount = useMemo(
    () => allTargets.filter((t) => t.scope === 'pages').length,
    [allTargets]
  )

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTarget) return
    setSaving(true)
    try {
      const saved = await seoService.upsert({
        page_type: selectedTarget.pageType,
        page_id: selectedTarget.pageId,
        page_slug: selectedTarget.pageSlug,
        meta_title: metaTitle.trim() || null,
        meta_description: metaDescription.trim() || null,
        meta_keywords: metaKeywords.trim() || null,
        og_image: ogImage.trim() || null,
      })
      setSeoRecords((prev) => {
        const idx = prev.findIndex((r) => buildSeoKey(r.page_type, r.page_id, r.page_slug) === selectedTarget.key)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = saved
          return next
        }
        return [...prev, saved]
      })
      toast({ title: `SEO updated for ${selectedTarget.label}` })
    } catch (err: any) {
      toast({
        title: err?.response?.data?.message || 'Failed to save SEO',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!existingRecord?.id || !selectedTarget) return
    setDeleting(true)
    try {
      await seoService.delete(existingRecord.id)
      setSeoRecords((prev) => prev.filter((r) => r.id !== existingRecord.id))
      setConfirmDel(false)
      toast({ title: `Cleared custom SEO for ${selectedTarget.label}` })
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  const handleAutoFill = () => {
    if (!selectedTarget) return
    if (!metaTitle.trim()) setMetaTitle(selectedTarget.defaultTitle.slice(0, 60))
    if (!metaDescription.trim()) setMetaDescription(selectedTarget.defaultDesc.slice(0, 160))
    if (!ogImage.trim() && selectedTarget.defaultImage) setOgImage(selectedTarget.defaultImage)
    if (!metaKeywords.trim()) {
      const baseKw = [selectedTarget.label.toLowerCase(), brandName.toLowerCase(), 'natural wellness'].join(', ')
      setMetaKeywords(baseKw)
      if (!focusKeyword) setFocusKeyword(selectedTarget.label.toLowerCase())
    }
  }

  const addFocusToKeywords = () => {
    const fk = focusKeyword.trim()
    if (!fk) return
    const existing = metaKeywords.split(',').map((s) => s.trim()).filter(Boolean)
    if (!existing.some((k) => k.toLowerCase() === fk.toLowerCase())) {
      setMetaKeywords([fk, ...existing].join(', '))
    }
  }

  const appendBrandToTitle = () => {
    const suffix = ` | ${brandName.split('&')[0].trim()}`
    if (!metaTitle.toLowerCase().includes(brandName.split('&')[0].trim().toLowerCase())) {
      setMetaTitle((prev) => `${prev.trim()}${suffix}`.slice(0, 160))
    }
  }

  const resetUnsaved = () => {
    if (!selectedTarget) return
    const rec = seoMap[selectedTarget.key]
    setMetaTitle(rec?.meta_title ?? '')
    setMetaDescription(rec?.meta_description ?? '')
    setMetaKeywords(rec?.meta_keywords ?? '')
    setOgImage(rec?.og_image ?? '')
  }

  const siteHost = typeof window !== 'undefined' ? window.location.host : 'www.deepthiliving.in'
  const serpTitle = metaTitle.trim() || selectedTarget?.defaultTitle || brandName
  const serpDesc = metaDescription.trim() || selectedTarget?.defaultDesc || 'No meta description set yet.'
  const serpUrl = `${siteHost}${selectedTarget?.path || '/'}`
  const passCount = liveAnalysis.items.filter((i) => i.status === 'pass').length
  const warnCount = liveAnalysis.items.filter((i) => i.status === 'warn').length
  const failCount = liveAnalysis.items.filter((i) => i.status === 'fail').length

  const titleLen = metaTitle.trim().length
  const descLen = metaDescription.trim().length
  const titlePct = Math.min(100, Math.round((titleLen / 60) * 100))
  const descPct = Math.min(100, Math.round((descLen / 160) * 100))

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-16 lg:pb-0">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-5 h-[1.5px] bg-[#C59B3E]" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#B8903E]">Admin Panel</span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">SEO Studio</h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Real-time search optimization synced directly to your storefront metadata
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <div className="px-3 py-1.5 rounded-lg bg-white border border-slate-200/90 text-xs font-semibold text-slate-700 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{configuredPagesCount}/{totalPagesCount} Pages Optimized</span>
          </div>
          <button
            type="button"
            onClick={loadAll}
            title="Reload SEO records"
            aria-label="Reload SEO records"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* ── Two-Pane Sidebar + Real-Time SEO Workspace ── */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">

        {/* ── LEFT SIDEBAR: Target Navigator ── */}
        <aside className="w-full lg:w-72 xl:w-80 shrink-0 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          {/* Sidebar Search */}
          <div className="p-3 bg-[#F8FAFC] border-b border-slate-200/80 space-y-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search pages, products, combos…"
                className="w-full h-9 pl-8 pr-3 rounded-lg text-xs bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
              />
            </div>

            {/* Scope Filter Tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/60">
              {([
                { id: 'pages',      label: 'Pages',  count: totalPagesCount },
                { id: 'products',   label: 'Items',  count: products.length },
                { id: 'categories', label: 'Cats',   count: categories.length },
                { id: 'combos',     label: 'Combos', count: bundles.length },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScope(tab.id)}
                  className={cn(
                    'py-1.5 px-1 rounded-md text-[11px] font-semibold transition-all text-center truncate',
                    scope === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sidebar List */}
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            </div>
          ) : scopedTargets.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No {scope} match &ldquo;{sidebarSearch}&rdquo;
            </div>
          ) : (
            <div className="max-h-[340px] lg:max-h-[680px] overflow-y-auto divide-y divide-slate-100">
              {scopedTargets.map((target) => {
                const isActive = selectedTarget?.key === target.key
                const analysis = targetScores[target.key]
                const scoreVal = isActive ? liveAnalysis.score : (analysis?.score ?? 0)
                const gradeVal = isActive ? liveAnalysis.grade : (analysis?.grade ?? 'Not Set')
                const tone = scoreTone(scoreVal, gradeVal)
                const Icon = target.icon

                return (
                  <button
                    key={target.key}
                    type="button"
                    onClick={() => setSelectedKey(target.key)}
                    className={cn(
                      'w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors border-l-[3px]',
                      isActive
                        ? 'bg-amber-50/70 border-l-amber-500'
                        : 'border-l-transparent hover:bg-[#F8FAFC]'
                    )}
                  >
                    <div className={cn(
                      'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border',
                      isActive ? 'bg-amber-100/70 border-amber-200 text-[#926B22]' : 'bg-slate-50 border-slate-200 text-slate-500'
                    )}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-xs font-semibold truncate', isActive ? 'text-slate-900' : 'text-slate-800')}>
                        {target.label}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">{target.path}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums',
                          tone.bg, tone.border, tone.text
                        )}
                      >
                        {gradeVal === 'Not Set' ? '—' : scoreVal}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        {/* ── RIGHT WORKSPACE: Live Editor, SERP Preview & Real-Time Audit ── */}
        {selectedTarget && (
          <form onSubmit={handleSave} className="flex-1 min-w-0 w-full space-y-4">

            {/* Selected Target Header + Save Bar */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <ScoreRing score={liveAnalysis.score} grade={liveAnalysis.grade} />
                  <div className="h-9 w-px bg-slate-200 hidden sm:block" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">{selectedTarget.label}</h2>
                      {isDirty && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 border border-amber-200 text-[#926B22]">
                          Unsaved changes
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs font-mono text-slate-500 truncate">{selectedTarget.path}</span>
                      <a
                        href={selectedTarget.path}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#926B22] hover:underline"
                      >
                        Open live <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleAutoFill}
                    className="h-9 px-3 rounded-lg text-xs font-semibold bg-[#F8FAFC] border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    Auto-Fill Defaults
                  </button>
                  {isDirty && (
                    <button
                      type="button"
                      onClick={resetUnsaved}
                      title="Revert unsaved edits"
                      className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {existingRecord?.id && (
                    <button
                      type="button"
                      onClick={() => setConfirmDel(true)}
                      title="Clear custom SEO"
                      aria-label="Clear custom SEO"
                      className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-red-50 border border-red-200 text-red-600 hover:bg-red-100/70 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    {saving ? 'Saving…' : 'Save SEO'}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Google SERP & Social Preview */}
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[#F8FAFC] border-b border-slate-200/80 flex-wrap">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Live Search &amp; Social Preview
                </p>
                <div className="flex items-center gap-1 bg-slate-200/60 p-0.5 rounded-lg">
                  {([
                    { id: 'desktop', label: 'Google Desktop', Icon: Monitor },
                    { id: 'mobile',  label: 'Mobile',         Icon: Smartphone },
                    { id: 'social',  label: 'Social Share',   Icon: Share2 },
                  ] as const).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewMode(id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
                        previewMode === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <Icon className="w-3 h-3" />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white">
                {previewMode === 'social' ? (
                  <div className="max-w-md border border-slate-200 rounded-xl overflow-hidden bg-[#F8FAFC]">
                    <div className="aspect-[1.91/1] bg-slate-100 flex items-center justify-center overflow-hidden border-b border-slate-200">
                      {ogImage.trim() ? (
                        <img
                          src={ogImage.trim()}
                          alt="OG Preview"
                          className="w-full h-full object-cover"
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-slate-400">
                          <ImageIcon className="w-7 h-7" />
                          <span className="text-[11px]">No OG image set</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 bg-white">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{siteHost}</p>
                      <p className="text-sm font-bold text-slate-900 line-clamp-1 mt-0.5">{serpTitle}</p>
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1">{serpDesc}</p>
                    </div>
                  </div>
                ) : (
                  <div className={cn(
                    'border border-slate-200/80 rounded-xl p-4 bg-[#FDFDFD]',
                    previewMode === 'mobile' ? 'max-w-[360px]' : 'max-w-2xl'
                  )}>
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className="w-5 h-5 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-[10px] font-bold text-[#926B22]">
                        {brandName[0]?.toUpperCase() || 'D'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-800 leading-none">{brandName}</p>
                        <p className="text-[11px] text-emerald-700 truncate mt-0.5">https://{serpUrl}</p>
                      </div>
                    </div>
                    <p className="text-[#1a0dab] text-base sm:text-[18px] font-medium leading-snug line-clamp-1 hover:underline cursor-default">
                      {serpTitle}
                    </p>
                    <p className="text-[#4d5156] text-xs sm:text-[13px] leading-relaxed mt-1 line-clamp-2">
                      {serpDesc}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Editor Fields + Live Audit Checklist */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">

              {/* Form Fields */}
              <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                {/* Focus Keyword */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Focus Keyword (Live Analysis)
                    </label>
                    {focusKeyword.trim() && (
                      <button
                        type="button"
                        onClick={addFocusToKeywords}
                        className="text-[11px] font-semibold text-[#926B22] hover:underline"
                      >
                        + Sync to Meta Keywords
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={focusKeyword}
                    onChange={(e) => setFocusKeyword(e.target.value)}
                    placeholder="e.g. herbal floor cleaner, home care combo"
                    className="w-full h-9 px-3 rounded-lg text-sm bg-[#F8FAFC] border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
                  />
                </div>

                {/* Meta Title */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Meta Title
                    </label>
                    <button
                      type="button"
                      onClick={appendBrandToTitle}
                      className="text-[11px] font-semibold text-[#926B22] hover:underline"
                    >
                      + Append Brand
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={160}
                    value={metaTitle}
                    onChange={(e) => setMetaTitle(e.target.value)}
                    placeholder={selectedTarget.defaultTitle}
                    className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
                  />
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-200',
                          titleLen === 0 ? 'bg-slate-300' : titleLen <= 60 && titleLen >= 35 ? 'bg-emerald-500' : titleLen <= 75 ? 'bg-amber-500' : 'bg-red-500'
                        )}
                        style={{ width: `${titlePct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">Optimal: 35–60 characters</span>
                      <span className={cn('font-mono font-semibold', titleLen > 60 ? 'text-red-600' : titleLen >= 35 ? 'text-emerald-700' : 'text-slate-500')}>
                        {titleLen}/60
                      </span>
                    </div>
                  </div>
                </div>

                {/* Meta Description */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Meta Description
                  </label>
                  <textarea
                    rows={3}
                    maxLength={320}
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    placeholder={selectedTarget.defaultDesc}
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 resize-none"
                  />
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-200',
                          descLen === 0 ? 'bg-slate-300' : descLen <= 160 && descLen >= 110 ? 'bg-emerald-500' : descLen <= 180 ? 'bg-amber-500' : 'bg-red-500'
                        )}
                        style={{ width: `${descPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">Optimal: 110–160 characters</span>
                      <span className={cn('font-mono font-semibold', descLen > 160 ? 'text-red-600' : descLen >= 110 ? 'text-emerald-700' : 'text-slate-500')}>
                        {descLen}/160
                      </span>
                    </div>
                  </div>
                </div>

                {/* Meta Keywords */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Meta Keywords
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={metaKeywords}
                    onChange={(e) => setMetaKeywords(e.target.value)}
                    placeholder="home care, natural floor cleaner, deepthi living"
                    className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Comma-separated keywords (3–8 recommended)</p>
                </div>

                {/* OG / Social Image URL */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      OG / Social Share Image URL
                    </label>
                    {selectedTarget.defaultImage && ogImage !== selectedTarget.defaultImage && (
                      <button
                        type="button"
                        onClick={() => setOgImage(selectedTarget.defaultImage)}
                        className="text-[11px] font-semibold text-[#926B22] hover:underline"
                      >
                        Use {selectedTarget.scope === 'pages' ? 'Site Logo' : 'Item Image'}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={500}
                    value={ogImage}
                    onChange={(e) => setOgImage(e.target.value)}
                    placeholder="https://... or /uploads/..."
                    className="w-full h-9 px-3 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Real-Time Audit Checklist (Yoast / Rank Math style) */}
              <div className="xl:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200/80 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Real-Time SEO Analysis
                  </p>
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    <span className="text-emerald-700">{passCount} Pass</span>
                    {warnCount > 0 && <span className="text-[#926B22]">{warnCount} Tip</span>}
                    {failCount > 0 && <span className="text-red-600">{failCount} Fix</span>}
                  </div>
                </div>

                <div className="p-4 space-y-2.5">
                  {liveAnalysis.items.map((item) => {
                    const StatusIcon =
                      item.status === 'pass'
                        ? CheckCircle2
                        : item.status === 'warn'
                          ? AlertTriangle
                          : XCircle
                    const toneCls =
                      item.status === 'pass'
                        ? 'text-emerald-600'
                        : item.status === 'warn'
                          ? 'text-amber-600'
                          : 'text-red-600'

                    return (
                      <div key={item.id} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
                        <StatusIcon className={cn('w-4 h-4 shrink-0 mt-0.5', toneCls)} />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                          <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">{item.detail}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Confirm delete dialog */}
      <AlertDialog open={confirmDel} onOpenChange={setConfirmDel}>
        <AlertDialogContent data-admin="true" className="bg-white border border-slate-200 shadow-2xl text-slate-900 rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Clear SEO for {selectedTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-600">
              Custom meta tags for this page will be deleted. The storefront will automatically fall back to default page metadata.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-white border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl"
            >
              {deleting ? 'Clearing…' : 'Clear SEO'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
