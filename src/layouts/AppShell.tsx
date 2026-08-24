import { BookOpen, FileText, Home, LogOut, Plus, Settings, Users } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/AuthProvider";
import { useBusiness } from "../features/business/BusinessProvider";
import { LoadingBlock } from "../components/ui";

const navItems = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/quotes/new", label: "New Quote", icon: Plus },
  { to: "/price-book", label: "Price Book", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const { signOut } = useAuth();
  const { memberships, business, loading, error, selectBusiness } = useBusiness();
  const navigate = useNavigate();

  if (loading) return <LoadingBlock label="Loading business…" />;
  if (error) return <div className="p-6 text-sm text-red-700">{error}</div>;
  if (!business) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-xl font-semibold">No active QuickQuote business</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Your signed-in account does not currently have an active business membership.</p>
        <button className="mt-5 rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white" onClick={() => void signOut()}>Sign out</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button onClick={() => navigate("/")} className="flex min-w-0 items-center gap-3 text-left" aria-label="QuickQuote dashboard">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-950 text-white"><FileText size={18} /></div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight">QuickQuote</div>
              <div className="truncate text-xs text-slate-500">Paving &amp; Hardscapes</div>
            </div>
          </button>

          <div className="ml-auto flex items-center gap-2">
            {memberships.length > 1 ? (
              <select
                aria-label="Active business"
                className="max-w-40 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                value={business.businessId}
                onChange={(event) => selectBusiness(event.target.value)}
              >
                {memberships.map((item) => <option key={item.businessId} value={item.businessId}>{item.displayName}</option>)}
              </select>
            ) : <span className="hidden max-w-52 truncate text-xs font-medium text-slate-600 sm:block">{business.displayName}</span>}
            <button onClick={() => void signOut()} className="grid h-10 w-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[220px_1fr]">
        <aside className="hidden min-h-[calc(100vh-4rem)] border-r border-slate-200 bg-white p-4 lg:block">
          <nav className="space-y-1">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                <Icon size={18} />{label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <Outlet />
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium ${isActive ? "text-slate-950" : "text-slate-400"}`}>
            <Icon size={20} strokeWidth={2.1} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
