/* Skolestuen: visninger og navigation. Al data går gennem window.API (api.js). */
(function () {
  const A = window.API, C = window.SKOLESTUEN_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const app = $("#app");
  const ST = { me: null, school: null, groups: [], staff: [], kids: [], kid: "alle", role: "parent", admin: false, schoolId: null };

  /* ---------- hjælpere ---------- */
  const MON = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const WD = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];
  const parseDay = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const dayLabel = (iso) => { const d = parseDay(iso); return `${WD[d.getDay()]} ${d.getDate()}. ${MON[d.getMonth()]}`; };
  const when = (ts) => {
    const d = new Date(ts), n = new Date(), t = d.toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });
    const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    return days === 0 ? "I dag " + t : days === 1 ? "I går " + t : days < 7 ? WD[d.getDay()] + " " + t : `${d.getDate()}. ${MON[d.getMonth()]}`;
  };
  const hm = (t) => (t || "").slice(0, 5).replace(":", ".");
  const groupName = (id) => id ? (ST.groups.find(g => g.id === id) || {}).name || "Gruppe" : "Alle";
  const kidName = (id) => (ST.kids.find(k => k.id === id) || {}).first_name || "";
  const toast = (t) => { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => e.classList.remove("on"), 2800); };
  const fail = (e) => { console.error(e); const m = String(e && (e.message || e)); toast(/forbidden/.test(m) ? "Det har du ikke adgang til." : /wrong_email/.test(m) ? "Invitationen er sendt til en anden mailadresse." : /invite_(used|expired)|invalid_invite/.test(m) ? "Invitationen er brugt eller udløbet. Bed skolen om en ny." : "Noget gik galt. Prøv igen."); };
  const go = (h) => { if (location.hash === "#" + h) route(); else location.hash = h; };
  const val = (id) => ($("#" + id) || {}).value || "";

  const I = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/></svg>',
    msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    pic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-6-6-9 9"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    kids: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M14 20c0-3 1.5-5 4-5s4 2 4 5"/></svg>'
  };

  /* ---------- tema pr. skole ---------- */
  function skin() {
    const s = ST.school; if (!s) return;
    const r = document.documentElement.style;
    r.setProperty("--main", s.color_main); r.setProperty("--acc", s.color_accent);
    document.title = s.short_name + " · Skolestuen";
    $('meta[name="theme-color"]').content = s.color_main;
  }

  /* ---------- ramme ---------- */
  let unread = 0;
  function shell(title, body, tab) {
    const st = ST.role === "staff";
    const tabs = [["forside", st ? I.kids : I.home, st ? "I dag" : "Forside"], ["beskeder", I.msg, "Beskeder"], ["kalender", I.cal, "Kalender"], ["billeder", I.pic, "Billeder"], ["mere", I.more, "Mere"]];
    const demo = A.mode === "demo" ? `<div class="demo">Demo med eksempeldata. Vis som:
      <button data-role="parent" aria-pressed="${A.role === "parent"}">Forælder</button><button data-role="staff" aria-pressed="${A.role === "staff"}">Pædagog</button><button data-role="admin" aria-pressed="${A.role === "admin"}">Skoleleder</button></div>` : "";
    app.innerHTML = `${demo}<header class="top"><span class="mark" aria-hidden="true">${I.shield}</span><span class="t">${esc(title)}</span><span class="secure" title="Krypteret forbindelse. Data opbevares i EU.">${I.lock}<span>Sikker · EU</span></span><a class="av" href="#mere" aria-label="Mig">${esc((myName() || "?")[0])}</a></header>
      <main id="main">${body}</main>
      <nav class="tabs" aria-label="Menu">${tabs.map(([id, ic, l]) => `<a href="#${id}" ${tab === id ? 'aria-current="page"' : ""}>${ic}<span>${l}</span>${id === "beskeder" && unread && !st ? `<span class="dot">${unread}</span>` : ""}</a>`).join("")}</nav>`;
    window.scrollTo(0, 0);
  }
  const myName = () => ST.role === "staff" ? (ST.me.staff[0] || {}).name : ((ST.me.children[0] && ST.parentName) || "");
  const kidColor = (id) => (ST.kids.find(k => k.id === id) || (ST.allKids || []).find(k => k.id === id) || {}).color || "koral";
  const kidTag = (id) => `<span class="kt c-${esc(kidColor(id))}">${esc(kidName(id) || ((ST.allKids || []).find(k => k.id === id) || {}).first_name || "")}</span>`;
  const kidChips = () => ST.role === "parent" && ST.kids.length > 1 ? `<div class="chips" role="group" aria-label="Barn">${[["alle", "Alle børn"], ...ST.kids.map(k => [k.id, k.first_name])].map(([id, n]) => `<button class="chip" data-kid="${esc(id)}" aria-pressed="${ST.kid === id}">${id === "alle" ? "" : `<span class="kd c-${esc(kidColor(id))}"></span>`}${esc(n)}</button>`).join("")}</div>` : "";
  const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); };
  const isoDay = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const WDL = ["Søndag", "Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag"];
  // Lektioner for et barn en given dag (A-uge = lige ugenummer)
  // Fridage: aftaler med mærket Ferie, Fri, Fridag eller Lukket skjuler skemaet for de børn, de gælder.
  const OFF = ["ferie", "fri", "fridag", "lukket"];
  const isOff = (k, iso, evs) => (evs || []).some(e => OFF.includes((e.tag || "").trim().toLowerCase()) && e.starts_on <= iso && (e.ends_on || e.starts_on) >= iso && (!e.group_id || k.groups.includes(e.group_id)));
  const lessonsFor = (kid, date, lessons, evs) => { const k = ST.kids.find(x => x.id === kid); if (!k || isOff(k, isoDay(date), evs)) return []; const wd = date.getDay(), ab = isoWeek(date) % 2 === 0 ? "A" : "B";
    return lessons.filter(l => l.weekday === wd && (!l.week || l.week === ab) && k.groups.includes(l.group_id)).sort((a, b) => a.starts.localeCompare(b.starts)); };
  // Er aftalen/beskeden relevant for det valgte barn?
  const forKid = (groupId) => ST.role !== "parent" || ST.kid === "alle" || !groupId || (ST.kids.find(k => k.id === ST.kid) || { groups: [] }).groups.includes(groupId);
  const whoFor = (groupId, childId) => {
    if (childId) return ST.role === "parent" ? kidName(childId) : (((ST.allKids || []).find(k => k.id === childId) || {}).first_name || "") + "s forældre";
    if (ST.role !== "parent") return groupName(groupId);
    if (!groupId) return "Alle";
    return ST.kids.filter(k => k.groups.includes(groupId)).map(k => k.first_name).join(", ") || groupName(groupId);
  };
  const kidsFor = (groupId, childId) => ST.role !== "parent" ? [] : childId ? [childId] : ST.kids.filter(k => !groupId || k.groups.includes(groupId)).map(k => k.id);
  const whoTags = (groupId, childId) => ST.role !== "parent" ? `<span class="pill">${esc(whoFor(groupId, childId))}</span>` : (!groupId && !childId ? '<span class="pill">Alle</span>' : kidsFor(groupId, childId).map(kidTag).join(" "));
  const ANS = { ja: "Deltager", nej: "Deltager ikke", maaske: "Måske" };
  const rsvpBox = (e, full) => {
    if (!e.rsvp) return "";
    if (ST.role === "staff") return `<div class="rsvp"><button class="btn alt" data-sum="${esc(e.id)}">Se tilmeldinger</button><div id="sum-${esc(e.id)}"></div></div>`;
    const late = e.rsvp_by && e.rsvp_by < A.today();
    if (!full && (e.consent_text || e.packing)) { const open = kidsFor(e.group_id).filter(k => !(ST.responses || []).some(x => x.event_id === e.id && x.child_id === k)).length;
      return `<div class="rsvp"><a class="btn ${open && !late ? "" : "alt"}" href="#aftale-${esc(e.id)}">${open && !late ? "Svar og se pakkeliste" : "Se turen"}</a></div>`; }
    return `<div class="rsvp">${e.rsvp_by ? `<span class="k">Svar senest ${esc(dayLabel(e.rsvp_by))}</span>` : ""}${kidsFor(e.group_id).map(k => { const r = (ST.responses || []).find(x => x.event_id === e.id && x.child_id === k);
      const c = consentFor(e.id, k, r);
      return `<div class="rsvpkid"><div class="row" style="gap:6px">${kidTag(k)}${Object.entries(ANS).map(([v, l]) => `<button class="chip" ${late ? "disabled" : ""} data-rsvp="${esc(e.id)}" data-child="${esc(k)}" data-ans="${v}" aria-pressed="${!!r && r.answer === v}">${l}</button>`).join("")}</div>
        ${e.consent_text ? `<div class="consent"><span>${esc(e.consent_text)}</span><span class="row" style="gap:6px">${[["ja", "Ja", true], ["nej", "Nej", false]].map(([v, l, bv]) => `<button class="chip" ${late ? "disabled" : ""} data-cons="${esc(e.id)}" data-child="${esc(k)}" data-v="${v}" aria-pressed="${c === bv}">${l}</button>`).join("")}</span></div>` : ""}</div>`; }).join("")}</div>`;
  };
  // Samtykke valgt på skærmen (før "Deltager") eller gemt i svaret
  const consentFor = (ev, k, r) => { const key = ev + "|" + k; return ST.pc && key in ST.pc ? ST.pc[key] : r && r.consent != null ? r.consent : null; };
  // Links til skolens egne værktøjer: vis hvilken tjeneste, de åbner i (ingen indlejring, så intet hentes fra tjenesten, før man trykker).
  const linkInfo = (url) => {
    let u; try { u = new URL(url); } catch { return { name: "Link", host: "", ic: "↗" }; }
    const h = u.hostname.replace(/^www\./, ""), p = u.pathname;
    const g = (n, ic) => ({ name: n, host: h, ic });
    if (h === "docs.google.com") return p.startsWith("/spreadsheets") ? g("Google Regneark", "▦") : p.startsWith("/presentation") ? g("Google Præsentation", "▭") : p.startsWith("/forms") ? g("Google Formular", "☑") : g("Google Dokument", "≡");
    if (h === "drive.google.com") return g("Google Drev", "▲");
    if (h === "photos.google.com" || h === "photos.app.goo.gl") return g("Google Fotos", "◉");
    if (/(^|\.)dropbox\.com$/.test(h)) return g("Dropbox", "◆");
    if (h === "1drv.ms" || h === "onedrive.live.com" || /sharepoint\.com$/.test(h)) return g("OneDrive", "☁");
    if (/(^|\.)icloud\.com$/.test(h)) return g("iCloud", "☁");
    if (/\.pdf$/i.test(p)) return g("PDF", "▤");
    return g(h, "↗");
  };
  const docRow = (d, canDel) => { const li = d.path ? { name: "PDF i Skolestuen", host: "", ic: "▤" } : linkInfo(d.url);
    return `<div class="item linkrow" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="lic" aria-hidden="true">${esc(li.ic)}</span><button class="linkbtn2" data-doc="${esc(d.id)}"><b>${esc(d.title)}</b><br><span class="k">${esc(li.name)}${d.path ? "" : " · åbner i ny fane"}</span></button>${canDel ? `<button class="btn alt" data-del-doc="${esc(d.id)}" aria-label="Fjern ${esc(d.title)}">Fjern</button>` : "<span></span>"}</div>`; };
  const evRow = (e) => `<div class="item"><div class="dt"><b>${parseDay(e.starts_on).getDate()}</b><span>${MON[parseDay(e.starts_on).getMonth()]}</span></div>
    <div><a class="evlink" href="#aftale-${esc(e.id)}"><b>${esc(e.title)}</b></a><div class="k">${esc(dayLabel(e.starts_on))}${e.ends_on && e.ends_on !== e.starts_on ? " – " + esc(dayLabel(e.ends_on)) : ""}${e.start_time ? " kl. " + esc(hm(e.start_time)) : ""}${e.location ? " · " + esc(e.location) : ""}</div><div class="tags">${whoTags(e.group_id)}${e.tag ? ` <span class="pill">${esc(e.tag)}</span>` : ""}</div>${rsvpBox(e)}</div>
    ${ST.role === "staff" ? `<button class="btn alt" data-del-event="${esc(e.id)}" aria-label="Slet aftale">Slet</button>` : "<span></span>"}</div>`;

  /* ---------- visninger ---------- */
  const V = {};

  V.forside = async () => {
    if (ST.role === "staff") return V.idag();
    const [msgs, evs, abs, lessons, resp] = await Promise.all([A.messages(ST.schoolId), A.events(ST.schoolId), A.absences(ST.schoolId), A.lessons(ST.schoolId), A.responses()]);
    ST.responses = resp;
    unread = msgs.filter(m => !m.read).length;
    const t = A.today();
    const remember = msgs.filter(m => m.remember_text && forKid(m.group_id) && (!m.child_id || ST.kid === "alle" || m.child_id === ST.kid) && (!m.remember_on || m.remember_on >= t)).slice(0, 5);
    const todayEv = evs.filter(e => e.starts_on === t && forKid(e.group_id));
    const next = evs.filter(e => e.starts_on >= t && forKid(e.group_id)).slice(0, 4);
    const sickToday = abs.filter(a => a.from_date <= t && a.to_date >= t);
    // Skoledag: i dag indtil sidste lektion er slut, derefter næste skoledag (som i Hverdag)
    const nowHM = new Date().toTimeString().slice(0, 5);
    const schoolDay = ST.kids.filter(k => ST.kid === "alle" || k.id === ST.kid).map(k => {
      for (let i = 0; i < 28; i++) { const d = parseDay(A.addDays(t, i)); const ls = lessonsFor(k.id, d, lessons, evs); if (!ls.length) continue; if (i === 0 && ls[ls.length - 1].ends.slice(0, 5) <= nowHM) continue;
        const when2 = i === 0 ? "i dag" : i === 1 ? "i morgen" : i < 7 ? WDL[d.getDay()].toLowerCase() : WDL[d.getDay()].toLowerCase() + " " + d.getDate() + ". " + MON[d.getMonth()]; const bring = [...new Set(ls.map(l => l.bring).filter(Boolean))];
        return `<div class="item" style="grid-template-columns:auto minmax(0,1fr)">${kidTag(k.id)}<span><b>${esc(when2[0].toUpperCase() + when2.slice(1))}:</b> ${esc([...new Set(ls.map(l => l.subject))].join(" · "))}<br><span class="k">Fri kl. ${esc(hm(ls[ls.length - 1].ends))}</span>${bring.length ? ` <span class="pill w">Husk ${esc(bring.join(", ").toLowerCase())}</span>` : ""}</span></div>`; }
      return ""; }).join("");
    const needAnswer = evs.filter(e => e.rsvp && e.starts_on >= t && (!e.rsvp_by || e.rsvp_by >= t)).flatMap(e => kidsFor(e.group_id).filter(k => (ST.kid === "alle" || k === ST.kid) && !resp.some(r => r.event_id === e.id && r.child_id === k)).map(k => ({ e, k })));
    shell(ST.school.short_name, `${kidChips()}
      <div class="hero"><span class="k">${esc(dayLabel(t))}</span><h2>${todayEv.length ? esc(todayEv[0].title) : "Hej " + esc(ST.parentName || "")}</h2>
      <p style="margin:.3em 0 0">${unread ? `${unread} ulæst${unread > 1 ? "e" : ""} besked${unread > 1 ? "er" : ""}.` : "Du har læst alle beskeder."}${sickToday.length ? " " + esc(sickToday.map(a => kidName(a.child_id)).join(" og ")) + " er meldt " + esc(sickToday[0].kind) + " i dag." : ""}</p></div>
      ${needAnswer.length ? `<div class="card"><h3>Svar mangler</h3><div class="list">${needAnswer.map(({ e, k }) => `<a class="item" href="#kalender" style="grid-template-columns:auto minmax(0,1fr) auto">${kidTag(k)}<span>${esc(e.title)}<br><span class="k">${esc(dayLabel(e.starts_on))}${e.rsvp_by ? " · svar senest " + esc(dayLabel(e.rsvp_by)) : ""}</span></span><span class="pill w">Svar</span></a>`).join("")}</div></div>` : ""}
      ${schoolDay ? `<div class="card"><h3>Skoledag</h3><div class="list">${schoolDay}</div></div>` : ""}
      <div class="card"><h3>Husk</h3>${remember.length ? `<div class="list">${remember.map(m => `<a class="item" href="#besked-${esc(m.id)}" style="grid-template-columns:auto minmax(0,1fr)"><span>${whoTags(m.group_id, m.child_id)}</span><span>${esc(m.remember_text)}${m.remember_on ? ` <span class="k">· ${esc(dayLabel(m.remember_on))}</span>` : ""}</span></a>`).join("")}</div>` : '<span class="k">Intet at huske lige nu.</span>'}</div>
      <div class="card"><h3>Næste i kalenderen</h3>${next.length ? `<div class="list">${next.map(evRow).join("")}</div>` : '<span class="k">Ingen kommende aftaler.</span>'}</div>
      <div class="card row"><div class="grow"><h3>Er et barn sygt?</h3><span class="k">Meld fra her. Læreren eller pædagogen og kontoret ser det med det samme.</span></div><a class="btn acc" href="#fravaer">Meld syg</a></div>`, "forside");
  };

  V.idag = async () => {
    const st = ST.me.staff[0];
    const [kids, ci, abs, msgs] = await Promise.all([A.children(ST.schoolId), A.checkins(ST.schoolId), A.absences(ST.schoolId), A.messages(ST.schoolId)]);
    ST.allKids = kids;
    const mine = st.groups.length ? kids.filter(k => k.child_groups.some(g => st.groups.includes(g.group_id))) : kids;
    const t = A.today();
    const here = mine.filter(k => { const c = ci.find(x => x.child_id === k.id); return c && c.in_at && !c.out_at; }).length;
    const sick = abs.filter(a => a.from_date <= t && a.to_date >= t);
    const mineMsgs = msgs.filter(m => m.author_id === ST.me.user_id).slice(0, 3);
    shell(ST.school.short_name, `<div class="hero"><span class="k">${esc(dayLabel(t))} · ${esc(st.groups.map(groupName).join(", ") || "Hele skolen")}</span><h2>${here} af ${mine.length} er her</h2><a class="btn acc" href="#komme-gaa" style="margin-top:8px">Komme/gå</a></div>
      <div class="card"><h3>Fravær i dag</h3>${sick.length ? `<div class="list">${sick.map(a => `<div class="item" style="grid-template-columns:auto minmax(0,1fr)"><span class="pill w">${esc(a.kind)}</span><span>${esc((kids.find(k => k.id === a.child_id) || {}).first_name || "")}${a.note ? ` <span class="k">· ${esc(a.note)}</span>` : ""}</span></div>`).join("")}</div>` : '<span class="k">Ingen meldt syge eller fri.</span>'}</div>
      <div class="card"><h3>Dine seneste beskeder</h3>${mineMsgs.length ? `<div class="list">${mineMsgs.map(m => `<a class="item" href="#besked-${esc(m.id)}" style="grid-template-columns:minmax(0,1fr) auto"><span>${esc(m.subject)}<br><span class="k">${esc(groupName(m.group_id))} · ${esc(when(m.created_at))}</span></span><span class="k">Se læst</span></a>`).join("")}</div>` : '<span class="k">Du har ikke sendt beskeder endnu.</span>'}
      <a class="btn full" href="#ny-besked" style="margin-top:10px">Ny besked</a></div>`, "forside");
  };

  V["komme-gaa"] = async () => {
    const st = ST.me.staff[0];
    const [kids, ci, abs] = await Promise.all([A.children(ST.schoolId), A.checkins(ST.schoolId), A.absences(ST.schoolId)]);
    const t = A.today();
    const groups = ST.groups.filter(g => g.kind !== "klasse" || st.groups.includes(g.id));
    ST.cgGroup = ST.cgGroup || st.groups[0] || (groups[0] || {}).id;
    const list = kids.filter(k => k.child_groups.some(g => g.group_id === ST.cgGroup));
    const state = (k) => { const c = ci.find(x => x.child_id === k.id); return !c || !c.in_at ? "ikke" : c.out_at ? "gået" : "her"; };
    shell("Komme/gå", `<div class="chips">${groups.map(g => `<button class="chip" data-cg="${esc(g.id)}" aria-pressed="${g.id === ST.cgGroup}">${esc(g.name)}</button>`).join("")}</div>
      <p class="k">Tryk på et barn for at krydse ind eller ud. ${list.filter(k => state(k) === "her").length} af ${list.length} er her.</p>
      <div class="cg">${list.map(k => { const s = state(k), c = ci.find(x => x.child_id === k.id) || {}, a = abs.find(x => x.child_id === k.id && x.from_date <= t && x.to_date >= t);
        return `<button class="${s === "her" ? "in" : s === "gået" ? "out" : ""}" data-chk="${esc(k.id)}" data-state="${s}"><b>${esc(k.first_name)}</b><br><span class="${a ? "pill w" : s === "her" ? "pill g" : "k"}">${a ? "Meldt " + esc(a.kind) : s === "her" ? "Kom " + esc(new Date(c.in_at).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })) : s === "gået" ? "Hentet" + (c.picked_up_by ? " af " + esc(c.picked_up_by) : "") : "Ikke kommet"}</span></button>`; }).join("") || '<span class="k">Ingen børn i gruppen.</span>'}</div>`, "forside");
  };

  V.beskeder = async () => {
    const msgs = await A.messages(ST.schoolId);
    unread = msgs.filter(m => !m.read).length;
    const list = msgs.filter(m => forKid(m.group_id) && (!m.child_id || ST.role !== "parent" || ST.kid === "alle" || m.child_id === ST.kid));
    if (ST.role === "staff" && !ST.allKids) ST.allKids = await A.children(ST.schoolId);
    shell("Beskeder", `${ST.role === "staff" ? '<a class="btn full" href="#ny-besked" style="margin-bottom:12px">Ny besked</a>' : ""}${kidChips()}
      <div class="card list">${list.map(m => `<a class="item ${m.read || ST.role === "staff" ? "" : "unread"}" href="#besked-${esc(m.id)}"><span class="av" style="background:var(--acc);color:#06232c">${esc(m.author_name[0])}</span><span><b class="s">${m.sensitive ? `<span class="lockic" title="Følsom besked">${I.lock}</span>` : ""}${esc(m.subject)}</b><br><span class="k">${esc(m.author_name)} · ${esc(when(m.created_at))}</span><span class="tags">${whoTags(m.group_id, m.child_id)}</span></span><span></span></a>`).join("") || '<span class="k">Ingen beskeder endnu.</span>'}</div>`, "beskeder");
  };

  V.besked = async (id) => {
    const msgs = await A.messages(ST.schoolId);
    const m = msgs.find(x => x.id === id);
    if (!m) return go("beskeder");
    if (ST.role === "parent" && !m.read) { A.markRead(id).catch(() => {}); }
    const replies = await A.replies(id);
    let extra = "";
    if (ST.role === "staff") {
      const s = m.receipt ? await A.stats(id).catch(() => null) : null;
      const threads = [...new Set(replies.map(r => r.parent_user_id))];
      extra = `${s ? `<div class="card"><h3>Læst af ${s.read} af ${s.parents} familier</h3>${s.unread_names.length ? `<span class="k">Mangler: ${esc(s.unread_names.join(", "))}</span>` : '<span class="k">Alle har læst.</span>'}</div>` : ""}
        ${threads.map(p => { const rs = replies.filter(r => r.parent_user_id === p); return `<div class="card"><h3>Svar fra ${esc(rs[0].author_name)}</h3>${rs.map(r => `<div class="bubble ${r.author_id === ST.me.user_id ? "me" : ""}"><span class="k">${esc(r.author_name)} · ${esc(when(r.created_at))}</span><div class="body-text">${esc(r.body)}</div></div>`).join("")}
          <form data-reply="${esc(p)}"><label for="re-${esc(p)}">Svar</label><textarea id="re-${esc(p)}" rows="2" required></textarea><button class="btn" style="margin-top:8px">Send svar</button></form></div>`; }).join("")}
        ${m.author_id === ST.me.user_id || ST.admin ? `<button class="btn danger" data-del-msg="${esc(m.id)}">Slet besked</button>` : ""}`;
    } else {
      extra = `<div class="card"><h3>Skriv til ${esc(m.author_name)}</h3><span class="k">Kun du og skolens personale kan se svaret.</span>
        ${replies.map(r => `<div class="bubble ${r.author_id === ST.me.user_id ? "me" : ""}"><span class="k">${esc(r.author_name)} · ${esc(when(r.created_at))}</span><div class="body-text">${esc(r.body)}</div></div>`).join("")}
        <form data-reply="${esc(ST.me.user_id)}"><label for="re-me">Svar</label><textarea id="re-me" rows="3" required></textarea><button class="btn full" style="margin-top:8px">Send svar</button></form></div>`;
    }
    shell("Besked", `<a class="btn alt" href="#beskeder">← Beskeder</a>
      ${m.sensitive ? `<div class="sens">${I.lock}<span><b>Følsom besked.</b> Indholdet vises ikke i notifikationer. Del det ikke uden for Skolestuen.</span></div>` : ""}
      <div class="card" style="margin-top:12px"><span class="k">${esc(m.author_name)} til ${esc(whoFor(m.group_id, m.child_id))} · ${esc(when(m.created_at))}</span><h2 style="font-size:22px;margin:6px 0">${esc(m.subject)}</h2><div class="body-text">${esc(m.body)}</div>
      ${m.remember_text ? `<p><span class="pill w">Husk</span> ${esc(m.remember_text)}${m.remember_on ? " · " + esc(dayLabel(m.remember_on)) : ""}</p>` : ""}</div>${extra}`, "beskeder");
  };

  V["ny-besked"] = async () => {
    if (ST.role !== "staff") return go("beskeder");
    const st = ST.me.staff[0];
    const opts = ST.groups.filter(g => g.active).sort((a, b) => (st.groups.includes(b.id) - st.groups.includes(a.id)));
    const kids = ST.allKids = ST.allKids || await A.children(ST.schoolId);
    shell("Ny besked", `<a class="btn alt" href="#beskeder">← Beskeder</a>
      <form id="f-msg" class="card" style="margin-top:12px">
        <label for="m-to">Til</label><select id="m-to">${opts.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}<option value="">Alle forældre på skolen</option><optgroup label="Ét barns forældre">${kids.map(k => `<option value="c:${esc(k.id)}">${esc(k.first_name)} ${esc(k.last_name)}</option>`).join("")}</optgroup></select>
        <label for="m-sub">Emne</label><input id="m-sub" required maxlength="140">
        <label for="m-body">Besked</label><textarea id="m-body" rows="6" required maxlength="8000"></textarea>
        <label for="m-rem">Husk (valgfri, vises på forældrenes forside)</label><input id="m-rem" maxlength="140" placeholder="Fx Madpakke og regntøj">
        <label for="m-remd">Husk til dato (valgfri)</label><input id="m-remd" type="date">
        <div class="tog"><label for="m-rec" style="margin:0">Vis hvem der har læst</label><input id="m-rec" type="checkbox" checked></div>
        <div class="tog"><label for="m-sens" style="margin:0">Følsom besked (fx om et barns trivsel eller helbred)</label><input id="m-sens" type="checkbox"></div>
        <p class="k">Skriv ikke helbredsoplysninger eller andet følsomt om enkelte børn i beskeder til grupper.</p>
        <button class="btn full">Send</button></form>`, "beskeder");
  };

  V.kalender = async () => {
    const [evs, lessons, resp] = await Promise.all([A.events(ST.schoolId), A.lessons(ST.schoolId), A.responses()]);
    ST.responses = resp; ST.lessons = lessons;
    const t = A.today(), mode = ST.calMode || "uge";
    const modes = `<div class="seg" role="tablist">${[["uge", "Uge"], ["liste", "Liste"], ["skema", "Skema"]].map(([m, l]) => `<button role="tab" data-cal="${m}" aria-selected="${mode === m}">${l}</button>`).join("")}</div>`;
    let body = "";
    if (mode === "liste") {
      const list = evs.filter(e => (e.ends_on || e.starts_on) >= t && forKid(e.group_id)).sort((a, b) => a.starts_on.localeCompare(b.starts_on) || (a.start_time || "").localeCompare(b.start_time || ""));
      body = `<div class="card list">${list.map(evRow).join("") || '<span class="k">Ingen kommende aftaler.</span>'}</div>`;
    } else if (mode === "uge") {
      const base = parseDay(t); base.setDate(base.getDate() + (base.getDay() === 6 ? 2 : base.getDay() === 0 ? 1 : 0)); // i weekenden vises næste uge
      const mon = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ((base.getDay() + 6) % 7) + 7 * (ST.wk || 0));
      const days = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
      const kids = ST.role === "parent" ? ST.kids.filter(k => ST.kid === "alle" || k.id === ST.kid) : [];
      body = `<div class="row" style="margin-bottom:10px"><button class="btn alt" data-wk="-1" aria-label="Forrige uge">‹</button><b class="grow" style="text-align:center">Uge ${isoWeek(mon)} · ${mon.getDate()}. ${MON[mon.getMonth()]} – ${days[4].getDate()}. ${MON[days[4].getMonth()]}</b><button class="btn alt" data-wk="1" aria-label="Næste uge">›</button></div>
        ${ST.wk ? '<button class="btn alt full" data-wk="0" style="margin-bottom:10px">Til denne uge</button>' : ""}
        ${days.map((d, i) => { const iso = isoDay(d); const de = evs.filter(e => e.starts_on <= iso && (e.ends_on || e.starts_on) >= iso && forKid(e.group_id));
          const ls = kids.map(k => ({ k, ls: lessonsFor(k.id, d, lessons, evs) })).filter(x => x.ls.length);
          if (i > 4 && !de.length) return "";
          return `<div class="card day ${iso === t ? "today" : ""}"><h3>${WDL[d.getDay()]} <span class="k">${d.getDate()}. ${MON[d.getMonth()]}</span>${iso === t ? ' <span class="pill">I dag</span>' : ""}</h3>
            ${de.map(e => `<div class="ev"><a class="evlink" href="#aftale-${esc(e.id)}"><b>${e.start_time ? esc(hm(e.start_time)) + " " : ""}${esc(e.title)}</b></a><div class="tags">${whoTags(e.group_id)}${e.tag ? ` <span class="pill">${esc(e.tag)}</span>` : ""}</div>${rsvpBox(e)}</div>`).join("")}
            ${ls.map(({ k, ls }) => `<div class="les">${kidTag(k.id)} <span class="k">${esc(hm(ls[0].starts))}–${esc(hm(ls[ls.length - 1].ends))}</span> ${esc([...new Set(ls.map(l => l.subject))].join(" · "))}${ls.some(l => l.bring) ? ` <span class="pill w">Husk ${esc([...new Set(ls.map(l => l.bring).filter(Boolean))].join(", ").toLowerCase())}</span>` : ""}</div>`).join("")}
            ${!de.length && !ls.length ? '<span class="k">Intet i kalenderen.</span>' : ""}</div>`; }).join("")}`;
    } else {
      body = await skemaView(lessons);
    }
    shell("Kalender", `${ST.role === "staff" ? '<a class="btn full" href="#ny-aftale" style="margin-bottom:12px">Ny aftale</a>' : ""}${modes}${mode !== "skema" ? kidChips() : ""}${body}
      ${ST.role === "parent" ? '<div class="card row"><div class="grow"><h3>Se kalenderen i Hverdag eller din egen kalender</h3><span class="k">Et personligt link med jeres børns aftaler.</span></div><a class="btn acc" href="#hverdag">Forbind</a></div>' : ""}`, "kalender");
  };

  // Skema: forælder ser ét barn ad gangen; personale med rettigheder kan rette klassens skema.
  async function skemaView(lessons) {
    const WD5 = ["Man", "Tir", "Ons", "Tor", "Fre"];
    let groupId, title, canEdit = false;
    if (ST.role === "parent") {
      const k = ST.kids.find(x => x.id === ST.skemaKid) || ST.kids.find(x => lessons.some(l => x.groups.includes(l.group_id))) || ST.kids[0];
      if (!k) return '<div class="card"><span class="k">Intet skema.</span></div>';
      ST.skemaKid = k.id; groupId = lessons.find(l => k.groups.includes(l.group_id))?.group_id; title = k.first_name;
      var chips = ST.kids.length > 1 ? `<div class="chips">${ST.kids.map(x => `<button class="chip" data-skemakid="${esc(x.id)}" aria-pressed="${x.id === k.id}"><span class="kd c-${esc(x.color || "koral")}"></span>${esc(x.first_name)}</button>`).join("")}</div>` : "";
    } else {
      const st = ST.me.staff[0]; const cls = ST.groups.filter(g => g.kind === "klasse" || g.kind === "hold");
      groupId = ST.skemaGroup || st.groups.find(g => cls.some(c => c.id === g)) || (cls.find(c => lessons.some(l => l.group_id === c.id)) || cls[0] || {}).id; ST.skemaGroup = groupId; title = groupName(groupId);
      canEdit = ST.admin || st.groups.includes(groupId);
      var chips = `<label for="sk-g">Klasse eller hold</label><select id="sk-g">${cls.map(g => `<option value="${esc(g.id)}" ${g.id === groupId ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select><div style="height:10px"></div>`;
    }
    const ls = lessons.filter(l => l.group_id === groupId);
    const hasAB = ls.some(l => l.week);
    const cols = [1, 2, 3, 4, 5].map(wd => ls.filter(l => l.weekday === wd).sort((a, b) => a.starts.localeCompare(b.starts)));
    const grid = `<div class="scroll"><div class="skema">${cols.map((c, i) => `<div><b>${WD5[i]}</b>${c.map(l => `<div class="lesson"><span class="k">${esc(hm(l.starts))}–${esc(hm(l.ends))}${l.week ? " · " + esc(l.week) + "-uge" : ""}</span><br>${esc(l.subject)}${l.bring ? `<br><span class="pill w">${esc(l.bring)}</span>` : ""}${canEdit ? `<br><button class="linkbtn" data-del-lesson="${esc(l.id)}">Slet</button>` : ""}</div>`).join("") || '<span class="k">Fri</span>'}</div>`).join("")}</div></div>`;
    const form = canEdit ? `<form id="f-lesson" class="card"><h3>Tilføj lektion til ${esc(title)}</h3>
      <div class="row"><div class="grow"><label for="l-wd">Dag</label><select id="l-wd">${WD5.map((d, i) => `<option value="${i + 1}">${d}</option>`).join("")}</select></div><div class="grow"><label for="l-w">Uge</label><select id="l-w"><option value="">Alle uger</option><option value="A">A-uge (lige)</option><option value="B">B-uge (ulige)</option></select></div></div>
      <div class="row"><div class="grow"><label for="l-s">Fra</label><input id="l-s" type="time" value="08:00" required></div><div class="grow"><label for="l-e">Til</label><input id="l-e" type="time" value="08:45" required></div></div>
      <label for="l-sub">Fag</label><input id="l-sub" required maxlength="40" placeholder="Fx Dansk">
      <label for="l-b">Husk (valgfri)</label><input id="l-b" maxlength="80" placeholder="Fx Idrætstøj">
      <button class="btn full" style="margin-top:12px">Tilføj</button></form>` : "";
    return `${chips}<div class="card"><h3>Skema for ${esc(title || "")}</h3>${hasAB ? '<p class="k">A-uger er lige ugenumre.</p>' : ""}${ls.length ? grid : '<span class="k">Der er ikke lagt et skema ind endnu.</span>'}</div>${form}`;
  }

  V["ny-aftale"] = async () => {
    if (ST.role !== "staff") return go("kalender");
    shell("Ny aftale", `<a class="btn alt" href="#kalender">← Kalender</a>
      <form id="f-ev" class="card" style="margin-top:12px">
        <label for="e-title">Hvad</label><input id="e-title" required maxlength="140">
        <label for="e-for">For</label><select id="e-for"><option value="">Hele skolen og børnehuset</option>${ST.groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
        <div class="row"><div class="grow"><label for="e-day">Dato</label><input id="e-day" type="date" required value="${A.today()}"></div><div class="grow"><label for="e-end">Slutdato (valgfri)</label><input id="e-end" type="date"></div></div>
        <div class="row"><div class="grow"><label for="e-t1">Fra kl. (valgfri)</label><input id="e-t1" type="time"></div><div class="grow"><label for="e-t2">Til kl.</label><input id="e-t2" type="time"></div></div>
        <label for="e-loc">Sted (valgfri)</label><input id="e-loc" maxlength="120">
        <label for="e-tag">Type (valgfri)</label><input id="e-tag" maxlength="30" placeholder="Fx Tur, Emneuge, Ferie">
        <div class="tog"><label for="e-rsvp" style="margin:0">Bed forældrene svare (deltager / deltager ikke)</label><input id="e-rsvp" type="checkbox"></div>
        <label for="e-by">Svarfrist (valgfri)</label><input id="e-by" type="date">
        <details style="margin-top:12px"><summary><b>Tur eller lejrskole</b> <span class="k">(beskrivelse, pakkeliste, samtykke)</span></summary>
          <label for="e-note">Beskrivelse (valgfri)</label><textarea id="e-note" rows="3" maxlength="1000" placeholder="Fx program, afgang og hjemkomst"></textarea>
          <label for="e-pack">Pakkeliste (én ting pr. linje)</label><textarea id="e-pack" rows="5" maxlength="2000" placeholder="Sovepose\nGummistøvler\nMadpakke"></textarea>
          <label for="e-cons">Samtykke ved tilmelding (valgfri)</label><input id="e-cons" maxlength="300" placeholder="Fx Mit barn må bade under opsyn">
          <p class="k">Forældre svarer ja eller nej til samtykket, når de tilmelder. Svaret logges. Links, grupper og album tilføjer du bagefter på aftalens side.</p></details>
        <button class="btn full" style="margin-top:12px">Gem aftale</button></form>`, "kalender");
  };

  // Aftalens side: alt om en tur samlet ét sted (som et opslag med vedhæftninger)
  V.aftale = async (id) => {
    const [evs, docs, sets, albums, resp] = await Promise.all([A.events(ST.schoolId), A.documents(ST.schoolId), A.groupSets(ST.schoolId), A.albums(ST.schoolId), A.responses()]);
    const e = evs.find(x => x.id === id); if (!e) return go("kalender");
    ST.responses = resp; ST.docs = docs; ST.ev = e;
    const staff = ST.role === "staff";
    const att = docs.filter(d => d.event_id === id), mySets = sets.filter(g => g.event_id === id), al = albums.filter(a => a.event_id === id);
    const pk = (e.packing || "").split("\n").map(x => x.trim()).filter(Boolean);
    const checked = JSON.parse(localStorage.getItem("pak." + id) || "[]");
    const dates = esc(dayLabel(e.starts_on)) + (e.start_time ? " kl. " + esc(hm(e.start_time)) : "") + (e.ends_on && e.ends_on !== e.starts_on ? " – " + esc(dayLabel(e.ends_on)) + (e.end_time ? " kl. " + esc(hm(e.end_time)) : "") : "");
    const groupsHtml = mySets.map(g => {
      const ms = g.group_set_members;
      if (staff) { const by = {}; ms.forEach(m => (by[m.label] = by[m.label] || []).push(m.child_id));
        return `<div class="gset"><div class="row"><b class="grow">${esc(g.title)}</b><span class="k">${g.show_members ? "Forældre ser hele gruppen" : "Forældre ser kun eget barn"}</span></div>
          ${Object.keys(by).sort((a, b) => a.localeCompare(b, "da", { numeric: true })).map(l => `<div class="glab"><span class="pill">${esc(l)}</span> ${esc(by[l].map(c => ((ST.allKids || []).find(k => k.id === c) || {}).first_name || "").join(", "))}</div>`).join("")}
          <button class="linkbtn" data-del-set="${esc(g.id)}">Slet gruppeopdelingen</button></div>`; }
      return `<div class="gset"><b>${esc(g.title)}</b>${ms.filter(m => ST.kids.some(k => k.id === m.child_id)).map(m => { const others = ms.filter(x => x.label === m.label && x.child_id !== m.child_id);
        return `<div class="glab">${kidTag(m.child_id)} <span class="pill">${esc(m.label)}</span>${others.length ? ` <span class="k">sammen med ${esc(others.map(x => x.first_name || ((ST.allKids || []).find(k => k.id === x.child_id) || {}).first_name || "").filter(Boolean).join(", ") || others.length + " andre")}</span>` : ""}</div>`; }).join("")}</div>`;
    }).join("");
    shell(e.title, `<a class="btn alt" href="#kalender">← Kalender</a>
      <div class="card" style="margin-top:12px"><div class="tags" style="margin:0 0 6px">${whoTags(e.group_id)}${e.tag ? ` <span class="pill">${esc(e.tag)}</span>` : ""}</div>
        <h2 style="font-size:22px">${esc(e.title)}</h2><p class="k" style="margin:4px 0 0">${dates}${e.location ? " · " + esc(e.location) : ""}</p>
        ${e.note ? `<p class="body-text" style="margin:10px 0 0">${esc(e.note)}</p>` : ""}${rsvpBox(e, true)}</div>
      ${pk.length ? `<div class="card"><h3>Pakkeliste</h3>${staff ? "" : '<p class="k" style="margin:0 0 6px">Flueben gemmes kun på denne enhed.</p>'}<div class="pack">${pk.map((x, i) => `<label class="packi"><input type="checkbox" data-pak="${esc(id)}" value="${i}" ${checked.includes(i) ? "checked" : ""}> <span>${esc(x)}</span></label>`).join("")}</div></div>` : ""}
      ${att.length || staff ? `<div class="card"><h3>Vedhæftet</h3><div class="list">${att.map(d => docRow(d, staff)).join("") || '<span class="k">Intet vedhæftet endnu.</span>'}</div>
        ${staff ? `<form id="f-att" class="sub"><label for="at-title">Titel</label><input id="at-title" required maxlength="140" placeholder="Fx Program for lejrskolen">
          <label for="at-url">Link fra Google Drev, Dropbox, OneDrive …</label><input id="at-url" type="url" placeholder="https://"><label for="at-file">… eller PDF</label><input id="at-file" type="file" accept=".pdf,application/pdf">
          <p class="k">Tjek delingen hos tjenesten: linket bør kun kunne åbnes af dem, der skal. Læg ikke lister med helbredsoplysninger i et åbent link.</p>
          <button class="btn alt full">Vedhæft</button></form>` : ""}</div>` : ""}
      ${mySets.length || staff ? `<div class="card"><h3>Grupper</h3>${groupsHtml || '<span class="k">Ingen grupper endnu.</span>'}
        ${staff ? `<form id="f-gset" class="sub"><label for="gs-title">Navn</label><input id="gs-title" required maxlength="100" placeholder="Fx Værelser, Bålhold, Kørsel">
          <label for="gs-text">Kopiér to kolonner fra Excel eller Google Regneark (navn og gruppe) og sæt dem ind her</label>
          <textarea id="gs-text" rows="5" placeholder="Navn&#9;Værelse
Ella Hansen&#9;Værelse 3
Karl Ø&#9;Værelse 1"></textarea>
          <label for="gs-file">… eller vælg en CSV-fil (Excel: Gem som CSV · Sheets: Download som CSV)</label><input id="gs-file" type="file" accept=".csv,text/csv,text/plain">
          <div class="tog"><label for="gs-show" style="margin:0">Forældre må se fornavne på de andre i barnets gruppe</label><input id="gs-show" type="checkbox"></div>
          <div id="gs-prev"></div><button type="button" class="btn alt full" id="gs-check">Tjek navnene</button></form>` : ""}</div>` : ""}
      <div class="card"><h3>Billeder</h3>${al.map(a => `<a class="item" href="#album-${esc(a.id)}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(a.title)}</b><br><span class="k">${esc(when(a.created_at))}</span></span><span class="k">Se</span></a>`).join("") || `<span class="k">${staff ? "Opret et album til turen, så billederne ligger samme sted." : "Billeder fra turen kommer her bagefter."}</span>`}
        ${staff && !al.length ? `<button class="btn alt full" id="ev-album" style="margin-top:10px">Opret album til turen</button>` : ""}</div>
      ${staff ? `<button class="btn danger full" data-del-event="${esc(id)}">Slet aftale</button>` : ""}`, "kalender");
    if (staff && !ST.allKids) { ST.allKids = await A.children(ST.schoolId); if (mySets.length) route(); }
  };

  V.billeder = async () => {
    const al = await A.albums(ST.schoolId);
    shell("Billeder", `${ST.role === "staff" ? '<a class="btn full" href="#nyt-album" style="margin-bottom:12px">Nyt album</a>' : ""}${kidChips()}
      <div class="card list">${al.filter(a => forKid(a.group_id)).map(a => `<a class="item" href="#album-${esc(a.id)}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(a.title)}</b><br><span class="k">${esc(whoFor(a.group_id))} · ${esc(when(a.created_at))}</span></span><span class="k">Se</span></a>`).join("") || '<span class="k">Ingen albums endnu.</span>'}</div>
      <p class="k">Billeder af børn uden billedsamtykke vises kun for barnets egne forældre og personalet.</p>`, "billeder");
  };

  V.album = async (id) => {
    const [al, ph] = await Promise.all([A.albums(ST.schoolId), A.photos(id)]);
    const a = al.find(x => x.id === id); if (!a) return go("billeder");
    let up = "";
    if (ST.role === "staff") {
      const kids = (ST.allKids = ST.allKids || await A.children(ST.schoolId)).filter(k => !a.group_id || k.child_groups.some(g => g.group_id === a.group_id));
      up = `<form id="f-up" class="card" data-album="${esc(id)}"><h3>Tilføj billeder</h3>
        <label for="u-files">Billeder</label><input id="u-files" type="file" accept="image/*" multiple required>
        <label>Hvem er med? (gælder alle de valgte billeder)</label>
        <div class="cg">${kids.map(k => `<label style="margin:0;font-weight:400;display:flex;gap:8px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:8px"><input type="checkbox" name="kid" value="${esc(k.id)}"> ${esc(k.first_name)}${k.photo_consent ? "" : ' <span class="pill w">intet samtykke</span>'}</label>`).join("")}</div>
        <button class="btn full" style="margin-top:12px">Del billeder</button></form>`;
    }
    shell(a.title, `<a class="btn alt" href="${a.event_id ? "#aftale-" + esc(a.event_id) : "#billeder"}">← ${a.event_id ? "Turen" : "Billeder"}</a><div class="card" style="margin-top:12px"><span class="k">${esc(whoFor(a.group_id))} · ${ph.length} billeder${ST.role === "parent" ? " du kan se" : ""}</span>
      <div class="grid3" style="margin-top:10px">${ph.map(p => `<a class="ph" href="${esc(p.url || "#")}" target="_blank" rel="noopener"><img src="${esc(p.url || "")}" alt="Billede fra ${esc(a.title)}" loading="lazy"></a>`).join("")}</div></div>${up}`, "billeder");
  };

  V["nyt-album"] = async () => {
    shell("Nyt album", `<a class="btn alt" href="#billeder">← Billeder</a><form id="f-album" class="card" style="margin-top:12px">
      <label for="a-title">Navn</label><input id="a-title" required maxlength="100" placeholder="Fx Bål i skoven">
      <label for="a-for">Hvem kan se det</label><select id="a-for">${ST.groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}<option value="">Alle forældre</option></select>
      <button class="btn full" style="margin-top:12px">Opret album</button></form>`, "billeder");
  };

  V.mere = async () => {
    const items = ST.role === "staff"
      ? [["komme-gaa", "Komme/gå", "Kryds børn ind og ud"], ["fravaer", "Fravær", "Sygemeldinger og fri"], ["boern", "Børn", "Stamkort, hvem må hente, allergier"], ["dokumenter", "Dokumenter", "Årsplan, ferieplan, referater"]]
        .concat(ST.admin ? [["admin", "Administration", "Skole, grupper, import, invitationer, personale"], ["log", "Adgangslog", "Hvem har set hvad"]] : [])
      : [["boern", "Mine børn", "Stamkort, hvem må hente, billedsamtykke"], ["fravaer", "Meld syg eller fri", "Går direkte til personalet"], ["hverdag", "Forbind til Hverdag", "Skema, husk og ture på familiens tavle"], ["dokumenter", "Dokumenter", "Årsplan, ferieplan, referater"], ["privatliv", "Privatliv og adgangslog", "Se hvem der har set jeres data, hent jeres data"]];
    shell("Mere", `<div class="card list">${items.map(([h, t, d]) => `<a class="item" href="#${h}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${t}</b><br><span class="k">${d}</span></span><span>›</span></a>`).join("")}</div>
      <div class="card"><span class="k">Logget ind som ${esc(myName())} · ${esc(ST.school.name)}</span><br><button class="btn alt" id="logout" style="margin-top:10px">Log ud</button></div>
      <p class="foot">${I.lock} Krypteret forbindelse · Data opbevares i EU · ${esc(ST.school.name)} er dataansvarlig</p>`, "mere");
  };

  V.fravaer = async (pre) => {
    const abs = await A.absences(ST.schoolId);
    const kids = ST.role === "staff" ? (ST.allKids = await A.children(ST.schoolId)) : ST.kids;
    const name = (id) => (kids.find(k => k.id === id) || {}).first_name || "";
    const t = A.today();
    const form = ST.role === "parent" ? `<form id="f-abs" class="card"><h3>Meld syg eller fri</h3>
      <label for="ab-kid">Barn</label><select id="ab-kid">${kids.map(k => `<option value="${esc(k.id)}" ${k.id === pre ? "selected" : ""}>${esc(k.first_name)}</option>`).join("")}</select>
      <label for="ab-kind">Hvad</label><select id="ab-kind"><option value="syg">Syg</option><option value="fri">Fri (aftalt)</option><option value="senere">Kommer senere</option></select>
      <div class="row"><div class="grow"><label for="ab-from">Fra</label><input id="ab-from" type="date" value="${t}" required></div><div class="grow"><label for="ab-to">Til og med</label><input id="ab-to" type="date" value="${t}" required></div></div>
      <label for="ab-note">Besked (valgfri)</label><input id="ab-note" maxlength="300" placeholder="Fx kommer kl. 10">
      <p class="k">Skriv ikke diagnoser. "Syg" er nok.</p><button class="btn full">Send</button></form>` : "";
    const rows = abs.map(a => `<div class="item" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="pill ${a.kind === "syg" ? "w" : ""}">${esc(a.kind)}</span><span><b>${esc(name(a.child_id))}</b> <span class="k">${esc(dayLabel(a.from_date))}${a.to_date !== a.from_date ? " – " + esc(dayLabel(a.to_date)) : ""}${a.note ? " · " + esc(a.note) : ""}</span></span>${a.created_by === ST.me.user_id && a.from_date >= t ? `<button class="btn alt" data-del-abs="${esc(a.id)}">Fortryd</button>` : "<span></span>"}</div>`).join("");
    shell("Fravær", `${form}<div class="card"><h3>${ST.role === "staff" ? "Fravær de seneste 30 dage" : "Meldt fravær"}</h3><div class="list">${rows || '<span class="k">Intet fravær.</span>'}</div></div>`, "mere");
  };

  V.boern = async () => {
    const kids = ST.role === "staff" ? await A.children(ST.schoolId) : ST.kids.map(k => Object.assign({}, k, { child_groups: k.groups.map(g => ({ group_id: g })) }));
    ST.bf = ST.bf || "";
    const list = kids.filter(k => !ST.bf || k.child_groups.some(g => g.group_id === ST.bf));
    shell(ST.role === "staff" ? "Børn" : "Mine børn", `${ST.role === "staff" ? `<label for="bf">Gruppe</label><select id="bf"><option value="">Alle</option>${ST.groups.map(g => `<option value="${esc(g.id)}" ${ST.bf === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select><div style="height:12px"></div>` : ""}
      <div class="card list">${list.map(k => `<a class="item" href="#barn-${esc(k.id)}"><span class="av" style="background:var(--acc);color:#06232c">${esc(k.first_name[0])}</span><span><b>${esc(k.first_name)} ${esc(k.last_name)}</b><br><span class="k">${esc(k.child_groups.map(g => groupName(g.group_id)).join(", "))}</span></span>${k.photo_consent ? "" : '<span class="pill w">Ingen billeder</span>'}</a>`).join("") || '<span class="k">Ingen børn.</span>'}</div>
      ${ST.role === "staff" ? '<p class="k">Hver gang et barns kort åbnes, logges det. Forældrene kan se loggen.</p>' : ""}`, "mere");
  };

  V.barn = async (id) => {
    const c = await A.childCard(id);
    const d = c.details || {};
    const pick = (d.pickup || []).map(p => p.name + (p.relation ? " (" + p.relation + ")" : "")).join("\n");
    const canEdit = ST.role === "parent" || ST.admin;
    shell(c.child.first_name, `<a class="btn alt" href="#boern">← ${ST.role === "staff" ? "Børn" : "Mine børn"}</a>
      <div class="card" style="margin-top:12px"><h2 style="font-size:24px">${esc(c.child.first_name)} ${esc(c.child.last_name)}</h2><span class="k">${esc(c.groups.join(", "))}</span>
      <div class="tog"><span>Forældre</span><span class="k">${esc(c.guardians.map(g => g.name + (g.relation ? " (" + g.relation + ")" : "") + (g.phone ? " " + g.phone : "")).join(", ") || "Ingen endnu")}</span></div>
      ${ST.role === "parent" ? `<div class="tog"><span>Farve i appen</span><span class="row" style="gap:6px">${["koral", "safran", "lavendel", "salvie"].map(c => `<button class="swatch c-${c}" data-color="${c}" data-colorkid="${esc(id)}" aria-pressed="${c === kidColor(id)}" aria-label="${c}"></button>`).join("")}</span></div>` : ""}
      <div class="tog"><span>Billedsamtykke</span>${ST.role === "parent" ? `<button class="sw" role="switch" aria-checked="${c.child.photo_consent}" data-consent="${esc(id)}" aria-label="Billedsamtykke"></button>` : `<span class="pill ${c.child.photo_consent ? "g" : "w"}">${c.child.photo_consent ? "Ja" : "Nej"}</span>`}</div></div>
      <form id="f-child" class="card" data-child="${esc(id)}"><h3>Stamkort</h3>
        <label for="c-pick">Må hentes af (én pr. linje)</label><textarea id="c-pick" rows="3" ${canEdit ? "" : "readonly"}>${esc(pick)}</textarea>
        <label for="c-all">Allergier og kost</label><input id="c-all" value="${esc(d.allergies || "")}" maxlength="500" ${canEdit ? "" : "readonly"}>
        <label for="c-swim">Svømning</label><input id="c-swim" value="${esc(d.swim || "")}" maxlength="100" ${canEdit ? "" : "readonly"}>
        <label for="c-notes">Andet personalet skal vide</label><textarea id="c-notes" rows="3" maxlength="1000" ${canEdit ? "" : "readonly"}>${esc(d.notes || "")}</textarea>
        ${canEdit ? '<button class="btn full" style="margin-top:12px">Gem</button>' : '<p class="k">Kun forældre og kontoret kan rette stamkortet.</p>'}</form>`, "mere");
  };

  V.dokumenter = async () => {
    const all = await A.documents(ST.schoolId), docs = all.filter(d => !d.event_id);
    shell("Dokumenter", `${ST.admin ? `<form id="f-doc" class="card"><h3>Tilføj dokument</h3><label for="d-title">Titel</label><input id="d-title" required maxlength="140">
      <label for="d-file">Fil (PDF)</label><input id="d-file" type="file" accept=".pdf,application/pdf"><label for="d-url">… eller link fra Google Drev, Dropbox, OneDrive (https)</label><input id="d-url" type="url" placeholder="https://">
      <label for="d-for">Hvem kan se det</label><select id="d-for"><option value="">Alle</option>${ST.groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
      <button class="btn full" style="margin-top:12px">Tilføj</button></form>` : ""}
      <div class="card list">${docs.map(d => docRow(d, ST.admin)).join("") || '<span class="k">Ingen dokumenter endnu.</span>'}</div>`, "mere");
    ST.docs = all;
  };

  V.hverdag = async () => {
    if (ST.role !== "parent") return go("mere");
    const link = await A.hverdagLink(ST.schoolId);
    const status = link ? `<p class="okline">${I.check}<span><b>Forbundet</b> siden ${esc(when(link.created_at))}${link.last_fetch ? " · Hverdag hentede sidst " + esc(when(link.last_fetch)) : " · venter på, at Hverdag henter første gang"}</span></p>` : "";
    shell("Hverdag", `<a class="btn alt" href="#mere">← Mere</a>
      <div class="card" style="margin-top:12px"><h3>Forbind til Hverdag</h3>
      <p class="k">Hverdag er familiens tavle. Når I forbinder, kommer ${esc(ST.kids.map(k => k.first_name).join(" og "))}s skema, aftaler, husk, ture med pakkeliste og svar, der mangler, automatisk på tavlen.</p>
      <ul class="trust" style="margin-top:8px">${[["Sendes", "Skema, aftaler, husk fra beskeder, pakkelister, grupper på ture og antal ulæste beskeder."], ["Sendes aldrig", "Beskedtekster, billeder, stamkort, fravær og følsomme beskeder."], ["Svar og sygemelding", "Sker altid her i Skolestuen. Hverdag har knapper, der åbner den rigtige side."], ["I bestemmer", "Afbryd når som helst. Så stopper Hverdag med at hente med det samme."]].map(([t, d]) => `<li>${I.check}<span><b style="color:var(--ink)">${t}.</b> ${d}</span></li>`).join("")}</ul>
      ${status}
      <button class="btn full acc" id="hv-new" style="margin-top:12px">${link ? "Lav et nyt link" : "Forbind til Hverdag"}</button><div id="hv-out"></div>
      ${link ? '<button class="btn danger full" id="hv-off" style="margin-top:8px">Afbryd forbindelsen</button>' : ""}</div>
      <div class="card"><h3>Kun kalenderen</h3><p class="k">Til Google Kalender, iPhone eller Outlook: et kalenderlink med skolens aftaler for jeres børn.</p>
      <button class="btn alt full" id="ical">Lav kalenderlink</button><div id="ical-out"></div>
      <p class="k">Laver du et nyt link, holder det gamle op med at virke.</p></div>`, "mere");
  };

  V.privatliv = async () => {
    const log = await A.auditLog(ST.schoolId);
    shell("Privatliv", `<a class="btn alt" href="#mere">← Mere</a>
      <div class="card" style="margin-top:12px"><h3>Sådan beskyttes jeres data</h3><ul class="trust" style="margin-top:8px">${[["Adgang", "Kun personale på skolen og forældre til barnet. Andre forældre kan ikke se jeres barns oplysninger."], ["Opbevaring", "Krypteret i EU (Frankfurt). Billeder vises kun via midlertidige links."], ["Billeder", "Uden samtykke vises billeder af jeres barn kun for jer og personalet."], ["Sletning", "Data slettes automatisk efter skolens frister, og når barnet stopper."]].map(([t, d]) => `<li>${I.check}<span><b style="color:var(--ink)">${t}.</b> ${d}</span></li>`).join("")}</ul></div>
      <div class="card"><h3>Hvem har set eller ændret jeres børns data</h3><span class="k">Alt logges og gemmes i 13 måneder. ${esc(ST.school.name)} er dataansvarlig.</span>
      <div class="log" style="margin-top:10px">${log.slice(0, 100).map(l => `<div><span class="k">${esc(when(l.at))}</span><span>${esc(l.actor_name || "")} ${esc(l.action)} ${esc(entityLabel(l.entity))}${l.child_id ? " (" + esc(kidName(l.child_id)) + ")" : ""}</span></div>`).join("") || '<span class="k">Ingen opslag endnu.</span>'}</div></div>
      <div class="card"><h3>Jeres data</h3><span class="k">Hent en kopi af alt, skolen har registreret om jer og jeres børn (GDPR art. 15). Vil I have noget rettet eller slettet, så skriv til kontoret.</span>
      <button class="btn alt full" id="mydata" style="margin-top:10px">Vis mine data</button><div id="mydata-out"></div></div>`, "mere");
  };
  const entityLabel = (e) => ({ photo_consent: "", hverdag: "til Hverdag", event_responses: "en tilmelding", group_set_members: "en gruppe", checkins: "komme/gå", child_details: "stamkort", children: "barnets oplysninger", guardians: "forældreoplysninger", absences: "fravær", photo_children: "billede", messages: "besked", staff: "personale", child_groups: "gruppe" }[e] || e);

  V.log = async () => {
    if (!ST.admin) return go("mere");
    const [log, kids] = await Promise.all([A.auditLog(ST.schoolId), A.children(ST.schoolId)]);
    const n = (id) => (kids.find(k => k.id === id) || {}).first_name || "";
    shell("Adgangslog", `<div class="card"><span class="k">De seneste 200 hændelser. Logges automatisk og kan ikke ændres.</span><div class="log" style="margin-top:10px">${log.map(l => `<div><span class="k">${esc(when(l.at))}</span><span>${esc(l.actor_name || "")} ${esc(l.action)} ${esc(entityLabel(l.entity))}${l.child_id ? " (" + esc(n(l.child_id)) + ")" : ""}</span></div>`).join("")}</div></div>`, "mere");
  };

  /* ---------- administration ---------- */
  V.admin = async () => {
    if (!ST.admin) return go("mere");
    const [staff, inv] = await Promise.all([A.staff(ST.schoolId), A.invites(ST.schoolId)]);
    const s = ST.school;
    shell("Administration", `<form id="f-school" class="card"><h3>Skolen</h3>
        <label for="s-name">Navn</label><input id="s-name" value="${esc(s.name)}" maxlength="120" required>
        <label for="s-short">Kort navn (vises øverst)</label><input id="s-short" value="${esc(s.short_name)}" maxlength="30" required>
        <label for="s-motto">Motto</label><input id="s-motto" value="${esc(s.motto || "")}" maxlength="120">
        <div class="row"><div class="grow"><label for="s-c1">Hovedfarve</label><input id="s-c1" type="color" value="${esc(s.color_main)}"></div><div class="grow"><label for="s-c2">Accentfarve</label><input id="s-c2" type="color" value="${esc(s.color_accent)}"></div></div>
        <div class="row"><div class="grow"><label for="s-km">Slet beskeder efter (dage)</label><input id="s-km" type="number" min="30" max="1825" value="${s.keep_messages_days}"></div><div class="grow"><label for="s-kp">Slet billeder efter (dage)</label><input id="s-kp" type="number" min="30" max="1825" value="${s.keep_photos_days}"></div></div>
        <button class="btn full" style="margin-top:12px">Gem</button></form>
      <div class="card"><h3>Klasser, stuer og SFO</h3><div class="chips">${ST.groups.map(g => `<span class="chip">${esc(g.name)}</span>`).join("")}</div>
        <form id="f-group" class="row"><select id="g-kind" style="width:auto"><option value="klasse">Klasse</option><option value="stue">Stue</option><option value="sfo">SFO</option><option value="hold">Hold</option></select><input id="g-name" class="grow" style="flex:1" placeholder="Navn" required maxlength="60"><button class="btn">Tilføj</button></form></div>
      <form id="f-import" class="card"><h3>Importér børn</h3><span class="k">Indsæt fra regneark: fornavn, efternavn, klasse eller stue. Én pr. linje. Klasser og stuer oprettes automatisk.</span>
        <textarea id="imp" rows="5" placeholder="Ella;Jensen;3. klasse&#10;Bo;Jensen;Søpindsvin"></textarea><button class="btn full" style="margin-top:8px">Importér</button></form>
      <form id="f-inv" class="card"><h3>Invitér</h3>
        <label for="i-kind">Hvem</label><select id="i-kind"><option value="guardian">Forælder</option><option value="staff">Personale</option></select>
        <label for="i-name">Navn</label><input id="i-name" required maxlength="80"><label for="i-mail">E-mail</label><input id="i-mail" type="email" required>
        <div id="i-g"><label for="i-child">Barn</label><select id="i-child"></select><label for="i-rel">Relation</label><input id="i-rel" placeholder="Mor, far, plejeforælder" maxlength="30"></div>
        <div id="i-s" hidden><label for="i-role">Rolle</label><select id="i-role"><option value="laerer">Lærer</option><option value="paedagog">Pædagog</option><option value="kontor">Kontor</option><option value="admin">Leder (admin)</option></select></div>
        <button class="btn full" style="margin-top:12px">Lav invitation</button><div id="inv-out"></div></form>
      <div class="card"><h3>Personale</h3><div class="list">${staff.map(p => `<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(p.name)}</b> <span class="k">${esc(p.title || "")}</span></span><span class="pill">${esc({ admin: "Leder", kontor: "Kontor", laerer: "Lærer", paedagog: "Pædagog" }[p.role])}</span></div>`).join("")}</div></div>
      <div class="card"><h3>Åbne invitationer</h3><div class="list">${inv.filter(i => !i.accepted_at).map(i => `<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><span>${esc(i.name)} <span class="k">${esc(i.email)}</span></span><span class="pill">${i.kind === "staff" ? "Personale" : "Forælder"}</span></div>`).join("") || '<span class="k">Ingen.</span>'}</div></div>`, "mere");
    const kids = await A.children(ST.schoolId);
    $("#i-child").innerHTML = kids.map(k => `<option value="${esc(k.id)}">${esc(k.first_name)} ${esc(k.last_name)}</option>`).join("");
  };

  /* ---------- router ---------- */
  async function route() {
    const h = decodeURIComponent(location.hash.slice(1)) || "forside";
    const m = h.match(/^(besked|album|barn|aftale|fravaer)-(.+)$/);
    try {
      if (m) await V[m[1]](m[2]);
      else await (V[h] || V.forside)();
    } catch (e) { fail(e); }
  }

  /* ---------- login ---------- */
  function loginView(msg) {
    const s = ST.school || { name: "Skolestuen", motto: "Forældreintra til skoler og børnehuse" };
    app.innerHTML = `<div class="login"><div class="head"><span class="mark" aria-hidden="true">${I.shield}</span><h1>${esc(s.name)}</h1><p>${esc(s.motto || "Sikkert forældreintra")}</p></div>
      <div class="panel"><h2 style="font-size:20px;margin-bottom:14px">Log ind</h2>
      ${C.mitid === "on" ? '<button class="mitid" id="mitid"><i>MitID</i> Log ind med MitID</button><p class="or">eller</p>' : ""}
      ${A.mode === "demo" ? `<button class="btn full" data-role="parent">Prøv som forælder</button><button class="btn alt full" style="margin-top:8px" data-role="staff">Prøv som pædagog</button><button class="btn alt full" style="margin-top:8px" data-role="admin">Prøv som skoleleder</button><p class="k">Demo med eksempeldata. Intet gemmes.</p>`
        : `<form id="f-login"><label for="l-mail">Din e-mail</label><input id="l-mail" type="email" required autocomplete="email"><button class="btn full" style="margin-top:10px">Send login-link</button></form><p class="k">${esc(msg || "Du får et link på mail. Kun forældre og personale, som skolen har inviteret, kan logge ind.")}</p>`}
      <ul class="trust">${[["Kun for inviterede", "Forældre ser kun deres egne børn. Personale ser kun deres egen skole."], ["Data i EU", "Opbevaret og krypteret i Frankfurt. Ingen reklamer eller sporing."], ["Alt logges", "Du kan altid se, hvem der har set jeres børns oplysninger."]].map(([t, d]) => `<li>${I.check}<span><b style="color:var(--ink)">${t}.</b> ${d}</span></li>`).join("")}</ul></div></div>`;
  }

  async function boot() {
    const inviteTok = (location.hash.match(/^#invite=([0-9a-f]{20,})$/) || [])[1];
    if (inviteTok) sessionStorage.setItem("invite", inviteTok);
    const sess = await A.session();
    if (!sess) return loginView(inviteTok ? "Log ind med den mail, invitationen er sendt til." : "");
    const pending = sessionStorage.getItem("invite");
    if (pending) { try { await A.acceptInvite(pending); toast("Velkommen! Invitationen er modtaget."); } catch (e) { fail(e); } sessionStorage.removeItem("invite"); location.hash = ""; }
    ST.me = await A.whoami();
    const st = ST.me.staff[0];
    ST.role = st ? "staff" : "parent";
    ST.admin = !!(st && (st.role === "admin" || st.role === "kontor"));
    ST.schoolId = st ? st.school_id : (ST.me.children[0] || {}).school_id;
    if (!ST.schoolId) { app.innerHTML = `<div class="login"><div class="head"><span class="mark" aria-hidden="true">${I.shield}</span><h1>Næsten klar</h1></div><div class="panel"><p>Din konto er ikke koblet til en skole endnu. Brug linket i invitationen fra skolen, eller kontakt kontoret.</p><button class="btn alt" id="logout">Log ud</button></div></div>`; return; }
    ST.kids = ST.me.children.filter(c => c.school_id === ST.schoolId);
    [ST.school, ST.groups] = await Promise.all([A.school(ST.schoolId), A.groups(ST.schoolId)]);
    ST.parentName = ST.me.guardian_name || "";
    skin();
    route();
  }

  /* ---------- hændelser ---------- */
  addEventListener("hashchange", () => { if (ST.me) route(); });
  app.addEventListener("click", async (e) => {
    const b = e.target.closest("button,[data-kid]"); if (!b) return;
    const d = b.dataset;
    try {
      if (d.role) { A.setRole(d.role); ST.kid = "alle"; ST.allKids = null; ST.cgGroup = null; history.replaceState(null, "", location.pathname + location.search); await boot(); return; }
      if (b.id === "logout") { await A.signOut(); ST.me = null; location.hash = ""; return boot(); }
      if (b.id === "mitid") { toast("MitID-login kommer, når aftalen med MitID-brokeren er på plads."); return; }
      if (d.kid) { ST.kid = d.kid; return route(); }
      if (d.cg) { ST.cgGroup = d.cg; return route(); }
      if (d.cal) { ST.calMode = d.cal; return route(); }
      if (d.wk !== undefined) { ST.wk = d.wk === "0" ? 0 : (ST.wk || 0) + Number(d.wk); return route(); }
      if (d.skemakid) { ST.skemaKid = d.skemakid; return route(); }
      if (d.rsvp) {
        const ev = (await A.events(ST.schoolId)).find(x => x.id === d.rsvp), r = (ST.responses || []).find(x => x.event_id === d.rsvp && x.child_id === d.child);
        const c = consentFor(d.rsvp, d.child, r);
        if (ev && ev.consent_text && d.ans === "ja" && c == null) { toast("Svar først ja eller nej til samtykket"); return; }
        await A.respond(d.rsvp, d.child, d.ans, r && r.note, ev && ev.consent_text ? c : null); ST.responses = await A.responses(); toast("Svar sendt: " + ANS[d.ans]); return route(); }
      if (d.cons) {
        ST.pc = ST.pc || {}; const v = d.v === "ja"; ST.pc[d.cons + "|" + d.child] = v;
        const r = (ST.responses || []).find(x => x.event_id === d.cons && x.child_id === d.child);
        if (r && r.answer === "ja") { await A.respond(d.cons, d.child, "ja", r.note, v); ST.responses = await A.responses(); toast("Samtykke gemt: " + (v ? "ja" : "nej")); }
        return route(); }
      if (d.delDoc) { await A.deleteDocument(d.delDoc); toast("Fjernet"); return route(); }
      if (d.delSet) { await A.deleteGroupSet(d.delSet); toast("Gruppeopdelingen er slettet"); return route(); }
      if (b.id === "ev-album") { const a = await A.addAlbum({ school_id: ST.schoolId, group_id: ST.ev.group_id, title: ST.ev.title, event_id: ST.ev.id }); return go("album-" + a.id); }
      if (b.id === "gs-check" || b.id === "gs-save") {
        let text = val("gs-text"); const file = $("#gs-file").files[0];
        if (file) text = await file.text();
        const kids = (ST.allKids = ST.allKids || await A.children(ST.schoolId)).filter(k => !ST.ev.group_id || k.child_groups.some(g => g.group_id === ST.ev.group_id));
        const res = Grupper.matchKids(Grupper.parseRows(text), kids);
        if (b.id === "gs-save") {
          if (!val("gs-title").trim()) { toast("Giv grupperne et navn"); return; }
          await A.saveGroupSet(ST.schoolId, val("gs-title").trim(), ST.ev.id, $("#gs-show").checked, res.matched.map(m => ({ child_id: m.child_id, label: m.label })));
          toast(res.matched.length + " børn fordelt i grupper"); return route();
        }
        const labs = [...new Set(res.matched.map(m => m.label))];
        $("#gs-prev").innerHTML = `<div class="prev">${res.matched.length ? `<p style="margin:0 0 6px"><b>${res.matched.length} børn</b> i ${labs.length} grupper: ${esc(labs.join(", "))}</p>` : '<p style="margin:0">Ingen navne genkendt. Tjek, at første kolonne er barnets navn.</p>'}
          ${res.missing.length ? `<p class="k" style="margin:4px 0">Ikke fundet i ${esc(groupName(ST.ev.group_id))}: ${esc(res.missing.join(", "))}</p>` : ""}
          ${res.ambiguous.length ? `<p class="k" style="margin:4px 0">Flere børn med samme fornavn, skriv efternavn: ${esc(res.ambiguous.join(", "))}</p>` : ""}
          ${res.matched.length ? `<button type="button" class="btn full" id="gs-save" style="margin-top:8px">Gem grupperne</button>` : ""}</div>`;
        return;
      }
      if (d.sum) { const r = await A.eventSummary(d.sum); $("#sum-" + d.sum).innerHTML = `<p class="k" style="margin:6px 0 0"><b>${r.ja}</b> deltager · <b>${r.nej}</b> deltager ikke · <b>${r.maaske}</b> måske · <b>${r.mangler}</b> mangler${r.mangler_navne.length ? ": " + esc(r.mangler_navne.join(", ")) : ""}</p>${(r.uden_samtykke || []).length ? `<p class="k" style="margin:4px 0 0"><b>Uden samtykke:</b> ${esc(r.uden_samtykke.join(", "))}</p>` : ""}`; return; }
      if (d.delLesson) { await A.deleteLesson(d.delLesson); toast("Lektionen er slettet"); return route(); }
      if (d.color) { await A.setColor(d.colorkid, d.color); ST.kids.forEach(k => { if (k.id === d.colorkid) k.color = d.color; }); return route(); }
      if (d.chk) {
        const inn = d.state !== "her";
        let by = null;
        if (!inn) by = await pickupPrompt(d.chk);
        if (!inn && by === undefined) return;
        await A.checkIn(d.chk, inn, by); toast(inn ? "Krydset ind" : "Krydset ud"); return route();
      }
      if (d.consent) { const v = b.getAttribute("aria-checked") !== "true"; await A.setConsent(d.consent, v); ST.kids.forEach(k => { if (k.id === d.consent) k.photo_consent = v; }); toast(v ? "Samtykke givet" : "Samtykke trukket tilbage. Billeder med barnet skjules for andre."); return route(); }
      if (d.delEvent) { await A.deleteEvent(d.delEvent); toast("Aftalen er slettet"); return route(); }
      if (d.delAbs) { await A.deleteAbsence(d.delAbs); toast("Fraværet er fortrudt"); return route(); }
      if (d.delMsg) { await A.deleteMessage(d.delMsg); toast("Beskeden er slettet"); return go("beskeder"); }
      if (d.doc) { const doc = ST.docs.find(x => x.id === d.doc); const u = await A.docUrl(doc); if (/^https:/.test(u)) window.open(u, "_blank", "noopener"); return; }
      if (b.id === "ical") {
        const tok = await A.newIcal(); const url = A.icalUrl(tok);
        $("#ical-out").innerHTML = `<label for="ical-url">Dit kalenderlink</label><input id="ical-url" readonly value="${esc(url)}"><button class="btn alt full" id="ical-copy" style="margin-top:8px">Kopiér</button>`;
        return;
      }
      if (b.id === "hv-new") {
        const tok = await A.newHverdag(ST.schoolId), url = A.hverdagUrl(tok);
        $("#hv-out").innerHTML = `<label for="hv-url">Jeres private link</label><input id="hv-url" readonly value="${esc(url)}"><button class="btn alt full" id="hv-copy" style="margin-top:8px">Kopiér</button>
          <ol class="k" style="margin:10px 0 0;padding-left:20px"><li>Kopiér linket.</li><li>I Hverdag: Indstillinger → Kalenderlinks → Skolestuen, og sæt det ind.</li><li>Vælg, hvem af jeres børn der er hvem. Så er I forbundet.</li></ol>
          <p class="k">Del ikke linket. Det viser kun det, der står ovenfor, og kan lukkes her.</p>`;
        return;
      }
      if (b.id === "hv-copy") { await navigator.clipboard.writeText(val("hv-url")).then(() => toast("Kopieret"), () => { $("#hv-url").select(); toast("Markér og kopiér linket"); }); return; }
      if (b.id === "hv-off") { await A.revokeHverdag(ST.schoolId); toast("Forbindelsen er afbrudt. Hverdag henter ikke mere."); return route(); }
      if (b.id === "ical-copy") { await navigator.clipboard.writeText(val("ical-url")).then(() => toast("Kopieret"), () => { $("#ical-url").select(); toast("Markér og kopiér linket"); }); return; }
      if (b.id === "mydata") { const j = await A.myData(); $("#mydata-out").innerHTML = `<pre>${esc(JSON.stringify(j, null, 2))}</pre>`; return; }
      if (b.id === "inv-copy") { await navigator.clipboard.writeText(val("inv-url")).then(() => toast("Kopieret"), () => toast("Markér og kopiér linket")); return; }
    } catch (err) { fail(err); }
  });
  app.addEventListener("change", (e) => {
    if (e.target.dataset.pak) { const k = "pak." + e.target.dataset.pak; const v = [...document.querySelectorAll(`[data-pak="${CSS.escape(e.target.dataset.pak)}"]:checked`)].map(x => +x.value); localStorage.setItem(k, JSON.stringify(v)); return; }
    if (e.target.id === "bf") { ST.bf = e.target.value; route(); }
    if (e.target.id === "sk-g") { ST.skemaGroup = e.target.value; route(); }
    if (e.target.id === "i-kind") { $("#i-g").hidden = e.target.value !== "guardian"; $("#i-s").hidden = e.target.value === "guardian"; }
  });
  app.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button:not([type=button])");
    if (btn) btn.disabled = true;
    try {
      if (f.id === "f-login") { await A.signIn(val("l-mail").trim()); loginView("Tjek din mail. Linket virker i en time."); return; }
      if (f.id === "f-msg") {
        const to = val("m-to");
        await A.sendMessage({ school_id: ST.schoolId, group_id: to && !to.startsWith("c:") ? to : null, child_id: to.startsWith("c:") ? to.slice(2) : null, author_name: ST.me.staff[0].name, subject: val("m-sub").trim(), body: val("m-body").trim(), remember_text: val("m-rem").trim() || null, remember_on: val("m-remd") || null, receipt: $("#m-rec").checked, sensitive: $("#m-sens").checked });
        toast("Beskeden er sendt"); return go("beskeder");
      }
      if (f.dataset.reply) {
        const ta = f.querySelector("textarea");
        await A.reply(location.hash.slice(8), f.dataset.reply, myName() || "Forælder", ta.value.trim()); toast("Svar sendt"); return route();
      }
      if (f.id === "f-ev") {
        await A.addEvent({ school_id: ST.schoolId, group_id: val("e-for") || null, title: val("e-title").trim(), starts_on: val("e-day"), ends_on: val("e-end") || null, start_time: val("e-t1") || null, end_time: val("e-t2") || null, location: val("e-loc").trim() || null, tag: val("e-tag").trim() || null, note: val("e-note").trim() || null, packing: val("e-pack").trim() || null, consent_text: val("e-cons").trim() || null,
          rsvp: $("#e-rsvp").checked || !!val("e-cons").trim(), rsvp_by: val("e-by") || null });
        toast("Aftalen er gemt"); return go("kalender");
      }
      if (f.id === "f-lesson") {
        if (val("l-e") <= val("l-s")) { toast("Sluttid skal være efter starttid"); return; }
        await A.addLesson({ school_id: ST.schoolId, group_id: ST.skemaGroup, weekday: +val("l-wd"), week: val("l-w"), starts: val("l-s"), ends: val("l-e"), subject: val("l-sub").trim(), bring: val("l-b").trim() || null });
        toast("Lektionen er tilføjet"); return route();
      }
      if (f.id === "f-abs") {
        if (val("ab-to") < val("ab-from")) { toast("Til-datoen er før fra-datoen"); return; }
        await A.addAbsence({ child_id: val("ab-kid"), school_id: ST.schoolId, kind: val("ab-kind"), from_date: val("ab-from"), to_date: val("ab-to"), note: val("ab-note").trim() || null });
        toast(kidName(val("ab-kid")) + " er meldt " + val("ab-kind") + ". Personalet har fået besked."); return route();
      }
      if (f.id === "f-album") { const a = await A.addAlbum({ school_id: ST.schoolId, group_id: val("a-for") || null, title: val("a-title").trim() }); return go("album-" + a.id); }
      if (f.id === "f-up") {
        const files = [...$("#u-files").files], kids = [...f.querySelectorAll('input[name=kid]:checked')].map(x => x.value);
        for (let i = 0; i < files.length; i++) { toast(`Gemmer billede ${i + 1} af ${files.length}…`); await A.uploadPhoto(ST.schoolId, f.dataset.album, await shrink(files[i]), kids); }
        toast(files.length + " billeder delt"); return route();
      }
      if (f.id === "f-child") {
        const pickup = val("c-pick").split("\n").map(s => s.trim()).filter(Boolean).slice(0, 10).map(s => { const m = s.match(/^(.*?)\s*\((.*)\)$/); return m ? { name: m[1], relation: m[2] } : { name: s, relation: "" }; });
        await A.saveChild(f.dataset.child, { allergies: val("c-all"), notes: val("c-notes"), swim: val("c-swim"), pickup }); toast("Gemt"); return;
      }
      if (f.id === "f-doc") {
        const file = $("#d-file").files[0], url = val("d-url").trim();
        if (!file && !/^https:\/\//.test(url)) { toast("Vælg en fil eller skriv et https-link"); return; }
        await A.addDocument(ST.schoolId, val("d-title").trim(), val("d-for"), file, file ? null : url); toast("Dokumentet er tilføjet"); return route();
      }
      if (f.id === "f-att") {
        const file = $("#at-file").files[0], url = val("at-url").trim();
        if (!file && !/^https:\/\//.test(url)) { toast("Vælg en PDF eller indsæt et https-link"); return; }
        await A.addDocument(ST.schoolId, val("at-title").trim(), ST.ev.group_id, file, file ? null : url, ST.ev.id); toast("Vedhæftet"); return route();
      }
      if (f.id === "f-school") {
        await A.updateSchool(ST.schoolId, { name: val("s-name").trim(), short_name: val("s-short").trim(), motto: val("s-motto").trim() || null, color_main: val("s-c1"), color_accent: val("s-c2"), keep_messages_days: +val("s-km"), keep_photos_days: +val("s-kp") });
        ST.school = await A.school(ST.schoolId); skin(); toast("Gemt"); return route();
      }
      if (f.id === "f-group") { await A.addGroup(ST.schoolId, val("g-kind"), val("g-name").trim()); ST.groups = await A.groups(ST.schoolId); toast("Tilføjet"); return route(); }
      if (f.id === "f-import") {
        const rows = val("imp").split("\n").map(l => l.split(/[;\t,]/).map(s => s.trim())).filter(r => r[0]).map(r => ({ first_name: r[0], last_name: r[1] || "", group: r[2] || "" }));
        const n = await A.importChildren(ST.schoolId, rows); ST.groups = await A.groups(ST.schoolId); toast(n + " børn importeret"); return route();
      }
      if (f.id === "f-inv") {
        const kind = val("i-kind");
        const tok = await A.createInvite(ST.schoolId, kind, val("i-mail").trim(), val("i-name").trim(), kind === "guardian" ? val("i-child") : null, kind === "guardian" ? val("i-rel").trim() : null, kind === "staff" ? val("i-role") : null);
        const url = location.origin + location.pathname + "#invite=" + tok;
        $("#inv-out").innerHTML = `<label for="inv-url">Send dette link til ${esc(val("i-name"))}</label><input id="inv-url" readonly value="${esc(url)}"><button type="button" class="btn alt full" id="inv-copy" style="margin-top:8px">Kopiér</button><p class="k">Linket virker kun for ${esc(val("i-mail"))} og udløber om 30 dage.</p>`;
        return;
      }
    } catch (err) { fail(err); } finally { if (btn) btn.disabled = false; }
  });

  // Hvem henter? Viser de godkendte fra stamkortet.
  function pickupPrompt(child) {
    return A.childCard(child).then(c => new Promise(res => {
      const names = (c.details.pickup || []).map(p => p.name);
      const g = c.guardians.map(x => x.name);
      const opts = [...new Set([...g, ...names])];
      const box = document.createElement("div");
      box.className = "card"; box.style.cssText = "position:fixed;left:16px;right:16px;bottom:96px;max-width:520px;margin:auto;z-index:8;box-shadow:0 20px 40px -20px #0008";
      box.innerHTML = `<h3>Hvem henter ${esc(c.child.first_name)}?</h3><div class="chips">${opts.map(o => `<button class="chip" data-p="${esc(o)}">${esc(o)}</button>`).join("")}</div><label for="pp">Andre (skal være aftalt med forældrene)</label><input id="pp" maxlength="80"><div class="row" style="margin-top:10px"><button class="btn" data-ok>Kryds ud</button><button class="btn alt" data-x>Annullér</button></div>`;
      document.body.appendChild(box);
      box.addEventListener("click", (ev) => { const t = ev.target.closest("button"); if (!t) return;
        if (t.dataset.p) { box.remove(); res(t.dataset.p); } else if ("ok" in t.dataset) { const v = box.querySelector("#pp").value.trim(); box.remove(); res(v || null); } else if ("x" in t.dataset) { box.remove(); res(undefined); } });
    }));
  }

  // Billeder gøres mindre i browseren (maks 1600 px, JPEG) før upload. Fjerner også GPS og andre metadata.
  function shrink(file) {
    return new Promise((res) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { const s = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(b => res(b || file), "image/jpeg", .85); };
      img.onerror = () => res(file);
      img.src = url;
    });
  }

  boot().catch(fail);
  if (A.mode === "live") A.onAuth((s) => { if (s && !ST.me) boot(); });
})();
