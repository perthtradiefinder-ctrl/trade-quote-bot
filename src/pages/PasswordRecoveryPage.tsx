import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordRecovery, setRecoveredPassword } from '../../lib/password-recovery.ts';
import { Button, ErrorBanner, Field, Input } from '../components/ui';
import { useAuth } from '../features/auth/AuthProvider';
import { supabase } from '../lib/supabase';

export function PasswordRecoveryPage({ reset = false }: { reset?: boolean }) {
  const { user, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const linkError = new URLSearchParams(window.location.hash.slice(1)).has('error');

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      if (reset) {
        await setRecoveredPassword(supabase.auth, password, confirmation);
        setPassword(''); setConfirmation('');
        const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
        setSignOutFailed(Boolean(signOutError));
      } else await requestPasswordRecovery(supabase.auth, email, window.location.origin);
      setDone(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Password recovery failed.'); }
    finally { setBusy(false); }
  }

  return <main className="grid min-h-screen place-items-center bg-[#1F2328] px-4 py-10">
    <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
      <div className="mb-6 text-lg font-black">MAK<span className="text-[#FF6400]">QUOTE</span></div>
      <h1 className="text-2xl font-semibold">{reset ? 'Set new password' : 'Forgot password'}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">{reset ? 'Choose a new password for this MakQuote account.' : 'Enter your account email to request a password reset link.'}</p>
      {done ? <p role="status" className="mt-5 text-sm leading-6 text-emerald-800">{reset ? (signOutFailed ? 'Password changed. Close this tab and sign in again with your new password.' : 'Password changed. Sign in with your new password.') : 'If this email has a MakQuote account, a reset link will be sent. Check your inbox and spam folder. Open the latest link in the same browser.'}</p>
        : reset && (loading || !user || linkError) ? <p role="status" className="mt-5 text-sm leading-6">{loading ? 'Checking reset link…' : 'This reset link is unavailable or expired. Request a new reset email.'}</p>
        : <form onSubmit={submit} className="mt-6 space-y-4">
          {error ? <ErrorBanner message={error} /> : null}
          {reset ? <>
            <Field label="New password"><Input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={e => setPassword(e.target.value)} /></Field>
            <p className="text-xs text-slate-500">Use at least 12 characters.</p>
            <Field label="Confirm new password"><Input type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Field>
          </> : <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></Field>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Please wait…' : reset ? 'Save new password' : 'Send reset email'}</Button>
        </form>}
      {reset && !done ? <Link className="mt-5 block text-sm font-semibold text-[#E85B00]" to="/forgot-password">Request a new reset email</Link> : null}
      <Link className="mt-5 block text-sm font-semibold text-[#E85B00]" to="/login">Back to sign in</Link>
    </div>
  </main>;
}
