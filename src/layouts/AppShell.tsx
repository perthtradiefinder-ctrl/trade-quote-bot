import { FileText, Home, LogOut, Menu, Plus, ReceiptText, Users } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LoadingBlock, QuickQuoteMark } from "../components/ui";
import { useAuth } from "../features/auth/AuthProvider";
import { useBusiness } from "../features/business/BusinessProvider";

const navItems = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/quotes", label: "Quotes", icon: ReceiptText },
  { to: "/quotes/describe", label: "Create", icon: Plus, create: true },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/settings", label: "More", icon: Menu },
];

export function AppShell() {
  const { signOut } = useAuth();
  const { memberships, business, loading, error, selectBusiness } = useBusiness();
  const navigate = useNavigate();

  if (loading) return <LoadingBlock label="Loading business…" />;
  if (error) return <div className="min-h-screen bg-[#1F2328] p-6 text-sm text-red-300">{error}</div>;
  if (!business) {
    return (
      <div className="min-h-screen bg-[#1F2328] px-5 py-16 text-center text-white">
        <div className="mx-auto flex max-w-sm flex-col items-center">
          <QuickQuoteMark size={58} inverse />
          <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.035em]">No active MakQuote business</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">Your signed-in account does not currently have an active business membership.</p>
          <button className="mt-6 min-h-12 rounded-xl bg-[#FF6400] px-5 text-sm font-extrabold text-white" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#1F2328]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#1F2328]/98 text-white backdrop-blur">
        <div className="mx-auto flex h-[74px] max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button onClick={() => navigate("/")} className="flex min-w-0 items-center gap-2.5 text-left" aria-label="MakQuote dashboard">
            <QuickQuoteMark size={42} inverse />
            <div className="min-w-0 leading-none">
              <div className="truncate text-[16px] font-black tracking-[-0.035em]">MAK<span className="text-[#FF6400]">QUOTE</span></div>
              <div className="mt-1 truncate text-[8px] font-bold uppercase tracking-[0.15em] text-slate-300">Measure. Visualise. Cost. Quote.</div>
              <div className="mt-1 truncate text-[8px] font-bold uppercase tracking-[0.18em] text-slate-500">Paving</div>
            </div>
          </button>

          <div className="ml-auto flex items-center gap-2">
            {memberships.length > 1 ? (
              <select
                aria-label="Active business"
                className="max-w-40 rounded-lg border border-white/15 bg-[#2B3138] px-2 py-2 text-xs text-white outline-none focus:border-[#FF6400]"
                value={business.businessId}
                onChange={(event) => selectBusiness(event.target.value)}
              >
                {memberships.map((item) => <option key={item.businessId} value={item.businessId}>{item.displayName}</option>)}
              </select>
            ) : null}
            <button onClick={() => void signOut()} className="grid h-11 w-11 place-items-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white" aria-label="Sign out"><LogOut size={20} /></button>
          </div>
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[220px_1fr]">
        <aside className="hidden min-h-[calc(100vh-74px)] border-r border-white/8 bg-[#1F2328] p-4 lg:block">
          <nav className="space-y-1.5">
            {navItems.map(({ to, label, icon: Icon, end, create }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition ${create ? "mt-3 bg-[#FF6400] text-white hover:bg-[#E85B00]" : isActive ? "bg-white/10 text-[#FF6400]" : "text-slate-400 hover:bg-white/6 hover:text-white"}`}>
                <Icon size={19} strokeWidth={2.1} />{label}
              </NavLink>
            ))}
          </nav>
          <button onClick={() => navigate("/price-book")} className="mt-8 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-slate-400 transition hover:bg-white/6 hover:text-white">
            <FileText size={19} /> Price Book
          </button>
        </aside>
        <div className="min-w-0"><Outlet /></div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-white/10 bg-[#1F2328]/98 px-2 pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 text-white backdrop-blur lg:hidden">
        {navItems.map(({ to, label, icon: Icon, end, create }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition ${create ? "text-white" : isActive ? "text-[#FF6400]" : "text-slate-400"}`}>
            {create ? (
              <span className="grid h-11 w-11 -translate-y-2 place-items-center rounded-full bg-[#FF6400] shadow-[0_8px_24px_rgba(255,100,0,0.35)]"><Icon size={25} strokeWidth={2.4} /></span>
            ) : <Icon size={20} strokeWidth={2.05} />}
            <span className={create ? "-mt-2 text-slate-300" : ""}>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
