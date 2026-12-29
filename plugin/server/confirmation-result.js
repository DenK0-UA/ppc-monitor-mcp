"use strict";

// Values here come only from the trusted client/native dialog, never tool arguments.
function normalizeConfirmation(value) {
  if (value === true) return { action: "accept", source: "internal" };
  if (value === false) return { action: "decline", source: "internal" };
  if (value && typeof value === "object" && ["accept", "decline", "cancel", "error", "timeout"].includes(value.action)) return value;
  return { action: "error", source: "internal", reason: "invalid_confirmation_result" };
}

function parseFormResponse(response) {
  const source = "mcp_form";
  if (response.error) return { action: "error", source, reason: "client_rpc_error", code: response.error.code ?? null };
  if (!response.result || !["accept", "decline", "cancel"].includes(response.result.action)) {
    return { action: "error", source, reason: "invalid_client_response" };
  }
  return { action: response.result.action, source, reason: "client_response" };
}

function confirmationState(value) {
  return { accept: "confirmation_accepted", decline: "declined", cancel: "cancelled", error: "confirmation_error", timeout: "confirmation_timed_out" }[value.action];
}

module.exports = { normalizeConfirmation, parseFormResponse, confirmationState };
