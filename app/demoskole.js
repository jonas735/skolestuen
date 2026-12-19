/* Skolestuen – fuld eksempelskole til demoen (?demo).
   Bygget efter Klitmøller Friskole og Børnehus' egne tal (klitmollerfriskole.dk, gennemgået 20.12.2026):
   - Skole 0.–6. klasse, ét spor, ca. 130 elever. Dagen starter 07.30, undervisning fra 08.00 med morgensamling.
     Man–ons almindelige fag; ons–tors idræt, svømning og Haw (fra 4. klasse); fredag projektdag. 4 emneuger om året.
   - Børnehus: Rejerne (vuggestue, plads til 24), Blæksprutter og Søpindsvin (3–5 år) og Hummergruppen (sidste år før skolen);
     plads til 58 i børnehaven. Åbent man–tors 06.15–16.45, fre 06.15–16.00. Kolonihavehus i Hanstholm næsten hver uge.
   - SFO: morgen 06.15–07.30 i Børnehuset, eftermiddag til 16.30 (fre 16.00).
   - Lukkedage i Børnehus og SFO: Kr. himmelfart + fredagen efter, 5. juni, uge 29–30, mellem jul og nytår.
   - Personale: 9 lærere, 5 pædagoger/medhjælpere i skolen, 5 i SFO, 9 i børnehaven, 3 i vuggestuen, skoleleder, daglig leder af Børnehuset, kontor.
   Alle børn, forældre og ansatte her er opdigtede (kun antal og roller svarer til skolen). Kun i demoen; intet i kernen er skolespecifikt.
   Fyld(D, T, addDays) udvider demoens data D. Bevarer de faste eksempler (Ella, Bo, Mette, Rasmus …), som resten af demoen bruger. */
(function () {
  "use strict";
  // Fast tilfældighed, så demoen ser ens ud hver gang
  let seed = 20261220;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  const PIGER = ["Alma", "Agnes", "Ida", "Freja", "Clara", "Ella", "Emma", "Olivia", "Karla", "Ellen", "Asta", "Luna", "Lærke", "Sofia", "Anna", "Josefine", "Esther", "Vilma", "Nora", "Marie", "Liva", "Mathilde", "Frida", "Alberte", "Saga", "Lily", "Isabella", "Maja", "Aya", "Molly", "Andrea", "Gry", "Signe", "Silje", "Merle", "Aurora", "Tilde", "Ronja", "Lea", "Selma"];
  const DRENGE = ["William", "Noah", "Oscar", "Lucas", "Carl", "Malthe", "Alfred", "Emil", "Valdemar", "Aksel", "August", "Arthur", "Theo", "Viggo", "Elias", "Magnus", "Felix", "Otto", "Storm", "Hugo", "Villads", "Anton", "Johan", "Bertram", "Frederik", "Sebastian", "Mads", "Lauge", "Ludvig", "Konrad", "Asger", "Bastian", "Halfdan", "Kasper", "Laurits", "Mikkel", "Sigurd", "Thor", "Nohr", "Bjørn"];
  const EFTER = ["Nielsen", "Jensen", "Hansen", "Pedersen", "Andersen", "Christensen", "Larsen", "Sørensen", "Rasmussen", "Jørgensen", "Kristensen", "Madsen", "Mortensen", "Poulsen", "Thomsen", "Møller", "Østergaard", "Kjær", "Bak", "Holm", "Dahl", "Vestergaard", "Thygesen", "Thorup", "Klitgaard", "Hvidbjerg", "Overgaard", "Bundgaard", "Stenholt", "Vangsgaard", "Krogh", "Lund", "Skov", "Bech", "Nørgaard"];
  const VOKSNE_K = ["Mette", "Line", "Camilla", "Sarah", "Louise", "Maria", "Stine", "Julie", "Anne", "Trine", "Katrine", "Helle", "Rikke", "Marianne", "Pernille", "Lene", "Signe", "Tina", "Malene", "Dorthe"];
  const VOKSNE_M = ["Jonas", "Mads", "Thomas", "Martin", "Rasmus", "Anders", "Peter", "Søren", "Jesper", "Kristian", "Morten", "Michael", "Christian", "Simon", "Henrik", "Jakob", "Lasse", "Nikolaj", "Kasper", "Troels"];

  // [id, kind, navn, antal børn i alt]
  const GRUPPER = [["g0", "klasse", "0. klasse", 19], ["g1", "klasse", "1. klasse", 20], ["g2", "klasse", "2. klasse", 18], ["g3", "klasse", "3. klasse", 19],
    ["g4", "klasse", "4. klasse", 18], ["g5", "klasse", "5. klasse", 18], ["g6", "klasse", "6. klasse", 18],
    ["gr", "stue", "Rejerne", 22], ["gb", "stue", "Blæksprutter", 21], ["gs", "stue", "Søpindsvin", 21], ["gh", "stue", "Hummergruppen", 16], ["gf", "sfo", "SFO", 0]];
  const SFO_ANDEL = { g0: 0.9, g1: 0.85, g2: 0.75, g3: 0.6, g4: 0.35, g5: 0.15, g6: 0.05 };

  // Lærere: navn, fag, klasselærer for. Pædagoger: navn, titel, gruppe.
  const LAERERE = [["Mette", "dansk og matematik", "g3"], ["Niels", "dansk og matematik", "g1"], ["Tobias", "matematik og idræt", "g5"], ["Sean", "matematik, Haw og aktiv", "g4"],
    ["Bjarne", "dansk og musik", "g6"], ["Jens", "dansk og naturlig og aktiv", "g2"], ["Maja", "dansk", "g0"], ["Sanne", "naturlig og aktiv", null], ["Sabina", "matematik og musik", null]];
  const PAED = [["Cecilie", "Pædagog, 0. klasse", "g0"], ["Emine", "Pædagogmedhjælper, 1. klasse", "g1"], ["Lise", "Pædagog og daglig leder af SFO", "gf"], ["Søs", "Trivselsmedarbejder og pædagog", "g2"], ["Lene", "Pædagogmedhjælper, 2. klasse", "g2"],
    ["Marlene", "Pædagogmedhjælper, SFO", "gf"], ["Casper", "Pædagogisk assistent, SFO", "gf"], ["Rosa", "Pædagogmedhjælper, SFO", "gf"], ["Annika", "Pædagogmedhjælper, SFO", "gf"],
    ["Rasmus", "Pædagog, Søpindsvin", "gs"], ["Hanne", "Pædagogmedhjælper, Søpindsvin", "gs"], ["Anja", "Pædagog, Blæksprutter", "gb"], ["Mathias", "Souschef og pædagog, Blæksprutter", "gb"], ["Janne", "Pædagog, Hummergruppen", "gh"],
    ["Jeanne", "Pædagog, Hummergruppen", "gh"], ["Lotte", "Pædagogmedhjælper, Blæksprutter", "gb"], ["Josefine", "Pædagogmedhjælper, Hummergruppen", "gh"], ["Nele", "Pædagog, Søpindsvin", "gs"],
    ["Mie", "Pædagog, Rejerne", "gr"], ["Mariam", "Pædagog, Rejerne", "gr"], ["Britta", "Pædagog og tillidsrepræsentant, Rejerne", "gr"]];

  function fyld(D, T, addDays) {
    const S = D.school.id, ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const plusDays = (k, n) => addDays(k, n);

    /* ---------- Grupper ---------- */
    GRUPPER.forEach(([id, kind, name], i) => {
      const g = D.groups.find((x) => x.id === id);
      if (g) g.sort = i; else D.groups.push({ id, school_id: S, kind, name, sort: i, active: true });
    });
    D.groups.sort((a, b) => a.sort - b.sort);

    /* ---------- Personale ---------- */
    const staffIds = new Set(D.staff.map((s) => s.user_id));
    const addStaff = (id, name, title, role, groups) => {
      if (!staffIds.has(id)) { D.staff.push({ school_id: S, user_id: id, name, title, role, active: true }); staffIds.add(id); }
      if (groups && groups.length) D.staffGroups[id] = [...new Set([...(D.staffGroups[id] || []), ...groups])];
    };
    addStaff("u-boernehus", "Lisbeth", "Daglig leder af Børnehuset", "admin", ["gr", "gb", "gs", "gh"]);
    addStaff("u-kontor", "Lene", "Kontor", "kontor", []);
    LAERERE.forEach(([n, fag, kl], i) => {
      const id = n === "Mette" ? "u-mette" : "u-l" + i;
      addStaff(id, n, kl ? `Lærer, ${fag} · klasselærer ${D.groups.find((g) => g.id === kl).name}` : `Lærer, ${fag}`, "laerer", kl ? [kl] : []);
    });
    // Faglærere har flere klasser
    D.staffGroups["u-l2"] = [...new Set([...(D.staffGroups["u-l2"] || []), "g3", "g4", "g6"])];
    D.staffGroups["u-l3"] = [...new Set([...(D.staffGroups["u-l3"] || []), "g5", "g6"])];
    D.staffGroups["u-l7"] = ["g1", "g2", "g3"];
    D.staffGroups["u-l8"] = ["g0", "g4", "g5"];
    PAED.forEach(([n, title, g], i) => addStaff(n === "Rasmus" ? "u-rasmus" : "u-p" + i, n, title, "paedagog", [g]));

    /* ---------- Børn og familier ---------- */
    const colors = ["koral", "safran", "lavendel", "salvie"];
    const inGroup = (g) => D.children.filter((c) => c.child_groups.some((x) => x.group_id === g)).length;
    const families = [];   // {last, adults: [{user_id, name, relation}], kids: [childId]}
    // De faste eksempelbørn får en familie hver (Ella og Bo er Jonas' børn i demoen)
    D.children.forEach((c) => {
      if (c.id === "ella" || c.id === "bo") return;
      const last = pick(EFTER);
      c.last_name = last;
      const f = { last, adults: [{ user_id: "u-f-" + c.id + "-a", name: pick(VOKSNE_K) + " " + last, relation: "Mor" }, { user_id: "u-f-" + c.id + "-b", name: pick(VOKSNE_M) + " " + last, relation: "Far" }], kids: [c.id] };
      families.push(f);
    });
    let n = 0;
    GRUPPER.forEach(([g, kind, , total]) => {
      while (inGroup(g) < total) {
        const girl = rnd() < 0.5, first = pick(girl ? PIGER : DRENGE);
        // ca. hvert tredje barn har en søskende på skolen eller i Børnehuset
        const sib = families.length > 8 && rnd() < 0.32 ? pick(families.filter((f) => f.kids.length < 3)) : null;
        const last = sib ? sib.last : pick(EFTER);
        const id = "k" + (n++);
        const groups = [{ group_id: g }];
        if (SFO_ANDEL[g] && rnd() < SFO_ANDEL[g]) groups.push({ group_id: "gf" });
        D.children.push({ id, school_id: S, first_name: first, last_name: last, photo_consent: rnd() < 0.88, active: true, color: colors[n % 4], child_groups: groups });
        if (sib) sib.kids.push(id);
        else {
          const r = rnd(), adults = r < 0.12 ? [{ name: pick(VOKSNE_K), relation: "Mor" }] : r < 0.2 ? [{ name: pick(VOKSNE_K), relation: "Mor" }, { name: pick(VOKSNE_K), relation: "Mor" }]
            : [{ name: pick(VOKSNE_K), relation: "Mor" }, { name: pick(VOKSNE_M), relation: "Far" }];
          families.push({ last, adults: adults.map((a, i) => ({ user_id: `u-f-${id}-${i}`, name: a.name + " " + last, relation: a.relation })), kids: [id] });
        }
      }
    });
    // Ella (3. kl.) går også i SFO
    const ella = D.children.find((c) => c.id === "ella");
    if (ella && !ella.child_groups.some((g) => g.group_id === "gf")) ella.child_groups.push({ group_id: "gf" });
    families.forEach((f) => f.kids.forEach((k) => f.adults.forEach((a) => D.guardians.push({ child_id: k, user_id: a.user_id, name: a.name, relation: a.relation }))));

    /* ---------- Skema pr. klasse ---------- */
    const SLOTS = [["08:00", "08:20"], ["08:20", "09:05"], ["09:05", "09:50"], ["10:15", "11:00"], ["11:00", "11:45"], ["12:15", "13:00"], ["13:00", "13:45"], ["13:45", "14:30"]];
    const PLAN = {
      g0: { 1: ["Dansk", "Matematik", "Leg og læring"], 2: ["Dansk", "Musik", "Natur/teknologi"], 3: ["Matematik", "Idræt", "Idræt"], 4: ["Dansk", "Naturlig og aktiv", "Naturlig og aktiv"], 5: ["Projektdag", "Projektdag", "Projektdag"] },
      g1: { 1: ["Dansk", "Dansk", "Matematik", "Engelsk"], 2: ["Matematik", "Dansk", "Musik", "Natur/teknologi"], 3: ["Dansk", "Matematik", "Idræt", "Idræt"], 4: ["Svømning", "Svømning", "Dansk", "Naturlig og aktiv"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag"] },
      g2: { 1: ["Dansk", "Matematik", "Engelsk", "Dansk"], 2: ["Dansk", "Matematik", "Musik", "Billedkunst"], 3: ["Idræt", "Idræt", "Dansk", "Matematik"], 4: ["Dansk", "Naturlig og aktiv", "Naturlig og aktiv", "Svømning", "Svømning"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag"] },
      g4: { 1: ["Dansk", "Dansk", "Matematik", "Engelsk", "Historie"], 2: ["Matematik", "Dansk", "Musik", "Natur/teknologi", "Kristendom"], 3: ["Haw", "Haw", "Haw", "Dansk", "Matematik"], 4: ["Idræt", "Idræt", "Engelsk", "Dansk", "Matematik", "Naturlig og aktiv"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag", "Projektdag"] },
      g5: { 1: ["Matematik", "Dansk", "Dansk", "Tysk", "Engelsk", "Historie"], 2: ["Dansk", "Matematik", "Musik", "Natur/teknologi", "Natur/teknologi"], 3: ["Idræt", "Idræt", "Dansk", "Tysk", "Matematik", "Engelsk"], 4: ["Haw", "Haw", "Haw", "Dansk", "Matematik", "Kristendom"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag", "Projektdag"] },
      g6: { 1: ["Dansk", "Matematik", "Engelsk", "Tysk", "Historie", "Samfundsfag"], 2: ["Matematik", "Dansk", "Natur/teknologi", "Natur/teknologi", "Musik", "Engelsk"], 3: ["Haw", "Haw", "Haw", "Tysk", "Dansk", "Matematik"], 4: ["Idræt", "Idræt", "Dansk", "Matematik", "Kristendom", "Engelsk", "Historie"], 5: ["Projektdag", "Projektdag", "Projektdag", "Projektdag", "Projektdag"] }
    };
    const bring = (s) => s === "Idræt" ? "Idrætstøj" : s === "Haw" ? "Våddragt og håndklæde" : s === "Svømning" ? "Badetøj og håndklæde" : s === "Projektdag" ? "Tøj til at være ude hele dagen" : null;
    Object.entries(PLAN).forEach(([g, days]) => Object.entries(days).forEach(([wd, subs]) => {
      D.lessons.push({ id: `l-${g}-${wd}-m`, school_id: S, group_id: g, weekday: +wd, week: "", starts: SLOTS[0][0], ends: SLOTS[0][1], subject: "Morgensamling", bring: null });
      subs.forEach((sub, i) => D.lessons.push({ id: `l-${g}-${wd}-${i}`, school_id: S, group_id: g, weekday: +wd, week: "", starts: SLOTS[i + 1][0], ends: SLOTS[i + 1][1], subject: sub, bring: bring(sub) }));
    }));

    /* ---------- Kalender: skoleåret 2026/27 ---------- */
    const today = T, ev = [];
    const E = (id, date, title, group, tag, more) => { if (date >= today || (more && more.ends_on && more.ends_on >= today)) ev.push(Object.assign({ id, school_id: S, group_id: group, title, starts_on: date, ends_on: null, start_time: null, end_time: null, location: null, note: null, tag, rsvp: false, rsvp_by: null }, more || {})); };
    E("v-vinter", "2027-02-15", "Vinterferie", null, "Ferie", { ends_on: "2027-02-19" });
    E("v-paaske", "2027-03-22", "Påskeferie", null, "Ferie", { ends_on: "2027-03-29" });
    E("v-khf", "2027-05-06", "Kristi himmelfartsferie – Børnehus og SFO lukket", null, "Lukket", { ends_on: "2027-05-07" });
    E("v-grl", "2027-06-05", "Grundlovsdag – Børnehus og SFO lukket", null, "Lukket");
    E("v-sommer", "2027-06-26", "Sommerferie (skolen)", null, "Ferie", { ends_on: "2027-08-08" });
    E("v-lukket", "2027-07-19", "Børnehus og SFO lukket (uge 29 og 30)", null, "Lukket", { ends_on: "2027-08-01" });
    E("em-1", "2027-01-25", "Emneuge: naturvidenskab", null, "Emneuge", { ends_on: "2027-01-29", note: "Vi blander klasserne og arbejder med vejr, vind og vand. Fredag viser vi, hvad vi har lavet, kl. 13 i hallen." });
    E("em-2", "2027-03-08", "Emneuge: kreativitet og optræden", null, "Emneuge", { ends_on: "2027-03-12", note: "Ugen slutter med forestilling fredag kl. 12 for forældre, bedsteforældre og søskende." });
    E("em-3", "2027-05-24", "Emneuge: sundhed og bevægelse", null, "Emneuge", { ends_on: "2027-05-28" });
    E("em-4", "2027-06-14", "Emneuge: bæredygtighed og havet", null, "Emneuge", { ends_on: "2027-06-18" });
    E("gf-2027", "2027-04-15", "Generalforsamling i skolekredsen", null, "Arrangement", { start_time: "19:00", location: "Salen", note: "Alle medlemmer af skolekredsen har stemmeret. Dagsorden kommer under Dokumenter senest 14 dage før." });
    E("foto", plusDays(T, 19), "Skolefoto", null, "Skole", { start_time: "08:30" });
    E("fastelavn", "2027-02-05", "Fastelavn for skole og Børnehus", null, "Arrangement", { start_time: "09:00", note: "Kom gerne udklædt. Tøndeslagning i hallen." });
    ["g0", "g1", "g2", "g4", "g5", "g6"].forEach((g, i) => E("fm-" + g, plusDays(T, 22 + i * 2), "Forældremøde i " + D.groups.find((x) => x.id === g).name, g, "Arrangement", { start_time: "19:00", end_time: "20:30", rsvp: true, rsvp_by: plusDays(T, 18 + i * 2) }));
    E("svoem-g1", plusDays(T, 26), "Svømmeprøve i Thy Hallen", "g1", "Skole", { start_time: "10:00", note: "Vi tager bus fra skolen kl. 9.30 og er tilbage til frokost." });
    E("haw-g6", plusDays(T, 35), "Haw: kystredning med Thy Redningsstation", "g6", "Haw", { start_time: "08:30", end_time: "12:00", rsvp: true, rsvp_by: plusDays(T, 28), consent_text: "Mit barn må være i vandet med våddragt under opsyn af en voksen med livredderprøve", packing: "Våddragt\nHåndklæde\nVarmt tøj til bagefter\nMadpakke og drikkedunk" });
    E("tur-g0", plusDays(T, 12), "Tur til stranden ved Klitmøller", "g0", "Tur", { start_time: "09:00", end_time: "12:00", packing: "Madpakke\nRegntøj\nSkiftetøj i en pose" });
    E("hummer-skole", plusDays(T, 33), "Hummergruppen besøger 0. klasse", "gh", "Skolestart", { start_time: "09:00", end_time: "11:00", note: "Første besøg i forløbet med 0. klasses lærer." });
    // Kolonihavehuset i Hanstholm: hver børnehavegruppe har sin ugedag
    [["gb", 2], ["gs", 3], ["gh", 4]].forEach(([g, wd]) => {
      for (let w = 0; w < 6; w++) {
        const k = addDays(T, ((wd - new Date(T + "T12:00:00").getDay() + 7) % 7) + w * 7);
        if (g === "gs" && D.events.some((e) => e.id === "tur" && e.starts_on === k)) continue;
        E(`koloni-${g}-${w}`, k, "Kolonihavehuset i Hanstholm", g, "Tur", { start_time: "09:00", end_time: "14:00", packing: "Madpakke\nVarmt tøj og regntøj\nSkiftetøj" });
      }
    });
    E("rejer-foraeldre", plusDays(T, 15), "Forældrekaffe på Rejestuen", "gr", "Arrangement", { start_time: "15:00", rsvp: true, rsvp_by: plusDays(T, 12) });
    D.events = D.events.concat(ev.filter((e) => !D.events.some((x) => x.id === e.id)));
    D.events.sort((a, b) => a.starts_on.localeCompare(b.starts_on));

    /* ---------- Beskeder ---------- */
    const M = (id, g, author, name, subject, body, h, extra) => D.messages.push(Object.assign({ id, school_id: S, group_id: g, author_id: author, author_name: name, subject, body, remember_text: null, remember_on: null, receipt: false, created_at: ago(h) }, extra || {}));
    M("mk-0", "g0", "u-l6", "Maja", "Velkommen tilbage efter efterårsferien", "Vi øver bogstaver og tal i små hold, og om fredagen er vi ude hele dagen. Husk navn i alt tøj.", 120);
    M("mk-1", "g1", "u-l1", "Niels", "Læsebånd hver morgen", "Fra mandag har vi læsebånd efter morgensamlingen. Sæt gerne 10 minutter af til højtlæsning derhjemme.", 75, { remember_text: "Læsebog i tasken", remember_on: plusDays(T, 1) });
    M("mk-2", "g2", "u-l5", "Jens", "Svømning i Thy Hallen", "Vi svømmer torsdag i 4. og 5. lektion. Bussen kører fra skolen kl. 10.55.", 40, { remember_text: "Badetøj og håndklæde", remember_on: plusDays(T, 3) });
    M("mk-4", "g4", "u-l3", "Sean", "Haw starter i januar", "I 4. klasse begynder Haw. Vi lærer om vejr, strøm og sikkerhed ved havet. Skolen har våddragter, men har I selv en, så tag den med.", 60, { receipt: true });
    M("mk-5", "g5", "u-l2", "Tobias", "Idræt flytter til hallen", "Det er for vådt på boldbanen, så vi har idræt i hallen resten af måneden.", 26);
    M("mk-6", "g6", "u-l4", "Bjarne", "7. klasse fra august 2027", "Som I har hørt, får skolen 7. klasse fra august. Vi holder informationsmøde for 6. klasses forældre i januar.", 90);
    M("mk-sfo", "gf", "u-p2", "Lise", "SFO i juleferien", "SFO har åbent 21.–23. december. Mellem jul og nytår er der lukket. Skriv til os senest fredag, hvis I har brug for pasning.", 30, { receipt: true });
    M("mk-gb", "gb", "u-p11", "Anja", "Billeder fra skoven", "Vi har bygget hule og lavet snobrød. Billederne ligger i albummet.", 52);
    M("mk-gh", "gh", "u-p13", "Janne", "Skolestart: forløbet med 0. klasse", "Hummergruppen besøger 0. klasse en gang om måneden fra januar, så skiftet til skolen bliver trygt.", 110);
    M("mk-gr", "gr", "u-p18", "Mie", "Ble og skiftetøj", "Tjek gerne kurven: mange mangler bleer og strømpebukser i den rigtige størrelse.", 18, { remember_text: "Bleer og strømpebukser", remember_on: plusDays(T, 1) });
    M("mk-kontor", null, "u-kontor", "Kontoret", "Skolekreds og støtteforening", "Kontingent til skolekredsen (100 kr.) betales i august. Støtteforeningen søger nye medlemmer til at hjælpe med sommerfesten.", 200);

    /* ---------- I dag: lidt fravær, og børn der er kommet i Børnehuset ---------- */
    const pickKids = (g, k) => D.children.filter((c) => c.child_groups.some((x) => x.group_id === g) && !["ella", "bo"].includes(c.id)).slice(0, k);
    [["g1", 2], ["g4", 1], ["gb", 2], ["gr", 1]].forEach(([g, k]) => pickKids(g, k).forEach((c, i) => D.absences.push({ id: "a-" + c.id, child_id: c.id, school_id: S, kind: i ? "fri" : "syg", from_date: today, to_date: today, note: "", created_by: "u-x", created_at: ago(1 + i) })));
    ["gr", "gb", "gs", "gh"].forEach((g) => pickKids(g, 14).forEach((c) => { if (!D.checkins[c.id] && !D.absences.some((a) => a.child_id === c.id)) D.checkins[c.id] = {}; }));
    // Mødetider om morgenen (Børnehuset åbner 06.15), også når demoen åbnes om aftenen
    Object.values(D.checkins).forEach((x, i) => { const t = new Date(T + "T06:15:00"); t.setMinutes(t.getMinutes() + Math.floor(rnd() * 150)); x.in_at = t.toISOString(); });
    return D;
  }

  const api = { fyld, GRUPPER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.DemoSkole = api;
})();
