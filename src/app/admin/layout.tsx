'use client'

import { useState, useEffect } from 'react'
import { useNavigate, Link, Outlet, useLocation } from 'react-router-dom'
import { authService, type AdminUser } from '@/services/authService'
import { orderService } from '@/services/orderService'
import { Package, ShoppingCart, LogOut, LayoutDashboard, Menu, X, Tag, Award, Globe, Settings, Megaphone, Truck, Bell, Star, Layers, Users, MessageSquare, Ticket, Boxes, ShieldCheck, BookOpen, PackagePlus } from 'lucide-react'
import { Toaster } from '@/components/ui/toaster'
import { NotificationBell } from '@/components/admin/NotificationBell'
import { MobileBottomNav } from '@/components/admin/MobileBottomNav'
import { SharedLogo } from '@/components/shared-logo'
import { OrdersRefreshProvider, useOrdersRefresh } from '@/context/orders-refresh-context'
import { useTheme } from '@/context/theme-context'

export default function AdminLayout() {
  return (
    <OrdersRefreshProvider>
      <AdminLayoutContent />
    </OrdersRefreshProvider>
  )
}

function AdminLayoutContent() {
  const navigate = useNavigate()
  const location = useLocation()
  const { refreshKey } = useOrdersRefresh()
  const { theme } = useTheme()   // track so we can re-override when user toggles
  const [admin, setAdmin] = useState<AdminUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0)

  // ── Always force WHITE premium theme while inside admin ──────────────────
  // Depends on `theme` so it re-fires whenever the user toggles, overriding back.
  useEffect(() => {
    const html = document.documentElement
    const lightVars: Record<string, string> = {
      '--surface-page': '#F4F6FB',
      '--surface-card': '#FFFFFF',
      '--surface-alt':  '#EEF1F8',
      '--text-primary': '#0F172A',
      '--text-muted':   'rgba(15,23,42,0.65)',
      '--text-dim':     'rgba(15,23,42,0.55)',
      '--text-subtle':  'rgba(15,23,42,0.50)',
      '--text-faint':   'rgba(15,23,42,0.45)',
      '--text-ghost':   'rgba(15,23,42,0.35)',
      '--text-trace':   'rgba(15,23,42,0.30)',
    }
    html.setAttribute('data-theme', 'light')
    html.style.colorScheme = 'light'
    html.classList.remove('dark')
    Object.entries(lightVars).forEach(([k, v]) => html.style.setProperty(k, v))

    return () => {
      // Restore the user's saved preference when navigating away from admin
      const saved = (localStorage.getItem('koffeekup-theme') || 'dark') as 'light' | 'dark'
      html.setAttribute('data-theme', saved)
      html.style.colorScheme = saved === 'dark' ? 'dark' : 'light'
      if (saved === 'dark') { html.classList.add('dark') }
      if (saved === 'dark') {
        const darkVars: Record<string, string> = {
          '--surface-page': '#0D0D0D',
          '--surface-card': '#111111',
          '--surface-alt':  '#1a1a1a',
          '--text-primary': '#F5F0E8',
          '--text-muted':   'rgba(245,240,232,0.65)',
          '--text-dim':     'rgba(245,240,232,0.55)',
          '--text-subtle':  'rgba(245,240,232,0.50)',
          '--text-faint':   'rgba(245,240,232,0.45)',
          '--text-ghost':   'rgba(245,240,232,0.35)',
          '--text-trace':   'rgba(245,240,232,0.30)',
        }
        Object.entries(darkVars).forEach(([k, v]) => html.style.setProperty(k, v))
      } else {
        Object.entries(lightVars).forEach(([k, v]) => html.style.setProperty(k, v))
      }
    }
  }, [theme]) // re-run whenever ThemeContext tries to change theme

  useEffect(() => {
    checkAuth()
  }, [])

  // Fetch pending orders count on mount and periodically refresh
  // Also refresh when refreshKey changes (triggered by orders page updates)
  useEffect(() => {
    const fetchPendingCount = async () => {
      try {
        const analytics = await orderService.getAnalytics()
        setPendingOrdersCount(analytics?.by_status?.pending || 0)
      } catch {
        // silently fail
      }
    }
    fetchPendingCount()
    // Refresh every 30 seconds
    const interval = setInterval(fetchPendingCount, 30000)
    return () => clearInterval(interval)
  }, [refreshKey])

  const checkAuth = async () => {
    try {
      const result = await authService.getStatus()
      if (result.authenticated && result.admin) {
        setAdmin(result.admin)
      } else {
        navigate('/admin/login', { replace: true })
      }
    } catch {
      navigate('/admin/login', { replace: true })
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    try {
      await authService.logout()
    } catch {}
    navigate('/admin/login', { replace: true })
  }

  if (loading) {
    return (
      <div data-admin="true" className="min-h-screen flex items-center justify-center" style={{ background: '#F4F6FB' }}>
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin w-9 h-9 border-2 border-[#C9A45C] border-t-transparent rounded-full" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Loading Admin</p>
        </div>
      </div>
    )
  }

  const navItems = [
    { path: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/admin/hero', icon: Layers, label: 'Hero Slides' },
    { path: '/admin/products', icon: Package, label: 'Products' },
    { path: '/admin/bundles', icon: PackagePlus, label: 'Combo Packs' },
    { path: '/admin/brands', icon: Award, label: 'Brands' },
    { path: '/admin/categories', icon: Tag, label: 'Categories' },
    { path: '/admin/blog', icon: BookOpen, label: 'Blog' },
    { path: '/admin/orders', icon: ShoppingCart, label: 'Orders' },
    { path: '/admin/customers', icon: Users, label: 'Customers' },
    { path: '/admin/leads', icon: MessageSquare, label: 'Leads' },
    { path: '/admin/popup', icon: Megaphone, label: 'Popup' },
    { path: '/admin/delivery', icon: Truck, label: 'Delivery' },
    { path: '/admin/coupons', icon: Ticket, label: 'Coupons' },
    { path: '/admin/inventory', icon: Boxes, label: 'Inventory' },
    { path: '/admin/reviews', icon: Star, label: 'Reviews' },
    { path: '/admin/notifications', icon: Bell, label: 'Notifications' },
    { path: '/admin/seo', icon: Globe, label: 'SEO' },
    { path: '/admin/settings', icon: Settings, label: 'Settings' },
    { path: '/admin/account', icon: ShieldCheck, label: 'Account' },
  ]

  const pathSegments = location.pathname.split('/').filter(Boolean)
  const lastSeg = pathSegments[pathSegments.length - 1] || 'Dashboard'
  const parentSeg = pathSegments[pathSegments.length - 2] || ''
  const pageTitle = (() => {
    if (lastSeg === 'bundles') return 'Combo Packs'
    if (lastSeg === 'brands') return 'Brands'
    if (lastSeg === 'new' && parentSeg === 'bundles') return 'Create Combo Pack'
    if (/^\d+$/.test(lastSeg)) {
      if (parentSeg === 'bundles') return 'Edit Combo Pack'
      if (parentSeg === 'products') return 'Edit Product'
      if (parentSeg === 'blog') return 'Edit Blog Post'
      if (parentSeg === 'orders') return 'Order Details'
      return parentSeg || 'Details'
    }
    return lastSeg
  })()

  return (
    <div data-admin="true" className="min-h-screen flex" style={{ background: '#F4F6FB' }}>
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-60 w-60 bg-white border-r border-slate-200 transform transition-transform duration-300 lg:translate-x-0 flex flex-col shadow-[1px_0_16px_rgba(15,23,42,0.05)] ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Pinned header - Logo only */}
        <div className="flex items-center justify-between px-4 py-1.5 border-b border-slate-100 shrink-0">
          <Link to="/admin/dashboard" className="flex items-center group">
            <SharedLogo variant="admin" size="md" showLabel={false} />
          </Link>
          <button onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" className="lg:hidden text-slate-400 hover:text-slate-700 transition-colors p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable nav */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/')
            return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-all duration-150 border ${
                isActive
                  ? 'bg-amber-50 text-[#926B22] border-amber-200/80 font-semibold shadow-2xs'
                  : 'border-transparent text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <item.icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#B8903E]' : 'text-slate-400'}`} />
              <span className="flex-1 truncate">{item.label}</span>
              {item.path === '/admin/notifications' && unreadNotifications > 0 && (
                <span
                  aria-label={`${unreadNotifications} unread notifications`}
                  className="min-w-[20px] h-[18px] px-1.5 inline-flex items-center justify-center bg-amber-100 text-amber-900 border border-amber-300/70 text-[10px] font-bold leading-none tabular-nums rounded-full"
                >
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
              {item.path === '/admin/orders' && pendingOrdersCount > 0 && (
                <span
                  aria-label={`${pendingOrdersCount} pending orders`}
                  className="min-w-[20px] h-[18px] px-1.5 inline-flex items-center justify-center bg-rose-50 text-rose-700 border border-rose-200/90 text-[10px] font-bold leading-none tabular-nums rounded-full"
                >
                  {pendingOrdersCount > 99 ? '99+' : pendingOrdersCount}
                </span>
              )}
            </Link>
            )
          })}
        </nav>

        {/* Pinned footer */}
        <div className="shrink-0 px-2.5 py-2 border-t border-slate-100 space-y-1.5">
          {/* User Profile */}
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-[#F8FAFC] border border-slate-200/70">
            <div className="w-7 h-7 bg-amber-100 rounded-lg flex items-center justify-center text-[#926B22] text-xs font-bold border border-amber-200/70 shrink-0">
              {admin?.name?.charAt(0) || 'A'}
            </div>
            <div className="min-w-0">
              <p className="text-slate-900 text-xs font-semibold truncate leading-tight">{admin?.name}</p>
              <p className="text-slate-500 text-[11px] truncate leading-tight">{admin?.email}</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-2.5 py-1.5 text-rose-600 text-xs font-semibold rounded-lg border border-transparent hover:bg-rose-50 hover:border-rose-200/70 transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-slate-900/30 z-59 lg:hidden backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main */}
      <div className="flex-1 lg:ml-60 min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-40 h-14 bg-white border-b border-slate-200/90 px-4 md:px-6 flex items-center justify-between shadow-[0_1px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu" className="lg:hidden text-slate-600 hover:text-slate-900 transition-colors p-1.5 rounded-lg hover:bg-slate-100 border border-slate-200/80">
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-[15px] font-bold text-slate-900 tracking-tight capitalize">
              {pageTitle}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {/* Notification Bell */}
            <NotificationBell onUnreadChange={setUnreadNotifications} />
          </div>
        </header>

        <main className="p-3.5 md:p-5 pb-24 lg:pb-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav adminName={admin?.name} unreadCount={unreadNotifications} pendingOrderCount={pendingOrdersCount} />

      <Toaster />
    </div>
  )
}
