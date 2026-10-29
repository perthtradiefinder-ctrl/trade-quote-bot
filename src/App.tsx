import { PasswordRecoveryPage } from "./pages/PasswordRecoveryPage";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { LoadingBlock } from "./components/ui";
import { useAuth } from "./features/auth/AuthProvider";
import { AppShell } from "./layouts/AppShell";
import { BrandingPage } from "./pages/BrandingPage";
import { CustomerDetailPage } from "./pages/CustomerDetailPage";
import { CustomerResponsePage } from "./pages/CustomerResponsePage";
import { CustomerFormPage } from "./pages/CustomerFormPage";
import { CustomersPage } from "./pages/CustomersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DescribeJobPage } from "./pages/DescribeJobPage";
import { JobDetailPage } from "./pages/JobDetailPage";
import { JobFormPage } from "./pages/JobFormPage";
import { LoginPage } from "./pages/LoginPage";
import { MakeoverPage } from "./pages/MakeoverPage";
import { MorePage } from "./pages/MorePage";
import { NewQuotePage } from "./pages/NewQuotePage";
import { PriceBookItemFormPage } from "./pages/PriceBookItemFormPage";
import { PriceBookPage } from "./pages/PriceBookPage";
import { QuoteBuilderPage } from "./pages/QuoteBuilderPage";
import { QuoteDeskPage } from "./pages/QuoteDeskPage";
import { QuoteDetailPage } from "./pages/QuoteDetailPage";
import { QuotesPage } from "./pages/QuotesPage";
import { SettingsPage } from "./pages/SettingsPage";

function ProtectedRoute() {
  const { user, loading, recovering } = useAuth();
  if (recovering) return <Navigate to="/reset-password" replace />;
  if (loading) return <LoadingBlock label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
      <Route path="/reset-password" element={<PasswordRecoveryPage reset />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/customer-quote" element={<CustomerResponsePage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/new" element={<CustomerFormPage />} />
          <Route path="customers/:customerId" element={<CustomerDetailPage />} />
          <Route path="customers/:customerId/edit" element={<CustomerFormPage />} />
          <Route path="customers/:customerId/jobs/new" element={<JobFormPage />} />
          <Route path="jobs/:jobId" element={<JobDetailPage />} />
          <Route path="jobs/:jobId/edit" element={<JobFormPage />} />
          <Route path="quotes" element={<QuotesPage />} />
          <Route path="quotes/describe" element={<DescribeJobPage />} />
          <Route path="quotes/new" element={<NewQuotePage />} />
          <Route path="quotes/:quoteId" element={<QuoteDetailPage />} />
          <Route path="quote-builder" element={<QuoteBuilderPage />} />
          <Route path="quote-desk" element={<QuoteDeskPage />} />
          <Route path="makeover" element={<MakeoverPage />} />
          <Route path="more" element={<MorePage />} />
          <Route path="price-book" element={<PriceBookPage />} />
          <Route path="price-book/new" element={<PriceBookItemFormPage />} />
          <Route path="price-book/:itemId/edit" element={<PriceBookItemFormPage />} />
          <Route path="branding" element={<BrandingPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
