# Skolestuen

Forældreintra til skoler og børnehuse uden Aula: beskeder med læsekvittering, kalender, fravær, billeder med samtykke, komme/gå, dokumenter og adgangslog. Én installation, mange skoler (white-label: navn, logo og farver pr. skole). Første testskole: Klitmøller Friskole og Børnehus.

- `app/` – webappen (PWA, ingen build). Uden Supabase-nøgler kører den i demo-tilstand med eksempeldata.
- `supabase/migrations/` – database, adgangsregler (RLS), logning og funktioner.
- `supabase/functions/ical/` – personligt kalenderlink (til Hverdag, Google, iPhone, Outlook).
- `supabase/tests/rls_skolestuen.sql` – test af adgangsregler med to skoler.
- `docs/` – opsætning, sikkerhed, MitID og kobling til Hverdag.
- `CLAUDE.md` – brief til Claude Code.

Kom i gang: `docs/opsaetning.md`. Prøv demoen: åbn `app/index.html?demo` via en lokal server (`python3 -m http.server -d app`).

Ejer og databehandler: C H C ApS.
