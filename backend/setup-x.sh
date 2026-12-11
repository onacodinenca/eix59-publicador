#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "$0")"
if ! grep -Eq '^name[[:space:]]*=[[:space:]]*"eix59-publicador"[[:space:]]*$' wrangler.toml; then
  echo "Aturat: configuració local inesperada." >&2; exit 1
fi
echo "Eix59 — instal·lació de credencials OAuth 2.0 de X"
echo "Només s'enviaran a Cloudflare com a secrets del Worker."
echo "No es publicaran tuits, no es renovaran tokens i no es faran peticions a X."
echo "No tornis a executar aquest script després d'haver activat la renovació de tokens."
echo
trap 'unset client_id client_secret refresh_token' EXIT
read -r -s -p "OAuth 2.0 Client ID: " client_id; printf '\n'
read -r -s -p "OAuth 2.0 Client Secret: " client_secret; printf '\n'
read -r -s -p "OAuth 2.0 Refresh Token: " refresh_token; printf '\n'
if [[ -z "$client_id" || -z "$client_secret" || -z "$refresh_token" ]]; then
  echo "Aturat: falta una credencial." >&2; exit 1
fi
echo "Desant els secrets a Cloudflare..."
printf '%s\0%s\0%s' "$client_id" "$client_secret" "$refresh_token" |
  node -e 'const fs=require("node:fs");const v=fs.readFileSync(0,"utf8").split("\0");if(v.length!==3||v.some(x=>!x))process.exit(1);process.stdout.write(JSON.stringify({X_CLIENT_ID:v[0],X_CLIENT_SECRET:v[1],X_INITIAL_REFRESH_TOKEN:v[2]}))' |
  npx --no-install wrangler secret bulk --name eix59-publicador
unset client_id client_secret refresh_token
echo "Secrets presents al Worker (només noms):"
npx --no-install wrangler secret list --name eix59-publicador
echo "Fet. Encara no s'ha connectat el motor de publicació."
