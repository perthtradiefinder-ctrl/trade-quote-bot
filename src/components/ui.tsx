import type { ButtonHTMLAttributes, InputHTMLAttributes, PropsWithChildren, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const qq = {
  ink: "#1F2328",
  inkSoft: "#2B3138",
  orange: "#FF6400",
  orangeDeep: "#E85B00",
  canvas: "#FAFAFA",
  line: "#E5E7EB",
  muted: "#6B7280",
};

/**
 * Stable internal component name retained to avoid needless churn. The visible
 * mark is the locked MAKQUOTE MQ monogram. The premium treatment uses metallic
 * silver and orange gradients on dark surfaces while preserving the same mark.
 */
export function QuickQuoteMark({ size = 38, inverse = false }: { size?: number; inverse?: boolean }) {
  const base = inverse ? "url(#mq-silver)" : qq.ink;
  const orange = inverse ? "url(#mq-orange)" : qq.orange;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-label="MakQuote MQ mark" role="img">
      <defs>
        <linearGradient id="mq-silver" x1="8" y1="7" x2="52" y2="57" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.34" stopColor="#D9D9D9" />
          <stop offset="0.7" stopColor="#8C8C8C" />
          <stop offset="1" stopColor="#F5F5F5" />
        </linearGradient>
        <linearGradient id="mq-orange" x1="40" y1="9" x2="58" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF8A2A" />
          <stop offset="0.48" stopColor="#FF6400" />
          <stop offset="1" stopColor="#D94F00" />
        </linearGradient>
      </defs>
      <path d="M5 54V12h11l16 18 16-18h6v13L32 49 14 29v25H5Z" fill={base} />
      <path d="M39 12a23 23 0 1 1-5.6 44.9l7.4-10.1A11.5 11.5 0 1 0 45 24.3L39 12Z" fill={orange} />
      <path d="M39 33h10l12 16-8 6-14-18v-4Z" fill={orange} />
    </svg>
  );
}

export function MakQuoteLogoLockup({
  className = "",
  size = "hero",
  showPaving = false,
}: {
  className?: string;
  size?: "hero" | "nav" | "compact";
  showPaving?: boolean;
}) {
  const widthClass = size === "hero"
    ? "w-[min(315px,78vw)] sm:w-[360px]"
    : size === "nav"
      ? "w-[145px] sm:w-[158px]"
      : "w-[210px]";
  const pavingClass = size === "hero"
    ? "mt-1 text-[12px] sm:text-sm"
    : "mt-0.5 text-[8px]";

  return (
    <div className={`flex flex-col items-center leading-none ${className}`} aria-label="MakQuote logo">
      <img
        src="/assets/makquote-reference-lockup.svg"
        alt="MakQuote - MEASURE. VISUALISE. COST. QUOTE."
        width={520}
        height={170}
        decoding="async"
        draggable={false}
        className={`block h-auto max-w-full select-none object-contain ${widthClass}`}
      />
      {showPaving ? <div className={`${pavingClass} font-black uppercase tracking-[0.04em] text-[#FF6400]`}>PAVING</div> : null}
    </div>
  );
}

export function Page({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
  return <main className={`mx-auto w-full max-w-5xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10 ${className}`}>{children}</main>;
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-[-0.035em] text-[#1F2328] sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-sm leading-6 text-slate-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
  return <section className={`rounded-[18px] border border-slate-200 bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.06)] ${className}`}>{children}</section>;
}

export function Button({ className = "", variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = variant === "primary"
    ? "bg-[#FF6400] text-white shadow-[0_7px_20px_rgba(255,100,0,0.22)] hover:bg-[#E85B00]"
    : variant === "danger"
      ? "bg-red-600 text-white hover:bg-red-500"
      : "border border-slate-300 bg-white text-[#1F2328] hover:bg-slate-50";
  return <button className={`min-h-12 rounded-xl px-4 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-45 ${styles} ${className}`} {...props} />;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold text-slate-800">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs font-medium text-red-600">{error}</span> : hint ? <span className="mt-1.5 block text-xs leading-5 text-slate-500">{hint}</span> : null}
    </label>
  );
}

const controlClass = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-[#1F2328] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#FF6400] focus:ring-3 focus:ring-orange-100";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={controlClass} {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={controlClass} {...props} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${controlClass} min-h-28 py-3`} {...props} />;
}

export function Status({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const className = normalized === "accepted" || normalized === "active"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : normalized === "sent" || normalized === "pending" || normalized === "quoted"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : normalized === "cancelled" || normalized === "declined"
        ? "border-red-200 bg-red-50 text-red-700"
        : "border-slate-200 bg-slate-100 text-slate-700";
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-extrabold capitalize ${className}`}>{value}</span>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[18px] border border-dashed border-slate-300 bg-white px-5 py-10 text-center">
      <p className="font-extrabold text-[#1F2328]">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">{body}</p>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{message}</div>;
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return <div className="py-10 text-center text-sm font-medium text-slate-500">{label}</div>;
}
