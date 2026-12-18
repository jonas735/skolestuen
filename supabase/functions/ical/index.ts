// Edge function "ical": personligt kalenderlink til Hverdag, Google, iPhone og Outlook.
// GET /functions/v1/ical?t=<kode>. Kræver ikke login; koden er hemmelig og kan lukkes af forælderen.
// Deploy: supabase functions deploy ical --no-verify-jwt
import { buildIcs } from "./ics.mjs";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

Deno.serve(async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const t = new URL(req.url).searchParams.get("t") || "";
  if (!/^[0-9a-f]{48}$/.test(t)) return new Response("Ukendt link", { status: 404 });
  // Kalder databasefunktionen som anonym: den giver kun aftaler for netop denne forælders børn.
  const r = await fetch(`${URL_}/rest/v1/rpc/ical_feed`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: t }),
  });
  if (!r.ok) return new Response("Fejl", { status: 502 });
  const rows = await r.json();
  return new Response(buildIcs(rows), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
});
