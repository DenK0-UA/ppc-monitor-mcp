#!/bin/zsh

set -euo pipefail
source "${0:A:h}/common-google-env.sh"

if [[ "${GOOGLE_ADS_ACCESS_MODE:-mcc}" == "direct" ]]; then
  # Directly shared client accounts must be queried without an MCC login header.
  unset GOOGLE_ADS_LOGIN_CUSTOMER_ID
else
  if [[ -z "${GOOGLE_ADS_LOGIN_CUSTOMER_ID:-}" ]]; then
    print -u2 "Set GOOGLE_ADS_LOGIN_CUSTOMER_ID or use direct mode."
    exit 78
  fi
  export GOOGLE_ADS_LOGIN_CUSTOMER_ID
fi

if [[ -z "${GOOGLE_ADS_DEVELOPER_TOKEN:-}" ]]; then
  GOOGLE_ADS_DEVELOPER_TOKEN="$(security find-generic-password \
    -a "${USER}" \
    -s "codex.google-ads.developer-token" \
    -w 2>/dev/null || true)"
fi

if [[ ! "${GOOGLE_ADS_DEVELOPER_TOKEN:-}" =~ '^[A-Za-z0-9_-]{20,30}$' ]]; then
  print -u2 "Google Ads developer token is not configured for Codex."
  exit 78
fi
export GOOGLE_ADS_DEVELOPER_TOKEN

server="$(find_google_mcp_binary google-ads-mcp || true)"
if [[ -z "${server}" ]]; then
  print -u2 "google-ads-mcp is not installed."
  print -u2 "Run: uv tool install git+https://github.com/googleads/google-ads-mcp.git"
  exit 127
fi

exec node "${0:A:h:h}/server/gateway.js" ads "${server}"
