# Udvikling

## Lokal database-test
`scripts/test-db.sh` kører alle migrationer og `supabase/tests/rls_skolestuen.sql` i en almindelig Postgres 16.
`supabase/tests/_shim_supabase.sql` efterligner det, Supabase har i forvejen (roller, `auth.uid()`, `auth.email()`, storage). Shim'en køres aldrig i Supabase.

Start en lokal Postgres (eksempel):
```
initdb -D /tmp/pg/data -A trust && pg_ctl -D /tmp/pg/data -o "-k /tmp/pg -p 5544" start
PGHOST=/tmp/pg PGPORT=5544 npm run test:db
```

## Demo
Uden `supabaseUrl` i `app/config.js`, eller med `?demo` i adressen, kører appen med eksempeldata i hukommelsen. Rollen skiftes i den orange bjælke (forælder, pædagog, skoleleder).
