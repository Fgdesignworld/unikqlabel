'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MessageSquare, Search, X, Phone, Mail, Download,
  RefreshCw, SlidersHorizontal, ChevronLeft, ChevronRight,
  CheckCircle, Star, Flame, Eye,
  Trash2, Users, Calendar,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSettings } from '@/context/settings-context'
import {
  leadService,
  type Lead, type LeadStats, type UpcomingFollowup,
} from '@/services/leadService'
import { fmtDate } from '../orders/shared'
import LeadDetailPanel, {
  WAIcon,
  INQUIRY_LABELS,
  LeadStatusBadge,
  LeadScoreBadge,
} from './LeadDetailPanel'

// ─── Constants ────────────────────────────────────────────────────────────────
const FOLLOWUP_TYPE_META: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
  call:     { label: 'Call',     color: 'text-blue-700',    Icon: Phone         },
  whatsapp: { label: 'WhatsApp', color: 'text-emerald-700', Icon: WAIcon as any },
  email:    { label: 'Email',    color: 'text-purple-700',  Icon: Mail          },
  meeting:  { label: 'Meeting',  color: 'text-[#926B22]',   Icon: Users         },
  note:     { label: 'Note',     color: 'text-slate-600',   Icon: MessageSquare },
}

function fmtDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Today'
  if (index === 1) return 'Tomorrow'
  return new Date(dateStr).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: Icon, color, bg, sub }: {
  label: string; value: number | string; icon: React.ElementType
  color: string; bg: string; sub?: string
}) {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', bg)}>
        <Icon className={cn('w-5 h-5', color)} />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-xl font-bold text-slate-900 tracking-tight tabular-nums leading-tight mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  )
}

// ─── Followup Card (for 7-day tab) ────────────────────────────────────────────
function FollowupCard({ fu, onView }: { fu: UpcomingFollowup; onView: (id: number) => void }) {
  const tm = FOLLOWUP_TYPE_META[fu.type] || FOLLOWUP_TYPE_META.note
  const TIcon = tm.Icon as any
  const waNum = String(fu.phone).replace(/\D/g, '')
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-3 p-4 bg-white border border-slate-200/90 rounded-2xl hover:border-amber-300 transition-colors"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
          <span className="text-xs font-bold text-[#926B22]">{fu.name[0]?.toUpperCase()}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-slate-900">{fu.name}</span>
            <LeadStatusBadge status={fu.status} />
            <LeadScoreBadge score={fu.lead_score} />
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="text-xs text-slate-500">{fu.phone}</span>
            <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold', tm.color)}>
              <TIcon className="w-3 h-3" />{tm.label}
            </span>
            <span className="text-[11px] text-slate-500 bg-slate-100 border border-slate-200/70 px-2 py-0.5 rounded-full">
              {INQUIRY_LABELS[fu.inquiry_type] || fu.inquiry_type}
            </span>
          </div>
        </div>
      </div>

      {/* Notes */}
      <p className="text-xs text-slate-700 leading-relaxed line-clamp-2 bg-[#F8FAFC] rounded-xl px-3 py-2 border border-slate-200/80">
        {fu.notes}
      </p>

      {/* Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <a
          href={`https://wa.me/${waNum}?text=${encodeURIComponent(`Hi ${fu.name}! Following up on your ${INQUIRY_LABELS[fu.inquiry_type] || fu.inquiry_type} inquiry.`)}`}
          target="_blank" rel="noreferrer"
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100/70 transition-colors"
        >
          <WAIcon className="w-3.5 h-3.5" /> WhatsApp
        </a>
        <a
          href={`tel:${fu.phone}`}
          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100/70 transition-colors"
        >
          <Phone className="w-3.5 h-3.5" /> Call
        </a>
        <button
          onClick={() => onView(fu.lead_id)}
          className="ml-auto h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-amber-50 border border-amber-200 text-[#926B22] hover:bg-amber-100/70 transition-colors"
        >
          <Eye className="w-3.5 h-3.5" /> View Lead
        </button>
      </div>
    </motion.div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function AdminLeadsPage() {
  const { settings } = useSettings()
  const [activeTab, setActiveTab] = useState<'leads' | 'followups'>('leads')

  // ── Lead list ──
  const [leads, setLeads] = useState<Lead[]>([])
  const [stats, setStats] = useState<LeadStats | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [scoreFilter, setScoreFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [showFilters, setShowFilters] = useState(false)

  // ── Followups ──
  const [upcoming, setUpcoming] = useState<Record<string, UpcomingFollowup[]>>({})
  const [upcomingLoading, setUpcomingLoading] = useState(true)
  const today = new Date().toISOString().split('T')[0]
  const [activeDayTab, setActiveDayTab] = useState<string>(today)

  // ── Detail / Delete ──
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const PER_PAGE = 20

  // ── Fetchers ──
  const fetchLeads = useCallback(async (p = 1) => {
    setLoading(true)
    try {
      const params: Record<string, string | number> = { page: p, per_page: PER_PAGE }
      if (statusFilter) params.status = statusFilter
      if (scoreFilter) params.lead_score = scoreFilter
      if (typeFilter) params.inquiry_type = typeFilter
      if (search) params.search = search
      const res = await leadService.getAll(params)
      setLeads(res.leads)
      setTotal(res.total)
      setLastPage(res.last_page)
      setPage(res.page)
    } catch {}
    setLoading(false)
  }, [search, statusFilter, scoreFilter, typeFilter])

  const fetchStats = useCallback(async () => {
    setStatsLoading(true)
    try { setStats(await leadService.getStats()) } catch {}
    setStatsLoading(false)
  }, [])

  const fetchUpcoming = useCallback(async () => {
    setUpcomingLoading(true)
    try {
      const data = await leadService.getUpcoming(7)
      setUpcoming(data || {})
    } catch (err) {
      console.error('Failed to fetch upcoming:', err)
      setUpcoming({})
    }
    setUpcomingLoading(false)
  }, [])

  useEffect(() => { fetchLeads(1) }, [fetchLeads])
  useEffect(() => { fetchStats() }, [fetchStats])
  useEffect(() => { fetchUpcoming() }, [fetchUpcoming])

  // Real-time refresh: every 30 seconds to stay updated
  useEffect(() => {
    const interval = setInterval(() => {
      fetchUpcoming()
    }, 30000)
    return () => clearInterval(interval)
  }, [fetchUpcoming])

  // Refresh immediately when switching to follow-ups tab
  useEffect(() => {
    if (activeTab === 'followups') {
      fetchUpcoming()
    }
  }, [activeTab, fetchUpcoming])

  const handleRefreshAll = () => {
    fetchLeads(page); fetchStats(); fetchUpcoming()
  }

  const handleDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await leadService.deleteLead(deleteId)
      setDeleteId(null)
      fetchLeads(page)
      fetchStats()
    } catch {}
    setDeleting(false)
  }

  const handleLeadUpdated = () => {
    fetchLeads(page); fetchStats(); fetchUpcoming()
    if (selectedLead) {
      leadService.getById(selectedLead.id).then(setSelectedLead).catch(() => {})
    }
  }

  const clearFilters = () => { setSearch(''); setStatusFilter(''); setScoreFilter(''); setTypeFilter('') }
  const hasFilters = search || statusFilter || scoreFilter || typeFilter

  // ── 7-day tab data ──
  const days7 = useMemo(() => {
    const result = []
    for (let i = 0; i < 7; i++) {
      const d = new Date()
      d.setDate(d.getDate() + i)
      const dateStr = d.toISOString().split('T')[0]
      const count = (upcoming[dateStr] ?? []).length
      result.push({ date: dateStr, label: fmtDayLabel(dateStr, i), count })
    }
    return result
  }, [upcoming])

  const upcomingTotal = useMemo(() => Object.values(upcoming).reduce((a, b) => a + b.length, 0), [upcoming])
  const activeDayItems = upcoming[activeDayTab] ?? []

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-16 lg:pb-0">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-5 h-[1.5px] bg-[#C59B3E]" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#B8903E]">Admin Panel</span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Leads &amp; Contacts</h1>
          <p className="text-[13px] text-slate-500 mt-0.5">{total} total leads{settings?.brand_name ? ` · ${settings.brand_name}` : ''}</p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <a
            href={leadService.exportUrl()}
            target="_blank" rel="noreferrer"
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          <button
            onClick={handleRefreshAll}
            title="Refresh leads"
            aria-label="Refresh leads"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white hover:bg-slate-50 transition-colors border border-slate-200 text-slate-600"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Stats Row ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Leads" value={statsLoading ? '—' : (stats?.total ?? 0)}           icon={Users}       color="text-[#B8903E]"   bg="bg-amber-50"   />
        <StatCard label="New"         value={statsLoading ? '—' : (stats?.new_count ?? 0)}       icon={Star}        color="text-blue-600"    bg="bg-blue-50"    />
        <StatCard label="Hot Leads"   value={statsLoading ? '—' : (stats?.hot_count ?? 0)}       icon={Flame}       color="text-red-600"     bg="bg-red-50"     />
        <StatCard label="Converted"   value={statsLoading ? '—' : (stats?.converted_count ?? 0)} icon={CheckCircle} color="text-emerald-600" bg="bg-emerald-50" />
        <StatCard
          label="Today"
          value={statsLoading ? '—' : (stats?.today_count ?? 0)}
          icon={Calendar}
          color="text-purple-600"
          bg="bg-purple-50"
          sub={upcomingTotal > 0 ? `${upcomingTotal} follow-up${upcomingTotal !== 1 ? 's' : ''} due` : undefined}
        />
      </div>

      {/* ── Main Tabs Card ── */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">

        {/* Tab header */}
        <div className="flex bg-[#F8FAFC] border-b border-slate-200/80 px-2">
          {([
            { key: 'leads', label: 'All Leads', Icon: Users, badge: total },
            { key: 'followups', label: 'Follow-ups', Icon: Calendar, badge: upcomingTotal },
          ] as const).map(({ key, label, Icon, badge }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold transition-all border-b-2 -mb-px',
                activeTab === key
                  ? 'text-[#926B22] border-amber-500'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              )}
            >
              <Icon className="w-4 h-4" />
              {label}
              {badge > 0 && (
                <span className={cn(
                  'text-[11px] px-2 py-0.5 rounded-full font-semibold tabular-nums',
                  activeTab === key
                    ? 'bg-amber-100 text-[#926B22]'
                    : key === 'followups'
                      ? 'bg-red-50 border border-red-200 text-red-700'
                      : 'bg-slate-200/70 text-slate-600'
                )}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Content: All Leads ── */}
        {activeTab === 'leads' && (
          <div>
            {/* Filters bar */}
            <div className="flex items-center gap-2 p-3.5 flex-wrap bg-[#F8FAFC]/60 border-b border-slate-200/80">
              <div className="relative flex-1 min-w-48">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="search"
                  placeholder="Search name, phone, email…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full h-9 pl-9 pr-4 rounded-lg text-sm bg-white border border-slate-200 text-slate-800 placeholder-slate-400 outline-none focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/10"
                />
              </div>
              <button
                onClick={() => setShowFilters(v => !v)}
                className={cn(
                  'h-9 flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold border transition-colors',
                  showFilters
                    ? 'bg-amber-50 border-amber-300 text-[#926B22]'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
                {hasFilters && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
              </button>
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="h-9 flex items-center gap-1 px-3 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  <X className="w-3.5 h-3.5" /> Clear
                </button>
              )}
            </div>

            {/* Expandable advanced filters */}
            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden border-b border-slate-200/80"
                >
                  <div className="flex flex-wrap gap-4 p-4 bg-[#F8FAFC]">
                    {[
                      { label: 'Status', items: ['', 'new', 'contacted', 'converted', 'closed'], val: statusFilter, set: setStatusFilter, fmt: (s: string) => s || 'All' },
                      { label: 'Score', items: ['', 'hot', 'warm', 'cold'], val: scoreFilter, set: setScoreFilter, fmt: (s: string) => s || 'All' },
                      { label: 'Inquiry Type', items: ['', 'order', 'bulk', 'custom_design', 'support', 'other'], val: typeFilter, set: setTypeFilter, fmt: (s: string) => s ? (INQUIRY_LABELS[s] || s) : 'All' },
                    ].map(group => (
                      <div key={group.label}>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">{group.label}</p>
                        <div className="flex gap-1.5 flex-wrap">
                          {group.items.map(s => (
                            <button
                              key={s}
                              onClick={() => group.set(s)}
                              className={cn(
                                'px-3 py-1 rounded-lg text-xs font-semibold capitalize border transition-all',
                                group.val === s
                                  ? 'bg-amber-50 border-amber-300 text-[#926B22]'
                                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                              )}
                            >
                              {group.fmt(s)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Lead table */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="animate-spin w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full" />
              </div>
            ) : leads.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                <MessageSquare className="w-10 h-10 mb-3 text-slate-300" />
                <p className="font-semibold text-sm text-slate-700">No leads found</p>
                {hasFilters && (
                  <button className="mt-2 text-xs font-semibold text-[#926B22] hover:underline" onClick={clearFilters}>
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* ── Mobile card list (< md) ── */}
                <div className="md:hidden divide-y divide-slate-200/80">
                  {leads.map((lead) => (
                    <div
                      key={lead.id}
                      className="p-4 space-y-3 active:bg-slate-50 transition-colors cursor-pointer"
                      onClick={() => setSelectedLead(lead)}
                    >
                      {/* Row 1: avatar + name + badges */}
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
                          <span className="text-xs font-bold text-[#926B22]">{lead.name[0]?.toUpperCase()}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 leading-tight truncate">{lead.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{lead.phone}</p>
                          {lead.email && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{lead.email}</p>}
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <LeadStatusBadge status={lead.status} />
                            <LeadScoreBadge score={lead.lead_score} />
                            <span className="text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full">
                              {INQUIRY_LABELS[lead.inquiry_type] || lead.inquiry_type}
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500 shrink-0 mt-0.5">{fmtDate(lead.created_at)}</span>
                      </div>
                      {/* Row 2: action buttons */}
                      <div className="flex items-center gap-2 pl-12" onClick={e => e.stopPropagation()}>
                        <a
                          href={`https://wa.me/${String(lead.phone).replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${lead.name}!`)}`}
                          target="_blank" rel="noreferrer"
                          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200"
                        >
                          <WAIcon className="w-3.5 h-3.5" /> WA
                        </a>
                        <a
                          href={`tel:${lead.phone}`}
                          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200"
                        >
                          <Phone className="w-3.5 h-3.5" /> Call
                        </a>
                        <button
                          onClick={() => setSelectedLead(lead)}
                          className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold text-[#926B22] bg-amber-50 border border-amber-200"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          onClick={() => setDeleteId(lead.id)}
                          aria-label={`Delete ${lead.name}`}
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-red-600 bg-red-50 border border-red-200 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── Desktop table (≥ md) ── */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-slate-200/80">
                        {['Lead', 'Inquiry', 'Status', 'Score', 'Date', 'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((lead) => (
                        <tr
                          key={lead.id}
                          className="border-b border-slate-200/70 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                          onClick={() => setSelectedLead(lead)}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
                                <span className="text-xs font-bold text-[#926B22]">{lead.name[0]?.toUpperCase()}</span>
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-slate-900">{lead.name}</p>
                                <p className="text-xs text-slate-500">{lead.phone}</p>
                                {lead.email && (
                                  <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                                    <Mail className="w-3 h-3 text-slate-400" />{lead.email}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs font-medium text-slate-700">{INQUIRY_LABELS[lead.inquiry_type] || lead.inquiry_type}</span>
                          </td>
                          <td className="px-4 py-3"><LeadStatusBadge status={lead.status} /></td>
                          <td className="px-4 py-3"><LeadScoreBadge score={lead.lead_score} /></td>
                          <td className="px-4 py-3">
                            <span className="text-xs text-slate-500 whitespace-nowrap">{fmtDate(lead.created_at)}</span>
                          </td>
                          <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center gap-1.5">
                              <a
                                href={`https://wa.me/${String(lead.phone).replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${lead.name}!`)}`}
                                target="_blank" rel="noreferrer"
                                title="WhatsApp"
                                aria-label={`WhatsApp ${lead.name}`}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-emerald-700 bg-emerald-50 border border-emerald-200/80 hover:bg-emerald-100/70 transition-colors"
                              >
                                <WAIcon className="w-3.5 h-3.5" />
                              </a>
                              <a
                                href={`tel:${lead.phone}`}
                                title="Call"
                                aria-label={`Call ${lead.name}`}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-blue-700 bg-blue-50 border border-blue-200/80 hover:bg-blue-100/70 transition-colors"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                              <button
                                onClick={() => setSelectedLead(lead)}
                                title="View lead details"
                                aria-label={`View ${lead.name}`}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#926B22] bg-amber-50 border border-amber-200/80 hover:bg-amber-100/70 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteId(lead.id)}
                                title="Delete lead"
                                aria-label={`Delete ${lead.name}`}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-red-600 bg-red-50 border border-red-200/80 hover:bg-red-100/70 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Pagination */}
            {lastPage > 1 && (
              <div className="flex items-center justify-between px-4 py-3 bg-[#F8FAFC] border-t border-slate-200/80">
                <p className="text-xs font-medium text-slate-500">Page {page} of {lastPage}</p>
                <div className="flex gap-1.5">
                  <button
                    disabled={page <= 1}
                    onClick={() => fetchLeads(page - 1)}
                    aria-label="Previous page"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors text-slate-600"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    disabled={page >= lastPage}
                    onClick={() => fetchLeads(page + 1)}
                    aria-label="Next page"
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 transition-colors text-slate-600"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Content: Follow-ups (7 days) ── */}
        {activeTab === 'followups' && (
          <div>
            {/* 7-day strip */}
            <div className="flex gap-2 p-4 overflow-x-auto bg-[#F8FAFC]/60 border-b border-slate-200/80 scrollbar-none">
              {days7.map((day) => {
                const isActive = activeDayTab === day.date
                const hasDue = day.count > 0
                return (
                  <button
                    key={day.date}
                    onClick={() => setActiveDayTab(day.date)}
                    className={cn(
                      'flex flex-col items-center px-4 py-2.5 rounded-xl shrink-0 border transition-all min-w-[84px]',
                      isActive
                        ? 'bg-amber-50 border-amber-300 text-[#926B22]'
                        : hasDue
                          ? 'bg-white border-slate-200 text-slate-700 hover:border-amber-300'
                          : 'bg-[#F8FAFC] border-slate-200/80 text-slate-500 hover:text-slate-700 hover:border-slate-300'
                    )}
                  >
                    <span className="text-[11px] font-semibold whitespace-nowrap">{day.label}</span>
                    <span
                      className={cn(
                        'mt-1.5 min-w-[22px] h-5 rounded-full flex items-center justify-center text-[11px] font-bold px-1.5 tabular-nums',
                        isActive
                          ? 'bg-amber-500 text-slate-950'
                          : hasDue
                            ? 'bg-red-50 border border-red-200 text-red-700'
                            : 'text-slate-400'
                      )}
                    >
                      {day.count}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Followup list with refresh */}
            <div className="p-4">
              <div className="flex items-center justify-between mb-4">
                <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">
                  {activeDayItems.length} follow-up{activeDayItems.length !== 1 ? 's' : ''} · {days7.find(d => d.date === activeDayTab)?.label ?? activeDayTab}
                </p>
                <button
                  onClick={fetchUpcoming}
                  disabled={upcomingLoading}
                  aria-label="Refresh follow-ups"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition-colors text-slate-600"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', upcomingLoading && 'animate-spin')} />
                </button>
              </div>

              {upcomingLoading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full" />
                </div>
              ) : activeDayItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                  <Calendar className="w-10 h-10 mb-3 text-slate-300" />
                  <p className="font-semibold text-sm text-slate-700">No follow-ups scheduled</p>
                  <p className="text-xs text-slate-500 mt-1">for {days7.find(d => d.date === activeDayTab)?.label ?? activeDayTab}</p>
                  <p className="text-[11px] text-slate-400 mt-2">Add a follow-up with a next date from any Lead detail panel</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeDayItems.map(fu => (
                    <FollowupCard
                      key={fu.id}
                      fu={fu}
                      onView={(id) => {
                        const existing = leads.find(l => l.id === id)
                        if (existing) { setSelectedLead(existing); return }
                        leadService.getById(id).then(setSelectedLead).catch(() => {})
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Lead Detail Panel ── */}
      <AnimatePresence>
        {selectedLead && (
          <LeadDetailPanel
            lead={selectedLead}
            onClose={() => setSelectedLead(null)}
            onUpdated={handleLeadUpdated}
          />
        )}
      </AnimatePresence>

      {/* ── Delete Confirm ── */}
      <AnimatePresence>
        {deleteId && (
          <motion.div
            data-admin="true"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setDeleteId(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }}
              onClick={e => e.stopPropagation()}
              className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full shadow-2xl"
            >
              <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center mb-4">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Delete Lead?</h3>
              <p className="text-sm text-slate-600 mb-5">This action cannot be undone.</p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setDeleteId(null)}
                  className="flex-1 h-10 rounded-xl text-sm font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex-1 h-10 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-60 transition-colors"
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
