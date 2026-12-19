import { ExtensionStateError } from "./storage.js";
import { resolveStoredWebTargetProvider } from "./provider-target.js";
import { hasExactDiscardReceipt } from "./delivery-discard.js";
import { readDeliveryPage, inspectDeliveryPage, pageDiagnosticMetadata } from "./delivery-page.js";
import { validateLocalControllerUrl } from "./conversation.js";
import { conversationTabCandidates } from "./conversation-bootstrap.js";

export function deliveryOwner(state) {
  return { currentDeliveryId: state.currentDeliveryId, sessionId: state.lastBoundSessionId,
    runId: state.lastBoundRunId, conversationUrl: state.conversationUrl,
    documentId: state.documentId, frameId: state.frameId, tabId: state.tabId };
}

function assertOwner(state, expected) {
  const owner = deliveryOwner(state);
  if (!owner.currentDeliveryId || Object.keys(owner).some(key => owner[key] !== expected?.[key])) {
    throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "전송 대상이 변경됐습니다. 상태를 다시 확인하세요.");
  }
}

export function createServerDeliveryInspector({ send, timeoutMs = 10_000 }) {
  const pending = new Map();
  return {
    inspect(expected) {
      const requestId = "inspect_" + crypto.randomUUID();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(new ExtensionStateError("SERVER_DELIVERY_UNAVAILABLE", "서버 전송 기록 확인 응답이 없습니다."));
        }, timeoutMs);
        pending.set(requestId, { expected, resolve, reject, timer });
        if (!send({ type: "extension.delivery.inspect", requestId, payload: expected })) {
          clearTimeout(timer); pending.delete(requestId);
          reject(new ExtensionStateError("SERVER_DELIVERY_UNAVAILABLE", "컨트롤러에 연결한 뒤 상태를 확인하세요."));
        }
      });
    },
    accept(message) {
      const item = pending.get(message.requestId);
      if (!item || message.type !== "controller.delivery.inspected") return false;
      clearTimeout(item.timer); pending.delete(message.requestId);
      if (Object.keys(item.expected).some(key => item.expected[key] !== message.payload?.expected?.[key])) {
        item.reject(new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "서버 조회 대상이 다릅니다."));
      } else item.resolve(message.payload);
      return true;
    },
  };
}

export async function reconcileUnsentPlainDeliveries({ store, inspectServer, onDecision = () => {} }) {
  const state = await store.read();
  const entries = [[state.lastBoundSessionId, state], ...Object.entries(state.deliveryScopes ?? {})];
  const outcome = (index, decision, reason, errorCode = null) => {
    const [sessionId, slot] = entries[index];
    const runId = slot.lastBoundRunId ?? sessionId?.match(/^web_(plain_[a-f0-9-]{36})_(?:JUDGE|CRITIC)$/u)?.[1] ?? null;
    return { runId, sessionId, deliveryId:slot.currentDeliveryId, scope:index === 0 ? "CURRENT" : "PARKED",
      decision, reason, ...(errorCode ? { errorCode } : {}) };
  };
  const verified = await Promise.all(entries.map(async ([sessionId, slot], index) => {
    if (!slot?.currentDeliveryId) return null;
    const runIdFromSession = sessionId?.match(/^web_(plain_[a-f0-9-]{36})_(?:JUDGE|CRITIC)$/u)?.[1];
    const legacy = index > 0 && slot.lastBoundRunId === null && slot.conversationUrl === null
      && slot.tabId === null && slot.documentId === null && slot.frameId === null && Boolean(runIdFromSession);
    const runId = legacy ? runIdFromSession : slot.lastBoundRunId;
    const base = { runId:runId ?? null, sessionId:sessionId ?? null, deliveryId:slot.currentDeliveryId,
      scope:index === 0 ? "CURRENT" : "PARKED", legacy };
    const hold = reason => {
      onDecision({ ...base, decision:"HELD", reason });
      return null;
    };
    if (slot.completedDelivery !== null) return hold("COMPLETED_RESPONSE_RETAINED");
    if (!/^plain_[a-f0-9-]{36}$/u.test(runId ?? "")) return hold("RUN_ID_NOT_VERIFIED");
    if (!/^plain_turn_[a-f0-9-]{36}$/u.test(slot.currentDeliveryId)) return hold("DELIVERY_ID_INVALID");
    if (!sessionId) return hold("SESSION_ID_MISSING");
    if (!legacy && (!slot.conversationUrl || !slot.documentId || slot.frameId !== 0)) return hold("OWNER_METADATA_INCOMPLETE");
    const owner = { ...deliveryOwner({ ...slot, lastBoundSessionId:sessionId }), runId,
      ...(legacy ? { legacyUnsentScope:true } : {}) };
    let result;
    try { result = await inspectServer(owner); }
    catch (error) {
      onDecision({ ...base, decision:"HELD", reason:"SERVER_INSPECTION_FAILED", errorCode:error?.code ?? null });
      return null;
    }
    const record = result?.records?.[0];
    const evidence = { serverStatus:result?.status ?? "UNAVAILABLE", recordCount:result?.records?.length ?? 0,
      recordKind:record?.kind ?? null, recordState:record?.state ?? null, recordActive:record?.active ?? null,
      unsentOwnerVerified:record?.unsentOwnerVerified ?? null, runStatus:record?.runStatus ?? null,
      responseStored:record?.responseStored ?? null };
    let reason = result?.status !== "MATCHED" ? "SERVER_OWNER_NOT_MATCHED"
      : result.records.length !== 1 ? "SERVER_RECORD_COUNT_MISMATCH"
      : record?.kind !== "PLAIN" ? "SERVER_RECORD_NOT_PLAIN"
      : record.state !== "NOT_DISPATCHED" ? "SERVER_NOT_CONFIRMED_UNSENT"
      : record.active !== false ? "SERVER_RECORD_STILL_ACTIVE"
      : record.unsentOwnerVerified !== true ? "SERVER_OWNER_NOT_VERIFIED"
      : !["FAILED", "INTERRUPTED"].includes(record.runStatus) ? "RUN_NOT_TERMINAL"
      : record.responseStored !== false ? "RESPONSE_PRESENT_OR_UNKNOWN"
      : record.deliveryId !== owner.currentDeliveryId ? "DELIVERY_ID_MISMATCH"
      : record.sessionId !== sessionId ? "SESSION_ID_MISMATCH"
      : record.runId !== owner.runId ? "RUN_ID_MISMATCH"
      : (!legacy && record.conversationUrl !== owner.conversationUrl) ? "CONVERSATION_URL_MISMATCH" : null;
    if (reason) {
      onDecision({ ...base, ...evidence, decision:"HELD", reason });
      return null;
    }
    onDecision({ ...base, ...evidence, decision:"ELIGIBLE_TO_RELEASE", reason:"SERVER_CONFIRMED_NOT_DISPATCHED" });
    return slot;
  }));
  if (!verified.some(Boolean)) return [];
  const deliveryScopes = { ...state.deliveryScopes };
  for (let index = 1; index < entries.length; index++) {
    if (verified[index]) delete deliveryScopes[entries[index][0]];
  }
  const current = verified[0] === state;
  try {
    await store.updateIf({ currentDeliveryId:state.currentDeliveryId, lastBoundSessionId:state.lastBoundSessionId,
      lastBoundRunId:state.lastBoundRunId, conversationUrl:state.conversationUrl, tabId:state.tabId,
      documentId:state.documentId, frameId:state.frameId, completedDelivery:state.completedDelivery,
      deliveryScopes:state.deliveryScopes }, { deliveryScopes, ...(current ? { currentDeliveryId:null } : {}) });
  } catch (error) {
    for (let index = 0; index < verified.length; index++) if (verified[index]) {
      onDecision(outcome(index, "RELEASE_FAILED", "EXTENSION_STATE_WRITE_FAILED", error?.code ?? null));
    }
    throw error;
  }
  for (let index = 0; index < verified.length; index++) if (verified[index]) {
    onDecision(outcome(index, "RELEASED", "SERVER_CONFIRMED_NOT_DISPATCHED"));
  }
  return verified.filter(Boolean).map(slot => slot.currentDeliveryId);
}

export async function findDeliveryConversation(tabs, state) {
  const provider = resolveStoredWebTargetProvider(state);
  if (!provider || !state.conversationId || provider.conversationIdFromUrl(state.conversationUrl) !== state.conversationId) {
    return { status:"NEEDS_REBIND", tab:null, count:0 };
  }
  const candidates = conversationTabCandidates(await tabs.query({}), provider,
    provider.canonicalize(state.conversationUrl), state.conversationId);
  if (candidates.length !== 1) {
    return { status:candidates.length ? "AMBIGUOUS" : "NEEDS_REBIND", tab:null, count:candidates.length };
  }
  const live = await tabs.get(candidates[0].id).catch(() => null);
  const tab = live && !live.pendingUrl && live.windowId === candidates[0].windowId
    && provider.canonicalize(live.url) === provider.canonicalize(state.conversationUrl)
    && provider.conversationIdFromUrl(live.url) === state.conversationId ? live : null;
  return { status:tab ? "BOUND" : "NEEDS_REBIND", tab, count:1 };
}

export async function inspectDeliveryCandidate(tabs, state) {
  const result = await findDeliveryConversation(tabs, state)
    .catch(() => ({ status:"ROOT_TAB_QUERY_FAILED", tab:null, count:null }));
  return { status:result.status, count:result.count, tabId:result.tab?.id ?? null, windowId:result.tab?.windowId ?? null };
}

export async function focusDeliveryConversation({ tabs, store, expected, focus }) {
  const state = await store.read(), owner = deliveryOwner(state);
  if (!owner.currentDeliveryId || ["currentDeliveryId", "sessionId", "runId", "conversationUrl"]
    .some(key => owner[key] !== expected?.[key])) {
    throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The requested delivery changed.");
  }
  const candidate = await findDeliveryConversation(tabs, state);
  assertOwner(await store.read(), owner);
  if (!candidate.tab) throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "The original conversation tab is not unique.");
  await focus(candidate.tab);
}

export function createDeliveryReview({ store, turnGate, tabs, inspectServer, onChange }) {
  async function refreshDiscarded() {
    const state = await store.read(), owner = deliveryOwner(state);
    if (!owner.currentDeliveryId || !owner.runId?.startsWith("prep_") || !owner.sessionId || !owner.conversationUrl
        || state.completedDelivery !== null || turnGate.active
        || Object.values(state.deliveryScopes ?? {}).some(slot => slot.currentDeliveryId === owner.currentDeliveryId)) return null;
    const result = await inspectServer({ ...owner, refreshPreparation:true });
    const entry = result?.records?.[0];
    if (result?.reason !== "DISCARD_CONFIRMED" || result.status !== "MATCHED" || result.records?.length !== 1
        || entry.kind !== "PREPARATION" || entry.deliveryId !== owner.currentDeliveryId
        || ["sessionId","runId","conversationUrl"].some(k => entry[k] !== owner[k])
        || entry.state !== "RECOVERY_DISCARDED" || entry.active !== false || entry.responseStored !== false
        || entry.processingState !== null || turnGate.active) return result?.reason ?? null;
    const held = turnGate.reserve("refresh_" + crypto.randomUUID());
    try {
      await store.updateIf({ currentDeliveryId:owner.currentDeliveryId, lastBoundSessionId:owner.sessionId,
        lastBoundRunId:owner.runId, conversationUrl:owner.conversationUrl, tabId:owner.tabId,
        documentId:owner.documentId, frameId:owner.frameId, completedDelivery:null, deliveryScopes:state.deliveryScopes },
        { currentDeliveryId:null, bindingStatus:"NEEDS_REBIND", bindingError:null });
    } finally { turnGate.release(held); }
    onChange?.();
    return "DISCARD_CONFIRMED";
  }
  async function inspect() {
    const refreshReason = await refreshDiscarded().catch(() => "REFRESH_UNAVAILABLE");
    const state = await store.read(), owner = deliveryOwner(state);
    if (!owner.currentDeliveryId) return { owner, phase: "IDLE", server: null };
    const { page, transport } = await inspectDeliveryPage(tabs, state.tabId);
    const candidate = transport.status === "RESPONDED" || typeof tabs.query !== "function" ? null
      : await inspectDeliveryCandidate(tabs, state);
    const server = await inspectServer(owner).catch(() => ({ status: "UNAVAILABLE", records: [] }));
    assertOwner(await store.read(), owner);
    const completed = state.completedDelivery?.turnId === owner.currentDeliveryId;
    const durableAck = server.status === "MATCHED" && server.records[0]?.processingState === "ACK_PENDING"
      && server.records[0]?.responseStored === true;
    return { owner, refreshReason, phase: durableAck ? "ACK_PENDING" : completed ? "RESPONSE_OBSERVED"
      : page?.ok === true && page.activeRequestId === owner.currentDeliveryId && page.documentId === owner.documentId ? "IN_FLIGHT" : "UNRESOLVED",
      server, conversationCandidate:candidate, hasCompletedDelivery: state.completedDelivery !== null,
      otherActive: server.otherActive === true,
      parkedDeliveries: Object.entries(state.deliveryScopes ?? {})
        .filter(([, slot]) => slot.currentDeliveryId && slot.currentDeliveryId !== owner.currentDeliveryId)
        .map(([sessionId, slot]) => ({ sessionId, deliveryId: slot.currentDeliveryId })),
      page: { reachable: page?.ok === true, busy: page?.busy ?? null,
        generating: page?.generating ?? null,
        documentMatches: page?.ok === true && typeof page.documentId === "string" && typeof state.documentId === "string"
          ? page.documentId === state.documentId : null,
        documentId:page?.documentId ?? null, expectedDocumentId:state.documentId,
        frameId:page?.frameId ?? null, runtimeVersion:page?.runtimeVersion ?? null,
        pageStatus:page?.pageStatus ?? null, composerPresent:page?.composerPresent ?? null,
        transport, ...pageDiagnosticMetadata(page), activeRequestId: page?.activeRequestId ?? null }, extensionBusy: turnGate.active };
  }
  async function discardOrphan(expected) {
    if (expected?.unresolvedResultConfirmed !== true || expected?.noAutomaticResendConfirmed !== true
      || expected?.orphanOwnershipCleanupConfirmed !== true || typeof expected?.reason !== "string" || expected.reason.trim().length < 3) {
      throw new ExtensionStateError("DISCARD_CONFIRMATION_REQUIRED", "미확정 결과에서 이 전송의 확장 소유권 정리를 확인하고 사유를 입력하세요.");
    }
    const held = turnGate.reserve("discard_" + crypto.randomUUID());
    try {
      const state = await store.read();
      const replay = hasExactDiscardReceipt(state, expected);
      if (!replay) assertOwner(state, expected);
      const owner = replay ? expected : deliveryOwner(state), server = await inspectServer(owner);
      if (server.status !== "MISSING") throw new ExtensionStateError("SERVER_DELIVERY_NOT_MISSING",
        "서버 기록이 없다고 확정하지 못했습니다. 컨트롤러에서 해당 작업을 확인하세요.");
      if (replay) return { discarded: true, owner, receiptVerified: true };
      if (Object.values(state.deliveryScopes ?? {}).some(slot => slot.currentDeliveryId)) {
        throw new ExtensionStateError("WEB_SESSION_BUSY", "Another parked extension delivery still owns this session.");
      }
      if (state.completedDelivery !== null) throw new ExtensionStateError("DELIVERY_RESPONSE_REQUIRED",
        "확장에 완료 응답이 남아 있습니다. 기록을 보존하고 컨트롤러에서 해당 작업의 저장 상태를 확인하세요.");
      if (server.otherActive === true) throw new ExtensionStateError("WEB_SESSION_BUSY", "다른 서버 전송이 활성 상태입니다.");
      const page = await readDeliveryPage(tabs, state.tabId);
      if (page?.busy || page?.generating) throw new ExtensionStateError("WEB_SESSION_BUSY", "대화 탭의 생성 작업을 먼저 종료하세요.");
      if ((!page?.ok || page.busy !== false || page.generating !== false)
        && expected.pageStateUnconfirmedConfirmed !== true) {
        throw new ExtensionStateError("PAGE_STATE_CONFIRMATION_REQUIRED", "페이지의 생성 종료를 확인할 수 없다는 점도 명시적으로 확인하세요.");
      }
      await store.updateIf({ currentDeliveryId: owner.currentDeliveryId, lastBoundSessionId: owner.sessionId,
        lastBoundRunId: owner.runId, conversationUrl: owner.conversationUrl, documentId: owner.documentId,
        frameId: owner.frameId, tabId: owner.tabId, completedDelivery: null, deliveryScopes: state.deliveryScopes },
      { currentDeliveryId: null, completedDelivery: null, bindingStatus: "NEEDS_REBIND",
        bindingError: "RECOVERY_DISCARDED: 확장에만 남은 전송을 사용자가 폐기했습니다.",
        lastDeliveryDiscard: { deliveryId: owner.currentDeliveryId, sessionId: owner.sessionId,
          runId: owner.runId, conversationUrl: owner.conversationUrl, documentId: owner.documentId,
          frameId: owner.frameId, tabId: owner.tabId, reason: expected.reason.trim(),
          serverStatus: "MISSING", at: new Date().toISOString() } });
      const persisted = await store.read();
      if (!hasExactDiscardReceipt(persisted, owner)) {
        throw new ExtensionStateError("DISCARD_UNCONFIRMED", "확장의 최종 폐기 영수증을 확인하지 못했습니다. 상태를 다시 조회하세요.");
      }
      onChange?.();
      return { discarded: true, owner, receiptVerified: true };
    } finally { turnGate.release(held); }
  }
  async function openConversation(expected) {
    const state = await store.read(); assertOwner(state, expected);
    const provider = resolveStoredWebTargetProvider(state);
    if (!provider || provider.canonicalize(state.conversationUrl) !== state.conversationUrl) {
      throw new ExtensionStateError("DELIVERY_RECOVERY_MISMATCH", "전송의 대화 주소를 확인할 수 없습니다.");
    }
    if (!state.conversationId) {
      throw new ExtensionStateError("BROWSER_SCOPE_UNCONFIRMED", "The original conversation ID was not saved.");
    }
    const candidate = await findDeliveryConversation(tabs, state);
    if (!candidate.tab) {
      throw new ExtensionStateError(candidate.status === "AMBIGUOUS" ? "AMBIGUOUS" : "BROWSER_SCOPE_UNCONFIRMED",
        "Open exactly one copy of the original conversation in the connected Chrome profile.");
    }
    assertOwner(await store.read(), expected);
    return tabs.update(candidate.tab.id, { active:true });
  }
  async function selectScope(expected) {
    const held = turnGate.reserve("scope_" + crypto.randomUUID());
    try { await store.selectDeliveryScope(expected); onChange?.(); return { selected: true }; }
    finally { turnGate.release(held); }
  }
  async function openController(expected = null) {
    const state = await store.read();
    if (expected !== null) assertOwner(state, expected);
    const url = new URL(validateLocalControllerUrl(state.controllerUrl));
    url.protocol = "http:"; url.pathname = state.currentDeliveryId ? "/delivery-recovery.html" : "/"; url.search = "";
    if (state.currentDeliveryId) for (const [key, value] of Object.entries({ currentDeliveryId: state.currentDeliveryId,
      sessionId: state.lastBoundSessionId, runId: state.lastBoundRunId, conversationUrl: state.conversationUrl })) url.searchParams.set(key, value);
    return tabs.create({ url: url.href, active: true });
  }
  async function openPreparationTab({ tabId } = {}) {
    if (!Number.isSafeInteger(tabId) || tabId < 0) throw new ExtensionStateError("INVALID_TAB", "탭을 다시 선택하세요.");
    const tab = await tabs.get(tabId);
    if (tab.url !== "https://chatgpt.com/") throw new ExtensionStateError("TAB_CHANGED", "탭이 시작 화면을 벗어났습니다. 다시 진단하세요.");
    const state = await store.read(), url = new URL(validateLocalControllerUrl(state.controllerUrl));
    url.protocol = "http:"; url.pathname = "/"; url.search = ""; url.hash = "";
    // This hint never binds a session or authorizes a transmission.
    url.searchParams.set("prepareTab", String(tabId));
    return tabs.create({ url: url.href, active: true });
  }
  return { inspect, refreshDiscarded, discardOrphan, openConversation, selectScope, openController, openPreparationTab };
}
