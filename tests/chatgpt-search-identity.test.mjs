import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright-core";
import { loadResponseRuntime } from "./page-runtime-fixture.mjs";
import { inspectPlainPromptDom } from "../extension/runtime/message-dom-inspection.js";

test("ChatGPT search units agree with Query adjacency inspection", async t => {
  const browser = await chromium.launch(process.env.UI_BROWSER_EXECUTABLE
    ? { executablePath:process.env.UI_BROWSER_EXECUTABLE } : { channel:process.env.UI_BROWSER_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const conversationUrl = "https://chatgpt.com/c/" + randomUUID();
  await page.route("**/*", route => route.fulfill({contentType:"text/html", body:"<main></main>"}));
  await page.goto(conversationUrl);
  await loadResponseRuntime(page);
  const userMessageId = randomUUID(), answer = randomUUID();
  const request = { conversationUrl, userMessageId, queryBody:true };
  async function probe({nested=true, ids=answer+" "+answer, sibling="", duplicate=false, bodyId=answer}={}) {
    const response = `<div data-final-response data-chatgpt-search-unit-key="turn:2:assistant" data-chatgpt-search-message-ids="${ids}">
      <h4 class="sr-only"><span>ChatGPT 답변:</span><span aria-hidden="true">ChatGPT</span></h4>
      <div data-response-body="${bodyId}"><div data-markdown-text-style="assistant-message">answer</div></div></div>`;
    await page.evaluate(html => { document.querySelector("main").innerHTML = html; }, `
      <div><h4 class="sr-only"><span>내가 한 말:</span><span aria-hidden="true">나</span></h4>
      <div data-chatgpt-search-unit-key="turn:0:user" data-chatgpt-search-message-ids="${userMessageId}">
        <div data-content-search-unit-key="turn:0:user"><div data-user-message-bubble="true" data-user-message-has-prompt="true">
          <div data-search-result-target>before${nested ? '<a data-search-result-target>one</a><a data-search-result-target>two</a>' : ''}after</div>${sibling}
        </div></div></div></div>${response}${duplicate ? response : ""}`);
    const messages = await page.evaluate(() => {
      try {
        return WebBridgePageProviders.resolve(location.href).readMessages().map(m=>[m.role,m.identity.kind,m.id,m.element.textContent]);
      } catch (error) { return error.code ?? error.name; }
    });
    const result = await page.evaluate(inspectPlainPromptDom,request);
    return {messages, observation:result.assistantObservation, adjacent:result.adjacentAssistantMessageId,
      failure:result.identityFailure};
  }
  for (const [name,opts] of Object.entries({control:{nested:false,ids:answer}, links:{ids:answer},
    repeated:{nested:false}, combined:{}})) await t.test(name,async()=>{
    assert.deepEqual(await probe(opts), {messages:[
      ["user","PROVIDER_STABLE",userMessageId,opts.nested===false ? "beforeafter" : "beforeonetwoafter"],
      ["assistant","PROVIDER_STABLE",answer,"answer"]
    ],observation:"ADJACENT_ASSISTANT",adjacent:answer,failure:undefined});
  });
  for (const [name,opts] of Object.entries({mixed:{ids:answer+" "+randomUUID()}, duplicate:{duplicate:true},
    siblings:{sibling:"<div data-search-result-target>other</div>"}, conflict:{bodyId:randomUUID()}})) {
    await t.test(name,async()=>{
      const result = await probe(opts);
      assert.equal(result.adjacent,undefined);
      assert.equal(result.messages,name==="siblings" ? "UI_CONTRACT_CHANGED" : "AMBIGUOUS_PROMPT_BINDING");
      assert.equal(result.failure,result.messages);
    });
  }
});
