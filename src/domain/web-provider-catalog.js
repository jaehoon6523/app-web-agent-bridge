// Shared, pure catalog. Run npm run providers:sync after editing approved entries.
// The browser copy is generated because an extension cannot import outside its package.
import { approved } from "./approved-web-providers.js";

export function validateWebWorkflows(workflows) {
  if (!Array.isArray(workflows) || workflows.some(id => id !== "plain" && id !== "review")
    || new Set(workflows).size !== workflows.length
    || (workflows.includes("review") && !workflows.includes("plain"))) {
    throw new TypeError("Invalid provider workflow grants. Review requires plain.");
  }
  return Object.freeze([...workflows]);
}

// Self-contained: the SDK embeds this same function in classic content scripts.
export function createConversationRoute(rootUrl, route, grammar) {
  const root = new URL(rootUrl);
  const alphabet = /^[A-Za-z0-9_-]+$/u;
  const invalid = () => { throw new TypeError("Invalid conversation ID grammar"); };
  if (root.protocol !== "https:" || root.port || root.hostname.includes("*")
    || rootUrl !== root.origin + root.pathname || (root.pathname !== "/" && root.pathname.endsWith("/"))
    || typeof route !== "string" || !/^\/[a-zA-Z0-9_-]+\/$/u.test(route)
    || !grammar || typeof grammar !== "object" || Array.isArray(grammar)
    || Object.keys(grammar).some(k => !["alphabet","first","minLength","maxLength"].includes(k))) invalid();
  const {alphabet:chars, first = chars, minLength, maxLength} = grammar;
  if (typeof chars !== "string" || chars.length > 64 || !alphabet.test(chars)
    || typeof first !== "string" || first.length > 64 || !alphabet.test(first)
    || [...first].some(c => !chars.includes(c))
    || !Number.isSafeInteger(minLength) || !Number.isSafeInteger(maxLength)
    || minLength < 1 || minLength > maxLength || maxLength > 2048) invalid();
  const valid = id => id.length >= minLength && id.length <= maxLength
    && first.includes(id[0]) && [...id].every(c => chars.includes(c));
  if (root.pathname.startsWith(route) && valid(root.pathname.slice(route.length))) invalid();
  function canonicalizeUrl(value) {
    if (typeof value !== "string") return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.origin !== root.origin || url.username || url.password) return null;
    if (url.pathname === root.pathname) return rootUrl;
    return url.pathname.startsWith(route) && valid(url.pathname.slice(route.length))
      ? root.origin + url.pathname : null;
  }
  function conversationIdFromUrl(value) {
    const url = canonicalizeUrl(value);
    return url && url !== rootUrl ? url.slice(root.origin.length + route.length) : null;
  }
  return Object.freeze({canonicalizeUrl, conversationIdFromUrl});
}

// Embedded unchanged in the classic content script for built-in Pages.
export function catalogPageRoute(rootUrl, route, idGrammar = "segment", declared = null) {
  const root = new URL(rootUrl);
  const validId = id => idGrammar === "lower-alnum-3-16" ? /^[a-z][a-z0-9]{2,15}$/u.test(id)
    : idGrammar === "slug" ? /^[A-Za-z0-9_-]+$/u.test(id) : !!id && !id.includes("/") && (idGrammar !== "raw-segment" || !id.includes("%"));
  function canonicalize(value) {
    if (declared) return declared.canonicalizeUrl(value);
    if (typeof value !== "string" || !value) return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.origin !== root.origin || url.username || url.password) return null;
    try { if (url.pathname.split("/").some(part => decodeURIComponent(part).includes("/"))) return null; }
    catch { return null; }
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/u,"") : url.pathname;
    const result = root.origin + path;
    if (result === rootUrl || route === "legacy-thread") return result;
    return path.startsWith(route) && validId(path.slice(route.length)) ? result : null;
  }
  function conversationIdFromUrl(value) {
    if (declared) return declared.conversationIdFromUrl(value);
    const url = canonicalize(value);
    if (!url || url === rootUrl) return null;
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const marker = route === "legacy-thread" ? Math.max(parts.lastIndexOf("c"),parts.lastIndexOf("uc")) : 0;
    if (marker < 0 || !parts[marker+1]) return null;
    try {
      const id = decodeURIComponent(parts[marker+1]);
      return route === "legacy-thread" && /^(?:WEB|local-chatgpt):/iu.test(id) ? null : id;
    } catch { return null; }
  }
  return Object.freeze({canonicalizeUrl:canonicalize, conversationIdFromUrl});
}

export function createWebProviderCatalog(entries) {
  const ids = new Set(), origins = new Set();
  return Object.freeze(entries.map(entry => {
    const {provider, rootUrl, route, scripts, recovery = "none", idGrammar = "segment"} = entry;
    const root = new URL(rootUrl);
    const declared = typeof idGrammar === "object" ? createConversationRoute(rootUrl, route, idGrammar) : null;
    if (typeof provider !== "string" || !/^[A-Z][A-Z0-9_]*_WEB$/u.test(provider) || ids.has(provider)
      || (entry.sharedContentGroup === true && recovery === "none")
      || root.protocol !== "https:" || root.port || root.hostname.includes("*") || origins.has(root.origin)
      || rootUrl !== root.origin + root.pathname || (root.pathname !== "/" && root.pathname.endsWith("/"))
      || typeof route !== "string" || (route !== "legacy-thread" && !/^\/[a-zA-Z0-9_-]+\/$/u.test(route))
      || (!declared && !["segment","raw-segment","lower-alnum-3-16","slug"].includes(idGrammar))
      || !Array.isArray(scripts) || !scripts.length || scripts.some(s => typeof s !== "string"
        || !/^runtime\/(?:providers\/)?[\w-]+\.js$/u.test(s))) {
      throw new TypeError("Invalid or conflicting provider catalog entry: " + provider);
    }
    if ((recovery === "chatgpt-stable-pair" && provider !== "CHATGPT_WEB")
      || (recovery === "claude-pair" && provider !== "CLAUDE_WEB")
      || !["none","chatgpt-stable-pair","claude-pair","exact-pair"].includes(recovery)) {
      throw new TypeError("Invalid recovery policy for " + provider);
    }
    ids.add(provider);
    origins.add(root.origin);
    const {canonicalizeUrl:canonicalize,conversationIdFromUrl} = catalogPageRoute(rootUrl,route,idGrammar,declared);
    return Object.freeze({provider,rootUrl,recovery,canonicalize,conversationIdFromUrl,
      sharedContentGroup:entry.sharedContentGroup === true,
      enabledWorkflows:validateWebWorkflows(entry.enabledWorkflows),
      urlPatterns:Object.freeze([root.origin+"/*"]),scripts:Object.freeze([...scripts])});
  }));
}

export const webProviderCatalog = createWebProviderCatalog(approved);
