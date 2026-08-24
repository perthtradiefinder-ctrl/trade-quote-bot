import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { LoadingBlock } from "./components/ui";
import { useAuth } from "./features/auth/AuthProvider";
import { AppShell } from "./layouts/AppShell";
import { CustomerFormPage } from "./pages/CustomerFormPage";
import { CustomersPage } from "./pages/CustomersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { PriceBookPage } from "./pages/PriceBookPage";
import { QuoteDetailPage } from "./pages/QuoteDetailPage";
import { QuoteWizardPage } from "./pages/QuoteWizardPage";
import { SettingsPage } from "./pages/SettingsPage";

function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/new" element={<CustomerFormPage />} />
          <Route path="customers/:customerId" element={<CustomerFormPage />} />
          <Route path="quotes/new" element={<QuoteWizardPage />} />
          <Route path="quotes/:quoteId" element={<QuoteDetailPage />} />
          <Route path="price-book" element={<PriceBookPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
