import { proxySupabaseFunction, type QuickQuotePagesContext } from "../_shared/supabase-proxy.ts";

export async function onRequest(context: QuickQuotePagesContext): Promise<Response> {
  return proxySupabaseFunction(context, "calculate-quote");
}
