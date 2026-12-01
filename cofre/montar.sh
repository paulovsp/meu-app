#!/usr/bin/env bash
# Monta as telas do Dr.Sig Cofre em cofre/dist (o que vai dentro do programa).
#
#   bash cofre/montar.sh
#
# Usa o mesmo código do app, com DRSIG_COFRE=1 (ver metro.config.js): os
# arquivos *.cofre.js tomam o lugar das peças que falam com a nuvem.
# EXPO_PUBLIC_SUPABASE_URL/ANON_KEY só servem para "Trazer do Dr.Sig".
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf cofre/dist
DRSIG_WEB=1 DRSIG_COFRE=1 npx expo export --platform web --output-dir cofre/dist --clear

# Motor do banco (PGlite), servido ao lado das telas.
PG=node_modules/@electric-sql/pglite/dist
mkdir -p cofre/dist/pglite/contrib
cp "$PG"/*.js "$PG"/pglite.wasm "$PG"/pglite.data "$PG"/initdb.wasm "$PG"/unaccent.tar.gz "$PG"/pgcrypto.tar.gz cofre/dist/pglite/
cp "$PG"/contrib/unaccent.js "$PG"/contrib/pgcrypto.js cofre/dist/pglite/contrib/
cp cofre/web/carregar-banco.js cofre/dist/

# Página: título do Cofre, sem "instalar pelo navegador", e o motor do
# banco carregado antes do app.
node - <<'JS'
const fs = require('fs');
const p = 'cofre/dist/index.html';
let h = fs.readFileSync(p, 'utf8');
h = h.replace(/<title>[^<]*<\/title>/, '<title>Dr.Sig Cofre</title>');
h = h.replace(/\s*<!--[^>]*instalável[^>]*-->/, '');
h = h.replace(/\s*<link rel="manifest"[^>]*>/, '');
h = h.replace('<noscript>Para usar o Dr.Sig, ative o JavaScript do navegador.</noscript>', '');
h = h.replace('</head>', '  <script type="module" src="/carregar-banco.js"></script>\n  </head>');
fs.writeFileSync(p, h);
JS
rm -f cofre/dist/manifest.webmanifest
echo "Pronto: cofre/dist"
