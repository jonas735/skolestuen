# Kobling til Hverdag

Skolestuen og Hverdag er to produkter med hver sin database. Forælderen bestemmer, hvad der må gå videre.

1. **Kalender (bygget):** forælderen laver et personligt kalenderlink under Mere → Forbind til Hverdag (`new_ical_token()` → edge function `ical`). Hverdag henter det som alle andre kalenderlinks (M3, `feeds`). Kræver én ændring i Hverdag: tilføj `skolestuen` som kilde i `feeds_source_check` og i guiden.
2. **Husk-punkter (næste):** "Husk"-feltet på beskeder sendes som en signeret besked til familiens Hverdag-adresse (som Aula-mails i dag), så det lander i "Husk til i morgen".
3. **Forbind-knap (senere):** samtykke pr. datatype, og forbindelsen kan lukkes fra begge sider.

Beskedtekster og billeder forlader aldrig Skolestuen.

## Samspil, kortlagt (19.12.2026)
Princip: Skolestuen er kilden; Hverdag viser det i familiens hverdag. Data går kun Skolestuen → Hverdag. Handlinger (svar, samtykke, sygemelding) sker i Skolestuen via dybe links, så de er dokumenteret og logget.

| Skolestuen | Hverdag | Hvordan |
|---|---|---|
| Aftaler | `events` (feeds) | Kalenderlink i dag; senere familie-feed med link tilbage |
| Skema (`lessons`, A = lige uger) | Skoledag/skema (`state.schedules`, samme A/B-regel) | Familie-feed |
| Husk på beskeder og lektioner | `items` (huske) | Familie-feed |
| Tilmelding/samtykke mangler | `items` (todo) med link | Svar afgives kun i Skolestuen |
| Pakkeliste på tur | Pakkelister (`state.trips`) | Familie-feed |
| Fravær / meld syg | findes ikke | Knap i Hverdag åbner `#fravaer` i Skolestuen med barnet valgt |
| Beskeder, billeder | ikke kopieret | "Ny besked fra skolen" + link; følsomme beskeder vises ikke |
| Grupper | note på turen | Familie-feed |
| Farve pr. barn | samme fire farver | Parring af barn ved forbindelse |

Kræver: "Forbind til Hverdag" med token pr. familie (kun hash gemmes), parring Skolestuen-barn ↔ Hverdag-medlem, kan ophæves fra begge sider, og at Hverdags `sync-feeds` kan hente et JSON-feed (`skolestuen`-kilde).
