import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// app/grupper.js er et almindeligt browserscript; her køres det med et lille module-objekt.
const mod = { exports: {} };
new Function("module", readFileSync(new URL("../app/grupper.js", import.meta.url), "utf8"))(mod);
const { parseRows, matchKids } = mod.exports;

const kids = [
  { id: "1", first_name: "Ella", last_name: "Hansen" },
  { id: "2", first_name: "Sofie", last_name: "Berg" },
  { id: "3", first_name: "Sofie", last_name: "Nielsen" },
  { id: "4", first_name: "Karl", last_name: "Ø" }
];

test("kopierede celler fra Excel (tabulator) med overskrift", () => {
  const rows = parseRows("Navn\tVærelse\nElla Hansen\tVærelse 3\nKarl\tVærelse 1\n");
  assert.deepEqual(rows, [{ name: "Ella Hansen", label: "Værelse 3" }, { name: "Karl", label: "Værelse 1" }]);
});

test("dansk CSV med semikolon, fornavn/efternavn og citationstegn", () => {
  const rows = parseRows('\uFEFFFornavn;Efternavn;Gruppe\r\nSofie;Berg;"Hold A; bål"\r\n');
  assert.deepEqual(rows, [{ name: "Sofie Berg", label: "Hold A; bål" }]);
});

test("uden overskrift: første kolonne navn, anden gruppe", () => {
  assert.deepEqual(parseRows("Ella,Bil 1\nKarl,Bil 2"), [{ name: "Ella", label: "Bil 1" }, { name: "Karl", label: "Bil 2" }]);
});

test("matcher fuldt navn, entydigt fornavn, og melder tvetydige og ukendte", () => {
  const r = matchKids(parseRows("Ella\tA\nSofie\tB\nSofie Nielsen\tC\nViggo\tD\nella hansen\tE"), kids);
  assert.deepEqual(r.matched, [{ child_id: "1", name: "Ella", label: "A" }, { child_id: "3", name: "Sofie", label: "C" }]);
  assert.deepEqual(r.ambiguous, ["Sofie"]);
  assert.deepEqual(r.missing, ["Viggo"]);
});
