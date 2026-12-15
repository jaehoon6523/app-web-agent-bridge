import assert from "node:assert/strict";
import test from "node:test";

import {
  ChatGptWebSessionAdapter,
  WebExtensionTransport,
  WebSessionAdapter,
} from "../src/runtime/web/session-adapter.js";

const SECRET = "provider-adapter-test-0123456789abcdef";
const IDENTITY = "provider-adapter-test-extension";

function boundClaudeSession() {
  return {
    sessionId:"session-claude",
    runId:"run-claude",
    tabId:7,
    documentId:"document-claude",
    frameId:0,
    windowId:3,
    conversationUrl:"https://claude.ai/chat/conversation-1",
    conversationId:"conversation-1",
    title:"Claude",
    lastObservedUserMessageId:null,
    lastObservedAssistantMessageId:null,
    bindingStatus:"BOUND",
  };
}

function boundChatGptSession() {
  return {
    ...boundClaudeSession(),
    sessionId:"session-chatgpt",
    runId:"run-chatgpt",
    conversationUrl:"https://chatgpt.com/c/conversation-2",
    conversationId:"conversation-2",
    title:"ChatGPT",
  };
}

class CapturingTransport extends WebExtensionTransport {
  lastMessage = null;

  constructor(returnedSession = boundClaudeSession()) {
    super({ sharedSecret:SECRET, expectedExtensionIdentity:IDENTITY });
    this.returnedSession = returnedSession;
  }

  get authenticated() {
    return true;
  }

  send(message) {
    this.lastMessage = structuredClone(message);
    queueMicrotask(() => {
      this.emit("message", {
        type:"web.session.ready",
        protocolVersion:2,
        requestId:message.requestId,
        payload:{ session:this.returnedSession },
      });
    });
  }
}

test("generic Web session adapter exposes the configured provider and sends it to the extension", async () => {
  const transport = new CapturingTransport();
  const adapter = new WebSessionAdapter({
    transport,
    provider:"CLAUDE_WEB",
    responseTimeoutMs:500,
  });

  assert.equal(adapter.runtimeIdentity.actor, "CHATGPT_WEB_AGENT");
  assert.equal(adapter.runtimeIdentity.provider, "CLAUDE_WEB");

  const binding = boundClaudeSession();
  const returned = await adapter.start({ binding });

  assert.equal(transport.lastMessage.type, "web.session.rebind");
  assert.equal(transport.lastMessage.payload.provider, "CLAUDE_WEB");
  assert.equal(returned.conversationId, binding.conversationId);
  await adapter.close();
});

test("generic Web session adapter rejects an outbound binding owned by another provider", async () => {
  const transport = new CapturingTransport();
  const adapter = new WebSessionAdapter({ transport, provider:"CLAUDE_WEB", responseTimeoutMs:500 });

  await assert.rejects(
    adapter.start({ binding:boundChatGptSession() }),
    (error) => error?.code === "WEB_SESSION_PROVIDER_MISMATCH",
  );
  assert.equal(transport.lastMessage, null);
  await adapter.close();
});

test("generic Web session adapter rejects a returned binding owned by another provider", async () => {
  const transport = new CapturingTransport(boundChatGptSession());
  const adapter = new WebSessionAdapter({ transport, provider:"CLAUDE_WEB", responseTimeoutMs:500 });

  await assert.rejects(
    adapter.start({ binding:boundClaudeSession() }),
    (error) => error?.code === "WEB_SESSION_PROVIDER_MISMATCH",
  );
  await adapter.close();
});

test("generic Web session adapter fails closed for an unregistered provider", () => {
  const transport = new CapturingTransport();
  assert.throws(
    () => new WebSessionAdapter({ transport, provider:"UNKNOWN_WEB" }),
    (error) => error?.code === "WEB_PROVIDER_UNAVAILABLE",
  );
  transport.close();
});

test("ChatGPT compatibility adapter preserves the existing runtime identity", async () => {
  const transport = new CapturingTransport();
  const adapter = new ChatGptWebSessionAdapter({ transport, responseTimeoutMs:500 });

  assert.equal(adapter.runtimeIdentity.actor, "CHATGPT_WEB_AGENT");
  assert.equal(adapter.runtimeIdentity.provider, "CHATGPT_WEB");
  await adapter.close();
});

test("fresh review passes only a selected window to the extension, including Chrome window zero", async t => {
  for (const windowId of [null, 0, 41]) {
    const binding = { ...boundChatGptSession(), tabId:null, documentId:null, frameId:null, windowId,
      conversationUrl:null, conversationId:null, title:null, bindingStatus:"NEEDS_REBIND" };
    const transport = new CapturingTransport({ ...binding, tabId:19, windowId:windowId ?? 3,
      documentId:"document-root", frameId:0, conversationUrl:"https://chatgpt.com/", bindingStatus:"ROOT_READY" });
    const adapter = new ChatGptWebSessionAdapter({ transport });
    t.after(() => adapter.close());
    await adapter.resume({binding, createNewConversation:true});
    assert.equal(transport.lastMessage.payload.windowId, windowId ?? undefined);
  }
});

test("fresh conversation bootstrap keeps the session request open beyond the bounded root readiness wait", async () => {
  const rootBinding = {
    ...boundChatGptSession(),
    tabId:null, documentId:null, frameId:null, windowId:null,
    conversationUrl:null, conversationId:null, title:null,
    bindingStatus:"NEEDS_REBIND",
  };
  const rootReady = {
    ...rootBinding,
    tabId:19, documentId:"document-root", frameId:0, windowId:3,
    conversationUrl:"https://chatgpt.com/", bindingStatus:"ROOT_READY",
  };
  const transport = new CapturingTransport(rootReady);
  const adapter = new ChatGptWebSessionAdapter({ transport });
  const originalSetTimeout = globalThis.setTimeout;
  let requestTimeout = null;
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay >= 60_000) requestTimeout = delay;
    return originalSetTimeout(callback, delay, ...args);
  };
  try {
    const result = await adapter.resume({ binding:rootBinding, createNewConversation:true });
    assert.equal(transport.lastMessage.type, "web.session.prepare");
    assert.equal(transport.lastMessage.payload.createNewConversation, true);
    assert.equal(requestTimeout, 120_000);
    assert.equal(result.bindingStatus, "ROOT_READY");
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    await adapter.close();
  }
});
