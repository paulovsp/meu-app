#!/usr/bin/env bash
# Gera src/cofre/esquema.js a partir de supabase/migrations.
#
# Precisa de um Postgres 16 local (psql e pg_dump). Cria um banco
# temporário com o "mundo Supabase" mínimo (stubs-supabase.sql), roda todas
# as migrations em ordem, faz o pg_dump do esquema public e limpa o que não
# serve ao Cofre (limpar.py).
#
#   PGHOST=/var/run/postgresql PGPORT=5432 PGUSER=postgres bash cofre/esquema/gerar.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
BANCO=drsig_cofre_esquema
P="psql -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists $BANCO" -c "create database $BANCO"
for r in anon authenticated service_role; do
  $P -d postgres -c "do \$\$ begin create role $r nologin; exception when duplicate_object then null; end \$\$;"
done
$P -d $BANCO -f cofre/esquema/stubs-supabase.sql
for f in supabase/migrations/*.sql; do
  nome=$(basename "$f")
  # A 0076 cria uma isenção para a conta de desenvolvimento e exige que ela
  # exista; a 0078 só confere a 0076. O Cofre não precisa de nenhuma das duas
  # coisas, mas o resto dessas migrations sim.
  if [[ "$nome" == 0076_* ]]; then
    $P -d $BANCO -c "alter table profiles add column if not exists cep text, add column if not exists logradouro text, add column if not exists numero text, add column if not exists complemento text, add column if not exists bairro text"
    $P -d $BANCO -c "insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000de','paulovsp@gmail.com') on conflict do nothing"
  fi
  if [[ "$nome" == 0078_* ]]; then continue; fi
  sed -E '/create extension if not exists (pg_cron|pg_net)/d' "$f" | $P -d $BANCO
done
ultima=$(ls supabase/migrations/*.sql | tail -1 | xargs basename | sed 's/\.sql$//')
pg_dump -d $BANCO --schema=public --schema-only --no-owner --no-privileges --no-comments > /tmp/esquema_cofre.sql
python3 cofre/esquema/limpar.py /tmp/esquema_cofre.sql src/cofre/esquema.js "$ultima"
$P -d postgres -c "drop database $BANCO"
echo "Pronto: src/cofre/esquema.js ($ultima)"
