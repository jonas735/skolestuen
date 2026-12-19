/* Skolestuen: datalag. Samme funktioner for to motorer:
   - live: Supabase (database med adgangsregler, filer, login)
   - demo: eksempeldata i hukommelsen, så appen kan vises uden server
   Alle visninger i app.js kalder kun funktionerne her. */
(function () {
  const C = window.SKOLESTUEN_CONFIG;
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const addDays = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(y, m - 1, d + n); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };

  /* ---------------------------- live (Supabase) ---------------------------- */
  function live() {
    const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, detectSessionInUrl: true } });
    const ok = ({ data, error }) => { if (error) throw error; return data; };
    let me = null;
    return {
      mode: "live",
      async session() { const { data } = await sb.auth.getSession(); return data.session; },
      onAuth(cb) { sb.auth.onAuthStateChange((_e, s) => cb(s)); },
      async signIn(email) { ok(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname + location.hash } })); },
      async signOut() { await sb.auth.signOut(); },
      async whoami() { me = ok(await sb.rpc("whoami")); return me; },
      async acceptInvite(token) { return ok(await sb.rpc("accept_invite", { p_token: token })); },
      async school(id) { return ok(await sb.from("schools").select("*").eq("id", id).single()); },
      async updateSchool(id, patch) { ok(await sb.from("schools").update(patch).eq("id", id)); },
      async groups(s) { return ok(await sb.from("groups").select("*").eq("school_id", s).order("sort").order("name")); },
      async addGroup(s, kind, name) { ok(await sb.from("groups").insert({ school_id: s, kind, name })); },
      async staff(s) { return ok(await sb.from("staff").select("*").eq("school_id", s).order("name")); },
      async children(s) { return ok(await sb.from("children").select("*, child_groups(group_id)").eq("school_id", s).eq("active", true).order("first_name")); },
      async childCard(id) { return ok(await sb.rpc("child_card", { p_child: id })); },
      async saveChild(id, d) { ok(await sb.rpc("save_child_details", { p_child: id, p_allergies: d.allergies, p_notes: d.notes, p_swim: d.swim, p_pickup: d.pickup })); },
      async setConsent(id, v) { ok(await sb.rpc("set_photo_consent", { p_child: id, p_consent: v })); },
      async messages(s) {
        const list = ok(await sb.from("messages").select("*").eq("school_id", s).order("created_at", { ascending: false }).limit(200));
        const reads = ok(await sb.from("message_reads").select("message_id").eq("user_id", me.user_id));
        const r = new Set(reads.map(x => x.message_id));
        return list.map(m => Object.assign(m, { read: r.has(m.id) }));
      },
      async markRead(id) { ok(await sb.rpc("mark_read", { p_message: id })); },
      async sendMessage(m) { ok(await sb.from("messages").insert(Object.assign({ author_id: me.user_id }, m))); },
      async deleteMessage(id) { ok(await sb.from("messages").delete().eq("id", id)); },
      async stats(id) { return ok(await sb.rpc("message_stats", { p_message: id })); },
      async replies(id) { return ok(await sb.from("message_replies").select("*").eq("message_id", id).order("created_at")); },
      async reply(id, parent, name, body) { ok(await sb.from("message_replies").insert({ message_id: id, parent_user_id: parent, author_id: me.user_id, author_name: name, body })); },
      async events(s) { return ok(await sb.from("events").select("*").eq("school_id", s).gte("starts_on", addDays(today(), -7)).order("starts_on").order("start_time")); },
      async addEvent(e) { ok(await sb.from("events").insert(Object.assign({ created_by: me.user_id }, e))); },
      async deleteEvent(id) { ok(await sb.from("events").delete().eq("id", id)); },
      async absences(s) { return ok(await sb.from("absences").select("*").eq("school_id", s).gte("to_date", addDays(today(), -30)).order("from_date", { ascending: false })); },
      async addAbsence(a) { ok(await sb.from("absences").insert(Object.assign({ created_by: me.user_id }, a))); },
      async deleteAbsence(id) { ok(await sb.from("absences").delete().eq("id", id)); },
      async checkins(s) { return ok(await sb.from("checkins").select("*").eq("school_id", s).eq("day", today())); },
      async checkIn(child, inn, by) { ok(await sb.rpc("check_in", { p_child: child, p_in: inn, p_picked_up_by: by || null })); },
      async albums(s) { return ok(await sb.from("albums").select("*").eq("school_id", s).order("created_at", { ascending: false })); },
      async addAlbum(a) { return ok(await sb.from("albums").insert(Object.assign({ created_by: me.user_id }, a)).select().single()); },
      async photos(album) {
        const list = ok(await sb.from("photos").select("*, photo_children(child_id)").eq("album_id", album).order("created_at"));
        if (!list.length) return [];
        const urls = ok(await sb.storage.from("photos").createSignedUrls(list.map(p => p.path), 3600));
        return list.map((p, i) => Object.assign(p, { url: urls[i] && urls[i].signedUrl }));
      },
      async uploadPhoto(s, album, file, kids) {
        const path = s + "/" + album + "/" + crypto.randomUUID() + ".jpg";
        ok(await sb.storage.from("photos").upload(path, file, { contentType: "image/jpeg" }));
        const p = ok(await sb.from("photos").insert({ album_id: album, school_id: s, path, created_by: me.user_id }).select().single());
        if (kids.length) ok(await sb.from("photo_children").insert(kids.map(c => ({ photo_id: p.id, child_id: c }))));
      },
      async documents(s) { return ok(await sb.from("documents").select("*").eq("school_id", s).order("created_at", { ascending: false })); },
      async docUrl(d) { if (d.url) return d.url; return ok(await sb.storage.from("documents").createSignedUrl(d.path, 600)).signedUrl; },
      async addDocument(s, title, group, file, url, event) {
        let path = null;
        if (file) { path = s + "/" + (event ? "aftaler/" : "") + crypto.randomUUID() + "-" + file.name.replace(/[^\w.-]/g, "_"); ok(await sb.storage.from("documents").upload(path, file)); }
        ok(await sb.from("documents").insert({ school_id: s, group_id: group || null, title, path, url: url || null, event_id: event || null, created_by: me.user_id }));
      },
      async deleteDocument(id) { const d = ok(await sb.from("documents").delete().eq("id", id).select().single()); if (d.path) await sb.storage.from("documents").remove([d.path]); },
      async auditLog(s) { return ok(await sb.from("audit_log").select("*").eq("school_id", s).order("at", { ascending: false }).limit(200)); },
      async myData() { return ok(await sb.rpc("my_data")); },
      async newIcal() { return ok(await sb.rpc("new_ical_token")); },
      icalUrl(tok) { return C.supabaseUrl + "/functions/v1/ical?t=" + tok; },
      async hverdagLink(s) { return (ok(await sb.from("hverdag_links").select("created_at,last_fetch").eq("school_id", s).is("revoked_at", null)) || [])[0] || null; },
      async newHverdag(s) { return ok(await sb.rpc("new_hverdag_link", { p_school: s })); },
      async revokeHverdag(s) { ok(await sb.rpc("revoke_hverdag_link", { p_school: s })); },
      hverdagUrl(tok) { return C.supabaseUrl + "/functions/v1/hverdag?t=" + tok; },
      async invites(s) { return ok(await sb.from("invites").select("*").eq("school_id", s).order("created_at", { ascending: false })); },
      async createInvite(s, kind, email, name, child, relation, role) {
        return ok(await sb.rpc("create_invite", { p_school: s, p_kind: kind, p_email: email, p_name: name, p_child: child || null, p_relation: relation || null, p_staff_role: role || null }));
      },
      async importChildren(s, rows) { return ok(await sb.rpc("import_children", { p_school: s, p_rows: rows })); },
      async updateStaff(s, user, patch) { ok(await sb.from("staff").update(patch).eq("school_id", s).eq("user_id", user)); },
      async lessons(s) { return ok(await sb.from("lessons").select("*").eq("school_id", s).order("weekday").order("starts")); },
      async addLesson(l) { ok(await sb.from("lessons").insert(l)); },
      async deleteLesson(id) { ok(await sb.from("lessons").delete().eq("id", id)); },
      async responses() { return ok(await sb.from("event_responses").select("*")); },
      async respond(ev, child, answer, note, consent) { ok(await sb.rpc("respond_event", { p_event: ev, p_child: child, p_answer: answer, p_note: note || null, p_consent: consent == null ? null : consent })); },
      async groupSets(s) { return ok(await sb.rpc("group_sets_for", { p_school: s })); },
      async saveGroupSet(s, title, event, show, rows) { return ok(await sb.rpc("save_group_set", { p_school: s, p_title: title, p_event: event || null, p_show: !!show, p_rows: rows })); },
      async deleteGroupSet(id) { ok(await sb.from("group_sets").delete().eq("id", id)); },
      async eventSummary(id) { return ok(await sb.rpc("event_summary", { p_event: id })); },
      async setColor(child, color) { ok(await sb.rpc("set_child_color", { p_child: child, p_color: color })); }
    };
  }

  /* ---------------------------- demo ---------------------------- */
  function demo() {
    const T = today();
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    const S = "s1";
    const now = () => new Date().toISOString();
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const D = {
      school: { id: S, name: "Klitmøller Friskole og Børnehus", short_name: "Klitmøller", slug: "klitmoller", motto: "Trivsel for børn, tryghed for forældre.", color_main: "#0e3f56", color_accent: "#1f7699", keep_messages_days: 400, keep_photos_days: 400 },
      groups: [["g0", "klasse", "0. klasse"], ["g3", "klasse", "3. klasse"], ["g5", "klasse", "5. klasse"], ["gr", "stue", "Rejerne"], ["gb", "stue", "Blæksprutter"], ["gs", "stue", "Søpindsvin"], ["gh", "stue", "Hummergruppen"], ["gf", "sfo", "SFO"]]
        .map(([id, kind, name], i) => ({ id, school_id: S, kind, name, sort: i, active: true })),
      staff: [
        { school_id: S, user_id: "u-leder", name: "Andreas", title: "Skoleleder", role: "admin", active: true },
        { school_id: S, user_id: "u-mette", name: "Mette", title: "Lærer, 3. klasse", role: "laerer", active: true },
        { school_id: S, user_id: "u-rasmus", name: "Rasmus", title: "Pædagog, Søpindsvin", role: "paedagog", active: true }],
      staffGroups: { "u-mette": ["g3"], "u-rasmus": ["gs"] },
      children: [["ella", "Ella", "g3", true], ["bo", "Bo", "gs", true], ["alma", "Alma", "gs", true], ["noah", "Noah", "gs", true], ["liva", "Liva", "gs", false], ["malte", "Malte", "gs", true], ["sofie", "Sofie", "g3", true], ["karl", "Karl", "g3", false], ["ida", "Ida", "g3", true]]
        .map(([id, n, g, c], i) => ({ id, school_id: S, first_name: n, last_name: "Eksempel", photo_consent: c, active: true, color: id === "bo" ? "salvie" : ["koral", "safran", "lavendel", "salvie"][i % 4], child_groups: [{ group_id: g }] })),
      details: { ella: { allergies: "Nødder", notes: "", swim: "200 m", pickup: [{ name: "Mormor", relation: "Mormor", phone: "" }] }, bo: { allergies: "", notes: "Sover til middag", swim: "", pickup: [{ name: "Mormor", relation: "Mormor", phone: "" }] } },
      guardians: [{ child_id: "ella", user_id: "u-forælder", name: "Jonas", relation: "Far" }, { child_id: "bo", user_id: "u-forælder", name: "Jonas", relation: "Far" }],
      messages: [
        { id: "m1", school_id: S, group_id: null, author_id: "u-leder", author_name: "Andreas (skoleleder)", subject: "Juleafslutning i kirken kl. 10", body: "Kære alle.\nVi går samlet til kirken kl. 9.40 og holder juleafslutning kl. 10. Børnene har fri kl. 12, og SFO åbner som normalt.\n\nGlædelig jul fra os alle.", remember_text: "Fri kl. 12", remember_on: T, receipt: true, created_at: ago(3) },
        { id: "m2", school_id: S, group_id: "g3", author_id: "u-mette", author_name: "Mette", subject: "Haw i januar: våddragt", body: "Fra uge 3 er vi i vandet om tirsdagen, hvis vejret tillader det. Husk våddragt og håndklæde i en mærket pose.", remember_text: "Våddragt med om tirsdagen", remember_on: addDays(T, 25), receipt: true, created_at: ago(22) },
        { id: "m3", school_id: S, group_id: "gs", author_id: "u-rasmus", author_name: "Rasmus", subject: "Tur til kolonihavehuset", body: "Vi tager til kolonihavehuset i Hanstholm. Afgang kl. 9. Madpakke og varmt tøj, gerne ekstra uldsokker.", remember_text: "Madpakke og uldsokker", remember_on: addDays(T, 4), receipt: true, created_at: ago(50) },
        { id: "m5", school_id: S, group_id: null, author_id: "u-leder", author_name: "Andreas (skoleleder)", subject: "Opfølgning på samtalen om Ella", body: "Tak for en god snak i går. Som aftalt laver vi en lille plan for Ellas læsning, og vi ses igen i uge 4.", remember_text: null, remember_on: null, receipt: true, sensitive: true, created_at: ago(30), child_id: "ella" },
        { id: "m4", school_id: S, group_id: null, author_id: "u-leder", author_name: "Kontoret", subject: "Referat fra ekstraordinær generalforsamling", body: "Referatet ligger under Dokumenter. Vedtægtsændringen om 7. klasse fra august 2027 er vedtaget.", remember_text: null, remember_on: null, receipt: false, created_at: ago(96) }],
      reads: { "u-forælder": new Set(["m4"]) },
      replies: [{ id: "r1", message_id: "m2", parent_user_id: "u-forælder", author_id: "u-forælder", author_name: "Jonas", body: "Ella har kun en for lille våddragt. Må hun låne en af skolens?", created_at: ago(20) }, { id: "r2", message_id: "m2", parent_user_id: "u-forælder", author_id: "u-mette", author_name: "Mette", body: "Ja, vi har nogle i kælderen. Jeg lægger en klar.", created_at: ago(19) }],
      events: [
        [0, "10:00", "Juleafslutning i kirken", null, "Skole"], [3, null, "Juleferie (følger Thisted Kommunes ferieplan)", "g3", "Ferie"], [5, null, "Børnehuset lukket mellem jul og nytår", "gs", "Lukket"],
        [4, "09:00", "Tur til kolonihavehuset i Hanstholm", "gs", "Tur"], [25, "08:00", "Haw: første dag i vandet", "g3", "Haw"], [38, null, "Emneuge: science", null, "Emneuge"], [42, "16:00", "Forældrekaffe i børnehuset", "gs", "Arrangement"]]
        .concat([[30, "08:15", "Lejrskole på Hanstholm Vandrehjem", "g3", "Lejrskole"]])
        .map(([d, t, title, g, tag], i) => ({ id: tag === "Lejrskole" ? "lejr" : tag === "Tur" ? "tur" : "e" + i, school_id: S, group_id: g, title, starts_on: addDays(T, d), ends_on: tag === "Ferie" ? addDays(T, d + 13) : tag === "Lukket" ? addDays(T, d + 3) : null, start_time: t, end_time: null, location: null, note: null, tag, rsvp: tag === "Arrangement" || tag === "Tur" || tag === "Lejrskole", rsvp_by: tag === "Tur" ? addDays(T, 2) : tag === "Lejrskole" ? addDays(T, 14) : null,
          ...(tag === "Lejrskole" ? { ends_on: addDays(T, 32), end_time: "14:00", location: "Hanstholm Vandrehjem", note: "Tre dage med hav, fyr og bunkers. Vi kører i bus fra skolen og er hjemme igen den sidste dag kl. 14.", packing: "Sovepose og hovedpude\nLagen\nGummistøvler og regntøj\nVarmt tøj i lag\nToiletsager og håndklæde\nLommelygte\nMadpakke til første dag", consent_text: "Mit barn må bade i havet under opsyn af en voksen med livredderprøve" } : {}),
          ...(tag === "Tur" ? { location: "Kolonihavehuset, Hanstholm", packing: "Madpakke\nVarmt tøj og ekstra uldsokker\nSkiftetøj", consent_text: "Mit barn må køre med i en forælders bil (med selepude)" } : {}) })),
      lessons: (() => { const L = []; const day = [["08:00", "08:45"], ["08:50", "09:35"], ["10:00", "10:45"], ["10:50", "11:35"], ["12:15", "13:00"], ["13:05", "13:50"]];
        const plan = { 1: ["Dansk", "Dansk", "Matematik", "Engelsk", "Natur/teknologi"], 2: ["Haw", "Haw", "Dansk", "Matematik", "Musik", "Musik"], 3: ["Matematik", "Dansk", "Idræt", "Idræt", "Billedkunst"], 4: ["Dansk", "Engelsk", "Matematik", "Kristendom", "Dansk", "Historie"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag"] };
        Object.entries(plan).forEach(([wd, subs]) => subs.forEach((sub, i) => L.push({ id: "l" + wd + i, school_id: S, group_id: "g3", weekday: +wd, week: "", starts: day[i][0], ends: day[i][1], subject: sub, bring: sub === "Idræt" ? "Idrætstøj" : sub === "Haw" ? "Våddragt og håndklæde" : null })));
        return L; })(),
      responses: [],
      absences: [{ id: "a1", child_id: "liva", school_id: S, kind: "syg", from_date: T, to_date: T, note: "", created_by: "u-x", created_at: ago(2) }],
      checkins: { alma: { in_at: ago(1.5) }, noah: { in_at: ago(1.2) }, malte: { in_at: ago(1) } },
      albums: [{ id: "al1", school_id: S, group_id: "g3", title: "Juleklip i 3. klasse", created_at: ago(30) }, { id: "al2", school_id: S, group_id: "gs", title: "Bål i skoven", created_at: ago(60) }],
      photos: [],
      documents: ["Årsplan 2026/27", "Ferieplan", "Referat: ekstraordinær generalforsamling", "Trivselsmåling", "Whistleblowerpolitik"].map((t, i) => ({ id: "d" + i, school_id: S, group_id: null, title: t, url: "https://klitmollerfriskole.dk/", created_at: ago(100 + i) }))
        .concat([{ id: "dl1", school_id: S, group_id: "g3", event_id: "lejr", title: "Program for lejrskolen", url: "https://docs.google.com/document/d/eksempel", created_at: ago(6) },
          { id: "dl2", school_id: S, group_id: "g3", event_id: "lejr", title: "Budget og betaling", url: "https://docs.google.com/spreadsheets/d/eksempel", created_at: ago(6) },
          { id: "dl3", school_id: S, group_id: "gs", event_id: "tur", title: "Kort over turen", url: "https://drive.google.com/file/d/eksempel", created_at: ago(6) }]),
      log: [], invites: [],
      groupSets: [
        { id: "gs1", school_id: S, event_id: "lejr", title: "Værelser", show_members: false, created_at: ago(5), group_set_members: [["ella", "Værelse 3"], ["sofie", "Værelse 3"], ["ida", "Værelse 2"], ["karl", "Værelse 1"]].map(([c, l]) => ({ child_id: c, label: l })) },
        { id: "gs2", school_id: S, event_id: "tur", title: "Kørsel", show_members: true, created_at: ago(5), group_set_members: [["bo", "Bil 1 (Maltes mor)"], ["alma", "Bil 1 (Maltes mor)"], ["malte", "Bil 1 (Maltes mor)"], ["noah", "Bil 2 (Rasmus)"], ["liva", "Bil 2 (Rasmus)"]].map(([c, l]) => ({ child_id: c, label: l })) }]
    };
    // Fuld eksempelskole: alle klasser, stuer, personale og skoleåret (app/demoskole.js)
    if (window.DemoSkole) window.DemoSkole.fyld(D, T, addDays);
    // Tegnede eksempelbilleder (ingen rigtige børn)
    const art = (seed) => {
      const sky = ["#bfe3ee", "#ffd9a8", "#cfe8d0", "#e8d8f0"][seed % 4], g = ["#e9d79a", "#7cb07f", "#d9c48a"][seed % 3], f = ["#f2643d", "#0f4a5c", "#5ab7cf", "#e0a53a"][seed % 4];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${sky}"/><circle cx="${70 - seed * 7 % 30}" cy="24" r="10" fill="#fff6c9"/><path d="M0 70 Q30 ${55 + seed % 3 * 5} 60 68 T100 64 V100 H0Z" fill="${g}"/><circle cx="${35 + seed * 9 % 30}" cy="58" r="7" fill="#f1c9a5"/><path d="M${28 + seed * 9 % 30} 66 h14 l3 22 h-20z" fill="${f}"/></svg>`;
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    };
    D.albums.forEach((a, ai) => { for (let i = 0; i < 6; i++) D.photos.push({ id: a.id + "p" + i, album_id: a.id, school_id: S, url: art(ai * 6 + i), photo_children: [{ child_id: ai ? (i === 4 ? "liva" : "bo") : (i === 4 ? "karl" : "ella") }], created_at: a.created_at }); });
    const addLog = (who, action, entity, child) => D.log.unshift({ id: uid(), school_id: S, actor_name: who, action, entity, child_id: child || null, at: now() });
    [["Mette (Lærer, 3. klasse)", "så", "child_details", "ella", 20], ["Lene (kontor)", "ændrede", "guardians", "ella", 30], ["Rasmus (Pædagog, Søpindsvin)", "oprettede", "photo_children", "bo", 50], ["Jonas (forælder)", "gav billedsamtykke", "photo_consent", "bo", 200]]
      .forEach(([w, a, e, c, h]) => D.log.push({ id: uid(), school_id: S, actor_name: w, action: a, entity: e, child_id: c, at: ago(h) }));

    const roles = { parent: { user_id: "u-forælder", name: "Jonas" }, staff: { user_id: "u-rasmus", name: "Rasmus" }, admin: { user_id: "u-leder", name: "Andreas" } };
    let role = "parent", logged = false;
    const meId = () => roles[role].user_id;
    const actor = () => { const st = D.staff.find(s => s.user_id === meId()); return st ? `${st.name} (${st.title})` : roles[role].name + " (forælder)"; };
    const wait = (v) => new Promise(r => setTimeout(() => r(typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v))), 60));
    const mine = () => D.guardians.filter(g => g.user_id === meId()).map(g => g.child_id);
    const isStaff = () => role !== "parent";
    const seesGroup = (g) => isStaff() || g == null || D.children.some(c => mine().includes(c.id) && c.child_groups.some(x => x.group_id === g));
    const photoOk = (p) => isStaff() || (seesGroup(D.albums.find(a => a.id === p.album_id).group_id) && p.photo_children.every(pc => { const c = D.children.find(x => x.id === pc.child_id); return c.photo_consent || mine().includes(c.id); }));
    const deny = () => { throw new Error("forbidden"); };

    return {
      mode: "demo",
      setRole(r) { role = r; logged = true; },
      get role() { return role; },
      async session() { return logged ? { user: { email: "demo" } } : null; },
      onAuth() {},
      async signIn() { logged = true; },
      async signOut() { logged = false; },
      async whoami() {
        const st = D.staff.find(s => s.user_id === meId());
        return wait({ user_id: meId(), platform_admin: false, guardian_name: st ? null : roles[role].name,
          staff: st ? [{ school_id: S, role: st.role, name: st.name, title: st.title, groups: D.staffGroups[st.user_id] || [] }] : [],
          children: isStaff() ? [] : D.children.filter(c => mine().includes(c.id)).map(c => ({ id: c.id, school_id: S, first_name: c.first_name, last_name: c.last_name, photo_consent: c.photo_consent, color: c.color, groups: c.child_groups.map(g => g.group_id) })) });
      },
      async acceptInvite() { return {}; },
      async school() { return wait(D.school); },
      async updateSchool(_id, p) { Object.assign(D.school, p); },
      async groups() { return wait(D.groups); },
      async addGroup(_s, kind, name) { D.groups.push({ id: uid(), school_id: S, kind, name, sort: D.groups.length, active: true }); },
      async staff() { return wait(D.staff); },
      async children() { return wait(isStaff() ? D.children : D.children.filter(c => mine().includes(c.id))); },
      async childCard(id) {
        if (!isStaff() && !mine().includes(id)) deny();
        addLog(actor(), "så", "child_details", id);
        const c = D.children.find(x => x.id === id);
        return wait({ child: c, details: D.details[id] || {}, guardians: D.guardians.filter(g => g.child_id === id).map(g => ({ name: g.name, relation: g.relation, phone: "" })), groups: c.child_groups.map(g => D.groups.find(x => x.id === g.group_id).name) });
      },
      async saveChild(id, d) { D.details[id] = d; addLog(actor(), "ændrede", "child_details", id); },
      async setConsent(id, v) { D.children.find(c => c.id === id).photo_consent = v; addLog(actor(), v ? "gav billedsamtykke" : "trak billedsamtykke tilbage", "photo_consent", id); },
      async messages() { const r = D.reads[meId()] || new Set(); return wait(D.messages.filter(m => m.child_id ? (isStaff() || mine().includes(m.child_id)) : seesGroup(m.group_id)).map(m => Object.assign({}, m, { read: r.has(m.id) }))); },
      async markRead(id) { (D.reads[meId()] = D.reads[meId()] || new Set()).add(id); },
      async sendMessage(m) { if (!isStaff()) deny(); D.messages.unshift(Object.assign({ id: uid(), school_id: S, author_id: meId(), created_at: now() }, m)); addLog(actor(), "oprettede", "messages"); },
      async deleteMessage(id) { D.messages = D.messages.filter(m => m.id !== id); },
      async stats(id) { const m = D.messages.find(x => x.id === id); const fam = m.child_id ? 2 : m.group_id ? D.children.filter(c => c.child_groups.some(g => g.group_id === m.group_id)).length : 112; const read = Math.max(1, Math.min(fam - 1, Math.round(fam * .82))); return { parents: fam, read, unread_names: ["Familien Holm", "Familien Bach"].slice(0, Math.max(0, Math.min(2, fam - read))) }; },
      async replies(id) { return wait(D.replies.filter(r => r.message_id === id && (isStaff() || r.parent_user_id === meId()))); },
      async reply(id, parent, name, body) { D.replies.push({ id: uid(), message_id: id, parent_user_id: parent, author_id: meId(), author_name: name, body, created_at: now() }); },
      async events() { return wait(D.events.filter(e => seesGroup(e.group_id)).sort((a, b) => a.starts_on.localeCompare(b.starts_on) || (a.start_time || "").localeCompare(b.start_time || ""))); },
      async addEvent(e) { D.events.push(Object.assign({ id: uid(), school_id: S }, e)); D.events.sort((a, b) => a.starts_on.localeCompare(b.starts_on)); },
      async deleteEvent(id) { D.events = D.events.filter(e => e.id !== id); },
      async absences() { return wait(D.absences.filter(a => isStaff() || mine().includes(a.child_id))); },
      async addAbsence(a) { if (!isStaff() && !mine().includes(a.child_id)) deny(); D.absences.unshift(Object.assign({ id: uid(), created_by: meId(), created_at: now() }, a)); addLog(actor(), "oprettede", "absences", a.child_id); },
      async deleteAbsence(id) { D.absences = D.absences.filter(a => a.id !== id); },
      async checkins() { return wait(Object.entries(D.checkins).filter(([c]) => isStaff() || mine().includes(c)).map(([child_id, v]) => Object.assign({ child_id, day: T }, v))); },
      async checkIn(child, inn, by) { if (!isStaff()) deny(); D.checkins[child] = inn ? { in_at: now() } : Object.assign(D.checkins[child] || {}, { out_at: now(), picked_up_by: by || null }); addLog(actor(), inn ? "registrerede ankomst i" : "registrerede afhentning i", "checkins", child); },
      async albums() { return wait(D.albums.filter(a => seesGroup(a.group_id))); },
      async addAlbum(a) { const x = Object.assign({ id: uid(), school_id: S, created_at: now() }, a); D.albums.unshift(x); return x; },
      async photos(album) { return wait(D.photos.filter(p => p.album_id === album && photoOk(p))); },
      async uploadPhoto(_s, album, file, kids) { const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); }); D.photos.push({ id: uid(), album_id: album, school_id: S, url, photo_children: kids.map(c => ({ child_id: c })), created_at: now() }); kids.forEach(k => addLog(actor(), "oprettede", "photo_children", k)); },
      async documents() { return wait(D.documents.filter(d => seesGroup(d.group_id))); },
      async docUrl(d) { return d.url || "#"; },
      async addDocument(_s, title, group, _file, url, event) { D.documents.unshift({ id: uid(), school_id: S, group_id: group || null, event_id: event || null, title, url: url || "https://klitmollerfriskole.dk/", created_at: now() }); },
      async deleteDocument(id) { if (!isStaff()) deny(); D.documents = D.documents.filter(d => d.id !== id); },
      async auditLog() { return wait(D.log.filter(l => role === "admin" || (l.child_id && mine().includes(l.child_id)))); },
      async myData() { return wait({ exported_at: now(), children: D.children.filter(c => mine().includes(c.id)), absences: D.absences.filter(a => mine().includes(a.child_id)), access_log: D.log.filter(l => mine().includes(l.child_id)) }); },
      async newIcal() { return "demo" + Math.random().toString(16).slice(2, 14); },
      icalUrl(tok) { return "https://<projekt>.supabase.co/functions/v1/ical?t=" + tok; },
      async hverdagLink() { return wait(D.hverdag || null); },
      async newHverdag() { if (isStaff()) deny(); D.hverdag = { created_at: now(), last_fetch: null }; addLog(actor(), "forbandt", "hverdag"); return Array.from({ length: 48 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""); },
      async revokeHverdag() { D.hverdag = null; addLog(actor(), "afbrød", "hverdag"); },
      hverdagUrl(tok) { return "https://<projekt>.supabase.co/functions/v1/hverdag?t=" + tok; },
      async invites() { return wait(D.invites); },
      async createInvite(_s, kind, email, name, child, relation, role2) { const tok = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2); D.invites.unshift({ id: uid(), kind, email, name, child_id: child, relation, staff_role: role2, created_at: now(), accepted_at: null }); return tok; },
      async importChildren(_s, rows) { rows.forEach(r => { let g = D.groups.find(x => x.name === r.group); if (!g && r.group) { g = { id: uid(), school_id: S, kind: /klasse|^\d/i.test(r.group) ? "klasse" : "stue", name: r.group, sort: 99 }; D.groups.push(g); } D.children.push({ id: uid(), school_id: S, first_name: r.first_name, last_name: r.last_name || "", photo_consent: false, active: true, child_groups: g ? [{ group_id: g.id }] : [] }); }); return rows.length; },
      async updateStaff(_s, user, patch) { Object.assign(D.staff.find(s => s.user_id === user), patch); },
      async lessons() { return wait(D.lessons.filter(l => seesGroup(l.group_id))); },
      async addLesson(l) { D.lessons.push(Object.assign({ id: uid() }, l)); },
      async deleteLesson(id) { D.lessons = D.lessons.filter(l => l.id !== id); },
      async responses() { return wait(D.responses.filter(r => isStaff() || mine().includes(r.child_id))); },
      async respond(ev, child, answer, note, consent) { if (!mine().includes(child)) deny(); const e = D.events.find(x => x.id === ev); if (e.consent_text && answer === "ja" && consent == null) throw new Error("consent_required");
        D.responses = D.responses.filter(r => !(r.event_id === ev && r.child_id === child)); D.responses.push({ event_id: ev, child_id: child, answer, note: note || null, consent: e.consent_text ? consent : null, answered_at: now() }); addLog(actor(), "svarede på", "event_responses", child); },
      async groupSets() { return wait(D.groupSets.map(g => Object.assign({}, g, { group_set_members: g.group_set_members.map(m => Object.assign({ first_name: (D.children.find(c => c.id === m.child_id) || {}).first_name }, m)).filter(m => isStaff() || mine().includes(m.child_id) || (g.show_members && g.group_set_members.some(x => mine().includes(x.child_id) && x.label === m.label))) })).filter(g => isStaff() || g.group_set_members.some(m => mine().includes(m.child_id)))); },
      async saveGroupSet(_s, title, event, show, rows) { if (!isStaff()) deny(); const id = uid(); D.groupSets.push({ id, school_id: S, event_id: event || null, title, show_members: !!show, created_at: now(), group_set_members: rows.map(r => ({ child_id: r.child_id, label: r.label })) }); rows.forEach(r => addLog(actor(), "oprettede", "group_set_members", r.child_id)); return id; },
      async deleteGroupSet(id) { if (!isStaff()) deny(); D.groupSets = D.groupSets.filter(g => g.id !== id); },
      async eventSummary(id) { const e = D.events.find(x => x.id === id); const kids = D.children.filter(c => !e.group_id || c.child_groups.some(g => g.group_id === e.group_id)); const r = (c) => (D.responses.find(x => x.event_id === id && x.child_id === c.id) || {}).answer;
        return { ja: kids.filter(c => r(c) === "ja").length, nej: kids.filter(c => r(c) === "nej").length, maaske: kids.filter(c => r(c) === "maaske").length, mangler: kids.filter(c => !r(c)).length, mangler_navne: kids.filter(c => !r(c)).map(c => c.first_name), uden_samtykke: kids.filter(c => { const x = D.responses.find(y => y.event_id === id && y.child_id === c.id); return x && x.answer === "ja" && x.consent === false; }).map(c => c.first_name), noter: [] }; },
      async setColor(child, color) { D.children.find(c => c.id === child).color = color; }
    };
  }

  window.API = C.demo ? demo() : live();
  window.API.today = today;
  window.API.addDays = addDays;
})();
