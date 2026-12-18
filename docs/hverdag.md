# Kobling til Hverdag

Skolestuen og Hverdag er to produkter med hver sin database. Forælderen bestemmer, hvad der må gå videre.

1. **Kalender (bygget):** forælderen laver et personligt kalenderlink under Mere → Forbind til Hverdag (`new_ical_token()` → edge function `ical`). Hverdag henter det som alle andre kalenderlinks (M3, `feeds`). Kræver én ændring i Hverdag: tilføj `skolestuen` som kilde i `feeds_source_check` og i guiden.
2. **Husk-punkter (næste):** "Husk"-feltet på beskeder sendes som en signeret besked til familiens Hverdag-adresse (som Aula-mails i dag), så det lander i "Husk til i morgen".
3. **Forbind-knap (senere):** samtykke pr. datatype, og forbindelsen kan lukkes fra begge sider.

Beskedtekster og billeder forlader aldrig Skolestuen.
