// Grupper fra Excel eller Google Sheets: indsæt kopierede celler (tabulator) eller en CSV-fil (; eller ,).
// Ren logik uden DOM, så den kan testes i node (tests/grupper.test.mjs).
(function (root) {
  const norm = (s) => String(s || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

  function splitLine(line, sep) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(c => c.trim());
  }

  // Returnerer [{ name, label }]. Første linje er overskrift, hvis den nævner navn/gruppe.
  function parseRows(text) {
    const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const first = lines[0];
    const sep = first.includes("\t") ? "\t" : (first.split(";").length >= first.split(",").length ? ";" : ",");
    let rows = lines.map(l => splitLine(l, sep));
    let nameCol = 0, labelCol = 1, firstCol = -1;
    const head = rows[0].map(norm);
    if (head.some(h => /^((for|efter)?navn|barn(ets navn)?|elev|gruppe|hold|værelse|vaerelse|bil|hytte|telt)$/.test(h))) {
      const f = head.findIndex(h => /^fornavn/.test(h));
      const n = head.findIndex(h => /navn|barn|elev/.test(h) && !/^efternavn/.test(h));
      const g = head.findIndex(h => /gruppe|hold|værelse|vaerelse|bil|hytte|telt|label/.test(h));
      if (f >= 0) { firstCol = f; nameCol = head.findIndex(h => /^efternavn/.test(h)); } else if (n >= 0) nameCol = n;
      if (g >= 0) labelCol = g;
      rows = rows.slice(1);
    }
    return rows.map(r => ({
      name: firstCol >= 0 ? [r[firstCol], nameCol >= 0 ? r[nameCol] : ""].filter(Boolean).join(" ") : (r[nameCol] || ""),
      label: (r[labelCol] || "").slice(0, 60)
    })).filter(r => r.name.trim() && r.label.trim());
  }

  // kids: [{ id, first_name, last_name }]. Matcher fuldt navn, ellers fornavn hvis det er entydigt.
  function matchKids(rows, kids) {
    const full = new Map(), first = new Map();
    kids.forEach(k => {
      full.set(norm(k.first_name + " " + (k.last_name || "")), k);
      const f = norm(k.first_name); first.set(f, first.has(f) ? null : k);
    });
    const matched = [], missing = [], ambiguous = [], seen = new Set();
    rows.forEach(r => {
      const n = norm(r.name);
      let k = full.get(n);
      if (!k) { const f = first.get(n.split(" ")[0]); if (f === null) { ambiguous.push(r.name); return; } k = f; }
      if (!k) { missing.push(r.name); return; }
      if (seen.has(k.id)) return;
      seen.add(k.id); matched.push({ child_id: k.id, name: k.first_name, label: r.label.trim() });
    });
    return { matched, missing, ambiguous };
  }

  const api = { parseRows, matchKids };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Grupper = api;
})(typeof window !== "undefined" ? window : globalThis);
