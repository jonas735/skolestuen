# MitID (næste trin)

Private tjenester får MitID gennem en certificeret broker (fx Idura/Criipto, Signicat eller Nets). Staten tager 0,08 kr. ekskl. moms pr. login fra 1. juli 2026, og brokeren har sit eget gebyr. Personale bruger MitID Erhverv.

**Kræver af Jonas (C H C ApS):** aftale med en broker, og en tjenesteudbyderaftale. Indtil da logges der ind med e-mail-link, og appen viser ikke MitID-knappen (`mitid: ""` i `app/config.js`).

**Plan for koden:**
1. Ny tabel `mitid_links(user_id, mitid_sub unique)`: MitID-identiteten kobles til en eksisterende konto, første gang forælderen er logget ind via invitationen ("Tilknyt MitID" under Privatliv). Vi gemmer ikke CPR.
2. Edge function `mitid`: OIDC-login hos brokeren (authorization code + PKCE), tjek af id_token mod brokerens JWKS, opslag i `mitid_links`, derefter en engangs-login-token via Supabase Admin API, som appen indløser.
3. Når alle forældre på en skole har koblet MitID på, kan skolen slå e-mail-login fra.
