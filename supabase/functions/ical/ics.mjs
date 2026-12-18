// Bygger en .ics-fil (RFC 5545) af aftaler fra ical_feed(). Ren funktion, så den kan testes med node.
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const d8 = (iso) => iso.replaceAll("-", "");
const t6 = (t) => t.slice(0, 8).replaceAll(":", "").padEnd(6, "0");
const addDay = (iso) => { const [y, m, d] = iso.split("-").map(Number); const x = new Date(Date.UTC(y, m - 1, d + 1)); return x.toISOString().slice(0, 10); };
// Linjer over 75 bytes foldes (RFC 5545 3.1)
const fold = (line) => { const out = []; let cur = "", n = 0; for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (n + b > 74) { out.push(cur); cur = " "; n = 1; } cur += ch; n += b; } out.push(cur); return out.join("\r\n"); };

export function buildIcs(rows, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const school = rows[0]?.school_name || "Skolestuen";
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Skolestuen//DA", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:" + esc(school), "X-WR-TIMEZONE:Europe/Copenhagen", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
  for (const e of rows) {
    const who = e.child_names ? ` (${e.child_names})` : "";
    L.push("BEGIN:VEVENT", "UID:" + e.id + "@skolestuen", "DTSTAMP:" + stamp);
    if (e.start_time) {
      L.push("DTSTART;TZID=Europe/Copenhagen:" + d8(e.starts_on) + "T" + t6(e.start_time));
      if (e.end_time) L.push("DTEND;TZID=Europe/Copenhagen:" + d8(e.ends_on || e.starts_on) + "T" + t6(e.end_time));
    } else {
      L.push("DTSTART;VALUE=DATE:" + d8(e.starts_on), "DTEND;VALUE=DATE:" + d8(addDay(e.ends_on || e.starts_on)));
    }
    L.push("SUMMARY:" + esc(e.title + who));
    if (e.location) L.push("LOCATION:" + esc(e.location));
    if (e.note) L.push("DESCRIPTION:" + esc(e.note));
    if (e.updated_at) L.push("LAST-MODIFIED:" + new Date(e.updated_at).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z");
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
