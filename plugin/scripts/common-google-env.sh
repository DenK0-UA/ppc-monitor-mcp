#!/bin/zsh

set -euo pipefail

local_env="${HOME}/.config/ppc-monitor-mcp/env.zsh"
if [[ -f "$local_env" ]]; then
  source "$local_env"
fi

typeset -g GOOGLE_PLUGIN_HOME="${HOME}"
typeset -g GOOGLE_PLUGIN_ADC="${GOOGLE_APPLICATION_CREDENTIALS:-${GOOGLE_PLUGIN_HOME}/.config/gcloud/application_default_credentials.json}"

if [[ ! -f "${GOOGLE_PLUGIN_ADC}" ]]; then
  print -u2 "Google ADC credentials not found: ${GOOGLE_PLUGIN_ADC}"
  print -u2 "Run: gcloud auth application-default login"
  exit 78
fi

export GOOGLE_APPLICATION_CREDENTIALS="${GOOGLE_PLUGIN_ADC}"

if [[ -z "${GOOGLE_PROJECT_ID:-}" ]]; then
  typeset project_file="${GOOGLE_PLUGIN_HOME}/.google-ads-mcp-project"
  if [[ -s "${project_file}" ]]; then
    GOOGLE_PROJECT_ID="$(<"${project_file}")"
  elif command -v gcloud >/dev/null 2>&1; then
    GOOGLE_PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
  fi
fi

if [[ -z "${GOOGLE_PROJECT_ID:-}" || "${GOOGLE_PROJECT_ID}" == "(unset)" ]]; then
  print -u2 "Google Cloud project ID is not configured."
  print -u2 "Create ~/.google-ads-mcp-project or export GOOGLE_PROJECT_ID."
  exit 78
fi

export GOOGLE_PROJECT_ID
export GOOGLE_CLOUD_PROJECT="${GOOGLE_CLOUD_PROJECT:-${GOOGLE_PROJECT_ID}}"

find_google_mcp_binary() {
  local name="$1"
  local candidate
  for candidate in \
    "${GOOGLE_PLUGIN_HOME}/.local/bin/${name}" \
    "/opt/homebrew/bin/${name}" \
    "/usr/local/bin/${name}"; do
    if [[ -x "${candidate}" ]]; then
      print -r -- "${candidate}"
      return 0
    fi
  done
  if command -v "${name}" >/dev/null 2>&1; then
    command -v "${name}"
    return 0
  fi
  return 1
}
