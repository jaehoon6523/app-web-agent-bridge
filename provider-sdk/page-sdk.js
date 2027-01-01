// Page-local compatibility boundary. Loaded before the generated provider scripts.
((root) => {
  const methods = Object.freeze(("matches assertContract identifyPage detectAuthentication detectComposer " +
    "readConversationIdentity readMessages findSendControl submitPrompt detectGeneration cancelGeneration " +
    "extractAssistantResponse inspectPageState evidence resetEvidence mutationRoot canonicalizeUrl conversationIdFromUrl").split(" "));
  function check(value,code) { if (!value) throw Object.assign(new Error(code),{code}); }
  function validateDefinition(spec) {
    check(spec && spec.provider !== "REPLACE_ME","TEMPLATE_INCOMPLETE");
    check(typeof spec.provider === "string" && /^[A-Z][A-Z0-9_]*_WEB$/.test(spec.provider),"INVALID_PROVIDER");
    const url = new URL(spec.rootUrl);
    check(url.protocol === "https:" && !url.port && !url.username && !url.password && spec.rootUrl === url.origin + url.pathname &&
      typeof spec.conversationPrefix === "string" && (spec.conversationPrefix === "legacy-thread" || /^\/[a-zA-Z0-9_-]+\/$/.test(spec.conversationPrefix)),"INVALID_ROOT");
    const c = spec.capabilities;
    check(c && typeof c.reviewAttachments === "boolean" &&
      ["required","optional"].includes(c.assistantCompletion) &&
      ["document-scoped","provider-stable","fallback-allowed"].includes(c.messageIdentity) &&
      ["dom-only","custom-or-dom-fallback"].includes(c.responseAccess),"INVALID_CAPABILITIES");
    check(spec.conversationPrefix === "legacy-thread" || /^\/[a-zA-Z0-9_-]+\/$/.test(spec.conversationPrefix),"INVALID_ROOT");
  }
  function register(spec, page, utilities, registry) {
    validateDefinition(spec);
    check(page?.provider === spec.provider && page.rootUrl === spec.rootUrl,"PROVIDER_IDENTITY_MISMATCH");
    const local = {...page};
    for (const key of methods) check(typeof local[key] === "function","MISSING_"+key);
    for (const key of ["identifyMessage","assistantCompletion","readResponseAccess"])
      check(local[key] === undefined || typeof local[key] === "function","INVALID_"+key);
    const c = spec.capabilities;
    check((local.supportsReviewAttachments === undefined || typeof local.supportsReviewAttachments === "boolean")
      && (local.supportsReviewAttachments === true) === c.reviewAttachments,"ATTACHMENT_MISMATCH");
    check(c.assistantCompletion !== "required" || local.assistantCompletion,"COMPLETION_MISSING");
    check(c.messageIdentity === "fallback-allowed" || local.identifyMessage,"IDENTITY_HOOK_MISSING");
    check(c.responseAccess !== "dom-only" || !local.readResponseAccess,"ACCESS_MISMATCH");
    // This entry point always targets the Bridge plain-text workflow.
    for (const key of ["utf8Fingerprint","receivedDiff"]) {
      check(typeof utilities?.[key] === "function","UTILITY_MISSING_"+key);
      local[key] = utilities[key];
    }
    check(local.assertContract() === true,"INVALID_ASSERTION");
    check(local.matches(spec.rootUrl) === true && local.canonicalizeUrl(spec.rootUrl) === spec.rootUrl &&
      local.conversationIdFromUrl(spec.rootUrl) === null,"INVALID_ROOT_CONTRACT");
    return registry.register(local);
  }
  // Selector aliases often describe one editor. Reject a second visible editor,
  // and recheck the original reference after async work and before dispatch.
  function assertDispatchComposer(element, signal, selectors, visible) {
    if (signal?.aborted) throw new DOMException("Aborted","AbortError");
    check(element && element.isConnected !== false,"COMPOSER_OR_SEND_CONTROL_CHANGED");
    for (const selector of selectors) {
      for (const node of root.document.querySelectorAll(selector)) {
        check(node === element || !visible(node,selector),"UI_CONTRACT_CHANGED");
      }
    }
  }
  root.ProviderSDK = Object.freeze({methods,assertDispatchComposer,validateDefinition,register,createConversationRoute:/* ROUTE_FACTORY */ null});
})(globalThis);
