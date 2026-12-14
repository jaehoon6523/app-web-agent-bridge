import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";

test("manifest build id fingerprints attachment capture and all execution sources", () => {
  const root = new URL("../extension/", import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL("manifest.json", root), "utf8"));
  const files = ["background.js", "runtime/session-preparation.js", "bound-session.js", "controller-connection.js", "runtime/assistant-response.js", "runtime/delivery-review.js", "runtime/delivery-page.js", "runtime/storage.js", "runtime/bootstrap-recovery.js",
    "runtime/decision-evidence.js", "runtime/conversation-bootstrap.js", "runtime/agent-diagnostic-schema.js", "runtime/diagnostic-projection.js", "content.js",
    "runtime/response-text.js", "runtime/message-dom-inspection.js", "runtime/providers/chatgpt-page.js",
    "runtime/tab-diagnostics.js", "runtime/browser-runtime.js", "runtime/reload-preservation.js", "runtime/preparation-tab-ownership.js", "runtime/delivery-discard.js",
    "runtime/current-target.js"];
  const buildId = overrides => {
    const hash = createHash("sha256");
    for (const file of files) {
      hash.update(file + "\0");
      hash.update(overrides?.[file] ?? fs.readFileSync(new URL(file, root)));
      hash.update("\0");
    }
    return `build-${hash.digest("hex")}`;
  };
  assert.match(manifest.version_name, /^build-[a-f0-9]{64}$/u);
  assert.equal(manifest.version_name, buildId());
  for (const file of ["background.js", "runtime/delivery-page.js", "runtime/bootstrap-recovery.js", "runtime/decision-evidence.js", "runtime/conversation-bootstrap.js", "runtime/diagnostic-projection.js", "content.js", "runtime/response-text.js", "runtime/message-dom-inspection.js", "runtime/providers/chatgpt-page.js", "runtime/tab-diagnostics.js", "runtime/reload-preservation.js", "runtime/preparation-tab-ownership.js", "runtime/delivery-discard.js"]) {
    const changed = Buffer.from(fs.readFileSync(new URL(file, root)));
    changed[0] ^= 1;
    assert.notEqual(buildId({ [file]:changed }), manifest.version_name, `${file} must affect the build id`);
  }
});
