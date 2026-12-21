// GA4 — global type safety for window.gtag
declare global {
  interface Window {
    gtag: (...args: any[]) => void;
  }
}

import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';

import RootLayout from '@/app/layout';
import HomePage from '@/app/page';

const AboutPage = lazy(() => import('@/app/about/page'));
const AarviaPage = lazy(() => import('@/app/aarvia/page'));
const OrvivPage = lazy(() => import('@/app/orviv/page'));
const CheckoutPage = lazy(() => import('@/app/checkout/page'));
const ContactPage = lazy(() => import('@/app/contact/page'));
const ProductsPage = lazy(() => import('@/app/products/page'));
const ProductDetailPage = lazy(() => import('@/app/products/detail'));
const TrackOrderPage = lazy(() => import('@/app/track/page'));
const HairCarePage = lazy(() => import('@/app/hair-care/page'));
const BodyCarePage = lazy(() => import('@/app/body-care/page'));
const BestSellersPage = lazy(() => import('@/app/best-sellers/page'));
const SustainabilityPage = lazy(() => import('@/app/sustainability/page'));
const FaqPage = lazy(() => import('@/app/faq/page'));
const BlogPage = lazy(() => import('@/app/blog/page'));
const BlogDetailPage = lazy(() => import('@/app/blog/detail'));
const TermsPage = lazy(() => import('@/app/terms/page'));
const PrivacyPage = lazy(() => import('@/app/privacy/page'));
const RefundPage = lazy(() => import('@/app/refund/page'));

// Admin pages (code-split from public storefront)
const AdminLoginPage = lazy(() => import('@/app/admin/login/page'));
const AdminLayout = lazy(() => import('@/app/admin/layout'));
const AdminDashboard = lazy(() => import('@/app/admin/dashboard/page'));
const AdminProductsPage = lazy(() => import('@/app/admin/products/page'));
const AdminProductFormPage = lazy(() => import('@/app/admin/products/form-page'));
const AdminOrdersPage = lazy(() => import('@/app/admin/orders/page'));
const AdminCategoriesPage = lazy(() => import('@/app/admin/categories/page'));
const AdminSeoPage = lazy(() => import('@/app/admin/seo/page'));
const AdminSettingsPage = lazy(() => import('@/app/admin/settings/page'));
const AdminPopupPage = lazy(() => import('@/app/admin/popup/page'));
const AdminDeliveryPage = lazy(() => import('@/app/admin/delivery/page'));
const AdminNotificationsPage = lazy(() => import('@/app/admin/notifications/page'));
const AdminReviewsPage = lazy(() => import('@/app/admin/reviews/page'));
const AdminCustomersPage = lazy(() => import('@/app/admin/customers/page'));
const AdminHeroPage = lazy(() => import('@/app/admin/hero/page'));
const AdminLeadsPage = lazy(() => import('@/app/admin/leads/page'));
const AdminCouponsPage = lazy(() => import('@/app/admin/coupons/page'));
const AdminInventoryPage = lazy(() => import('@/app/admin/inventory/page'));
const AdminAccountPage = lazy(() => import('@/app/admin/account/page'));
const AdminBlogListPage = lazy(() => import('@/app/admin/blog/page'));
const AdminBlogFormPage = lazy(() => import('@/app/admin/blog/form-page'));

function RouteLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FDFBF7]">
      <div className="w-7 h-7 border-2 border-[#C8A96B] border-t-transparent rounded-full animate-spin" />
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

      {/* Admin routes */}
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="products/new" element={<AdminProductFormPage />} />
        <Route path="products/:id" element={<AdminProductFormPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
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
