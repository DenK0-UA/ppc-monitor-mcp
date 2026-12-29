"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");

function parseNativeResponse(stdout, hash) {
  if (stdout.trim() === `APPROVE ${hash}`) return { action: "accept", source: "macos_dialog", reason: "user_response" };
  if (stdout.trim() === "DECLINE") return { action: "decline", source: "macos_dialog", reason: "user_response" };
  if (stdout.trim() === "CANCEL") return { action: "cancel", source: "macos_dialog", reason: "dialog_closed" };
  return { action: "error", source: "macos_dialog", reason: "invalid_dialog_response" };
}

async function desktopConfirm(plan, { signal } = {}) {
  if (signal?.aborted) return { action: "cancel", source: "macos_dialog", reason: "request_cancelled" };
  if (process.platform !== "darwin") return { action: "error", source: "macos_dialog", reason: "unsupported_host" };
  let directory;
  try {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "google-change-review-"));
    fs.chmodSync(directory, 0o700);
    const file = path.join(directory, "review.json");
    fs.writeFileSync(file, JSON.stringify(plan, null, 2), { mode: 0o600 });
    return await new Promise(resolve => {
      execFile("/usr/bin/osascript", ["-l", "JavaScript", path.join(__dirname, "approval-macos.js"), file],
        { encoding: "utf8", timeout: 240000, maxBuffer: 4096, ...(signal ? { signal } : {}) }, (error, output, stderr) => {
          if (!error) return resolve(parseNativeResponse(output, plan.sha256));
          const reason = signal?.aborted ? "request_cancelled" : error.killed ? "response_timeout" : /\(-128\)/.test(stderr || "") ? "dialog_closed" : "dialog_execution_error";
          resolve({ action: reason === "response_timeout" ? "timeout" : ["request_cancelled", "dialog_closed"].includes(reason) ? "cancel" : "error",
            source: "macos_dialog", reason });
        });
    });
  } catch {
    return { action: "error", source: "macos_dialog", reason: "dialog_setup_error" };
  } finally { if (directory) fs.rmSync(directory, { recursive: true, force: true }); }
}
module.exports = { desktopConfirm, parseNativeResponse };
