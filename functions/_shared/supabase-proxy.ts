export type QuickQuotePagesContext = {
  request: Request;
  env: {
    SUPABASE_FUNCTIONS_BASE_URL?: string;
  };
};

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function cleanBaseUrl(value: string | undefined): string | null {
  const cleaned = value?.trim().replace(/\/+$/, "") ?? "";
  return cleaned || null;
}

export async function proxySupabaseFunction(
  context: QuickQuotePagesContext,
  functionName: string,
  fetchImpl: FetchLike = fetch,
): Promise<Response> {
  if (!/^[a-z0-9-]+$/i.test(functionName)) {
    return new Response(JSON.stringify({ error: "Invalid function route" }), {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  const functionsBaseUrl = cleanBaseUrl(context.env.SUPABASE_FUNCTIONS_BASE_URL);
  if (!functionsBaseUrl) {
    return new Response(JSON.stringify({
      error: "Non-production Supabase function URL is not configured",
    }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  const requestUrl = new URL(context.request.url);
  const upstreamUrl = `${functionsBaseUrl}/${functionName}${requestUrl.search}`;
  const headers = new Headers(context.request.headers);
  headers.delete("host");
  headers.delete("content-length");

  const hasBody = context.request.method !== "GET" && context.request.method !== "HEAD";
  const body = hasBody ? await context.request.arrayBuffer() : undefined;

  return fetchImpl(upstreamUrl, {
    method: context.request.method,
    headers,
    body,
    redirect: "manual",
  });
}
