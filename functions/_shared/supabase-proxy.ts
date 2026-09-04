export type QuickQuotePagesContext = {
  request: Request;
  env: {
    SUPABASE_FUNCTIONS_BASE_URL?: string;
  };
};

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const DEFAULT_FUNCTIONS_BASE_URL = "https://pijkrcctijgzyatysltt.supabase.co/functions/v1";

function cleanBaseUrl(value: string | undefined): string {
  return (value ?? DEFAULT_FUNCTIONS_BASE_URL).trim().replace(/\/+$/, "");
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

  const requestUrl = new URL(context.request.url);
  const upstreamUrl = `${cleanBaseUrl(context.env.SUPABASE_FUNCTIONS_BASE_URL)}/${functionName}${requestUrl.search}`;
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
