import test from "node:test";
import assert from "node:assert/strict";
import { buildIcs } from "../supabase/functions/ical/ics.mjs";

test("heldagsaftale får slutdato dagen efter", () => {
  const s = buildIcs([{ id: "a", title: "Juleferie", starts_on: "2026-12-21", ends_on: "2027-01-03", child_names: "Ella", school_name: "Klitmøller" }], new Date("2026-12-18T10:00:00Z"));
  assert.match(s, /DTSTART;VALUE=DATE:20261221/);
  assert.match(s, /DTEND;VALUE=DATE:20270104/);
  assert.match(s, /SUMMARY:Juleferie \(Ella\)/);
  assert.match(s, /X-WR-CALNAME:Klitmøller/);
});
test("aftale med tid bruger dansk tidszone", () => {
  const s = buildIcs([{ id: "b", title: "Tur", starts_on: "2027-01-05", start_time: "09:00:00", end_time: "14:30:00", child_names: "Bo" }]);
  assert.match(s, /DTSTART;TZID=Europe\/Copenhagen:20270105T090000/);
  assert.match(s, /DTEND;TZID=Europe\/Copenhagen:20270105T143000/);
});
test("komma, semikolon og linjeskift escapes, lange linjer foldes", () => {
  const s = buildIcs([{ id: "c", title: "Husk; madpakke, regntøj", starts_on: "2027-01-05", note: "a\nb" + "x".repeat(200) }]);
  assert.match(s, /SUMMARY:Husk\\; madpakke\\, regntøj/);
  assert.ok(s.split("\r\n").every(l => new TextEncoder().encode(l).length <= 75));
});
test("tom liste giver gyldig kalender", () => {
  const s = buildIcs([]);
  assert.match(s, /^BEGIN:VCALENDAR/);
  assert.match(s, /END:VCALENDAR\r\n$/);
});
