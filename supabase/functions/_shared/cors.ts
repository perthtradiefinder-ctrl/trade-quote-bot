const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "https://quickquote-paving-hardscapes.netlify.app",
];

function configuredOrigins(): string[] {
  const configured = Deno.env.get("QUICKQUOTE_ALLOWED_ORIGINS") ?? "";
  return [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...configured.split(",").map((value) => value.trim()).filter(Boolean),
  ];
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const allowed = configuredOrigins();
  const allowOrigin = origin && allowed.includes(origin) ? origin : "";

  return {
    ...(allowOrigin ? { "access-control-allow-origin": allowOrigin } : {}),
    "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

export function handleCorsPreflight(request: Request): Response | null {
  if (request.method !== "OPTIONS") return null;
  const origin = request.headers.get("origin") ?? "";
  const headers = corsHeaders(request);
  if (origin && !headers["access-control-allow-origin"]) {
    return new Response(JSON.stringify({ error: "Origin is not allowed" }), {
      status: 403,
      headers: { "content-type": "application/json; charset=utf-8", ...headers },
    });
  }
  return new Response(null, { status: 204, headers });
}
