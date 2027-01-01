import { pendingReloadDigest } from "./reload-preservation.js";
import { resolveWebTargetProvider } from "./provider-target.js";
import { validateLocalControllerUrl } from "./conversation.js";
import { assertStrongExtensionSharedSecret } from "./hmac.js";

export const DEFAULT_EXTENSION_CONFIG = Object.freeze({
  controllerUrl: "ws://127.0.0.1:8787/ws/extension",
  sharedSecret: "",
  extensionIdentity: "",
  lastBoundSessionId: null,
  lastBoundRunId: null,
  webProvider: null,
  conversationUrl: null,
  conversationId: null,
  tabId: null,
  windowId: null,
  documentId: null,
  frameId: null,
  currentDeliveryId: null,
  sentPrefix: null,
  sentPrefixTruncated: false,
  completedDelivery: null,
  lastAcknowledgedDelivery: null,
  acknowledgedDeliveries: [],
  lastDeliveryDiscard: null,
  invalidDeliveryArchives: {},
  deliveryScopes: {},
  lastActiveWebTarget: null,
  lastObservedUserMessageId: null,
  lastObservedAssistantMessageId: null,
  bindingError: null,
  bindingStatus: "NEEDS_REBIND",
});

const STORED_KEYS = Object.freeze(Object.keys(DEFAULT_EXTENSION_CONFIG));
const LEGACY_STORED_KEYS = Object.freeze(["lastActiveChatGptTarget"]);
const CONTROLLER_ARCHIVES_KEY = "inactiveControllerStates";
const BINDING_STATUSES = new Set(["ROOT_READY", "BOUND", "NEEDS_REBIND", "AUTH_REQUIRED", "AMBIGUOUS"]);
const MAX_ACKNOWLEDGED_DELIVERIES = 16;

export class ExtensionStateError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = "ExtensionStateError";
    this.code = code;
    this.details = details;
  }
}

export function isLegacyBridgeTestDelivery(state) {
  return /^manual_session_\d+$/u.test(state?.lastBoundSessionId ?? "")
    && /^manual_run_\d+$/u.test(state?.lastBoundRunId ?? "")
    && /^turn_\d+$/u.test(state?.currentDeliveryId ?? "");
}

function nullableString(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function nullableInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function normalizeAcknowledgedDeliveries(value) {
  if (!Array.isArray(value)) return [];
  const entries = new Map();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const deliveryId = nullableString(item.deliveryId), sessionId = nullableString(item.sessionId);
    const runId = nullableString(item.runId), conversationUrl = nullableString(item.conversationUrl);
    if (!deliveryId || !sessionId || !runId || !conversationUrl) continue;
    entries.delete(deliveryId);
    const provider = resolveWebTargetProvider({conversationUrl});
    entries.set(deliveryId, {
      deliveryId, sessionId, runId, conversationUrl,
      conversationId:nullableString(item.conversationId) ?? provider?.conversationIdFromUrl(conversationUrl) ?? null,
      at:typeof item.at === "string" && item.at ? item.at : new Date(0).toISOString(),
    });
  }
  return [...entries.values()].slice(-MAX_ACKNOWLEDGED_DELIVERIES);
}
const SCOPE_BINDING_KEYS = ["lastBoundRunId", "webProvider", "conversationUrl", "conversationId", "tabId", "windowId", "documentId", "frameId"];
function deliveryScope(state) {
  return Object.fromEntries([...SCOPE_BINDING_KEYS, "currentDeliveryId", "sentPrefix", "sentPrefixTruncated", "completedDelivery",
    "lastObservedUserMessageId", "lastObservedAssistantMessageId"].map(key => [key, structuredClone(state[key])]));
}

function sharesDeliveryTarget(slot, target) {
  if (slot.tabId !== null && slot.tabId === target.tabId) return true;
  // Separate start tabs share a URL before either has a conversation ID.
  return slot.conversationUrl !== null && slot.conversationUrl === target.conversationUrl
    && (target.bindingStatus !== "ROOT_READY" || slot.tabId === null || target.tabId === null);
}

function normalizeDeliveryScopes(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const scopes = {};
  for (const [sessionId, slot] of Object.entries(value)) {
    if (!nullableString(sessionId) || !slot || typeof slot !== "object" || Array.isArray(slot)) continue;
    const currentDeliveryId = nullableString(slot.currentDeliveryId);
    if (currentDeliveryId === null) continue;
    scopes[sessionId] = {
      ...Object.fromEntries(SCOPE_BINDING_KEYS.map(key => [key, ["tabId", "windowId", "frameId"].includes(key)
        ? nullableInteger(slot[key]) : nullableString(slot[key])])),
      currentDeliveryId,
      ...(slot.sentPrefix ? {sentPrefix:nullableString(slot.sentPrefix),sentPrefixTruncated:slot.sentPrefixTruncated === true} : {}),
      completedDelivery: slot.completedDelivery && typeof slot.completedDelivery === "object"
        ? structuredClone(slot.completedDelivery) : null,
      lastObservedUserMessageId: nullableString(slot.lastObservedUserMessageId),
      lastObservedAssistantMessageId: nullableString(slot.lastObservedAssistantMessageId),
    };
  }
  return scopes;
}

function normalizeActiveTarget(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const tabId = nullableInteger(value.tabId), windowId = nullableInteger(value.windowId);
  const documentId = nullableString(value.documentId), frameId = nullableInteger(value.frameId);
  const conversationUrl = nullableString(value.conversationUrl);
  const provider = conversationUrl === null ? null : resolveWebTargetProvider({
    provider:nullableString(value.provider),
    conversationUrl,
  });
  const conversationId = nullableString(value.conversationId);
  if (tabId === null || windowId === null || documentId === null || frameId !== 0
    || !provider || provider.canonicalize(conversationUrl) !== conversationUrl
    || (conversationId === null ? conversationUrl !== provider.rootUrl
      : provider.conversationIdFromUrl(conversationUrl) !== conversationId)) return null;
  return { provider:provider.provider, tabId, windowId, documentId, frameId, conversationUrl, conversationId,
    observedAt:Number.isFinite(value.observedAt) ? value.observedAt : 0 };
}

export function normalizeExtensionState(value = {}) {
  const conversationUrl = nullableString(value.conversationUrl);
  const bindingProvider = conversationUrl === null ? null : resolveWebTargetProvider({
    provider:nullableString(value.webProvider),
    conversationUrl,
  });
  const state = {
    controllerUrl: typeof value.controllerUrl === "string" && value.controllerUrl.length > 0
      ? value.controllerUrl
      : DEFAULT_EXTENSION_CONFIG.controllerUrl,
    sharedSecret: typeof value.sharedSecret === "string" ? value.sharedSecret : "",
    extensionIdentity: typeof value.extensionIdentity === "string" ? value.extensionIdentity : "",
    lastBoundSessionId: nullableString(value.lastBoundSessionId),
    lastBoundRunId: nullableString(value.lastBoundRunId),
    webProvider: bindingProvider?.provider ?? null,
    conversationUrl,
    conversationId: nullableString(value.conversationId),
    tabId: nullableInteger(value.tabId),
    windowId: nullableInteger(value.windowId),
    documentId: nullableString(value.documentId),
    frameId: nullableInteger(value.frameId),
    currentDeliveryId: nullableString(value.currentDeliveryId),
    sentPrefixTruncated: Boolean(value.currentDeliveryId && value.sentPrefix && value.sentPrefixTruncated === true),
    sentPrefix: value.currentDeliveryId ? nullableString(value.sentPrefix) : null,
    completedDelivery: value.completedDelivery && typeof value.completedDelivery === "object"
      ? structuredClone(value.completedDelivery) : null,
    lastAcknowledgedDelivery: value.lastAcknowledgedDelivery && typeof value.lastAcknowledgedDelivery === "object"
      ? structuredClone(value.lastAcknowledgedDelivery) : null,
    acknowledgedDeliveries: normalizeAcknowledgedDeliveries(value.acknowledgedDeliveries
      ?? (value.lastAcknowledgedDelivery ? [value.lastAcknowledgedDelivery] : [])),
    lastDeliveryDiscard: value.lastDeliveryDiscard && typeof value.lastDeliveryDiscard === "object"
      ? structuredClone(value.lastDeliveryDiscard) : null,
    invalidDeliveryArchives: structuredClone(value.invalidDeliveryArchives ?? {}),
    deliveryScopes: normalizeDeliveryScopes(value.deliveryScopes),
    lastActiveWebTarget: normalizeActiveTarget(
      value.lastActiveWebTarget !== undefined ? value.lastActiveWebTarget : value.lastActiveChatGptTarget,
    ),
    lastObservedUserMessageId: nullableString(value.lastObservedUserMessageId),
    lastObservedAssistantMessageId: nullableString(value.lastObservedAssistantMessageId),
    bindingError: nullableString(value.bindingError),
    bindingStatus: BINDING_STATUSES.has(value.bindingStatus)
      ? value.bindingStatus
      : "NEEDS_REBIND",
  };
  if (
    ["BOUND", "ROOT_READY"].includes(state.bindingStatus)
    && (
      state.webProvider === null
      || state.tabId === null
      || state.windowId === null
      || state.conversationUrl === null
      || state.documentId === null
      || state.frameId !== 0
      || (state.bindingStatus === "BOUND" && state.conversationId === null)
      || (state.bindingStatus === "ROOT_READY" && (state.conversationUrl !== bindingProvider?.rootUrl || state.conversationId !== null))
      || state.lastBoundSessionId === null
      || state.lastBoundRunId === null
    )
  ) {
    state.bindingStatus = "NEEDS_REBIND";
  }
  return Object.freeze(state);
}

export function createExtensionStateStore(storageArea) {
  if (!storageArea || typeof storageArea.get !== "function" || typeof storageArea.set !== "function") {
    throw new TypeError("A chrome.storage-compatible area is required");
  }
  let mutationQueue = Promise.resolve();
  const sameActiveTarget = (current, expected) => current === expected
    || Boolean(current && expected && Object.keys(current).length === Object.keys(expected).length
      && Object.entries(current).every(([key, value]) => Object.hasOwn(expected, key) && expected[key] === value));

  async function readStoredState() {
    const stored = await storageArea.get([...STORED_KEYS, ...LEGACY_STORED_KEYS]);
    return normalizeExtensionState(stored);
  }

  async function readControllerArchives() {
    const stored = await storageArea.get([CONTROLLER_ARCHIVES_KEY]);
    return stored[CONTROLLER_ARCHIVES_KEY] ?? {};
  }

  function mutate(operation) {
    const result = mutationQueue.then(operation, operation);
    mutationQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  return Object.freeze({
    async read() {
      await mutationQueue;
      return readStoredState();
    },
    async getAcknowledgedDelivery(deliveryId) {
      if (typeof deliveryId !== "string" || !deliveryId) return null;
      await mutationQueue;
      const state = await readStoredState();
      const entry = state.acknowledgedDeliveries.find(item => item.deliveryId === deliveryId);
      return entry ? structuredClone(entry) : null;
    },
    async ensureIdentity(randomUuid) {
      return mutate(async () => {
        const current = await readStoredState();
        if (current.extensionIdentity) return current.extensionIdentity;
        const extensionIdentity = randomUuid();
        if (typeof extensionIdentity !== "string" || !extensionIdentity.trim()) {
          throw new TypeError("Generated extension identity must be a non-empty string");
        }
        const next = normalizeExtensionState({ ...current, extensionIdentity });
        await storageArea.set(next);
        return next.extensionIdentity;
      });
    },
    async selectController(url, submittedSecret) {
      const controllerUrl = validateLocalControllerUrl(url);
      return mutate(async () => {
        const current = await readStoredState();
        let currentUrl;
        try { currentUrl = validateLocalControllerUrl(current.controllerUrl); }
        catch { currentUrl = current.controllerUrl; }
        const archives = await readControllerArchives();
        const sameController = currentUrl === controllerUrl;
        const target = sameController ? current : archives[controllerUrl];
        const sharedSecret = submittedSecret || target?.sharedSecret || "";
        assertStrongExtensionSharedSecret(sharedSecret);
        const next = normalizeExtensionState({
          ...target, controllerUrl, sharedSecret, extensionIdentity: current.extensionIdentity,
        });
        if (sameController) {
          await storageArea.set(next);
        } else {
          const parked = { ...archives, [currentUrl]: current };
          delete parked[controllerUrl];
          await storageArea.set({ ...next, [CONTROLLER_ARCHIVES_KEY]: parked });
        }
        return next;
      });
    },
    async update(patch) {
      if (patch === null || typeof patch !== "object" || Array.isArray(patch)) {
        throw new TypeError("Extension state patch must be an object");
      }
      for (const key of Object.keys(patch)) {
        if (!STORED_KEYS.includes(key)) throw new TypeError(`Unsupported extension state key: ${key}`);
      }
      return mutate(async () => {
        const next = normalizeExtensionState({
          ...(await readStoredState()),
          ...structuredClone(patch),
        });
        await storageArea.set(next);
        return next;
      });
    },
    async reserveDelivery(deliveryId, sentPrefix = null, sentPrefixTruncated = false) {
      if (sentPrefix !== null && (typeof sentPrefix !== "string" || new TextEncoder().encode(sentPrefix).length > 64))
        throw new ExtensionStateError("INVALID_MESSAGE_PREFIX", "Invalid query message prefix.");
      if (typeof deliveryId !== "string" || deliveryId.trim().length === 0) {
        throw new ExtensionStateError("INVALID_DELIVERY_ID", "Delivery ID must be a non-empty string.");
      }
      return mutate(async () => {
        const current = await readStoredState();
        const archives = await readControllerArchives();
        for (const parked of Object.values(archives)) {
          const owners = Object.values(parked.deliveryScopes ?? {});
          if (parked.currentDeliveryId) owners.push(parked);
          if (owners.some(slot => slot.currentDeliveryId === deliveryId || sharesDeliveryTarget(slot, current))) {
            throw new ExtensionStateError("RECOVERY_REQUIRED", "An unresolved delivery from another controller owns this target.");
          }
        }
        if (Object.values(current.deliveryScopes).some(slot => slot.currentDeliveryId === deliveryId || sharesDeliveryTarget(slot, current))) {
          throw new ExtensionStateError("RECOVERY_REQUIRED", "Another session owns an unresolved delivery on this target.");
        }
        if (current.currentDeliveryId !== null) {
          throw new ExtensionStateError(
            "DELIVERY_ALREADY_RESERVED",
            "A Web delivery is already reserved and requires acknowledgement or recovery.",
            { currentDeliveryId: current.currentDeliveryId },
          );
        }
        const next = normalizeExtensionState({ ...current, currentDeliveryId: deliveryId, sentPrefix, sentPrefixTruncated, completedDelivery: null });
        await storageArea.set(next);
        return next;
      });
    },
    async clearActiveWebTarget(tabId, expectedTarget) {
      return mutate(async () => {
        const current = await readStoredState();
        if (current.lastActiveWebTarget?.tabId !== tabId
          || (expectedTarget && !sameActiveTarget(current.lastActiveWebTarget, expectedTarget))) return;
        await storageArea.set(normalizeExtensionState({ ...current, lastActiveWebTarget:null }));
      });
    },
    async updateIf(expected, patch) {
      for (const key of [...Object.keys(expected), ...Object.keys(patch)]) {
        if (!STORED_KEYS.includes(key)) throw new TypeError(`Unsupported extension state key: ${key}`);
      }
      return mutate(async () => {
        const current = await readStoredState();
        if (Object.entries(expected).some(([key, value]) => key === "lastActiveWebTarget"
          ? !sameActiveTarget(current[key], value)
          : ["deliveryScopes", "completedDelivery", "invalidDeliveryArchives",
          "lastAcknowledgedDelivery", "acknowledgedDeliveries", "lastDeliveryDiscard"].includes(key)
          ? JSON.stringify(current[key]) !== JSON.stringify(value) : current[key] !== value)) {
          throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The persisted owner changed; inspect it again.");
        }
        const next = normalizeExtensionState({ ...current, ...structuredClone(patch) });
        await storageArea.set(next);
        return next;
      });
    },
    async bindSession(patch, expectedBinding = null) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch)
        || typeof patch.lastBoundSessionId !== "string" || !patch.lastBoundSessionId.trim()
        || typeof patch.lastBoundRunId !== "string" || !patch.lastBoundRunId.trim()) {
        throw new ExtensionStateError("INVALID_SESSION_BINDING", "A session and run are required to commit a binding.");
      }
      for (const key of Object.keys(patch)) {
        if (!STORED_KEYS.includes(key)) throw new TypeError(`Unsupported extension state key: ${key}`);
      }
      return mutate(async () => {
        const current = await readStoredState();
        const deliveryScopes = structuredClone(current.deliveryScopes);
        if (expectedBinding && [...SCOPE_BINDING_KEYS,"lastBoundSessionId","currentDeliveryId","deliveryScopes",
          "completedDelivery","lastAcknowledgedDelivery","lastDeliveryDiscard","bindingStatus"].some(key =>
          JSON.stringify(current[key]) !== JSON.stringify(expectedBinding[key]))) {
          throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The binding changed during reviewer preparation.");
        }
        const changingSession = current.lastBoundSessionId !== patch.lastBoundSessionId;
        if (changingSession && current.currentDeliveryId && (!current.lastBoundSessionId
          || Object.hasOwn(deliveryScopes,current.lastBoundSessionId)
          || Object.values(deliveryScopes).some(slot => slot.currentDeliveryId === current.currentDeliveryId))) {
          throw new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "Cannot displace an unidentifiable or duplicate owner.");
        }
        if (patch.bindingStatus === "ROOT_READY" && (
          (current.currentDeliveryId && (!changingSession || !current.lastBoundSessionId || sharesDeliveryTarget(current, patch)))
          || Object.entries(deliveryScopes).some(([sessionId, slot]) =>
            sessionId === patch.lastBoundSessionId || sharesDeliveryTarget(slot, patch)))) {
          throw new ExtensionStateError("WEB_SESSION_BUSY", "This session or start tab owns an unresolved delivery.");
        }
        if (!changingSession && current.currentDeliveryId && current.lastBoundRunId !== patch.lastBoundRunId) {
          throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "An unresolved delivery cannot be reassigned to another run.");
        }
        if (changingSession && current.lastBoundSessionId && current.currentDeliveryId) {
          deliveryScopes[current.lastBoundSessionId] = deliveryScope(current);
        }
        const nextSlot = changingSession ? deliveryScopes[patch.lastBoundSessionId] ?? null : null;
        if (nextSlot?.lastBoundRunId && (nextSlot.lastBoundRunId !== patch.lastBoundRunId
          || nextSlot.conversationUrl !== patch.conversationUrl)) {
          throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The parked delivery belongs to a different run or conversation.");
        }
        if (changingSession) delete deliveryScopes[patch.lastBoundSessionId];
        const next = normalizeExtensionState({
          ...current,
          ...structuredClone(patch),
          deliveryScopes,
          ...(changingSession ? {
            currentDeliveryId: nextSlot?.currentDeliveryId ?? null,
            sentPrefix: nextSlot?.sentPrefix ?? null, sentPrefixTruncated:nextSlot?.sentPrefixTruncated === true,
            completedDelivery: nextSlot?.completedDelivery ?? null,
            lastObservedUserMessageId: nextSlot?.lastObservedUserMessageId ?? null,
            lastObservedAssistantMessageId: nextSlot?.lastObservedAssistantMessageId ?? null,
          } : {}),
        });
        await storageArea.set(next);
        return next;
      });
    },
    async selectDeliveryScope({ sessionId, deliveryId, savedResponse, expectedParked }) {
      return mutate(async () => {
        const current = await readStoredState(), slot = current.deliveryScopes[sessionId];
        if (!slot || slot.currentDeliveryId !== deliveryId) throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The parked delivery changed.");
        if (!slot.lastBoundRunId || !slot.conversationUrl) throw new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "This older scope lacks binding metadata. Recover its exact session from the controller first.");
        if (expectedParked) {
          const expectedSlot = expectedParked.slot ?? {};
          const activeScopes = Object.entries(current.deliveryScopes).filter(([, value]) => value?.currentDeliveryId);
          if (current.currentDeliveryId !== null || current.completedDelivery !== null
            || current.lastBoundSessionId !== expectedParked.maintenanceSessionId
            || current.lastBoundRunId !== expectedParked.maintenanceRunId
            || current.webProvider !== expectedParked.provider
            || current.extensionIdentity !== expectedParked.extensionIdentity
            || current.bindingStatus !== "ROOT_READY"
            || current.conversationUrl !== expectedParked.maintenanceRootUrl
            || current.conversationId !== null
            || (!expectedParked.handoff && (activeScopes.length !== 1 || activeScopes[0][0] !== sessionId))
            || slot.lastBoundRunId !== expectedParked.runId || slot.webProvider !== expectedParked.provider
            || slot.conversationUrl !== expectedParked.conversationUrl
            || slot.conversationId !== expectedParked.conversationId
            || slot.tabId !== expectedSlot.tabId || slot.windowId !== expectedSlot.windowId
            || slot.documentId !== expectedSlot.documentId || slot.frameId !== expectedSlot.frameId
            || slot.completedDelivery !== null || slot.currentDeliveryId !== deliveryId) {
            throw new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "The parked delivery no longer matches its recorded owner or maintenance scope.");
          }
        }
        if (savedResponse) {
          const { completedDelivery: completed } = slot;
          const binding = completed?.binding;
          if (current.currentDeliveryId !== null || slot.lastBoundRunId !== savedResponse.runId
            || slot.conversationUrl !== savedResponse.conversationUrl || slot.conversationId !== savedResponse.conversationId
            || completed?.turnId !== deliveryId || binding?.sessionId !== sessionId || binding?.runId !== slot.lastBoundRunId
            || binding?.conversationUrl !== slot.conversationUrl || binding?.conversationId !== slot.conversationId
            || binding?.tabId !== slot.tabId || binding?.documentId !== slot.documentId || binding?.frameId !== slot.frameId
            || completed.evidence?.userMessageId !== savedResponse.userMessageId
            || completed.evidence?.assistantMessageId !== savedResponse.assistantMessageId || typeof completed.rawText !== "string") {
            throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The parked response owner changed.");
          }
          const bytes = new TextEncoder().encode(completed.rawText);
          const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
          if (bytes.length !== savedResponse.fingerprint?.bytes || sha256 !== savedResponse.fingerprint?.sha256) {
            throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The parked response bytes changed.");
          }
        }
        const deliveryScopes = structuredClone(current.deliveryScopes);
        if (current.currentDeliveryId && current.lastBoundSessionId) deliveryScopes[current.lastBoundSessionId] = deliveryScope(current);
        delete deliveryScopes[sessionId];
        const next = normalizeExtensionState({ ...current, ...slot, sentPrefix:slot.sentPrefix ?? null, sentPrefixTruncated:slot.sentPrefixTruncated === true, deliveryScopes, lastBoundSessionId: sessionId,
          bindingStatus: "AMBIGUOUS", bindingError: "PENDING_DELIVERY_SELECTED: Inspect the selected delivery before recovery." });
        const handoff = expectedParked?.handoff;
        if (handoff && (current.webProvider !== "CHATGPT_WEB"
          || current.lastBoundSessionId !== `web_maintenance_${current.lastBoundRunId}`
          || !/^query_[a-f0-9-]{36}$/u.test(next.lastBoundRunId)
          || !/^plain_turn_[a-f0-9-]{36}$/u.test(deliveryId)
          || current.tabId === next.tabId || current.windowId !== next.windowId
          || Object.keys(deliveryScopes).length !== handoff.protectedCount
          || !handoff.parkedSha256 || !handoff.originalSha256
          || await pendingReloadDigest(current) !== handoff.parkedSha256
          || await pendingReloadDigest(next) !== handoff.originalSha256)) {
          throw new ExtensionStateError("HANDOFF_DIGEST_MISMATCH", "The protected delivery set cannot be restored exactly.");
        }
        await storageArea.set(next); return next;
      });
    },
    async clearDelivery(deliveryId, sessionId = null, expected) {
      if (typeof deliveryId !== "string" || deliveryId.trim().length === 0) {
        throw new ExtensionStateError("INVALID_DELIVERY_ID", "Delivery ID must be a non-empty string.");
      }
      return mutate(async () => {
        const current = await readStoredState();
        if (current.currentDeliveryId === null) {
          const previous = current.acknowledgedDeliveries.find(item => item.deliveryId === deliveryId)
            ?? (current.lastAcknowledgedDelivery?.deliveryId === deliveryId ? current.lastAcknowledgedDelivery : null);
          const previousConversationId = previous?.conversationId
            ?? (previous?.conversationUrl ? resolveWebTargetProvider({conversationUrl:previous.conversationUrl})
              ?.conversationIdFromUrl(previous.conversationUrl) : null);
          if (previous && (expected ? sessionId === previous.sessionId && expected.runId === previous.runId
            && expected.conversationUrl === previous.conversationUrl && expected.conversationId === previousConversationId
            : (!sessionId || previous.sessionId === sessionId))) return current;
        }
        if (expected && (sessionId === null || expected.runId !== current.lastBoundRunId
          || expected.conversationUrl !== current.conversationUrl || expected.conversationId !== current.conversationId
          || (current.currentDeliveryId !== null && current.completedDelivery?.turnId !== deliveryId))) {
          throw new ExtensionStateError("DELIVERY_ACK_MISMATCH", "The stored response owner changed before acknowledgement.");
        }
        if (current.currentDeliveryId !== deliveryId
          || (sessionId !== null && current.lastBoundSessionId !== sessionId)
          || (current.completedDelivery !== null && current.completedDelivery.turnId !== deliveryId)) {
          throw new ExtensionStateError(
            "DELIVERY_ACK_MISMATCH",
            "Delivery acknowledgement does not match the persisted delivery.",
            { expectedDeliveryId: current.currentDeliveryId, expectedSessionId: current.lastBoundSessionId },
          );
        }
        // Recovery records the candidate before the disk write. Never acknowledge
        // that intermediate state, even if a delayed ACK has the right owner.
        const evidence = current.completedDelivery?.evidence;
        if (evidence?.pendingPrompt) {
          const approval = expected?.promptApproval;
          if (!approval?.reviewId || approval.sha256 !== evidence.pendingPrompt.sha256
            || approval.utf8Bytes !== evidence.pendingPrompt.utf8Bytes
            || approval.captureId !== evidence.decisionEvidence?.captureId || !approval.captureId) {
            throw new ExtensionStateError("DELIVERY_ACK_MISMATCH","Pending response requires matching review and capture.");
          }
        }
        if (evidence?.savedResponseRecovery === true) {
          const receipt = evidence.decisionEvidence;
          if (receipt?.status !== "PERSISTED" || receipt.phase !== "COMPLETED"
            || receipt.deliveryId !== deliveryId || !receipt.captureId
            || (evidence.recoveryCaptureId != null && evidence.recoveryCaptureId !== receipt.captureId)) {
            throw new ExtensionStateError("EVIDENCE_STORAGE_UNCONFIRMED",
              "The recovered response has no matching durable storage receipt.");
          }
        }
        const acknowledged = { deliveryId, sessionId:current.lastBoundSessionId,
          runId:current.lastBoundRunId, conversationUrl:current.conversationUrl,
          conversationId:current.conversationId, at:new Date().toISOString() };
        const next = normalizeExtensionState({ ...current, currentDeliveryId:null, completedDelivery:null,
          lastAcknowledgedDelivery:acknowledged,
          acknowledgedDeliveries:normalizeAcknowledgedDeliveries([...current.acknowledgedDeliveries, acknowledged]) });
        await storageArea.set(next);
        return next;
      });
    },
    async clearLegacyTestDelivery() {
      return mutate(async () => {
        const current = await readStoredState();
        if (!isLegacyBridgeTestDelivery(current)) throw new ExtensionStateError("NO_LEGACY_TEST_DELIVERY", "삭제할 오래된 브릿지 테스트 전송이 없습니다.");
        const next = normalizeExtensionState({ ...current, currentDeliveryId: null, completedDelivery: null,
          bindingStatus: "NEEDS_REBIND", bindingError: "Legacy bridge-test delivery was cleared by the user." });
        await storageArea.set(next); return next;
      });
    },
  });
}

export async function ensureExtensionIdentity(store, randomUuid = () => crypto.randomUUID()) {
  return store.ensureIdentity(randomUuid);
}
