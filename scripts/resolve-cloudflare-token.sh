#!/usr/bin/env bash
# Resolves the Cloudflare API token for a deploy from the CLOUDFLARE_API_TOKEN secret (passed in as
# RAW_TOKEN). It tolerates common paste mistakes: spaces or line breaks around the token, quotes or
# backticks, a "Bearer " prefix, or other words copied along with it. The token is never printed.
#
# Usage:
#   resolve-cloudflare-token.sh                 Check the token with Cloudflare and report the result.
#   resolve-cloudflare-token.sh <command...>    Run <command> with CLOUDFLARE_API_TOKEN set for that
#                                               command only (for example: pnpm exec wrangler deploy).
#
# Security: the token is deliberately NOT exported through $GITHUB_ENV. Anything written there is
# visible to every later step of the job, including dependency install scripts, tests and build
# plugins. Each wrangler step passes the secret in its own step-level env and runs through this
# script instead, so the token only ever exists in that step's process tree.
set -euo pipefail

raw="${RAW_TOKEN:-}"
if [ -z "$raw" ]; then
  echo "::error::The CLOUDFLARE_API_TOKEN secret is missing. Add it: Settings > Secrets and variables > Actions (preferably as a secret of the deployment environment)."
  exit 1
fi

# Cloudflare user API tokens look like cfut_ followed by letters and digits: pick that out if present.
token=$(printf '%s' "$raw" | grep -oE 'cfut_[A-Za-z0-9_-]{20,}' | head -n 1 || true)
if [ -z "$token" ]; then
  # Other token formats: drop a "Bearer " prefix, whitespace, quotes and backticks.
  token=$(printf '%s' "$raw" | sed -E 's/^[[:space:]]*[Bb]earer[[:space:]]+//' | tr -d " \t\r\n\"'\`")
fi
if [ -n "$token" ] && [ -n "${GITHUB_ACTIONS:-}" ]; then
  echo "::add-mask::$token"
fi

if [ "$#" -gt 0 ]; then
  if [ -z "$token" ]; then
    echo "::error::The CLOUDFLARE_API_TOKEN secret does not contain a usable token."
    exit 1
  fi
  # The command gets the cleaned token; the raw secret is removed from its environment.
  exec env -u RAW_TOKEN CLOUDFLARE_API_TOKEN="$token" "$@"
fi

verify=$(curl -sS --max-time 30 -H "Authorization: Bearer ${token}" https://api.cloudflare.com/client/v4/user/tokens/verify || true)
if printf '%s' "$verify" | grep -q '"status":"active"'; then
  if [ "$token" != "$raw" ]; then
    echo "::warning::The CLOUDFLARE_API_TOKEN secret has extra characters around the token (spaces, quotes or other text); only the token part was used. Re-save the secret with just the token to remove this warning."
  fi
  echo "Cloudflare API token is valid."
  exit 0
fi

reason=$(printf '%s' "$verify" | grep -oE '"message":"[^"]*"' | head -n 1 | sed -E 's/^"message":"(.*)"$/\1/' || true)
hint="A Cloudflare API token starts with cfut_ followed by 48 letters and digits (53 characters in total)."
case "$token" in
  AIza*) hint="The saved value looks like the Firebase key (it starts with AIza), not the Cloudflare token." ;;
  ghp_* | gho_* | github_pat_*) hint="The saved value looks like a GitHub token, not the Cloudflare token." ;;
  cfut_*)
    if [ "${#token}" -ne 53 ]; then
      hint="The token in the secret is ${#token} characters long instead of 53, so it was probably copied incompletely."
    fi
    ;;
esac
echo "::error::Cloudflare rejected the CLOUDFLARE_API_TOKEN secret (${reason:-no answer from Cloudflare}; saved value is ${#raw} characters). ${hint} Fix it: Settings > Secrets and variables > Actions > CLOUDFLARE_API_TOKEN > pencil icon > paste only the token > Update secret."
exit 1
