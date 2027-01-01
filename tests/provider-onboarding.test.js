import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  registerWebConversationProvider, createReviewerWebProviderSessions,
  WebExtensionTransport, WebSessionAdapter, webConversationProvider,
} from "../src/runtime/web/index.js";
import { validateReviewerConfiguration } from "../src/orchestration/reviewer-settings.js";
import { createReviewerWebRuntime } from "../src/orchestration/reviewer-web-runtime.js";

function define(provider, enabledWorkflows) {
  const rootUrl = "https://" + provider.split("_")[0].toLowerCase() + ".invalid/new";
  return {provider, rootUrl, enabledWorkflows,
    canonicalize:value => value === rootUrl ? value : null,
    conversationIdFromUrl:() => null};
}

function transport() {
  return new WebExtensionTransport({sharedSecret:randomBytes(48).toString("hex"),expectedExtensionIdentity:"offline"});
}

const config = provider => ({JUDGE:{provider},CRITIC:{provider}});

test("a single approved registration reaches real session assembly, settings and both reviewer roles", async () => {
  const wire = transport();
  const primary = new WebSessionAdapter({transport:wire});
  const workflows = ["plain","review"];
  registerWebConversationProvider(define("NOVA_WEB",workflows));
  workflows.length = 0;
  const sessions = createReviewerWebProviderSessions({transport:wire,chatGptSession:primary});
  assert.equal(sessions.CHATGPT_WEB,primary);
  assert.equal(sessions.CLAUDE_WEB.runtimeIdentity.provider,"CLAUDE_WEB");
  assert.ok(sessions.NOVA_WEB instanceof WebSessionAdapter);
  assert.deepEqual(validateReviewerConfiguration(config("NOVA_WEB")),config("NOVA_WEB"));
  const runtime = createReviewerWebRuntime({webSession:primary,reviewerWebProviders:sessions});
  for (const role of ["JUDGE","CRITIC"]) assert.equal(runtime.adapter(role,"NOVA_WEB"),sessions.NOVA_WEB);
  await primary.close();
});

test("plain-only and URL-only registrations cannot opt themselves into review", async () => {
  const wire = transport();
  const plain = registerWebConversationProvider(define("TEXT_WEB",["plain"]));
  registerWebConversationProvider(define("URL_WEB"));
  const sessions = createReviewerWebProviderSessions({transport:wire});
  assert.ok(Object.isFrozen(plain.enabledWorkflows));
  assert.equal(sessions.TEXT_WEB.runtimeIdentity.provider,"TEXT_WEB");
  assert.equal(sessions.URL_WEB,undefined);
  const runtime = createReviewerWebRuntime({webSession:sessions.CHATGPT_WEB,reviewerWebProviders:sessions});
  for (const id of ["TEXT_WEB","URL_WEB"]) {
    assert.throws(()=>validateReviewerConfiguration(config(id)),/not available/);
    assert.throws(()=>runtime.adapter("CRITIC",id),{code:"REVIEWER_PROVIDER_UNAVAILABLE"});
  }
  await sessions.CHATGPT_WEB.close();
});

test("invalid workflow grants are rejected before registration", () => {
  for (const bad of [["plain","unknown"],["review"],["plain","plain"],"plain",null]) {
    assert.throws(()=>registerWebConversationProvider(define("BAD_WEB",bad)),/workflow/i);
    assert.equal(webConversationProvider("BAD_WEB"),null);
  }
});

test("legacy preparation injection still rejects an unrelated session", () => {
  assert.throws(()=>createReviewerWebProviderSessions({transport:transport(),
    chatGptSession:{runtimeIdentity:{provider:"CLAUDE_WEB"}}}),{code:"REVIEWER_PROVIDER_MISMATCH"});
});
