import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { chromium } from "playwright-core";
import { extensionBrowser } from "./helpers/extension-browser.mjs";
import { installDecisionEvidenceStorage } from "../src/evidence/decision-evidence-store.js";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";

function reviewDiff() {
  const prefix = "diff --git a/status.txt b/status.txt\n-PENDING\n+READY\n"
    + "+--- Git Diff 시작 ---\n+--- Git Diff 끝 ---\n";
  const row = "+" + "x".repeat(98) + "\n";
  const rows = Math.floor((220_318 - Buffer.byteLength(prefix)) / row.length);
  const body = prefix + row.repeat(rows);
  return body + "+" + "x".repeat(220_318 - Buffer.byteLength(body)) + "\n";
}

test("file-backed review proves receiver bytes for each role and rejects identical metadata with changed bytes", { timeout:30_000 }, async t => {
  const expected = Buffer.from(reviewDiff());
  const sha256 = createHash("sha256").update(expected).digest("hex");
  const runId = randomUUID();
  const received = new Map();
  const pageHtml = `<!doctype html><form><input name="diff" type="file"><button>Attach</button></form>
    <output></output><script>
    document.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const reply = await fetch(location.pathname, { method:'POST', body:new FormData(event.currentTarget) });
      document.querySelector('output').textContent = JSON.stringify(await reply.json());
    });
    </script>`;
  const receiver = createServer(async (req, res) => {
    const [, requestRunId, role] = req.url.split("/");
    if (requestRunId !== runId || !["JUDGE", "CRITIC"].includes(role)) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type":"text/html; charset=utf-8" }).end(pageHtml);
      return;
    }
    const fields = await new Response(Readable.toWeb(req), {
      headers:{ "Content-Type":req.headers["content-type"] },
    }).formData();
    const file = fields.get("diff");
    const bytes = Buffer.from(await file.arrayBuffer());
    const fingerprint = createHash("sha256").update(bytes).digest("hex");
    const matches = file.name === "review.diff" && bytes.length === expected.length && fingerprint === sha256;
    if (matches) received.set(role, bytes);
    res.writeHead(matches ? 200 : 422, { "Content-Type":"application/json" }).end(JSON.stringify({
      runId, role, sha256:fingerprint, utf8Bytes:bytes.length, matches,
    }));
  });
  receiver.listen(0, "127.0.0.1");
  await once(receiver, "listening");
  t.after(() => { receiver.closeAllConnections(); return new Promise(resolve => receiver.close(resolve)); });
  const browser = await chromium.launch({
    ...(process.env.UI_BROWSER_EXECUTABLE ? { executablePath:process.env.UI_BROWSER_EXECUTABLE }
      : { channel:process.env.UI_BROWSER_CHANNEL || "chrome" }), headless:true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const base = `http://127.0.0.1:${receiver.address().port}/${runId}`;
  async function attach(role, buffer) {
    await page.goto(`${base}/${role}`);
    await page.locator("input").setInputFiles({ name:"review.diff", mimeType:"text/plain", buffer });
    await page.getByRole("button", { name:"Attach" }).click();
    await page.waitForFunction(() => document.querySelector("output").textContent.length > 0);
    return JSON.parse(await page.locator("output").textContent());
  }
  assert.equal(expected.length, 220_320);
  const altered = Buffer.from(expected);
  altered[100] ^= 1;
  const rejected = await attach("JUDGE", altered);
  assert.equal(rejected.utf8Bytes, expected.length);
  assert.equal(rejected.matches, false);
  assert.equal(received.has("JUDGE"), false);
  for (const role of ["JUDGE", "CRITIC"]) {
    assert.deepEqual(await attach(role, expected), { runId, role, sha256, utf8Bytes:220_320, matches:true });
    assert.deepEqual(received.get(role), expected);
  }
});

test("browser PERSISTED receipt carries a hash of the rendered Judge/Critic Diff text", { timeout:30_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-diff-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const fixture = await extensionBrowser(t, { reply:() => "Observed fixture reply", decisionEvidence:true });
  const storage = path.join(temp, "nested-workspace-".repeat(8), "candidate-".repeat(10), "evidence");
  await mkdir(path.dirname(storage), { recursive:true });
  const storageReceipts=[];
  installDecisionEvidenceStorage(fixture.transport, storage, receipt=>storageReceipts.push(receipt));
  const runId = `plain_${randomUUID()}`;
  const bound = await fixture.adapter.resume({createNewConversation:true, binding:{
    sessionId:`web_${runId}_JUDGE`, runId, tabId:null, windowId:null, documentId:null, frameId:null,
    conversationUrl:null, conversationId:null, title:null, lastObservedUserMessageId:null,
    lastObservedAssistantMessageId:null, bindingStatus:"NEEDS_REBIND" }});
  const target = fixture.providerPages().find(([id]) => id === bound.tabId)?.[1];
  assert.ok(target, "Owned Judge tab must exist");
  const diff = reviewDiff();
  const turnId = `plain_turn_${randomUUID()}`;
  const handle = await fixture.adapter.submitTurn({ turnId, controllerMessageId:turnId, runId,
    plainText:true, text:`Review this change\n--- Git Diff 시작 ---\n${diff}--- Git Diff 끝 ---`,
    timeoutMs:8_000, stableMs:1_000, parseResponse:raw => ({body:raw,packetText:raw,packet:{}}) });
  const completion = handle.completion;
  void completion.catch(() => {});
  await target.locator("#a1").waitFor();
  await target.locator("#a1").evaluate(element => element.setAttribute("data-talvt-turn-state", "complete"));
  let result;
  try { result = await completion; }
  catch (error) { assert.fail(JSON.stringify({code:error.code,frames:fixture.frames.map(frame=>frame.type),
    evidenceRelayMessages:fixture.evidenceRelayMessages,evidenceRelayDetails:fixture.evidenceRelayDetails,
    storageReceipts,
    commands:fixture.commands.map(command=>command.type),contentResults:fixture.contentResults.map(item=>({type:item.request.type,code:item.result?.code}))})); }
  const receipt = result.evidence.decisionEvidence;
  assert.equal(receipt.status, "PERSISTED", JSON.stringify(receipt));
  const folder = path.join(storage, receipt.relativePath);
  const decision = JSON.parse(await readFile(path.join(folder, "decision.json"), "utf8"));
  assert.deepEqual(receipt.receivedDiff, { utf8Bytes:Buffer.byteLength(diff),
    sha256:createHash("sha256").update(diff).digest("hex") },
    JSON.stringify(receipt));
  assert.deepEqual(decision.receivedDiff, receipt.receivedDiff);
  assert.match(await readFile(path.join(folder, "user-raw.html"), "utf8"), /\+READY/u);
});

test("browser PERSISTED survives delayed evidence readiness for a large Diff", { timeout:30_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-diff-delayed-evidence-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const fixture = await extensionBrowser(t, { reply:() => "Observed fixture reply", decisionEvidence:true });
  const send = fixture.transport.send.bind(fixture.transport);
  fixture.transport.send = message => {
    if (message.type === "controller.decision-evidence.receipt" && message.payload?.status === "READY") {
      setTimeout(() => send(message), 5_250);
      return true;
    }
    return send(message);
  };
  const storage = path.join(temp, "delayed-evidence");
  installDecisionEvidenceStorage(fixture.transport, storage);
  const runId = `plain_${randomUUID()}`;
  const bound = await fixture.adapter.resume({createNewConversation:true, binding:{
    sessionId:`web_${runId}_JUDGE`, runId, tabId:null, windowId:null, documentId:null, frameId:null,
    conversationUrl:null, conversationId:null, title:null, lastObservedUserMessageId:null,
    lastObservedAssistantMessageId:null, bindingStatus:"NEEDS_REBIND" }});
  const target = fixture.providerPages().find(([id]) => id === bound.tabId)?.[1];
  assert.ok(target, "Owned Judge tab must exist");
  const diff = reviewDiff();
  const turnId = `plain_turn_${randomUUID()}`;
  const handle = await fixture.adapter.submitTurn({ turnId, controllerMessageId:turnId, runId,
    plainText:true, text:`Review this change\n--- Git Diff 시작 ---\n${diff}--- Git Diff 끝 ---`,
    timeoutMs:8_000, stableMs:1_000, parseResponse:raw => ({body:raw,packetText:raw,packet:{}}) });
  const completion = handle.completion;
  void completion.catch(() => {});
  await target.locator("#a1").waitFor();
  await target.locator("#a1").evaluate(element => element.setAttribute("data-talvt-turn-state", "complete"));
  const result = await completion;
  assert.equal(result.evidence.decisionEvidence.status, "PERSISTED", JSON.stringify(result.evidence.decisionEvidence));
  assert.equal(result.evidence.decisionEvidence.receivedDiff.utf8Bytes, Buffer.byteLength(diff));
  assert.equal(result.evidence.decisionEvidence.receivedDiff.sha256, createHash("sha256").update(diff).digest("hex"));
});

test("ChatGPT composer drop waits for the exact review attachment chip", { timeout:35_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-cleared-file-input-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const diff = reviewDiff(), bytes = Buffer.from(diff), sha256 = createHash("sha256").update(bytes).digest("hex");
  const turns = [];
  const fixture = await extensionBrowser(t, { decisionEvidence:true, distinctConversations:true,
    attachmentChipDelayMs:500, reply:() => "동의\n검토했습니다." });
  installDecisionEvidenceStorage(fixture.transport, path.join(temp, "evidence"));
  const runId = await runPlainRoleLoop(fixture.adapter, "Review the synthetic change", turn => turns.push(turn),
    async () => ({ received:"Synthetic change", diff, diffBytes:bytes, diffSha256:sha256 }));
  const saved = turns.filter(turn => turn.receipt === "RESPONSE_SAVED");
  assert.deepEqual(saved.map(turn => turn.role), ["JUDGE", "CRITIC"]);
  for (const turn of saved) {
    assert.equal(turn.runId, runId);
    assert.equal(turn.receivedAttachment.status, "BYTES_MATCHED");
    assert.equal(turn.receivedAttachment.utf8Bytes, 220_320);
    assert.equal(turn.receivedAttachment.sha256, sha256);
    assert.equal(turn.browserReceipt.status, "PERSISTED");
  }
  assert.deepEqual(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").map(turn => turn.role), ["JUDGE", "CRITIC"]);
});

test("a browser socket interruption recovers Judge and Critic with exact downloaded Diff attachments", { timeout:45_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-reconnect-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const diff = reviewDiff();
  const sha256 = createHash("sha256").update(diff).digest("hex");
  const submissions = [];
  const turns = [];
  const fixture = await extensionBrowser(t, { decisionEvidence:true, distinctConversations:true,
    attachmentDelayMs:500, foreignAttachment:true,
    async reply(text, source) {
      submissions.push({ text, page:source.page });
      if (submissions.length === 1) await fixture.reconnectTransport();
      return "동의\n검토했습니다.";
    },
  });
  installDecisionEvidenceStorage(fixture.transport, path.join(temp, "evidence"));
  const runId = await runPlainRoleLoop(fixture.adapter, "Review the synthetic change", turn => turns.push(turn),
    async () => ({ received:"Synthetic change", diff, diffBytes:Buffer.from(diff), diffSha256:"sha256:" + sha256 }));
  const saved = turns.filter(turn => turn.receipt === "RESPONSE_SAVED");
  assert.deepEqual(saved.map(turn => turn.role), ["JUDGE", "CRITIC"]);
  assert.deepEqual(saved.filter(turn => turn.recoveredAfterDisconnect).map(turn => turn.role), ["JUDGE"]);
  assert.equal(submissions.length, 2);
  assert.match(submissions[1].text, /동의\n검토했습니다\./u);
  assert.deepEqual(turns.filter(turn => turn.receipt === "ACK_CONFIRMED").map(turn => turn.turnId), saved.map(turn => turn.turnId));
  for (const [index, turn] of saved.entries()) {
    const { text, page } = submissions[index];
    assert.equal(turn.runId, runId);
    assert.equal(text, turn.sent);
    assert.equal(turn.promptSubmission.composer.matches, true);
    assert.equal(turn.promptSubmission.submitted.matches, true);
    assert.equal(turn.browserReceipt.status, "PERSISTED");
    assert.deepEqual(turn.receivedAttachment, { source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", code:null,
      turnId:turn.turnId, conversationId:turn.conversationId, userMessageId:turn.userMessageId,
      fileName:"review.diff", utf8Bytes:220_320, sha256 });
    await page.reload();
    assert.equal(await page.locator("#u1 [data-message-content]").textContent(), text);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("clicks")), "1");
  }
});

test("missing exact-message attachment is not borrowed from another message and cannot ACK", { timeout:30_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-missing-attachment-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const diff = reviewDiff(), bytes = Buffer.from(diff), sha256 = createHash("sha256").update(bytes).digest("hex");
  const turns = []; let acknowledgements = 0;
  const fixture = await extensionBrowser(t, { decisionEvidence:true, foreignAttachment:true, omitAttachmentLink:true,
    reply:() => "Observed fixture reply" });
  const acknowledge = fixture.adapter.acknowledgeDelivery.bind(fixture.adapter);
  fixture.adapter.acknowledgeDelivery = async (...args) => { acknowledgements++; return acknowledge(...args); };
  installDecisionEvidenceStorage(fixture.transport, path.join(temp, "evidence"));
  await assert.rejects(runPlainRoleLoop(fixture.adapter, "Review the synthetic change", turn => turns.push(turn),
    async () => ({ received:"Synthetic change", diff, diffBytes:bytes, diffSha256:"sha256:" + sha256 })),
  { code:"PLAIN_ATTACHMENT_RECEIVED_MISMATCH" });
  const saved = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  assert.equal(saved.receivedAttachment.status, "UNAVAILABLE");
  assert.equal(saved.receivedAttachment.code, "ATTACHMENT_DOWNLOAD_LINK_NOT_FOUND");
  assert.equal(turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === "JUDGE").length, 1);
  assert.equal(turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === "CRITIC").length, 0);
  assert.equal(turns.some(turn => turn.receipt === "ACK_CONFIRMED"), false);
  assert.equal(acknowledgements, 0);
});

test("same-size changed ChatGPT download bytes are recorded and block ACK", { timeout:30_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-mutated-attachment-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const diff = reviewDiff(), bytes = Buffer.from(diff), sha256 = createHash("sha256").update(bytes).digest("hex");
  const turns = []; let acknowledgements = 0;
  const fixture = await extensionBrowser(t, { decisionEvidence:true, mutateDownloadedAttachment:true,
    reply:() => "Observed fixture reply" });
  const acknowledge = fixture.adapter.acknowledgeDelivery.bind(fixture.adapter);
  fixture.adapter.acknowledgeDelivery = async (...args) => { acknowledgements++; return acknowledge(...args); };
  installDecisionEvidenceStorage(fixture.transport, path.join(temp, "evidence"));
  await assert.rejects(runPlainRoleLoop(fixture.adapter, "Review the synthetic change", turn => turns.push(turn),
    async () => ({ received:"Synthetic change", diff, diffBytes:bytes, diffSha256:"sha256:" + sha256 })),
  { code:"PLAIN_ATTACHMENT_RECEIVED_MISMATCH" });
  const saved = turns.find(turn => turn.receipt === "RESPONSE_SAVED");
  assert.equal(saved.receivedAttachment.status, "BYTES_MISMATCHED");
  assert.equal(saved.receivedAttachment.utf8Bytes, bytes.length);
  assert.notEqual(saved.receivedAttachment.sha256, sha256);
  assert.equal(acknowledgements, 0);
  assert.equal(turns.some(turn => turn.receipt === "ACK_CONFIRMED"), false);
  assert.equal(turns.some(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === "CRITIC"), false);
});

test("a fresh plain run uses the same browser while an ambiguous Judge delivery stays parked", { timeout:60_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "plain-browser-parked-"));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const diff = reviewDiff(), bytes = Buffer.from(diff), sha256 = createHash("sha256").update(bytes).digest("hex");
  const first = [], next = [], clicks = [];
  const fixture = await extensionBrowser(t, { decisionEvidence:true, distinctConversations:true,
    omitAttachmentLink:true,
    async reply(_text, { tabId }) {
      clicks.push(tabId);
      if (clicks.length === 1) await fixture.reconnectTransport();
      return "동의\n검토했습니다.";
    },
  });
  installDecisionEvidenceStorage(fixture.transport, path.join(temp, "evidence"));
  await assert.rejects(runPlainRoleLoop(fixture.adapter, "Review the first change", turn => first.push(turn),
    async () => ({ received:"First change", diff, diffBytes:bytes, diffSha256:sha256 })),
  { code:"WEB_TURN_AMBIGUOUS" });
  const old = first.find(turn => turn.receipt === "DISPATCH_PENDING");
  const before = await fixture.adapter.inspectDelivery();
  assert.equal(before.currentDeliveryId, old.turnId);
  assert.equal(before.extensionBusy, false);
  assert.equal(before.completedDelivery.binding.conversationId?.length > 0, true);

  const oldPage = fixture.providerPages().find(([tabId]) => tabId === old.tabId)[1];
  await oldPage.evaluate(() => {
    const stop = document.createElement("button");
    stop.dataset.testid = "stop-button";
    stop.textContent = "Stop";
    document.querySelector("main").append(stop);
  });
  const resume = fixture.adapter.resume.bind(fixture.adapter);
  let busySeen = false;
  fixture.adapter.resume = async target => {
    try { return await resume(target); }
    catch (error) {
      if (error.code === "WEB_SESSION_BUSY") {
        assert.equal(clicks.length, 1);
        busySeen = true;
        await oldPage.getByTestId("stop-button").evaluate(stop => stop.remove());
      }
      throw error;
    }
  };
  await runPlainRoleLoop(fixture.adapter, "Review the next change", turn => next.push(turn),
    async () => ({ received:"Next change" }));
  assert.equal(busySeen, true);
  const after = await fixture.adapter.inspectDelivery();
  assert.deepEqual(after.scopedDeliveries.map(slot => [slot.deliveryId, slot.runId, slot.sessionId, slot.tabId]),
    [[old.turnId, old.runId, old.sessionId, old.tabId]]);
  assert.equal(after.currentDeliveryId, null);
  assert.deepEqual(next.filter(turn => turn.receipt === "ACK_CONFIRMED").map(turn => turn.role), ["JUDGE", "CRITIC"]);
  assert.equal(clicks.length, 3);
  assert.equal(new Set(clicks).size, 3);
  assert.equal(clicks[0], old.tabId);
});
