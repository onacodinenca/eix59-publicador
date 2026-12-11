#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! grep -Eq '^name[[:space:]]*=[[:space:]]*"eix59-publicador"[[:space:]]*$' wrangler.toml ||
   ! grep -Fq '6041cdd3-6151-46ec-ab11-0ae82698d775' wrangler.toml ||
   ! grep -Eq '^compatibility_date[[:space:]]*=[[:space:]]*"2026-01-01"[[:space:]]*$' wrangler.toml ||
   grep -q 'fetch_redirect_error' wrangler.toml; then
 echo "Configuració inesperada. Aturat sense desbloquejar res." >&2; exit 1
fi
echo "1/3 · Proves amb credencials fictícies"
node --test x-oauth.test.js
echo "2/3 · Desplegament de la correcció"
npx --no-install wrangler deploy
echo "3/3 · Recuperació exclusiva del primer intent fallit de l'11 de desembre"
# The previous Workers compatibility date rejected redirect:error before sending.
# Only recover the initial empty state from that incident, never a later lock.
npx --no-install wrangler d1 execute eix59 --remote --command="UPDATE x_oauth_state SET refresh_lock=NULL, locked_at=NULL WHERE id=1 AND encrypted_tokens IS NULL AND updated_at IS NULL AND refresh_lock IS NOT NULL AND locked_at < '2026-12-11T19:28:00.000Z'; SELECT CASE WHEN refresh_lock IS NOT NULL THEN 'locked_review_required' WHEN encrypted_tokens IS NULL THEN 'ready_for_first_check' ELSE 'tokens_already_saved' END AS state FROM x_oauth_state WHERE id=1;"
echo "Si l'estat és ready_for_first_check, obre https://eix59-publicador.radio-e42.workers.dev/x-connect i comprova la connexió una sola vegada."
echo "Si hi ha un altre error, no repeteixis aquest script ni regeneris res sense revisar-lo."
