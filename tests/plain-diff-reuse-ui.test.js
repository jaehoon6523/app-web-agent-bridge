import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { loadConfig } from "../src/config.js";
import { createBridgeServer } from "../src/server.js";

const source = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const begin = source.indexOf('$("plainWorkerInputFile")?.addEventListener("change"');
const start = source.indexOf('$("startPlainWorker").addEventListener("click"', begin);
const end = source.indexOf("\n});", start);
assert.ok(begin >= 0 && start > begin && end > start);

const savedInput = {
  objective:"Review only the saved subset.", targetRoot:"C:/review",
  coverageContract:"Inspect the listed functions and shared call paths. ".repeat(3),
  expectedDiffBytes:10, expectedDiffSha256:"a".repeat(64),
};
const sourceRunId = "plain_058ef453-9949-4900-8e20-537ec764e251";
const sourceFiles = ["review-input/batch-07/public/example.js"];

function setup() {
  const nodes = new Map();
  const calls = [];
  const $ = id => {
    if (!nodes.has(id)) {
      nodes.set(id, { value:"", addEventListener(event, callback) { this[event] = callback; } });
    }
    return nodes.get(id);
  };
  $("plainWorkerReviewerOrder").value = "CRITIC_INDEPENDENT_FIRST";
  $("plainWorkerIndependentOnly").checked = true;
  vm.runInNewContext(source.slice(begin, end + 4), {
    $, plainWorkerSubmitting:false, plainWorkerRead:0,
    plainWorkerReviewSource:undefined,
    plainReviewTabCheck:{ role:"CRITIC", tabId:2, documentId:"test-doc" },
    firstPlainReviewerRole:() => "CRITIC",
    text:(id, value) => { $(id).value = value; },
    async request(path, options) {
      calls.push({ path, body:JSON.parse(options.body) });
      return { run:{ runId:"test-run" } };
    },
    async refreshPlainWorker() {},
  });
  return {
    calls,
    async load(input) {
      const picker = $("plainWorkerInputFile");
      picker.files = [{ size:200, text:async () => JSON.stringify(input) }];
      await picker.change({ currentTarget:picker });
    },
    start:() => $("startPlainWorker").click(),
  };
}

test("imported subset reaches the real start handler as an explicit reuse request", async () => {
  const ui = setup();
  await ui.load({ ...savedInput, diffMode:"reuse", sourceRunId, sourceFiles });
  await ui.start();
  assert.equal(ui.calls.length, 1);
  assert.equal(ui.calls[0].path, "/api/plain-worker-loop");
  assert.equal(ui.calls[0].body.diffMode, "reuse");
  assert.equal(ui.calls[0].body.sourceRunId, sourceRunId);
  assert.deepEqual(ui.calls[0].body.sourceFiles, sourceFiles);
  assert.equal(ui.calls[0].body.expectedDiffSha256, savedInput.expectedDiffSha256);
});

test("a broken reuse import cannot start a Worker or use stale source metadata", async () => {
  const ui = setup();
  await ui.load({ ...savedInput, diffMode:"reuse", sourceRunId, sourceFiles });
  await ui.load({ ...savedInput, diffMode:"reuse", sourceFiles });
  await ui.start();
  assert.deepEqual(ui.calls, []);
  await ui.load(savedInput);
  await ui.start();
  assert.equal(ui.calls.length, 1);
  assert.equal(ui.calls[0].body.sourceRunId, undefined);
});

test("the HTTP start route rejects explicit reuse with missing source metadata", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "plain-diff-reuse-"));
  const origin = "http://127.0.0.1:0";
  const token = "plain-diff-reuse-fixture-0123456789";
  const config = loadConfig({ env:{
    CONTROLLER_DATA_DIR:directory, DASHBOARD_TOKEN:token,
    WEB_EXTENSION_SHARED_SECRET:"fixture-extension-secret-0123456789",
    WEB_EXTENSION_EXPECTED_IDENTITY:"fixture-extension",
  } });
  const bridge = createBridgeServer({ runtimeConfig:{
    ...config, host:"127.0.0.1", port:0, baseUrl:origin, workspace:directory,
  } });
  try {
    const { port } = await bridge.listen();
    const response = await fetch(`http://127.0.0.1:${port}/api/plain-worker-loop`, {
      method:"POST", headers:{ Origin:origin, Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
      body:JSON.stringify({ ...savedInput, targetRoot:directory, reviewerOrder:"CRITIC_INDEPENDENT_FIRST",
        independentOnly:true, diffMode:"reuse",
        startTabs:{ CRITIC:{ tabId:2, documentId:"a3e2f422-a3cb-4c89-9043-057baba0e6e6" } } }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_PLAIN_DIFF_SOURCE");
  } finally {
    await bridge.close();
    await rm(directory, { recursive:true, force:true });
  }
});
