"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { parseFormResponse } = require("../plugin/server/confirmation-result");
const { parseNativeResponse } = require("../plugin/server/confirm");

test("client decisions stay distinct; malformed/RPC failures cannot become a decline or accept", () => {
  for (const action of ["accept", "decline", "cancel"]) assert.equal(parseFormResponse({ result: { action } }).action, action);
  for (const response of [{}, { result: {} }, { result: { action: "approved" } }, { error: { code: -32602 }, result: { action: "accept" } }]) {
    assert.equal(parseFormResponse(response).action, "error");
  }
  assert.equal(parseFormResponse({ error: { code: -32602 } }).code, -32602);
});

test("native results require the exact plan hash and keep cancel distinct", () => {
  assert.equal(parseNativeResponse("APPROVE hash\n", "hash").action, "accept");
  assert.equal(parseNativeResponse("APPROVE another", "hash").action, "error");
  assert.equal(parseNativeResponse("DECLINE", "hash").action, "decline");
  assert.equal(parseNativeResponse("CANCEL", "hash").action, "cancel");
  assert.equal(parseNativeResponse("", "hash").action, "error");
});

test("JXA modal response handles macOS string codes and rejects unknown results", () => {
  const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "../plugin/server/approval-macos.js"), "utf8");
  for (const [code, expected] of [["1001", "APPROVE hash"], [1001, "APPROVE hash"], ["1000", "DECLINE"], ["1002", "CANCEL"], ["unknown", "ERROR unexpected-modal-response NaN"]]) {
    const alert = { addButtonWithTitle() {}, runModal: code };
    const context = { ObjC: { import() {}, unwrap: x => x }, $: {
      NSString: { stringWithContentsOfFileEncodingError: () => JSON.stringify({ summary: "Test", sha256: "hash" }) },
      NSApplication: { sharedApplication: { setActivationPolicy() {}, activateIgnoringOtherApps() {} } },
      NSAlert: { alloc: { init: alert } },
    } };
    vm.createContext(context); vm.runInContext(source, context);
    assert.equal(context.run(["fixture"]), expected);
  }
});
