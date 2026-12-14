import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright-core";
import { captureChatGPTAttachmentDownload, captureExactMessageAttachment } from "../extension/runtime/message-dom-inspection.js";

async function attachmentPage(t, { bytes, matchingMessage = true, previewDelayMs = 0, stalePreview = false,
  chipName = "review(6).diff", previewName = "review(6)" }) {
  const browser = await chromium.launch({
    ...(process.env.UI_BROWSER_EXECUTABLE ? { executablePath:process.env.UI_BROWSER_EXECUTABLE }
      : { channel:process.env.UI_BROWSER_CHANNEL || "chrome" }), headless:true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  const conversationId = randomUUID();
  const url = `https://chatgpt.com/c/${conversationId}`;
  await page.route("**/*", route => route.fulfill({ status:200, contentType:"text/html", body:`
    <main>
      <div data-chatgpt-search-unit-key="unit:user" data-chatgpt-search-message-ids="user-id">
        <div data-user-message-bubble="true">${matchingMessage ? `<button aria-label="${chipName}"></button>` : "no attachment"}</div>
      </div>
      <div data-chatgpt-search-unit-key="other:user" data-chatgpt-search-message-ids="other-user-id">
        <div data-user-message-bubble="true"><button aria-label="review(6).diff"></button></div>
      </div>
      <header data-testid="viewer-header" ${stalePreview ? "" : "hidden"}>
        <button aria-label="${previewName} file actions"></button>
        <button aria-label="File preview options"></button>
        <button data-testid="file-download" aria-label="Download"></button>
        <button data-testid="viewer-close" aria-label="Close viewer"></button>
      </header>
      <output></output>
    </main>` }));
  await page.goto(url, { waitUntil:"domcontentloaded", timeout:5000 });
  await page.evaluate(value => { globalThis.fixtureAttachmentBytes = value; }, [...bytes]);
  if (matchingMessage) await page.locator("[data-chatgpt-search-message-ids='user-id'] button").evaluate((button, delayMs) => {
    button.addEventListener("click", () => setTimeout(() => {
      document.querySelector("[data-testid='viewer-header']").hidden = false;
    }, delayMs));
  }, previewDelayMs);
  if (stalePreview) await page.locator("[data-testid='viewer-close']").evaluate(button => {
    button.addEventListener("click", () => { document.querySelector("[data-testid='viewer-header']").hidden = true; });
  });
  const fixtureState = await page.evaluate(() => ({url:location.href,bodyLength:document.body?.innerText?.length??0,
    headerCount:document.querySelectorAll("[data-testid='viewer-header']").length,
    downloadCount:document.querySelectorAll("[data-testid='file-download']").length,
    unitCount:document.querySelectorAll("[data-chatgpt-search-message-ids]").length}));
  if (fixtureState.headerCount !== 1) throw new Error(`FIXTURE_HTML_NOT_LOADED:${JSON.stringify(fixtureState)}`);
  await page.locator("[data-testid='file-download']").evaluate(button => {
    button.addEventListener("click", () => URL.createObjectURL(new Blob([new Uint8Array(globalThis.activeAttachmentBytes ?? globalThis.fixtureAttachmentBytes)])));
  });
  if (stalePreview) await page.locator("[data-chatgpt-search-message-ids='user-id'] button").evaluate(button => {
    button.addEventListener("click", () => { globalThis.activeAttachmentBytes = globalThis.fixtureAttachmentBytes; });
  });
  return { page, url, conversationId };
}

test("exact message preview Download Blob is hashed and duplicate UI filenames remain bound", { timeout:30_000 }, async t => {
  const bytes = Buffer.from("synthetic exact attachment bytes");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { page, url, conversationId } = await attachmentPage(t, { bytes });
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:bytes.length, sha256,
  });
  const viewerState = await page.evaluate(() => {const h=document.querySelector("[data-testid='viewer-header']");return {hidden:h?.hidden,
    rects:h?.getClientRects().length,visibility:h?getComputedStyle(h).visibility:null,
    labels:[...(h?.querySelectorAll("button")??[])].map(b=>b.getAttribute("aria-label"))};});
  assert.deepEqual(receipt, { source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", code:null,
    turnId:"plain_turn_fixture", conversationId, userMessageId:"user-id", fileName:"review.diff",
    observedFileName:"review(6).diff", downloadMethod:"PREVIEW_DOWNLOAD_BUTTON",
    utf8Bytes:bytes.length, sha256 }, JSON.stringify({receipt,viewerState}));
});

test("exact message preview reports a same-size changed Blob without ACK evidence", { timeout:30_000 }, async t => {
  const expected = Buffer.from("synthetic exact attachment bytes");
  const altered = Buffer.from(expected); altered[4] ^= 1;
  const { page, url, conversationId } = await attachmentPage(t, { bytes:altered });
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:expected.length, sha256:createHash("sha256").update(expected).digest("hex"),
  });
  assert.equal(receipt.status, "BYTES_MISMATCHED");
  assert.equal(receipt.utf8Bytes, expected.length);
  assert.notEqual(receipt.sha256, createHash("sha256").update(expected).digest("hex"));
});

test("same-name file in another message is never selected", { timeout:30_000 }, async t => {
  const bytes = Buffer.from("synthetic exact attachment bytes");
  const { page, url, conversationId } = await attachmentPage(t, { bytes, matchingMessage:false });
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:bytes.length, sha256:createHash("sha256").update(bytes).digest("hex"),
  });
  assert.equal(receipt.status, "UNAVAILABLE");
  assert.equal(receipt.code, "ATTACHMENT_CHIP_NOT_FOUND");
  assert.equal(await page.locator("[data-testid='viewer-header']").isVisible(), false);
});

test("same-name preview already open from another message is closed before the exact message is opened", { timeout:30_000 }, async t => {
  const bytes = Buffer.from("target message attachment, not stale preview");
  const staleBytes = Buffer.from("different attachment from another message");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { page, url, conversationId } = await attachmentPage(t, { bytes, stalePreview:true });
  await page.evaluate(value => { globalThis.staleAttachmentBytes = value; globalThis.activeAttachmentBytes = value; }, [...staleBytes]);
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:bytes.length, sha256,
  });
  assert.equal(receipt.status, "BYTES_MATCHED");
  assert.equal(receipt.utf8Bytes, bytes.length);
  assert.equal(receipt.sha256, sha256);
});

test("exact-message preview lookup tolerates a delayed preview", { timeout:30_000 }, async t => {
  const bytes = Buffer.from("synthetic exact attachment bytes");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { page, url, conversationId } = await attachmentPage(t, { bytes, previewDelayMs:300 });
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:bytes.length, sha256,
  });
  assert.equal(receipt.status, "BYTES_MATCHED");
  assert.equal(receipt.sha256, sha256);
});

test("exact-message preview lookup accepts ChatGPT timestamped attachment names", { timeout:30_000 }, async t => {
  const bytes = Buffer.from("synthetic timestamped attachment bytes");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { page, url, conversationId } = await attachmentPage(t, { bytes,
    chipName:"review(20261130-143858).diff", previewName:"review(20261130 143858)" });
  const receipt = await page.evaluate(captureChatGPTAttachmentDownload, {
    turnId:"plain_turn_fixture", runId:"plain_fixture", documentId:"document-fixture",
    conversationUrl:url, conversationId, userMessageId:"user-id", fileName:"review.diff",
    utf8Bytes:bytes.length, sha256,
  });
  assert.equal(receipt.status, "BYTES_MATCHED");
  assert.equal(receipt.observedFileName, "review(20261130-143858).diff");
  assert.equal(receipt.sha256, sha256);
});

test("attachment download injection rejects a foreign sender before script execution", async () => {
  let injections = 0;
  const chromeApi = { tabs:{ get:async id => ({ id, url:"https://chatgpt.com/c/00000000-0000-4000-8000-000000000000" }) },
    scripting:{ executeScript:async () => { injections++; return []; } } };
  const request = { conversationUrl:"https://chatgpt.com/c/00000000-0000-4000-8000-000000000000",
    conversationId:"00000000-0000-4000-8000-000000000000", userMessageId:"user-id", turnId:"plain_turn_fixture",
    fileName:"review.diff", utf8Bytes:10, sha256:"0".repeat(64) };
  const receipt = await captureExactMessageAttachment(chromeApi, request,
    { tab:{ id:7 }, frameId:1, url:request.conversationUrl });
  assert.equal(receipt.status, "UNAVAILABLE");
  assert.equal(receipt.code, "ATTACHMENT_SENDER_BINDING_INVALID");
  assert.equal(injections, 0);
});

test("attachment download accepts the bound SPA document after its URL becomes a conversation", async () => {
  const conversationId = "00000000-0000-4000-8000-000000000000";
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const bytes = Buffer.from("exact conversation attachment");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const request = { conversationUrl, conversationId, userMessageId:"user-message", turnId:"plain_turn_fixture",
    fileName:"review.diff", utf8Bytes:bytes.length, sha256 };
  let executedTarget;
  const chromeApi = {
    tabs:{ get:async id => ({ id, url:conversationUrl }) },
    scripting:{ executeScript:async options => {
      executedTarget = options.target;
      return [{ frameId:0, result:{ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"BYTES_MATCHED", code:null,
        turnId:request.turnId, conversationId, userMessageId:request.userMessageId,
        fileName:request.fileName, utf8Bytes:bytes.length, sha256 } }];
    } },
  };
  const receipt = await captureExactMessageAttachment(chromeApi, request,
    { tab:{ id:7 }, frameId:0, documentId:"same-spa-document", url:"https://chatgpt.com/" });
  assert.equal(receipt.status, "BYTES_MATCHED");
  assert.deepEqual(executedTarget, { tabId:7, documentIds:["same-spa-document"] });
});
