// Classic script. ORBIT_WEB provider-local Page implementation.
globalThis.buildProviderPage = function buildProviderPage(spec, doc) {
  const selectors = { shell:"section#orbit-workspace", composer:'input[role="combobox"][data-orbit-compose]', send:'button[aria-label="Transmit to Orbit"]', stop:"button#orbit-interrupt", login:'aside[data-orbit-state="login"]', messages:"li[data-orbit-entry]" };
  function fail(code) { throw Object.assign(new Error(code), {code}); }
  function visible(node) {
    if (!node?.isConnected || node.hidden) return false;
    const style = doc.defaultView?.getComputedStyle?.(node);
    return (!style || (style.display !== "none" && style.visibility !== "hidden")) &&
      (!node.getClientRects || node.getClientRects().length > 0);
  }
  function all(key) { return Array.from(doc.querySelectorAll(selectors[key])).filter(visible); }
  function one(key) { const nodes = all(key); if (nodes.length > 1) fail("UI_CONTRACT_CHANGED"); return nodes[0] ?? null; }
  const origin = "https://orbit.invalid", prefix = "/session/", idPattern = /^[a-z][a-z0-9]{2,15}$/;
  function canonicalizeUrl(value) {
    if (typeof value !== "string") return null;
    let u; try { u = new URL(value); } catch { return null; }
    if (u.origin !== origin || u.username || u.password) return null;
    if (u.pathname === "/start") return spec.rootUrl;
    if (!u.pathname.startsWith(prefix)) return null;
    const id = u.pathname.slice(prefix.length);
    return idPattern.test(id) ? origin + prefix + id : null;
  }
  function conversationIdFromUrl(value) { const u = canonicalizeUrl(value); return u && u !== spec.rootUrl ? u.slice((origin + prefix).length) : null; }
  function readConversationIdentity() { const url = canonicalizeUrl(doc.location.href); return {provider:spec.provider, conversationUrl:url, conversationId:conversationIdFromUrl(url), title:doc.title}; }
  function identifyPage() { return canonicalizeUrl(doc.location.href) ? readConversationIdentity() : null; }
  function detectAuthentication() { return one("login") ? "SESSION_AUTH_REQUIRED" : null; }
  function detectComposer() { const element = one("composer"); return {present:!!element, empty:element ? element.value === "" : null, element}; }
  function findSendControl() { const b=one("send"); return !b ? {state:"UNKNOWN"} : {state:b.disabled || b.getAttribute("aria-disabled")==="true" ? "DISABLED":"ENABLED"}; }
  let ids = new WeakMap(); let seq=0, epoch=doc.orbitEpoch;
  function identifyMessage(container) { if (epoch !== doc.orbitEpoch) { ids=new WeakMap(); epoch=doc.orbitEpoch; } if (!ids.has(container)) ids.set(container,"orbit-local-"+(++seq)); return {id:ids.get(container),kind:"DOCUMENT_LOCAL",source:"document.orbitEpoch/WeakMap"}; }
  function readMessages() { return all("messages").map((element,index)=> { const kind=element.getAttribute("data-kind"), role=kind==="question"?"user":kind==="answer"?"assistant":null; if (!role) fail("UI_CONTRACT_CHANGED"); const body=element.querySelector("p[data-orbit-text]"); if (!body) fail("UI_CONTRACT_CHANGED"); const identity=identifyMessage(element); return {id:identity.id,identity,role,text:body.innerText ?? body.textContent ?? "",index,element,container:element}; }); }
  function detectGeneration() { return !!one("stop"); }
  function guard(signal,context) { if(signal?.aborted) fail("ABORTED"); context.assertCanMutate(); if(!canonicalizeUrl(doc.location.href)||detectAuthentication()||detectGeneration()) fail("PAGE_NOT_READY"); }
  async function submitPrompt(text,signal,context) {
    if (context.attachment != null) fail("WEB_ATTACHMENT_PROVIDER_UNSUPPORTED");
    guard(signal,context); const before=detectComposer(); if(!text.trim()||!before.present||!before.empty) fail("COMPOSER_UNAVAILABLE");
    const baseline=readMessages().length; before.element.value=text; before.element.dispatchEvent(new doc.defaultView.Event("input",{bubbles:true})); await Promise.resolve();
    guard(signal,context); const button=one("send"); if(before.element!==one("composer")||before.element.value!==text||!button||findSendControl().state!=="ENABLED"||readMessages().length!==baseline) fail("COMPOSER_OR_SEND_CONTROL_CHANGED");
    context.observe?.("SEND_ATTEMPTED"); button.click();
  }
  return {provider:spec.provider,rootUrl:spec.rootUrl,supportsReviewAttachments:false,matches:v=>canonicalizeUrl(v)!==null,canonicalizeUrl,conversationIdFromUrl,
    assertContract(){if(Object.values(selectors).some(v=>!v)) fail("TEMPLATE_INCOMPLETE");return true;},identifyPage,readConversationIdentity,detectAuthentication,detectComposer,findSendControl,submitPrompt,readMessages,identifyMessage,detectGeneration,
    assistantCompletion(element){return element?.isConnected && element.getAttribute("data-kind")==="answer" && !detectGeneration() ? "ASSISTANT_TURN_COMPLETE" : null;},
    cancelGeneration(){const b=one("stop");if(!b||b.disabled)return false;b.click();return true;},extractAssistantResponse(element){return element?.querySelector("p[data-orbit-text]")?.innerText ?? element?.querySelector("p[data-orbit-text]")?.textContent ?? "";},
    inspectPageState(){const auth=detectAuthentication(), shell=one("shell"), composer=detectComposer();return {status:auth??(!canonicalizeUrl(doc.location.href)||!shell||!composer.present?"UI_CONTRACT_CHANGED":"READY"),composerPresent:composer.present,composerEmpty:composer.empty,generating:detectGeneration()};},
    evidence(){return {};},resetEvidence(){},mutationRoot(){return one("shell");}};
};
