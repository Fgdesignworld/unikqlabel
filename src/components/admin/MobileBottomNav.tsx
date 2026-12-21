'use client'

import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Package, ShoppingCart, Bell, User } from 'lucide-react'
import { cn } from '@/lib/utils'
import { authService } from '@/services/authService'

interface MobileBottomNavProps {
  adminName?: string
  unreadCount?: number
  pendingOrderCount?: number
}

export function MobileBottomNav({ adminName, unreadCount = 0, pendingOrderCount = 0 }: MobileBottomNavProps) {
  const location = useLocation()
  const navigate = useNavigate()

  const items = [
    { path: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { path: '/admin/products', icon: Package, label: 'Products' },
    { path: '/admin/orders', icon: ShoppingCart, label: 'Orders', badge: pendingOrderCount, badgeTone: 'orders' as const },
    { path: '/admin/notifications', icon: Bell, label: 'Alerts', badge: unreadCount, badgeTone: 'alerts' as const },
  ]

  const handleProfile = async () => {
    if (confirm('Sign out of admin panel?')) {
      try {
        await authService.logout()
      } catch {}
      navigate('/admin/login')
    }
  }

  const isActive = (path: string) => location.pathname === path ||
    (path !== '/admin/dashboard' && location.pathname.startsWith(path))

  return (
    <nav
      aria-label="Admin mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-2xl border-t border-slate-200/80 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
    >
      <div className="flex items-center justify-around px-1 py-1.5">
        {items.map(item => {
          const active = isActive(item.path)
          const hasBadge = typeof item.badge === 'number' && item.badge > 0
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={active ? 'page' : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl transition-colors duration-150 min-w-[60px] min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]",
                active
                  ? "text-[#9A7426]"
                  : "text-slate-500 hover:text-slate-800 active:scale-95"
              )}
            >
              <div className={cn(
                "relative p-1.5 rounded-xl transition-colors duration-150",
                active ? "bg-amber-50 border border-amber-200/70 text-[#B8903E]" : ""
              )}>
                <item.icon className="w-5 h-5" />
                {hasBadge && (
                  <span
                    className={cn(
                      "absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-white text-[10px] font-bold leading-none tabular-nums rounded-full ring-2 ring-white shadow-xs",
                      item.badgeTone === 'orders' ? "bg-rose-600" : "bg-amber-700"
                    )}
                  >
                    {item.badge! > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className={cn(
                "text-[10px] font-bold tracking-wide leading-none",
                active ? "text-[#9A7426]" : "text-slate-500"
              )}>
                {item.label}
              </span>
            </Link>
          )
        })}

        {/* Profile / Sign Out */}
        <button
          type="button"
          onClick={handleProfile}
          aria-label="Profile and sign out"
          className="relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl transition-colors duration-150 min-w-[60px] min-h-[48px] text-slate-500 hover:text-slate-800 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A45C]"
        >
          <div className="w-7 h-7 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-[#9A7426] text-xs font-black">
            {adminName?.charAt(0)?.toUpperCase() || 'A'}
          </div>
          <span className="text-[10px] font-bold tracking-wide leading-none text-slate-500">Profile</span>
        </button>
      </div>
    </nav>
  )
}
