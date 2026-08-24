import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type SupabasePublicConfig = {
  url: string;
  publishableKey: string;
};

function validatePublicConfig(config: SupabasePublicConfig): SupabasePublicConfig {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url)) {
    throw new Error("Supabase URL is missing or invalid.");
  }
  if (!config.publishableKey.trim()) throw new Error("Supabase publishable key is missing.");
  return config;
}

export function createBrowserSupabaseClient(config: SupabasePublicConfig): SupabaseClient {
  const safe = validatePublicConfig(config);
  return createClient(safe.url, safe.publishableKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export function createServerUserSupabaseClient(
  config: SupabasePublicConfig,
  accessToken: string,
): SupabaseClient {
  const safe = validatePublicConfig(config);
  if (!accessToken.trim()) throw new Error("A verified user access token is required.");

  return createClient(safe.url, safe.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}
