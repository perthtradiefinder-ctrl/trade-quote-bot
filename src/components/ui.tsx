import type { ButtonHTMLAttributes, InputHTMLAttributes, PropsWithChildren, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const qq = {
  ink: "#0b1016",
  inkSoft: "#151c24",
  orange: "#ff9200",
  orangeDeep: "#e67f00",
  canvas: "#f3f4f6",
  line: "#d9dee6",
};

export function QuickQuoteMark({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M24 3 42 13.5v21L24 45 6 34.5v-21L24 3Z" stroke="#ff9200" strokeWidth="5" strokeLinejoin="round" />
      <path d="M16 18.5 24 14l8 4.5v9L24 32l-8-4.5v-9Z" stroke="#ff9200" strokeWidth="4" strokeLinejoin="round" />
      <path d="m27.5 28.5 8 8" stroke="#ff9200" strokeWidth="4.5" strokeLinecap="round" />
    </svg>
  );
}

export function Page({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
  return <main className={`mx-auto w-full max-w-5xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10 ${className}`}>{children}</main>;
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-[-0.035em] text-[#0b1016] sm:text-3xl">{title}</h1>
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
    ? "bg-[#ff9200] text-[#0b1016] shadow-[0_7px_20px_rgba(255,146,0,0.22)] hover:bg-[#f58a00]"
    : variant === "danger"
      ? "bg-red-600 text-white hover:bg-red-500"
      : "border border-slate-300 bg-white text-[#0b1016] hover:bg-slate-50";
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

const controlClass = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-[#0b1016] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#ff9200] focus:ring-3 focus:ring-orange-100";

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
      <p className="font-extrabold text-[#0b1016]">{title}</p>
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
