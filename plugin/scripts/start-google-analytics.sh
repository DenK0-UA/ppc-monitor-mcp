#!/bin/zsh

set -euo pipefail
source "${0:A:h}/common-google-env.sh"

server="$(find_google_mcp_binary analytics-mcp || true)"
if [[ -z "${server}" ]]; then
  print -u2 "analytics-mcp is not installed."
  print -u2 "Run: uv tool install analytics-mcp"
  exit 127
fi

exec node "${0:A:h:h}/server/gateway.js" analytics "${server}"
