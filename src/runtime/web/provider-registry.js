import { webProviderCatalog, validateWebWorkflows } from "../../domain/web-provider-catalog.js";

// Recovery proofs stay server-side. Unknown policies must not inherit legacy ID rules.
/** @type {Map<string, (input:any) => any>} */
const recoveryPolicies = new Map([
  ["none", (_input) => null],
  ["chatgpt-stable-pair", function resolveRecoveryMessageIdentity({id, identity, contentScriptInstanceId}) {
    if (typeof id !== "string" || !id || id.length > 256 || /[\u0000-\u001f\u007f]/u.test(id)) return null;
    if (identity?.kind === "PROVIDER_STABLE" && identity.id === id && identity.provider === "CHATGPT_WEB"
      && identity.contentScriptInstanceId === contentScriptInstanceId) {
      return {id, kind:"PROVIDER_STABLE", source:identity.source ?? "PROVIDER_CONTRACT",
        provider:"CHATGPT_WEB", contentScriptInstanceId};
    }
    if (!identity && /^[a-f0-9-]{36}$/u.test(id)) return {id, kind:"PROVIDER_STABLE",
      source:"LEGACY_CHATGPT_MESSAGE_ID", provider:"CHATGPT_WEB", contentScriptInstanceId};
    return null;
  }],
]);
function pairResolver(provider, legacy) {
  return function resolveRecoveryMessageIdentity({id, identity, contentScriptInstanceId}) {
    if (typeof contentScriptInstanceId !== "string" || !contentScriptInstanceId) return null;
    if (typeof id !== "string" || !id || id.length > 256 || /[\u0000-\u001f\u007f]/u.test(id)) return null;
    if (identity?.kind === "PROVIDER_STABLE" && identity.id === id && identity.provider === provider
      && identity.contentScriptInstanceId === contentScriptInstanceId) {
      return {id, kind:"PROVIDER_STABLE", source:identity.source ?? "PROVIDER_CONTRACT",
        provider, contentScriptInstanceId};
    }
    if (identity?.kind === "DOCUMENT_LOCAL" && identity.id === id && identity.provider === provider
      && identity.contentScriptInstanceId === contentScriptInstanceId) {
      return {id, kind:"DOCUMENT_LOCAL", source:identity.source ?? "DOCUMENT_SCOPE",
        provider, contentScriptInstanceId, matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"};
    }
    // Historic Claude attempts stored only the ephemeral DOM ID. Keep it as a
    // hint; the recovery path must still prove exact prompt/body/role/order.
    if (legacy && !identity) return {id, kind:"DOCUMENT_LOCAL", source:"LEGACY_ATTEMPT_ID_HINT",
      provider, contentScriptInstanceId, matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"};
    return null;
  };
}

export function serverProviderSpecs(catalog) {
  return Object.freeze(catalog.map(entry => {
    const resolveRecoveryMessageIdentity = ["exact-pair","claude-pair"].includes(entry.recovery)
      ? pairResolver(entry.provider, entry.recovery === "claude-pair" && entry.provider === "CLAUDE_WEB")
      : recoveryPolicies.get(entry.recovery);
    if (!resolveRecoveryMessageIdentity) throw new TypeError("Unsupported recovery policy");
    return Object.freeze({...entry,resolveRecoveryMessageIdentity});
  }));
}
const approvedProviders = serverProviderSpecs(webProviderCatalog);
export const CHATGPT_WEB_PROVIDER = approvedProviders.find(spec => spec.provider === "CHATGPT_WEB");
export const CLAUDE_WEB_PROVIDER = approvedProviders.find(spec => spec.provider === "CLAUDE_WEB");

function validateProviderSpec(spec) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw new TypeError("Web conversation provider spec must be an object.");
  }
  if (typeof spec.provider !== "string" || !spec.provider) {
    throw new TypeError("Web conversation provider must have a non-empty provider ID.");
  }
  if (typeof spec.rootUrl !== "string" || !spec.rootUrl) {
    throw new TypeError(`${spec.provider} must define a rootUrl.`);
  }
  if (typeof spec.canonicalize !== "function" || typeof spec.conversationIdFromUrl !== "function") {
    throw new TypeError(`${spec.provider} must define canonicalize and conversationIdFromUrl functions.`);
  }
  if (spec.canonicalize(spec.rootUrl) !== spec.rootUrl) {
    throw new TypeError(`${spec.provider} rootUrl must already be canonical.`);
  }
  if (spec.conversationIdFromUrl(spec.rootUrl) !== null) {
    throw new TypeError(`${spec.provider} rootUrl must not resolve to a conversation ID.`);
  }
}

export function createWebConversationProviderRegistry(initialProviders = approvedProviders) {
  const providers = new Map();

  function register(spec) {
    validateProviderSpec(spec);
    if (providers.has(spec.provider)) {
      throw new TypeError(`Web conversation provider ${spec.provider} is already registered.`);
    }
    for (const existing of providers.values()) {
      if (existing.canonicalize(spec.rootUrl) || spec.canonicalize(existing.rootUrl)) {
        throw new TypeError(`Web conversation provider URL space overlaps ${existing.provider}.`);
      }
    }
    // Registration for URL recognition alone must not grant execution.
    const workflows = spec.enabledWorkflows === undefined ? [] : spec.enabledWorkflows;
    const frozen = Object.freeze({
      provider:spec.provider,
      recovery:spec.recovery ?? "none",
      enabledWorkflows:validateWebWorkflows(workflows),
      rootUrl:spec.rootUrl,
      canonicalize:spec.canonicalize,
      conversationIdFromUrl:spec.conversationIdFromUrl,
      resolveRecoveryMessageIdentity:typeof spec.resolveRecoveryMessageIdentity === "function"
        ? spec.resolveRecoveryMessageIdentity
        : recoveryPolicies.get("none"),
    });
    providers.set(frozen.provider, frozen);
    return frozen;
  }

  function provider(providerId) {
    return providers.get(providerId) ?? null;
  }

  function providerForUrl(value) {
    const matches = [...providers.values()].filter((spec) => spec.canonicalize(value) !== null);
    if (matches.length > 1) {
      throw new TypeError("Web conversation URL matches more than one provider.");
    }
    return matches[0] ?? null;
  }

  function canonicalize(value, providerId = null) {
    const spec = providerId ? provider(providerId) : providerForUrl(value);
    return spec?.canonicalize(value) ?? null;
  }

  function conversationIdFromUrl(value, providerId = null) {
    const spec = providerId ? provider(providerId) : providerForUrl(value);
    return spec?.conversationIdFromUrl(value) ?? null;
  }

  function isRootUrl(value, providerId = null) {
    const spec = providerId ? provider(providerId) : providerForUrl(value);
    return Boolean(spec && spec.canonicalize(value) === spec.rootUrl
      && spec.conversationIdFromUrl(value) === null);
  }

  for (const spec of initialProviders) register(spec);

  return Object.freeze({
    register,
    provider,
    providerForUrl,
    canonicalize,
    conversationIdFromUrl,
    isRootUrl,
    list:() => Object.freeze([...providers.values()]),
  });
}

export const defaultWebConversationProviderRegistry = createWebConversationProviderRegistry();
export const registerWebConversationProvider = (spec) => defaultWebConversationProviderRegistry.register(spec);
export const webConversationProvider = (providerId) => defaultWebConversationProviderRegistry.provider(providerId);
export const webConversationProviderForUrl = (value) => defaultWebConversationProviderRegistry.providerForUrl(value);
export const canonicalWebConversationUrl = (value, providerId = null) =>
  defaultWebConversationProviderRegistry.canonicalize(value, providerId);
export const extractWebConversationId = (value, providerId = null) =>
  defaultWebConversationProviderRegistry.conversationIdFromUrl(value, providerId);
export const isWebProviderRootUrl = (value, providerId = null) =>
  defaultWebConversationProviderRegistry.isRootUrl(value, providerId);

export function webProvidersForWorkflow(workflow) {
  return defaultWebConversationProviderRegistry.list().filter(spec => spec.enabledWorkflows.includes(workflow));
}
