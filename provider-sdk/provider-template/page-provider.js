// Classic script. This example targets a textarea and role-tagged text-only message nodes.
globalThis.buildProviderPage = function build(spec, doc) {
  const selectors = {
    composer: null, send: null, stop: null, login: null, messages: null
  };
  function fail(code) { throw Object.assign(new Error(code), {code}); }
  function visible(node) {
    const style = doc.defaultView.getComputedStyle(node);
    return node.isConnected && !node.hidden && style.display !== "none"
      && style.visibility !== "hidden" && node.getClientRects().length > 0;
  }
  function all(key) { return Array.from(doc.querySelectorAll(selectors[key])).filter(visible); }
  function one(key) {
    const nodes = all(key);
    if (nodes.length > 1) fail("UI_CONTRACT_CHANGED");
    return nodes[0] ?? null;
  }
  const origin = new URL(spec.rootUrl).origin;
  const prefix = spec.conversationPrefix;
  const declaredRoute = spec.idGrammar && globalThis.ProviderSDK.createConversationRoute(
    spec.rootUrl, prefix, spec.idGrammar);
  function canonicalizeUrl(value) {
    if (declaredRoute) return declaredRoute.canonicalizeUrl(value);
    if (typeof value !== "string") return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.origin !== origin || url.username || url.password) return null;
    if (origin + url.pathname === spec.rootUrl) return spec.rootUrl;
    if (!url.pathname.startsWith(prefix)) return null;
    const id = url.pathname.slice(prefix.length);
    return /^[a-zA-Z0-9_-]+$/.test(id) ? origin + prefix + id : null;
  }
  function conversationIdFromUrl(value) {
    if (declaredRoute) return declaredRoute.conversationIdFromUrl(value);
    const url = canonicalizeUrl(value);
    return !url || url === spec.rootUrl ? null : url.slice(origin.length + prefix.length);
  }
  function readConversationIdentity() {
    const url = canonicalizeUrl(doc.location.href);
    return {provider:spec.provider, conversationUrl:url, conversationId:conversationIdFromUrl(url), title:doc.title};
  }
  const localIds = new WeakMap();
  let sequence = 0;
  function identifyMessage(node) {
    if (!localIds.has(node)) localIds.set(node, "local-" + (++sequence));
    return {id:localIds.get(node), kind:"DOCUMENT_LOCAL", source:"WeakMap"};
  }
  function body(element) { return element.innerText; }
  function readMessages() {
    return all("messages").map((element,index) => {
      const role = element.getAttribute("data-role");
      if (role !== "user" && role !== "assistant") fail("UI_CONTRACT_CHANGED");
      const identity = identifyMessage(element);
      return {id:identity.id,identity,role,text:body(element),index,element};
    });
  }
  function detectComposer() {
    const element = one("composer");
    return {present:!!element,element,empty:element ? element.value === "" : null};
  }
  function findSendControl() {
    const button = one("send");
    if (!button) return {state:"UNKNOWN"};
    return {state:button.disabled || button.getAttribute("aria-disabled")==="true" ? "DISABLED":"ENABLED"};
  }
  function detectAuthentication() { return one("login") ? "SESSION_AUTH_REQUIRED" : null; }
  function detectGeneration() { return !!one("stop"); }
  function guard(signal, context) {
    if (signal?.aborted) fail("ABORTED");
    context.assertCanMutate();
    if (!canonicalizeUrl(doc.location.href) || detectAuthentication() || detectGeneration()) fail("PAGE_NOT_READY");
  }
  async function submitPrompt(text, signal, context) {
    if (context.attachment) fail("WEB_ATTACHMENT_PROVIDER_UNSUPPORTED");
    guard(signal, context);
    const {element,empty} = detectComposer();
    if (!text.trim() || !element || !empty) fail("COMPOSER_UNAVAILABLE");
    element.value = text;
    element.dispatchEvent(new doc.defaultView.Event("input",{bubbles:true}));
    await Promise.resolve();
    guard(signal, context);
    const button = one("send");
    if (element !== one("composer") || element.value !== text ||
        !button || findSendControl().state !== "ENABLED") fail("COMPOSER_OR_SEND_CONTROL_CHANGED");
    context.observe?.("SEND_ATTEMPTED");
    button.click();
  }
  return {
    provider:spec.provider, rootUrl:spec.rootUrl, supportsReviewAttachments:false,
    matches:value => canonicalizeUrl(value) !== null, canonicalizeUrl, conversationIdFromUrl,
    assertContract() {
      if (Object.values(selectors).some(s => !s)) fail("TEMPLATE_INCOMPLETE");
      return true;
    },
    identifyPage:()=>canonicalizeUrl(doc.location.href) ? readConversationIdentity() : null, readConversationIdentity, detectAuthentication,
    detectComposer, findSendControl, submitPrompt, readMessages, identifyMessage,
    detectGeneration, cancelGeneration() {
      const stop = one("stop");
      if (!stop || stop.disabled) return false;
      stop.click();
      return true;
    },
    extractAssistantResponse:body,
    inspectPageState() {
      const composer = detectComposer();
      return {status:detectAuthentication() ?? (composer.present && canonicalizeUrl(doc.location.href) ? "READY" : "UI_CONTRACT_CHANGED"), composerPresent:composer.present,
        composerEmpty:composer.empty, generating:detectGeneration()};
    },
    evidence:()=>({}), resetEvidence(){}, mutationRoot:()=>doc.querySelector("main") ?? doc.body
  };
};
