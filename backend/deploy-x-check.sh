#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! grep -Eq '^name[[:space:]]*=[[:space:]]*"eix59-publicador"[[:space:]]*$' wrangler.toml ||
   ! grep -Fq '6041cdd3-6151-46ec-ab11-0ae82698d775' wrangler.toml ||
   ! grep -Eq '^workers_dev[[:space:]]*=[[:space:]]*true[[:space:]]*$' wrangler.toml ||
   ! grep -Eq '^preview_urls[[:space:]]*=[[:space:]]*false[[:space:]]*$' wrangler.toml; then
 echo "Configuració inesperada. Aturat abans de modificar Cloudflare." >&2; exit 1
fi
echo "1/3 · Proves locals amb credencials fictícies"
node --test x-oauth.test.js
echo "2/3 · Migració D1: taula aïllada per als tokens xifrats"
npx --no-install wrangler d1 migrations apply eix59 --remote
echo "3/3 · Desplegament; no es publica res"
npx --no-install wrangler deploy
echo "Obre https://eix59-publicador.radio-e42.workers.dev/x-check"
echo "Prem Comprovar connexió. És una consulta a X, no una publicació."
echo "Si eduroam no resol l'adreça, usa la connexió alternativa que hem provat."
