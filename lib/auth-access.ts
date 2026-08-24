import type { Session, SupabaseClient, User } from "@supabase/supabase-js";

export const BUSINESS_ROLES = ["owner", "admin", "estimator", "viewer"] as const;

export type BusinessRole = (typeof BUSINESS_ROLES)[number];

export type ActiveBusinessMembership = {
  businessId: string;
  businessName: string;
  role: BusinessRole;
};

export type ProtectedRouteDecision =
  | { kind: "login"; reason: "signed_out" | "expired" }
  | { kind: "no_business_access" }
  | { kind: "select_business"; memberships: ActiveBusinessMembership[] }
  | { kind: "forbidden_business" }
  | { kind: "allow"; membership: ActiveBusinessMembership };

type PasswordlessClient = Pick<SupabaseClient, "auth">;
type MembershipClient = Pick<SupabaseClient, "rpc">;

function cleanEmail(email: string): string {
  const value = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(value)) throw new Error("Enter a valid email address.");
  return value;
}

function cleanOtp(token: string): string {
  const value = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(value)) throw new Error("Enter the six-digit code from your email.");
  return value;
}

export async function requestPasswordlessSignIn(
  client: PasswordlessClient,
  email: string,
  emailRedirectTo: string,
): Promise<void> {
  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail(email),
    options: {
      shouldCreateUser: false,
      emailRedirectTo,
    },
  });

  if (error) throw new Error("We could not send a sign-in email. Please try again.");
}

export async function verifyEmailOneTimeCode(
  client: PasswordlessClient,
  email: string,
  token: string,
): Promise<Session> {
  const { data, error } = await client.auth.verifyOtp({
    email: cleanEmail(email),
    token: cleanOtp(token),
    type: "email",
  });

  if (error || !data.session) throw new Error("That sign-in code is invalid or has expired.");
  return data.session;
}

function isBusinessRole(value: unknown): value is BusinessRole {
  return typeof value === "string" && BUSINESS_ROLES.includes(value as BusinessRole);
}

export async function loadActiveBusinessMemberships(
  client: MembershipClient,
): Promise<ActiveBusinessMembership[]> {
  const { data, error } = await client.rpc("get_my_active_business_memberships");
  if (error) throw new Error("We could not load your business access. Please retry.");

  const memberships: ActiveBusinessMembership[] = [];
  for (const row of data ?? []) {
    if (
      typeof row?.business_id !== "string" ||
      typeof row?.business_name !== "string" ||
      !isBusinessRole(row?.member_role)
    ) {
      throw new Error("The business access response was invalid.");
    }
    memberships.push({
      businessId: row.business_id,
      businessName: row.business_name,
      role: row.member_role,
    });
  }

  return memberships;
}

export function decideProtectedRoute(input: {
  session: Pick<Session, "expires_at"> | null;
  memberships: ActiveBusinessMembership[];
  requestedBusinessId?: string | null;
  nowEpochSeconds?: number;
}): ProtectedRouteDecision {
  if (!input.session) return { kind: "login", reason: "signed_out" };

  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof input.session.expires_at !== "number" || input.session.expires_at <= now) {
    return { kind: "login", reason: "expired" };
  }

  if (input.memberships.length === 0) return { kind: "no_business_access" };

  if (input.requestedBusinessId) {
    const membership = input.memberships.find(
      (candidate) => candidate.businessId === input.requestedBusinessId,
    );
    return membership ? { kind: "allow", membership } : { kind: "forbidden_business" };
  }

  if (input.memberships.length === 1) {
    return { kind: "allow", membership: input.memberships[0] };
  }

  return { kind: "select_business", memberships: input.memberships };
}

export function subscribeToSessionChanges(
  client: PasswordlessClient,
  onChange: (session: Session | null, user: User | null) => void,
): () => void {
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    onChange(session, session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}
