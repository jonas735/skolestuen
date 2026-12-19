// Edge function "hverdag": familiens private forbindelse fra Skolestuen til Hverdag (docs/hverdag.md).
// GET /functions/v1/hverdag?t=<kode>. Kræver ikke login; koden er hemmelig og kan lukkes af forælderen i Skolestuen.
// Svarer med JSON (skema, aftaler, husk, svar der mangler, pakkelister, antal ulæste) for forælderens egne børn.
// Understøtter ETag/If-None-Match, så Hverdag får 304, når intet er ændret.
// Deploy: supabase functions deploy hverdag --no-verify-jwt
// Secrets: APP_URL (fx https://app.skolestuen.dk), så Hverdag kan linke tilbage til den rigtige side.

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const APP_URL = (Deno.env.get("APP_URL") || "https://app.skolestuen.dk").replace(/\/$/, "");
const HEAD = { "Cache-Control": "private, no-cache", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

async function sha(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const t = new URL(req.url).searchParams.get("t") || "";
  if (!/^[0-9a-f]{48}$/.test(t)) return new Response("Ukendt link", { status: 404, headers: HEAD });
  const r = await fetch(`${URL_}/rest/v1/rpc/hverdag_feed`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: t }),
  });
  if (!r.ok) return new Response("Fejl", { status: 502, headers: HEAD });
  const data = await r.json();
  // Lukket eller ukendt kode: 410, så Hverdag kan vise "Forbindelsen er afbrudt".
  if (!data) return new Response("Forbindelsen er afbrudt", { status: 410, headers: HEAD });
  const { generated_at: _g, ...stable } = data;
  const etag = `"${await sha(JSON.stringify(stable))}"`;
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ...HEAD, ETag: etag } });
  return new Response(JSON.stringify({ ...data, app_url: APP_URL }), {
    headers: { ...HEAD, "Content-Type": "application/json; charset=utf-8", ETag: etag },
  });
});
