# Skolestuen – brief til Claude Code

## Produktet
Et færdigt forældreintra, som skoler og børnehuse uden Aula køber adgang til. Skolen får sit eget navn, logo og farver, men koden er den samme for alle. Intet i kernen må være specifikt for én skole. Klitmøller Friskole og Børnehus er første testskole. Bestyrelsen på hver skole beslutter købet. C H C ApS ejer produktet og er databehandler; skolen er dataansvarlig.

## Stak
- `app/`: én PWA uden build (vanilla JS). `api.js` har to motorer: `live` (Supabase) og `demo` (eksempeldata i hukommelsen). Alle visninger i `app.js` bruger kun `window.API`.
- Supabase i EU Central (Frankfurt): Auth (e-mail-link, senere MitID via broker), Postgres med RLS, Storage (bucket `photos`, `documents`, `logos`).
- Cloudflare Pages til webappen (`app/_headers` har sikkerhedsheaders og CSP).

## Faste regler
1. Data bliver i EU. Ingen tredjeparter uden databehandleraftale. Ingen analytics, reklamer eller sporing.
2. Hver række har `school_id` (direkte eller via barnet). Nye tabeller skal have RLS og en test i `supabase/tests/rls_skolestuen.sql` med to skoler.
3. Følsomme oplysninger om børn (`child_details`) læses kun via `child_card()`, som logger opslaget. Ændringer i børns data logges af triggere i `audit_log`.
4. Billeder af børn uden samtykke vises kun for barnets egne forældre og personalet (`can_view_photo()`).
5. Vi logger adgang til data, ikke forældres adfærd (dataminimering, GDPR art. 5).
6. Ingen hemmelige nøgler i browseren; kun anon/publishable-nøglen i `app/config.js`.
7. Alt dansk i brugerfladen, kort og venligt. Værdier fra databasen sættes altid ind via `esc()`.
8. Ret aldrig en migration, der er kørt i produktion; lav en ny med næste nummer.
9. Ingen ændringer i produktionsdata, priser eller udsendelser uden Jonas.

## Test
- `npm test` (node): ren logik, fx .ics.
- `npm run test:db`: kører migrationerne og RLS-testen i en lokal Postgres (se `docs/udvikling.md`).
- Klik-test i demo: `python3 -m http.server -d app 8787` og åbn `http://localhost:8787/?demo`.
