#!/bin/sh
# Lokal test af database og adgangsregler i en almindelig Postgres (se docs/udvikling.md).
set -e
P="psql -h ${PGHOST:-/tmp/pg} -p ${PGPORT:-5544} -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists skolestuen_test" -c "create database skolestuen_test"
P="$P -d skolestuen_test"
$P -f supabase/tests/_shim_supabase.sql
for f in supabase/migrations/*.sql; do $P -f "$f"; done
$P -f supabase/tests/rls_skolestuen.sql
