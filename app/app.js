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
  const kidChips = () => ST.role === "parent" && ST.kids.length > 1 ? `<div class="chips" role="group" aria-label="Barn">${[["alle", "Alle børn"], ...ST.kids.map(k => [k.id, k.first_name])].map(([id, n]) => `<button class="chip" data-kid="${esc(id)}" aria-pressed="${ST.kid === id}">${esc(n)}</button>`).join("")}</div>` : "";
  // Er aftalen/beskeden relevant for det valgte barn?
  const forKid = (groupId) => ST.role !== "parent" || ST.kid === "alle" || !groupId || (ST.kids.find(k => k.id === ST.kid) || { groups: [] }).groups.includes(groupId);
  const whoFor = (groupId) => {
    if (ST.role !== "parent") return groupName(groupId);
    if (!groupId) return "Alle";
    return ST.kids.filter(k => k.groups.includes(groupId)).map(k => k.first_name).join(", ") || groupName(groupId);
  };
  const evRow = (e) => `<div class="item"><div class="dt"><b>${parseDay(e.starts_on).getDate()}</b><span>${MON[parseDay(e.starts_on).getMonth()]}</span></div>
    <div><b>${esc(e.title)}</b><div class="k">${esc(dayLabel(e.starts_on))}${e.start_time ? " kl. " + esc(hm(e.start_time)) : ""}${e.location ? " · " + esc(e.location) : ""} · ${esc(whoFor(e.group_id))}</div></div>
    ${ST.role === "staff" ? `<button class="btn alt" data-del-event="${esc(e.id)}" aria-label="Slet aftale">Slet</button>` : (e.tag ? `<span class="pill">${esc(e.tag)}</span>` : "")}</div>`;

  /* ---------- visninger ---------- */
  const V = {};

  V.forside = async () => {
    if (ST.role === "staff") return V.idag();
    const [msgs, evs, abs] = await Promise.all([A.messages(ST.schoolId), A.events(ST.schoolId), A.absences(ST.schoolId)]);
    unread = msgs.filter(m => !m.read).length;
    const t = A.today();
    const remember = msgs.filter(m => m.remember_text && forKid(m.group_id) && (!m.remember_on || m.remember_on >= t)).slice(0, 5);
    const todayEv = evs.filter(e => e.starts_on === t && forKid(e.group_id));
    const next = evs.filter(e => e.starts_on >= t && forKid(e.group_id)).slice(0, 4);
    const sickToday = abs.filter(a => a.from_date <= t && a.to_date >= t);
    shell(ST.school.short_name, `${kidChips()}
      <div class="hero"><span class="k">${esc(dayLabel(t))}</span><h2>${todayEv.length ? esc(todayEv[0].title) : "Hej " + esc(ST.parentName || "")}</h2>
      <p style="margin:.3em 0 0">${unread ? `${unread} ulæst${unread > 1 ? "e" : ""} besked${unread > 1 ? "er" : ""}.` : "Du har læst alle beskeder."}${sickToday.length ? " " + esc(sickToday.map(a => kidName(a.child_id)).join(" og ")) + " er meldt " + esc(sickToday[0].kind) + " i dag." : ""}</p></div>
      <div class="card"><h3>Husk</h3>${remember.length ? `<div class="list">${remember.map(m => `<a class="item" href="#besked-${esc(m.id)}" style="grid-template-columns:auto minmax(0,1fr)"><span class="pill w">${esc(whoFor(m.group_id))}</span><span>${esc(m.remember_text)}${m.remember_on ? ` <span class="k">· ${esc(dayLabel(m.remember_on))}</span>` : ""}</span></a>`).join("")}</div>` : '<span class="k">Intet at huske lige nu.</span>'}</div>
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
        return `<button class="${s === "her" ? "in" : s === "gået" ? "out" : ""}" data-chk="${esc(k.id)}" data-state="${s}"><b>${esc(k.first_name)}</b><br><span class="k">${a ? "Meldt " + esc(a.kind) : s === "her" ? "Kom " + esc(new Date(c.in_at).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })) : s === "gået" ? "Hentet" + (c.picked_up_by ? " af " + esc(c.picked_up_by) : "") : "Ikke kommet"}</span></button>`; }).join("") || '<span class="k">Ingen børn i gruppen.</span>'}</div>`, "forside");
  };

  V.beskeder = async () => {
    const msgs = await A.messages(ST.schoolId);
    unread = msgs.filter(m => !m.read).length;
    const list = msgs.filter(m => forKid(m.group_id));
    shell("Beskeder", `${ST.role === "staff" ? '<a class="btn full" href="#ny-besked" style="margin-bottom:12px">Ny besked</a>' : ""}${kidChips()}
      <div class="card list">${list.map(m => `<a class="item ${m.read || ST.role === "staff" ? "" : "unread"}" href="#besked-${esc(m.id)}"><span class="av" style="background:var(--acc);color:#06232c">${esc(m.author_name[0])}</span><span><b class="s">${esc(m.subject)}</b><br><span class="k">${esc(m.author_name)} · ${esc(whoFor(m.group_id))} · ${esc(when(m.created_at))}</span></span><span></span></a>`).join("") || '<span class="k">Ingen beskeder endnu.</span>'}</div>`, "beskeder");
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
      <div class="card" style="margin-top:12px"><span class="k">${esc(m.author_name)} til ${esc(whoFor(m.group_id))} · ${esc(when(m.created_at))}</span><h2 style="font-size:22px;margin:6px 0">${esc(m.subject)}</h2><div class="body-text">${esc(m.body)}</div>
      ${m.remember_text ? `<p><span class="pill w">Husk</span> ${esc(m.remember_text)}${m.remember_on ? " · " + esc(dayLabel(m.remember_on)) : ""}</p>` : ""}</div>${extra}`, "beskeder");
  };

  V["ny-besked"] = async () => {
    if (ST.role !== "staff") return go("beskeder");
    const st = ST.me.staff[0];
    const opts = ST.groups.filter(g => g.active).sort((a, b) => (st.groups.includes(b.id) - st.groups.includes(a.id)));
    shell("Ny besked", `<a class="btn alt" href="#beskeder">← Beskeder</a>
      <form id="f-msg" class="card" style="margin-top:12px">
        <label for="m-to">Til</label><select id="m-to">${opts.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}<option value="">Alle forældre på skolen</option></select>
        <label for="m-sub">Emne</label><input id="m-sub" required maxlength="140">
        <label for="m-body">Besked</label><textarea id="m-body" rows="6" required maxlength="8000"></textarea>
        <label for="m-rem">Husk (valgfri, vises på forældrenes forside)</label><input id="m-rem" maxlength="140" placeholder="Fx Madpakke og regntøj">
        <label for="m-remd">Husk til dato (valgfri)</label><input id="m-remd" type="date">
        <div class="tog"><label for="m-rec" style="margin:0">Vis hvem der har læst</label><input id="m-rec" type="checkbox" checked></div>
        <p class="k">Skriv ikke helbredsoplysninger eller andet følsomt om enkelte børn i beskeder til grupper.</p>
        <button class="btn full">Send</button></form>`, "beskeder");
  };

  V.kalender = async () => {
    const evs = await A.events(ST.schoolId);
    const t = A.today();
    const list = evs.filter(e => (e.ends_on || e.starts_on) >= t && forKid(e.group_id));
    shell("Kalender", `${ST.role === "staff" ? '<a class="btn full" href="#ny-aftale" style="margin-bottom:12px">Ny aftale</a>' : ""}${kidChips()}
      <div class="card list">${list.map(evRow).join("") || '<span class="k">Ingen kommende aftaler.</span>'}</div>
      ${ST.role === "parent" ? '<div class="card row"><div class="grow"><h3>Se kalenderen i Hverdag eller din egen kalender</h3><span class="k">Et personligt link med jeres børns aftaler.</span></div><a class="btn acc" href="#hverdag">Forbind</a></div>' : ""}`, "kalender");
  };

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
        <button class="btn full" style="margin-top:12px">Gem aftale</button></form>`, "kalender");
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
    shell(a.title, `<a class="btn alt" href="#billeder">← Billeder</a><div class="card" style="margin-top:12px"><span class="k">${esc(whoFor(a.group_id))} · ${ph.length} billeder${ST.role === "parent" ? " du kan se" : ""}</span>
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
      : [["boern", "Mine børn", "Stamkort, hvem må hente, billedsamtykke"], ["fravaer", "Meld syg eller fri", "Går direkte til personalet"], ["hverdag", "Forbind til Hverdag", "Kalender på familiens tavle"], ["dokumenter", "Dokumenter", "Årsplan, ferieplan, referater"], ["privatliv", "Privatliv og adgangslog", "Se hvem der har set jeres data, hent jeres data"]];
    shell("Mere", `<div class="card list">${items.map(([h, t, d]) => `<a class="item" href="#${h}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${t}</b><br><span class="k">${d}</span></span><span>›</span></a>`).join("")}</div>
      <div class="card"><span class="k">Logget ind som ${esc(myName())} · ${esc(ST.school.name)}</span><br><button class="btn alt" id="logout" style="margin-top:10px">Log ud</button></div>
      <p class="foot">${I.lock} Krypteret forbindelse · Data opbevares i EU · ${esc(ST.school.name)} er dataansvarlig</p>`, "mere");
  };

  V.fravaer = async () => {
    const abs = await A.absences(ST.schoolId);
    const kids = ST.role === "staff" ? (ST.allKids = await A.children(ST.schoolId)) : ST.kids;
    const name = (id) => (kids.find(k => k.id === id) || {}).first_name || "";
    const t = A.today();
    const form = ST.role === "parent" ? `<form id="f-abs" class="card"><h3>Meld syg eller fri</h3>
      <label for="ab-kid">Barn</label><select id="ab-kid">${kids.map(k => `<option value="${esc(k.id)}">${esc(k.first_name)}</option>`).join("")}</select>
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
      <div class="tog"><span>Billedsamtykke</span>${ST.role === "parent" ? `<button class="sw" role="switch" aria-checked="${c.child.photo_consent}" data-consent="${esc(id)}" aria-label="Billedsamtykke"></button>` : `<span class="pill ${c.child.photo_consent ? "g" : "w"}">${c.child.photo_consent ? "Ja" : "Nej"}</span>`}</div></div>
      <form id="f-child" class="card" data-child="${esc(id)}"><h3>Stamkort</h3>
        <label for="c-pick">Må hentes af (én pr. linje)</label><textarea id="c-pick" rows="3" ${canEdit ? "" : "readonly"}>${esc(pick)}</textarea>
        <label for="c-all">Allergier og kost</label><input id="c-all" value="${esc(d.allergies || "")}" maxlength="500" ${canEdit ? "" : "readonly"}>
        <label for="c-swim">Svømning</label><input id="c-swim" value="${esc(d.swim || "")}" maxlength="100" ${canEdit ? "" : "readonly"}>
        <label for="c-notes">Andet personalet skal vide</label><textarea id="c-notes" rows="3" maxlength="1000" ${canEdit ? "" : "readonly"}>${esc(d.notes || "")}</textarea>
        ${canEdit ? '<button class="btn full" style="margin-top:12px">Gem</button>' : '<p class="k">Kun forældre og kontoret kan rette stamkortet.</p>'}</form>`, "mere");
  };

  V.dokumenter = async () => {
    const docs = await A.documents(ST.schoolId);
    shell("Dokumenter", `${ST.admin ? `<form id="f-doc" class="card"><h3>Tilføj dokument</h3><label for="d-title">Titel</label><input id="d-title" required maxlength="140">
      <label for="d-file">Fil (PDF)</label><input id="d-file" type="file" accept=".pdf,application/pdf"><label for="d-url">… eller link (https)</label><input id="d-url" type="url" placeholder="https://">
      <label for="d-for">Hvem kan se det</label><select id="d-for"><option value="">Alle</option>${ST.groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
      <button class="btn full" style="margin-top:12px">Tilføj</button></form>` : ""}
      <div class="card list">${docs.map(d => `<button class="item" data-doc="${esc(d.id)}" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(d.title)}</b><br><span class="k">${esc(whoFor(d.group_id))}</span></span><span class="pill">${d.path ? "PDF" : "Link"}</span></button>`).join("") || '<span class="k">Ingen dokumenter endnu.</span>'}</div>`, "mere");
    ST.docs = docs;
  };

  V.hverdag = async () => {
    shell("Hverdag", `<a class="btn alt" href="#mere">← Mere</a>
      <div class="card" style="margin-top:12px"><h3>Forbind til Hverdag</h3><p class="k">Hverdag er familiens tavle. Med et personligt kalenderlink kommer skolens og børnehusets aftaler for jeres børn automatisk på tavlen. Kun børnenes fornavne og aftalerne sendes. Beskeder og billeder bliver her.</p>
      <ol><li>Tryk "Lav kalenderlink".</li><li>Kopiér linket.</li><li>I Hverdag: Indstillinger → Kalendere → Tilføj link, og vælg "Skolestuen".</li></ol>
      <button class="btn full acc" id="ical">Lav kalenderlink</button><div id="ical-out"></div>
      <p class="k">Linket virker også i Google Kalender, iPhone og Outlook. Laver du et nyt link, holder det gamle op med at virke.</p></div>`, "mere");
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
  const entityLabel = (e) => ({ photo_consent: "", checkins: "komme/gå", child_details: "stamkort", children: "barnets oplysninger", guardians: "forældreoplysninger", absences: "fravær", photo_children: "billede", messages: "besked", staff: "personale", child_groups: "gruppe" }[e] || e);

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
    const m = h.match(/^(besked|album|barn)-(.+)$/);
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
      if (b.id === "ical-copy") { await navigator.clipboard.writeText(val("ical-url")).then(() => toast("Kopieret"), () => { $("#ical-url").select(); toast("Markér og kopiér linket"); }); return; }
      if (b.id === "mydata") { const j = await A.myData(); $("#mydata-out").innerHTML = `<pre>${esc(JSON.stringify(j, null, 2))}</pre>`; return; }
      if (b.id === "inv-copy") { await navigator.clipboard.writeText(val("inv-url")).then(() => toast("Kopieret"), () => toast("Markér og kopiér linket")); return; }
    } catch (err) { fail(err); }
  });
  app.addEventListener("change", (e) => {
    if (e.target.id === "bf") { ST.bf = e.target.value; route(); }
    if (e.target.id === "i-kind") { $("#i-g").hidden = e.target.value !== "guardian"; $("#i-s").hidden = e.target.value === "guardian"; }
  });
  app.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button:not([type=button])");
    if (btn) btn.disabled = true;
    try {
      if (f.id === "f-login") { await A.signIn(val("l-mail").trim()); loginView("Tjek din mail. Linket virker i en time."); return; }
      if (f.id === "f-msg") {
        await A.sendMessage({ school_id: ST.schoolId, group_id: val("m-to") || null, author_name: ST.me.staff[0].name, subject: val("m-sub").trim(), body: val("m-body").trim(), remember_text: val("m-rem").trim() || null, remember_on: val("m-remd") || null, receipt: $("#m-rec").checked });
        toast("Beskeden er sendt"); return go("beskeder");
      }
      if (f.dataset.reply) {
        const ta = f.querySelector("textarea");
        await A.reply(location.hash.slice(8), f.dataset.reply, myName() || "Forælder", ta.value.trim()); toast("Svar sendt"); return route();
      }
      if (f.id === "f-ev") {
        await A.addEvent({ school_id: ST.schoolId, group_id: val("e-for") || null, title: val("e-title").trim(), starts_on: val("e-day"), ends_on: val("e-end") || null, start_time: val("e-t1") || null, end_time: val("e-t2") || null, location: val("e-loc").trim() || null, tag: val("e-tag").trim() || null });
        toast("Aftalen er gemt"); return go("kalender");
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
