import { WebSessionAdapter } from "./session-adapter.js";
import { CHATGPT_WEB_PROVIDER, webProvidersForWorkflow } from "./provider-registry.js";

/**
 * One session per approved provider at server startup. Review eligibility is
 * checked separately by the reviewer router. The server closes all borrowers before releasing the transport.
 * @param {{transport?: any, chatGptSession?: any, responseTimeoutMs?: number}} [options]
 */
export function createReviewerWebProviderSessions({
  transport,
  chatGptSession = null,
  responseTimeoutMs = 300_000,
} = {}) {
  const primaryId = CHATGPT_WEB_PROVIDER.provider;
  if (chatGptSession != null && chatGptSession.runtimeIdentity?.provider !== primaryId) {
    throw Object.assign(
      new Error("The shared preparation session must match the primary provider."),
      { code:"REVIEWER_PROVIDER_MISMATCH" },
    );
  }
  const sessions = /** @type {Record<string, any>} */ (Object.create(null));
  for (const {provider} of webProvidersForWorkflow("plain")) {
    sessions[provider] = provider === primaryId && chatGptSession != null
      ? chatGptSession
      : new WebSessionAdapter({transport, provider, responseTimeoutMs});
  }
  return Object.freeze(sessions);
}
