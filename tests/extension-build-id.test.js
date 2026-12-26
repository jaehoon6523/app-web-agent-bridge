import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import { buildId as registeredBuildId } from "../extension/build-id.js";

test("manifest build id fingerprints attachment capture and all execution sources", () => {
  const root = new URL("../extension/", import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL("manifest.json", root), "utf8"));
  const files = ["manifest.json", "background.js", "runtime/session-preparation.js", "runtime/promotion-recheck.js", "bound-session.js", "controller-connection.js", "runtime/assistant-response.js", "runtime/delivery-review.js", "runtime/delivery-page.js", "runtime/storage.js", "runtime/bootstrap-recovery.js",
    "runtime/decision-evidence.js", "runtime/conversation-bootstrap.js", "runtime/agent-diagnostic-schema.js", "runtime/diagnostic-projection.js", "content.js",
    "runtime/response-text.js", "runtime/message-dom-inspection.js", "runtime/page-sdk.js", "runtime/provider-definitions.js", "runtime/providers/chatgpt-page.js", "runtime/providers/claude-page.js", "runtime/learned-composer.js",
    "runtime/tab-diagnostics.js", "runtime/browser-runtime.js", "runtime/reload-preservation.js", "runtime/preparation-tab-ownership.js", "runtime/delivery-discard.js",
    "runtime/current-target.js", "runtime/provider-target.js", "runtime/provider-catalog.js", "runtime/binding-recovery.js", "runtime/popup-state.js", "runtime/parked-delivery-selection.js"];
  for (const name of manifest.content_scripts.flatMap(group => group.js)) {
    if (!files.includes(name)) files.push(name);
  }
  const buildId = overrides => {
    const hash = createHash("sha256");
    for (const file of files) {
      hash.update(file + "\0");
      const bytes = overrides?.[file] ?? fs.readFileSync(new URL(file, root));
      // Normalize only CRLF pairs. Keep every other byte intact.
      hash.update(bytes.toString("latin1").replace(/\r\n/gu, "\n"), "latin1");
      hash.update("\0");
    }
    return `build-${hash.digest("hex")}`;
  };
  assert.equal(manifest.version_name ?? manifest.version, manifest.version);
  assert.match(registeredBuildId, /^build-[a-f0-9]{64}$/u);
  assert.equal(registeredBuildId, buildId());
  const source = fs.readFileSync(new URL("background.js", root), "utf8").replace(/\r\n/gu, "\n");
  for (const eol of ["\n", "\r\n"]) {
    assert.equal(buildId({ "background.js":Buffer.from(source.replaceAll("\n", eol)) }), registeredBuildId);
  }
  for (const file of ["background.js", "runtime/promotion-recheck.js", "runtime/delivery-page.js", "runtime/bootstrap-recovery.js", "runtime/decision-evidence.js", "runtime/conversation-bootstrap.js", "runtime/diagnostic-projection.js", "content.js", "runtime/response-text.js", "runtime/message-dom-inspection.js", "runtime/page-sdk.js", "runtime/provider-definitions.js", "runtime/providers/chatgpt-page.js", "runtime/tab-diagnostics.js", "runtime/reload-preservation.js", "runtime/preparation-tab-ownership.js", "runtime/delivery-discard.js", "runtime/provider-target.js","runtime/provider-catalog.js"]) {
    const changed = Buffer.from(fs.readFileSync(new URL(file, root)));
    changed[0] ^= 1;
    assert.notEqual(buildId({ [file]:changed }), registeredBuildId, `${file} must affect the build id`);
  }
});
