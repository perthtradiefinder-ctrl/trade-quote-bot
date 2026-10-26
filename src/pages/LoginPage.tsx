import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, ErrorBanner, Field, Input, QuickQuoteMark } from "../components/ui";
import { useAuth } from "../features/auth/AuthProvider";

export function LoginPage() {
  const { user, signIn, recovering } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate(recovering ? "/reset-password" : "/", { replace: true });
  }, [user, recovering, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate("/", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#1F2328] px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#1F2328]"><QuickQuoteMark size={39} inverse /></div>
          <div className="leading-none">
            <div className="text-lg font-black tracking-[-0.035em] text-[#1F2328]">MAK<span className="text-[#FF6400]">QUOTE</span></div>
            <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">Measure. Visualise. Cost. Quote.</div>
            <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Paving</div>
          </div>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#1F2328]">Sign in</h1>
        <p className="mt-1 text-sm leading-6 text-slate-500">Access your customers, Price Book, Makeover and quotes.</p>

        <form className="mt-6 space-y-4" onSubmit={submit}>
          {error ? <ErrorBanner message={error} /> : null}
          <Field label="Email"><Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
          <Field label="Password"><Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
          <Button type="submit" className="w-full" disabled={submitting || !email || !password}>{submitting ? "Signing in…" : "Sign in"}</Button>
        </form>
        <Link to="/forgot-password" className="mt-5 block text-center text-sm font-semibold text-[#E85B00]">Forgot password?</Link>
      </div>
    </main>
  );
}
