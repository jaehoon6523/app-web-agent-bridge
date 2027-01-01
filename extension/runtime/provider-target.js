import { webProviderCatalog } from "./provider-catalog.js";

export const CHATGPT_WEB_TARGET_PROVIDER = webProviderCatalog.find(spec => spec.provider === "CHATGPT_WEB");
export const CLAUDE_WEB_TARGET_PROVIDER = webProviderCatalog.find(spec => spec.provider === "CLAUDE_WEB");

export function createWebTargetProviderRegistry(initialProviders = webProviderCatalog) {
  const providers = new Map();

  function register(spec) {
    if (!spec || typeof spec.provider !== "string" || !spec.provider
      || typeof spec.rootUrl !== "string" || !spec.rootUrl
      || !Array.isArray(spec.urlPatterns) || spec.urlPatterns.length === 0
      || typeof spec.canonicalize !== "function"
      || typeof spec.conversationIdFromUrl !== "function") {
      throw new TypeError("Invalid Web target provider spec.");
    }
    if (providers.has(spec.provider)) {
      throw new TypeError(`Web target provider ${spec.provider} is already registered.`);
    }
    if (spec.canonicalize(spec.rootUrl) !== spec.rootUrl
      || spec.conversationIdFromUrl(spec.rootUrl) !== null) {
      throw new TypeError(`${spec.provider} rootUrl is invalid.`);
    }
    for (const existing of providers.values()) {
      if (existing.canonicalize(spec.rootUrl) || spec.canonicalize(existing.rootUrl)) {
        throw new TypeError(`Web target provider URL space overlaps ${existing.provider}.`);
      }
    }
    const frozen = Object.freeze({
      provider:spec.provider,
      recovery:spec.recovery ?? "none",
      rootUrl:spec.rootUrl,
      urlPatterns:Object.freeze([...spec.urlPatterns]),
      canonicalize:spec.canonicalize,
      conversationIdFromUrl:spec.conversationIdFromUrl,
    });
    providers.set(frozen.provider, frozen);
    return frozen;
  }

  function provider(providerId) {
    return providers.get(providerId) ?? null;
  }

  function providerForUrl(value) {
    const matches = [...providers.values()].filter((spec) => spec.canonicalize(value) !== null);
    if (matches.length > 1) throw new TypeError("Web target URL matches more than one provider.");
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

  for (const spec of initialProviders) register(spec);
  return Object.freeze({ register, provider, providerForUrl, canonicalize, conversationIdFromUrl,
    list:() => Object.freeze([...providers.values()]) });
}

export const defaultWebTargetProviderRegistry = createWebTargetProviderRegistry();

export function resolveWebTargetProvider({
  provider = null,
  conversationUrl = null,
  registry = defaultWebTargetProviderRegistry,
} = {}) {
  const byId = provider === null ? null
    : typeof provider === "string" && provider ? registry.provider(provider) : null;
  if (provider !== null && !byId) return null;
  const byUrl = conversationUrl === null ? null : registry.providerForUrl(conversationUrl);
  if (conversationUrl !== null && !byUrl) return null;
  if (byId && byUrl && byId.provider !== byUrl.provider) return null;
  return byId ?? byUrl ?? registry.provider(CHATGPT_WEB_TARGET_PROVIDER.provider);
}

export function resolveStoredWebTargetProvider(state, registry = defaultWebTargetProviderRegistry) {
  return resolveWebTargetProvider({
    provider:typeof state?.webProvider === "string" && state.webProvider ? state.webProvider : null,
    conversationUrl:typeof state?.conversationUrl === "string" && state.conversationUrl ? state.conversationUrl : null,
    registry,
  });
}

export function matchExactWebConversationTabs(tabs, state, registry = defaultWebTargetProviderRegistry) {
  const provider = resolveStoredWebTargetProvider(state, registry);
  const expectedUrl = provider?.canonicalize(state?.conversationUrl);
  if (!provider || !expectedUrl || typeof state?.conversationId !== "string"
    || !state.conversationId || !Array.isArray(tabs)) {
    return Object.freeze({ status:"NEEDS_REBIND", tab:null });
  }
  const matches = tabs.filter((tab) => provider.canonicalize(tab?.url) === expectedUrl
    && provider.conversationIdFromUrl(tab?.url) === state.conversationId);
  if (matches.length === 0) return Object.freeze({ status:"NEEDS_REBIND", tab:null });
  if (matches.length > 1) return Object.freeze({ status:"AMBIGUOUS", tab:null });
  return Object.freeze({ status:"BOUND", tab:matches[0] });
}
