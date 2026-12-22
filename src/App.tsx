// GA4 — global type safety for window.gtag
declare global {
  interface Window {
    gtag: (...args: any[]) => void;
  }
}

import { useEffect, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { lazyWithPreload } from '@/lib/lazyWithPreload';

import RootLayout from '@/app/layout';
import HomePage from '@/app/page';

const AboutPage = lazyWithPreload(() => import('@/app/about/page'));
const AarviaPage = lazyWithPreload(() => import('@/app/aarvia/page'));
const OrvivPage = lazyWithPreload(() => import('@/app/orviv/page'));
const CheckoutPage = lazyWithPreload(() => import('@/app/checkout/page'));
const ContactPage = lazyWithPreload(() => import('@/app/contact/page'));
const ProductsPage = lazyWithPreload(() => import('@/app/products/page'));
const ProductDetailPage = lazyWithPreload(() => import('@/app/products/detail'));
const BrandDetailPage = lazyWithPreload(() => import('@/app/brands/detail'));
const CombosPage = lazyWithPreload(() => import('@/app/combos/page'));
const ComboDetailPage = lazyWithPreload(() => import('@/app/combos/detail'));
const TrackOrderPage = lazyWithPreload(() => import('@/app/track/page'));
const HairCarePage = lazyWithPreload(() => import('@/app/hair-care/page'));
const BodyCarePage = lazyWithPreload(() => import('@/app/body-care/page'));
const BestSellersPage = lazyWithPreload(() => import('@/app/best-sellers/page'));
const SustainabilityPage = lazyWithPreload(() => import('@/app/sustainability/page'));
const FaqPage = lazyWithPreload(() => import('@/app/faq/page'));
const BlogPage = lazyWithPreload(() => import('@/app/blog/page'));
const BlogDetailPage = lazyWithPreload(() => import('@/app/blog/detail'));
const TermsPage = lazyWithPreload(() => import('@/app/terms/page'));
const PrivacyPage = lazyWithPreload(() => import('@/app/privacy/page'));
const RefundPage = lazyWithPreload(() => import('@/app/refund/page'));

// Admin pages (code-split from public storefront)
const AdminLoginPage = lazyWithPreload(() => import('@/app/admin/login/page'));
const AdminLayout = lazyWithPreload(() => import('@/app/admin/layout'));
const AdminDashboard = lazyWithPreload(() => import('@/app/admin/dashboard/page'));
const AdminProductsPage = lazyWithPreload(() => import('@/app/admin/products/page'));
const AdminProductFormPage = lazyWithPreload(() => import('@/app/admin/products/form-page'));
const AdminBundlesPage = lazyWithPreload(() => import('@/app/admin/bundles/page'));
const AdminBundleFormPage = lazyWithPreload(() => import('@/app/admin/bundles/form-page'));
const AdminOrdersPage = lazyWithPreload(() => import('@/app/admin/orders/page'));
const AdminOrderDetailPage = lazyWithPreload(() => import('@/app/admin/orders/detail'));
const AdminCategoriesPage = lazyWithPreload(() => import('@/app/admin/categories/page'));
const AdminBrandsPage = lazyWithPreload(() => import('@/app/admin/brands/page'));
const AdminSeoPage = lazyWithPreload(() => import('@/app/admin/seo/page'));
const AdminSettingsPage = lazyWithPreload(() => import('@/app/admin/settings/page'));
const AdminPopupPage = lazyWithPreload(() => import('@/app/admin/popup/page'));
const AdminDeliveryPage = lazyWithPreload(() => import('@/app/admin/delivery/page'));
const AdminNotificationsPage = lazyWithPreload(() => import('@/app/admin/notifications/page'));
const AdminReviewsPage = lazyWithPreload(() => import('@/app/admin/reviews/page'));
const AdminCustomersPage = lazyWithPreload(() => import('@/app/admin/customers/page'));
const AdminHeroPage = lazyWithPreload(() => import('@/app/admin/hero/page'));
const AdminLeadsPage = lazyWithPreload(() => import('@/app/admin/leads/page'));
const AdminCouponsPage = lazyWithPreload(() => import('@/app/admin/coupons/page'));
const AdminInventoryPage = lazyWithPreload(() => import('@/app/admin/inventory/page'));
const AdminAccountPage = lazyWithPreload(() => import('@/app/admin/account/page'));
const AdminBlogListPage = lazyWithPreload(() => import('@/app/admin/blog/page'));
const AdminBlogFormPage = lazyWithPreload(() => import('@/app/admin/blog/form-page'));

function RouteLoader() {
  return (
    <div className="min-h-screen bg-[#FDFBF7] relative">
      <div className="fixed top-0 left-0 right-0 h-0.5 bg-[#C8A96B]/20 overflow-hidden z-50">
        <div className="h-full w-1/3 bg-[#1F4D3A] animate-pulse rounded-r-full" />
      </div>
    </div>
  );
}

export default function App() {
  // GA4 — track page views on every SPA route change
  const location = useLocation();
  useEffect(() => {
    if (typeof window.gtag === 'function') {
      window.gtag('config', 'G-Q3R84P7LCB', {
        page_path: location.pathname,
      });
    }
  }, [location]);

  // Warm primary storefront chunks on browser idle for instant route switches
  useEffect(() => {
    const warm = () => {
      ProductsPage.preload().catch(() => {});
      ProductDetailPage.preload().catch(() => {});
      CombosPage.preload().catch(() => {});
      ComboDetailPage.preload().catch(() => {});
      BrandDetailPage.preload().catch(() => {});
      OrvivPage.preload().catch(() => {});
      AarviaPage.preload().catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 350);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
      {/* Public routes */}
      <Route element={<RootLayout><HomePage /></RootLayout>} path="/" />
      <Route path="/about" element={<RootLayout><AboutPage /></RootLayout>} />
      <Route path="/our-story" element={<RootLayout><AboutPage /></RootLayout>} />
      <Route path="/aarvia" element={<RootLayout><AarviaPage /></RootLayout>} />
      <Route path="/orviv" element={<RootLayout><OrvivPage /></RootLayout>} />
      <Route path="/checkout" element={<RootLayout><CheckoutPage /></RootLayout>} />
      <Route path="/contact" element={<RootLayout><ContactPage /></RootLayout>} />
      <Route path="/hair-care" element={<RootLayout><HairCarePage /></RootLayout>} />
      <Route path="/body-care" element={<RootLayout><BodyCarePage /></RootLayout>} />
      <Route path="/best-sellers" element={<RootLayout><BestSellersPage /></RootLayout>} />
      <Route path="/sustainability" element={<RootLayout><SustainabilityPage /></RootLayout>} />
      <Route path="/faq" element={<RootLayout><FaqPage /></RootLayout>} />
      <Route path="/track" element={<RootLayout><TrackOrderPage /></RootLayout>} />
      <Route path="/terms" element={<RootLayout><TermsPage /></RootLayout>} />
      <Route path="/privacy" element={<RootLayout><PrivacyPage /></RootLayout>} />
      <Route path="/refund" element={<RootLayout><RefundPage /></RootLayout>} />
      <Route path="/blog" element={<RootLayout><BlogPage /></RootLayout>} />
      <Route path="/blog/:slug" element={<RootLayout><BlogDetailPage /></RootLayout>} />
      <Route path="/products" element={<RootLayout><ProductsPage /></RootLayout>} />
      <Route path="/shop" element={<RootLayout><ProductsPage /></RootLayout>} />
      <Route path="/products/:slug" element={<RootLayout><ProductDetailPage /></RootLayout>} />
      <Route path="/brands/:slug" element={<RootLayout><BrandDetailPage /></RootLayout>} />
      <Route path="/combos" element={<RootLayout><CombosPage /></RootLayout>} />
      <Route path="/combos/:slug" element={<RootLayout><ComboDetailPage /></RootLayout>} />

      {/* Admin routes */}
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="products/new" element={<AdminProductFormPage />} />
        <Route path="products/:id" element={<AdminProductFormPage />} />
        <Route path="bundles" element={<AdminBundlesPage />} />
        <Route path="bundles/new" element={<AdminBundleFormPage />} />
        <Route path="bundles/:id" element={<AdminBundleFormPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="orders/:id" element={<AdminOrderDetailPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="brands" element={<AdminBrandsPage />} />
        <Route path="seo" element={<AdminSeoPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
        <Route path="popup" element={<AdminPopupPage />} />
        <Route path="delivery" element={<AdminDeliveryPage />} />
        <Route path="notifications" element={<AdminNotificationsPage />} />
        <Route path="reviews" element={<AdminReviewsPage />} />
        <Route path="customers" element={<AdminCustomersPage />} />
        <Route path="hero" element={<AdminHeroPage />} />
        <Route path="leads" element={<AdminLeadsPage />} />
        <Route path="coupons" element={<AdminCouponsPage />} />
        <Route path="inventory" element={<AdminInventoryPage />} />
        <Route path="account" element={<AdminAccountPage />} />
        <Route path="blog" element={<AdminBlogListPage />} />
        <Route path="blog/new" element={<AdminBlogFormPage />} />
        <Route path="blog/:id" element={<AdminBlogFormPage />} />
      </Route>
      </Routes>
    </Suspense>
  );
}
