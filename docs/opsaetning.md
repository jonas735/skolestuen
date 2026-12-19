# Opsætning (C H C ApS)

## 1. Supabase
1. Nyt projekt **skolestuen-test**, region **EU Central (Frankfurt)**. Totrinslogin på kontoen. Accepter Supabases databehandleraftale i C H C ApS' navn.
2. SQL Editor → kør migrationerne i rækkefølge: `0001_init.sql`, `0002_skema_tilmelding.sql`, `0003_tur_links_grupper.sql`, `0004_hverdag.sql`.
3. SQL Editor → kør `supabase/tests/rls_skolestuen.sql`. Skal slutte med "ALLE SKOLESTUEN-TEST BESTÅET". Testen ruller sine data tilbage.
4. Database → Extensions: slå `pg_cron` til, og kør: `select cron.schedule('skolestuen-purge', '23 3 * * *', 'select public.purge_old()');`
5. Authentication → Sign In / Providers: e-mail til, og lad "Allow new users to sign up" være slået til (e-mail-linket opretter kontoen). En bruger uden invitation får ingen adgang (RLS) og ser kun "Din konto er ikke koblet til en skole endnu".
6. Authentication → URL Configuration: Site URL `https://app.skolestuen.dk` (eller jeres domæne), og tilføj preview-domænet til Redirect URLs.
7. Edge functions: `supabase functions deploy ical --no-verify-jwt` og `supabase functions deploy hverdag --no-verify-jwt`, og `supabase secrets set APP_URL=https://app.skolestuen.dk`.
8. Kopiér Project URL og publishable/anon-nøglen til `TEST` i `app/config.js`.
9. Gør dig selv til platform-admin (én gang): `insert into platform_admins values ('<dit user id>');`

## 2. Cloudflare Pages
Workers & Pages → Create → Import repository → `skolestuen`. Build command: tom. Output: `app`. Custom domain fx `app.skolestuen.dk`.

## 3. Første skole
Som platform-admin i SQL Editor (indtil der er en platform-side):
```
select public.create_school('Klitmøller Friskole og Børnehus', 'Klitmøller', 'klitmoller', '<lederens mail>', '<lederens navn>');
```
Svaret indeholder `admin_token`. Send lederen linket `https://app.skolestuen.dk/#invite=<admin_token>`. Lederen logger ind med den mail og er admin. Derefter klarer skolen resten under Mere → Administration: farver, klasser og stuer, import af børn, invitationer til forældre og personale.

## 4. Produktion
Samme trin i et projekt **skolestuen** på Supabase **Pro** (gratisprojekter sættes på pause efter 7 dage og har ingen daglig backup). Udfyld `PROD` i `app/config.js`.
