import { useEffect, useState, type FormEvent } from "react";
import { FileText } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, ErrorBanner, Field, Input } from "../components/ui";
import { useAuth } from "../features/auth/AuthProvider";

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate("/", { replace: true });
  }, [user, navigate]);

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
    <main className="grid min-h-screen place-items-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-950 text-white"><FileText size={22} /></div>
          <div>
            <div className="text-lg font-bold tracking-tight text-slate-950">QuickQuote</div>
            <div className="text-xs text-slate-500">Paving &amp; Hardscapes</div>
          </div>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Sign in</h1>
        <p className="mt-1 text-sm leading-6 text-slate-500">Access your customers, price book and quotes.</p>

        <form className="mt-6 space-y-4" onSubmit={submit}>
          {error ? <ErrorBanner message={error} /> : null}
          <Field label="Email">
            <Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <Field label="Password">
            <Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </Field>
          <Button type="submit" className="w-full" disabled={submitting || !email || !password}>{submitting ? "Signing in…" : "Sign in"}</Button>
        </form>
      </div>
    </main>
  );
}
