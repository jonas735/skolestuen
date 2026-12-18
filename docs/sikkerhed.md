# Sikkerhed og GDPR

**Roller:** skolen er dataansvarlig. C H C ApS er databehandler (databehandleraftale med hver skole). Underdatabehandlere: Supabase (hosting, Frankfurt), Cloudflare (levering af webappen), senere MitID-broker.

| Krav | Sådan |
| --- | --- |
| Adskillelse mellem skoler | Alle tabeller har RLS. Testen kører med to skoler og prøver at læse og skrive på tværs. |
| Forældre ser kun egne børn | `can_see_child()`, `can_see_audience()`. Beskeder, aftaler, albums og dokumenter er til en gruppe eller hele skolen. |
| Følsomme oplysninger | `child_details` kan ikke læses direkte. `child_card()` logger hvert opslag. |
| Billeder | Privat bucket. Vises kun via signerede links (1 time). Børn uden samtykke: kun egne forældre og personalet. Billeder skaleres i browseren, hvilket fjerner GPS og andre metadata. |
| Logning | `audit_log`: hvem, hvad, hvornår, hvilket barn. Kan ikke skrives eller rettes af brugere. Forældre ser log om egne børn; ledelsen ser alt for skolen. Gemmes 13 måneder. |
| Invitationer | Engangskode, kun hash gemmes, udløber efter 30 dage, virker kun for den mail, den er sendt til. |
| Kalenderlink | Kun hash gemmes. Nyt link lukker det gamle. Indeholder kun aftaler og børnenes fornavne. |
| Sletning | `purge_old()` hver nat: beskeder og billeder efter skolens frister, komme/gå og fravær efter 400 dage, børn 90 dage efter de er stoppet. |
| Indsigt | `my_data()`: forælderen kan se alt registreret om sig og sine børn. |
| Webapp | CSP og sikkerhedsheaders i `app/_headers`. Alle værdier fra databasen escapes. |

**Bevidst fravalg:** vi registrerer ikke forældres klik og færden i appen. Kun læsekvitteringer på beskeder, som har et klart formål.

**Før pilot:** gennemgang af en uafhængig udvikler, databehandleraftale-skabelon, opdateret privatlivspolitik hos skolen (billeder og databehandlere nævnes ikke i dag), og en risikovurdering (DPIA-light), da det er børns data.
