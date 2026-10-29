type AuthResult = { error: { message: string } | null };
type RecoveryAuth = {
  resetPasswordForEmail: (email: string, options: { redirectTo: string }) => Promise<AuthResult>;
  getSession: () => Promise<{ data: { session: unknown }; error: { message: string } | null }>;
  updateUser: (attributes: { password: string }) => Promise<AuthResult>;
};

export async function requestPasswordRecovery(auth: Pick<RecoveryAuth, 'resetPasswordForEmail'>, email: string, origin: string): Promise<void> {
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('Enter a valid email address.');
  const redirectTo = new URL('/reset-password', origin).href;
  const { error } = await auth.resetPasswordForEmail(address, { redirectTo });
  if (error) throw new Error('Reset email could not be requested. Please try again shortly.');
}

export async function setRecoveredPassword(auth: Pick<RecoveryAuth, 'getSession' | 'updateUser'>, password: string, confirmation: string): Promise<void> {
  if (password.length < 12) throw new Error('Use at least 12 characters for your new password.');
  if (password !== confirmation) throw new Error('The passwords do not match.');
  const { data, error: sessionError } = await auth.getSession();
  if (sessionError || !data.session) throw new Error('This reset link is unavailable or expired. Request a new reset email.');
  const { error } = await auth.updateUser({ password });
  if (error) throw new Error('Password could not be changed. Use a different password or request a new reset email.');
}
