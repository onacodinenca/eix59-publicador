#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "$0")"
trap 'unset bot_token' EXIT
read -r -s -p "Token de BotFather: " bot_token; printf '\n'
printf '%s' "$bot_token" | node setup-telegram.mjs
unset bot_token
