import React, { useState, useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';

// Components
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { SearchOverlay } from './components/SearchOverlay';
import { FloatingWhatsApp } from './components/FloatingWhatsApp';
import { LoadingScreen } from './components/LoadingScreen';
import { CookieConsentBanner } from './components/CookieConsentBanner';

// Primary Storefront Pages (eager for instant entry)
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';

// Secondary Customer Pages (lazy-loaded to shrink initial bundle)
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const CreateFragrancePage = lazy(() => import('./pages/CreateFragrancePage').then((m) => ({ default: m.CreateFragrancePage })));
const CartPage = lazy(() => import('./pages/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const PhonePeCallbackPage = lazy(() => import('./pages/PhonePeCallbackPage').then((m) => ({ default: m.PhonePeCallbackPage })));
const OrderSuccessPage = lazy(() => import('./pages/OrderSuccessPage').then((m) => ({ default: m.OrderSuccessPage })));
const WishlistPage = lazy(() => import('./pages/WishlistPage').then((m) => ({ default: m.WishlistPage })));
const AccountPage = lazy(() => import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage })));
const ShippingPolicyPage = lazy(() => import('./pages/ShippingPolicyPage').then((m) => ({ default: m.ShippingPolicyPage })));
const RefundPolicyPage = lazy(() => import('./pages/RefundPolicyPage').then((m) => ({ default: m.RefundPolicyPage })));
const PrivacyPolicyPage = lazy(() => import('./pages/PolicyPages').then((m) => ({ default: m.PrivacyPolicyPage })));
const TermsPage = lazy(() => import('./pages/PolicyPages').then((m) => ({ default: m.TermsPage })));
const DataDeletionPage = lazy(() => import('./pages/DataDeletionPage').then((m) => ({ default: m.DataDeletionPage })));
const UnsubscribePage = lazy(() => import('./pages/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage })));
const LicensesPage = lazy(() => import('./pages/LicensesPage').then((m) => ({ default: m.LicensesPage })));

// Admin System (lazy-loaded so public shoppers don't download admin code)
const AdminLayout = lazy(() => import('./admin/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const AdminDashboard = lazy(() => import('./admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminProducts = lazy(() => import('./admin/AdminProducts').then((m) => ({ default: m.AdminProducts })));
const AdminCategories = lazy(() => import('./admin/AdminCategories').then((m) => ({ default: m.AdminCategories })));
const AdminOrders = lazy(() => import('./admin/AdminOrders').then((m) => ({ default: m.AdminOrders })));
const AdminCoupons = lazy(() => import('./admin/AdminCoupons').then((m) => ({ default: m.AdminCoupons })));
const AdminSubscribers = lazy(() => import('./admin/AdminSubscribers').then((m) => ({ default: m.AdminSubscribers })));
const AdminTeam = lazy(() => import('./admin/AdminTeam').then((m) => ({ default: m.AdminTeam })));
const AdminSettings = lazy(() => import('./admin/AdminSettings').then((m) => ({ default: m.AdminSettings })));
const AdminHomepage = lazy(() => import('./admin/AdminHomepage').then((m) => ({ default: m.AdminHomepage })));
const AdminPages = lazy(() => import('./admin/AdminPages').then((m) => ({ default: m.AdminPages })));
const AdminReviews = lazy(() => import('./admin/AdminReviews').then((m) => ({ default: m.AdminReviews })));
const AdminSignature = lazy(() => import('./admin/AdminSignature').then((m) => ({ default: m.AdminSignature })));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })));

const RouteFallback: React.FC = () => (
  <div className="min-h-[50vh] flex items-center justify-center bg-white">
    <div className="w-6 h-6 border-2 border-black border-t-transparent rounded-full animate-spin" />
  </div>
);

// Helper to scroll to top on route navigation
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

// Main App Container to manage Customer layout vs Admin layout
const MainContent: React.FC = () => {
  const location = useLocation();
  const isAdminLoginRoute = location.pathname === '/admin/login';
  const isAdminRoute = location.pathname.startsWith('/admin') && !isAdminLoginRoute;
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  return (
    <>
      <ScrollToTop />

      {isAdminLoginRoute ? (
        <Suspense fallback={<RouteFallback />}>
          <AdminLoginPage />
        </Suspense>
      ) : isAdminRoute ? (
        // Completely Separate Protected Admin Layout
        <Suspense fallback={<RouteFallback />}>
          <AdminLayout>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/products" element={<AdminProducts />} />
                <Route path="/admin/categories" element={<AdminCategories />} />
                <Route path="/admin/orders" element={<AdminOrders />} />
                <Route path="/admin/coupons" element={<AdminCoupons />} />
                <Route path="/admin/subscribers" element={<AdminSubscribers />} />
                <Route path="/admin/homepage" element={<AdminHomepage />} />
                <Route path="/admin/signature" element={<AdminSignature />} />
                <Route path="/admin/pages" element={<AdminPages />} />
                <Route path="/admin/reviews" element={<AdminReviews />} />
                <Route path="/admin/team" element={<AdminTeam />} />
                <Route path="/admin/settings" element={<AdminSettings />} />
                <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
              </Routes>
            </Suspense>
          </AdminLayout>
        </Suspense>
      ) : (
        // Public Luxury Customer Layout
        <div className="min-h-screen flex flex-col bg-white text-black selection:bg-black selection:text-white">
          {/* Accessible Skip Link */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-black focus:text-white focus:rounded-sm focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-black text-xs font-semibold uppercase tracking-wider"
          >
            Skip to main content
          </a>

          <LoadingScreen />
          <Header onOpenSearch={() => setIsSearchOpen(true)} />
          <SearchOverlay isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
          <CartDrawer />
          <FloatingWhatsApp />
          <CookieConsentBanner />

          <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/shop" element={<ShopPage />} />
                <Route path="/product/:slug" element={<ProductDetailPage />} />
                <Route path="/categories" element={<CategoriesPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/create" element={<CreateFragrancePage />} />
                <Route path="/create-your-fragrance" element={<CreateFragrancePage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/phonepe-callback" element={<PhonePeCallbackPage />} />
                <Route path="/order-success/:orderNumber" element={<OrderSuccessPage />} />
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />
                <Route path="/shipping" element={<ShippingPolicyPage />} />
                <Route path="/shipping-policy" element={<ShippingPolicyPage />} />
                <Route path="/refund" element={<RefundPolicyPage />} />
                <Route path="/refund-policy" element={<RefundPolicyPage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/terms-and-conditions" element={<TermsPage />} />
                <Route path="/data-deletion" element={<DataDeletionPage />} />
                <Route path="/unsubscribe" element={<UnsubscribePage />} />
                <Route path="/licenses" element={<LicensesPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>

          <Footer />
        </div>
      )}
    </>
  );
};

export const App: React.FC = () => {
  return (
    <Router>
      <AuthProvider>
        <SettingsProvider>
          <CartProvider>
            <WishlistProvider>
              <MainContent />
            </WishlistProvider>
          </CartProvider>
        </SettingsProvider>
      </AuthProvider>
    </Router>
  );
};

export default App;
