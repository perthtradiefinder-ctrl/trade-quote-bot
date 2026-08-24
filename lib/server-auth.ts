import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  decideProtectedRoute,
  loadActiveBusinessMemberships,
  type ActiveBusinessMembership,
} from "./auth-access.ts";

export type VerifiedBusinessContext = {
  client: SupabaseClient;
  user: User;
  memberships: ActiveBusinessMembership[];
  activeMembership: ActiveBusinessMembership | null;
  requiresBusinessSelection: boolean;
};

export class AuthBoundaryError extends Error {
  readonly status: 401 | 403;
  readonly code:
    | "AUTH_REQUIRED"
    | "SESSION_INVALID"
    | "BUSINESS_ACCESS_REQUIRED"
    | "BUSINESS_FORBIDDEN";

  constructor(
    status: 401 | 403,
    code:
      | "AUTH_REQUIRED"
      | "SESSION_INVALID"
      | "BUSINESS_ACCESS_REQUIRED"
      | "BUSINESS_FORBIDDEN",
  ) {
    super(code);
    this.name = "AuthBoundaryError";
    this.status = status;
    this.code = code;
  }
}

export function readBearerToken(authorizationHeader: string | null): string {
  const match = authorizationHeader?.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) throw new AuthBoundaryError(401, "AUTH_REQUIRED");
  return match[1];
}

export async function requireVerifiedUser(
  client: Pick<SupabaseClient, "auth">,
  accessToken: string,
): Promise<User> {
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) throw new AuthBoundaryError(401, "SESSION_INVALID");
  return data.user;
}

export async function requireVerifiedBusinessContext(input: {
  authorizationHeader: string | null;
  requestedBusinessId?: string | null;
  createClient: (accessToken: string) => SupabaseClient;
}): Promise<VerifiedBusinessContext> {
  const accessToken = readBearerToken(input.authorizationHeader);
  const client = input.createClient(accessToken);
  const user = await requireVerifiedUser(client, accessToken);
  const memberships = await loadActiveBusinessMemberships(client);

  if (memberships.length === 0) {
    throw new AuthBoundaryError(403, "BUSINESS_ACCESS_REQUIRED");
  }

  const decision = decideProtectedRoute({
    session: { expires_at: Number.MAX_SAFE_INTEGER },
    memberships,
    requestedBusinessId: input.requestedBusinessId,
  });

  if (decision.kind === "forbidden_business") {
    throw new AuthBoundaryError(403, "BUSINESS_FORBIDDEN");
  }
  if (decision.kind === "select_business") {
    return {
      client,
      user,
      memberships,
      activeMembership: null,
      requiresBusinessSelection: true,
    };
  }
  if (decision.kind !== "allow") {
    throw new AuthBoundaryError(403, "BUSINESS_ACCESS_REQUIRED");
  }

  return {
    client,
    user,
    memberships,
    activeMembership: decision.membership,
    requiresBusinessSelection: false,
  };
}
