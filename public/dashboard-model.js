export function externalEventRecords(run, evidence = []) {
  if (!run) return [];
  const workerTurns = (run.workerTurns ?? []).map((turn) => ({
    at: turn.finishedAt ?? turn.startedAt,
    title: `WORKER_TURN_${String(turn.status ?? "UNKNOWN").toUpperCase()}`,
    content: JSON.stringify({
      provider: turn.provider ?? run.worker?.provider ?? null,
      model: turn.model ?? run.worker?.model ?? null,
      sessionId: turn.sessionId ?? null,
      turnId: turn.turnId ?? null,
      startedAt: turn.startedAt ?? null,
      finishedAt: turn.finishedAt ?? null,
      durationMs: turn.durationMs ?? null,
      usage: turn.usage ?? null,
      inputRef: turn.inputRef ?? null,
      outputRef: turn.outputRef ?? null,
      metadata: turn.metadata ?? null,
    }),
  }));
  const reviews = (run.reviews ?? []).map((review) => ({
    at: review.createdAt ?? review.finishedAt ?? review.reviewedAt ?? run.updatedAt,
    title: "REVIEW_RESULT",
    content: JSON.stringify({
      reviewId: review.reviewId ?? null,
      candidateId: review.candidateId ?? null,
      decision: review.decision ?? review.report?.decision ?? null,
      requestId: review.requestId ?? null,
      requirementsRef: review.requirementsRef ?? null,
    }),
  }));
  const verifications = evidence.filter((e) => ["EXECUTION", "ARTIFACT"].includes(e.kind)).map((e) => ({
    at: e.createdAt, title:`VERIFICATION_${e.kind}`, content:JSON.stringify({ evidenceId:e.evidenceId, candidateId:e.candidateId, producer:e.producer, valid:e.valid, result:e.result }),
  }));
  return [...workerTurns, ...reviews, ...verifications];
}

export const ACTORS = Object.freeze(["CODEX_AGENT", "CHATGPT_WEB_AGENT"]);

export function groupRunsByProject(runs) {
  const groups = new Map();
  for (const run of [...runs].reverse()) {
    const root = typeof run.targetRoot === "string" && run.targetRoot.trim() ? run.targetRoot : null;
    const key = root ?? "";
    if (!groups.has(key)) groups.set(key, { targetRoot:root, runs:[] });
    groups.get(key).runs.push(run);
  }
  return [...groups.values()];
}

export function projectActivityRecords(runs, { limit = 80 } = {}) {
  if (!Array.isArray(runs)) throw new TypeError("runs must be an array.");
  const safeLimit = Number.isSafeInteger(limit) && limit > 0 ? limit : 80;
  const records = [];
  for (const run of runs) {
    for (const activity of Array.isArray(run?.activity) ? run.activity : []) {
      if (!activity || typeof activity.at !== "string" || !activity.at
        || typeof activity.kind !== "string" || !activity.kind) continue;
      records.push(Object.freeze({
        ...activity,
        runId:run.runId ?? run.id ?? activity.runId ?? null,
        objective:run.objective ?? "",
        archivedAt:run.archivedAt ?? null,
      }));
    }
  }
  records.sort((left, right) => String(right.at).localeCompare(String(left.at))
    || String(right.runId ?? "").localeCompare(String(left.runId ?? ""))
    || String(left.kind).localeCompare(String(right.kind)));
  return records.slice(0, safeLimit);
}

const HISTORY_ATTENTION_PHASES = new Set(["HOLD", "RECOVERY_REQUIRED", "AWAITING_APPLY"]);
const HISTORY_CLOSED_PHASES = new Set(["APPLIED", "CANCELLED", "INCONCLUSIVE", "FAILED", "COMPLETE"]);
const HISTORY_SCOPES = new Set(["ALL", "ACTIVE", "ATTENTION", "CLOSED", "ARCHIVED"]);

export function filterRunsForHistory(runs, { query = "", scope = "ALL" } = {}) {
  if (!Array.isArray(runs)) throw new TypeError("runs must be an array.");
  const needle = String(query ?? "").trim().toLowerCase();
  const selectedScope = HISTORY_SCOPES.has(scope) ? scope : "ALL";
  return runs.filter((run) => {
    const phase = String(run?.phase ?? run?.status ?? "UNKNOWN").toUpperCase();
    const archived = Boolean(run?.archivedAt);
    const scopeMatch = selectedScope === "ARCHIVED"
      ? archived
      : !archived && (selectedScope === "ALL"
        || (selectedScope === "ACTIVE" && !HISTORY_CLOSED_PHASES.has(phase))
        || (selectedScope === "ATTENTION" && HISTORY_ATTENTION_PHASES.has(phase))
        || (selectedScope === "CLOSED" && HISTORY_CLOSED_PHASES.has(phase)));
    if (!scopeMatch) return false;
    if (!needle) return true;
    const targetRoot = run?.targetRoot ?? run?.projectRef?.targetRoot ?? "";
    const haystack = [
      run?.objective,
      run?.runId ?? run?.id,
      targetRoot,
      phase,
      run?.parentRunId,
    ]
      .filter((value) => value !== null && value !== undefined)
      .map((value) => String(value).toLowerCase())
      .join("\n");
    return haystack.includes(needle);
  });
}

const DELIVERY_STATES = new Set([
  "RESERVED",
  "PENDING",
  "DISPATCHING",
  "SUBMITTED",
  "RESPONSE_STARTED",
  "RESPONSE_COMPLETED",
  "ACKNOWLEDGED",
  "RELAYED",
  "FAILED",
  "AMBIGUOUS",
  "RECOVERY_REQUIRED",
]);

const WORKFLOW_STAGES = new Set(["START", "PREPARE", "WORK", "RESULT"]);
const WORKFLOW_STATES = Object.freeze({
  START: new Set(["START_IDLE", "VALIDATING", "CONNECTING_WEB", "WAITING_WEB_RESPONSE", "RECOVERY_REQUIRED", "WEB_BLOCKED", "FAILED"]),
  PREPARE: new Set(["INITIALIZING", "WAITING_WEB_RESPONSE", "DISCUSSING", "AGREEMENT_READY", "APPROVING", "WEB_BLOCKED", "RECOVERY_REQUIRED", "FAILED"]),
  WORK: new Set(["RUN_CREATED", "PROVISIONING", "WORKER_RUNNING", "VERIFYING", "REVIEW_RUNNING", "REWORK", "APPLYING", "STOPPING", "HOLD", "RECOVERY_REQUIRED"]),
  RESULT: new Set(["AWAITING_APPLY", "APPLIED", "COMPLETE", "CANCELLED", "INCONCLUSIVE", "FAILED"]),
});
function normalizeWorkflow(value) {
  const workflow = optionalObject(value, "workflow") ?? { stage: "START", state: "START_IDLE" };
  if (!WORKFLOW_STAGES.has(workflow.stage)) throw new TypeError("workflow.stage is invalid.");
  if (!WORKFLOW_STATES[workflow.stage].has(workflow.state)) throw new TypeError("workflow.state is invalid for workflow.stage.");
  for (const kind of workflow.stage === "PREPARE" ? ["preparation"] : ["WORK", "RESULT"].includes(workflow.stage) ? ["run"] : []) {
    if (typeof workflow[kind + "Id"] !== "string" || !workflow[kind + "Id"]) throw new TypeError("workflow." + kind + "Id is required.");
    if (!Number.isSafeInteger(workflow[kind + "Version"]) || workflow[kind + "Version"] < 1) throw new TypeError("workflow." + kind + "Version is required.");
  }
  return Object.freeze({
    ...workflow,
    stage: workflow.stage,
    state: workflow.state,
    preparationId: workflow.preparationId ?? null,
    preparationVersion: workflow.preparationVersion ?? null,
    runId: workflow.runId ?? null,
    runVersion: workflow.runVersion ?? null,
  });
}

function optionalArray(value, name) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array.`);
  return value;
}

function optionalObject(value, name) {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object.`);
  }
  return value;
}

function normalizeRun(value) {
  const run = optionalObject(value, "run");
  if (!run) return null;
  const runId = run.runId ?? run.id;
  if (typeof runId !== "string" || !runId) throw new TypeError("run.runId is required.");
  if (!Number.isSafeInteger(run.version) || run.version < 1) {
    throw new TypeError("run.version must be a positive safe integer.");
  }
  const phase = run.phase ?? run.status;
  const legacyPhases = ["STARTING_SESSIONS", "CODEX_TURN_PENDING", "CODEX_TURN_RUNNING", "CODEX_RESPONSE_STORED",
    "CODEX_TO_WEB_PENDING", "WEB_TURN_RUNNING", "WEB_RESPONSE_STORED", "WEB_TO_CODEX_PENDING", "CONSENSUS_CHECK", "HUMAN_GATE"];
  if (typeof phase !== "string" || !(WORKFLOW_STATES.WORK.has(phase) || WORKFLOW_STATES.RESULT.has(phase)
    || ["CREATED", "CANDIDATE_CAPTURE", "REPORT_REPAIR", "EVIDENCE_SUPPLEMENT", ...legacyPhases].includes(phase))) {
    throw new TypeError("run.phase is invalid.");
  }
  if (typeof run.objective !== "string") throw new TypeError("run.objective must be a string.");
  return Object.freeze({
    ...run,
    runId,
    phase,
    currentTurn: Number.isSafeInteger(run.currentTurn) ? run.currentTurn : 0,
    maxTurns: Number.isSafeInteger(run.maxTurns) ? run.maxTurns : 0,
    activeActor: ACTORS.includes(run.activeActor) ? run.activeActor : null,
    paused: run.paused === true,
  });
}

function normalizeSessions(value) {
  const records = optionalArray(value, "sessions");
  const sessions = new Map();
  for (const session of records) {
    if (!session || !ACTORS.includes(session.actor)) continue;
    const key = session.bindingId ?? session.actor;
    if (sessions.has(key)) {
      throw new TypeError(`Duplicate session for ${key}.`);
    }
    sessions.set(key, Object.freeze({ ...session }));
  }
  return sessions;
}

function normalizeActivePreparation(value, preparation, workflow) {
  const visibleActive = preparation?.lifecycle === "ACTIVE";
  if (value === undefined) {
    // Older history responses expose only the preparation linked to the selected run.
    if (visibleActive) return Object.freeze({ preparationId:preparation.preparationId, version:preparation.version });
    if (workflow?.stage === "START" && workflow.state === "START_IDLE") return null;
    return undefined;
  }
  const active = optionalObject(value, "activePreparation");
  if (active && (typeof active.preparationId !== "string" || !active.preparationId
    || !Number.isSafeInteger(active.version) || active.version < 1)) {
    throw new TypeError("activePreparation identity/version is invalid.");
  }
  if ((visibleActive || (active && active.preparationId === preparation?.preparationId))
    && (!visibleActive || active?.preparationId !== preparation.preparationId || active.version !== preparation.version)) {
    throw new TypeError("activePreparation identity/version does not match the visible preparation.");
  }
  if (active && workflow?.stage === "START" && workflow.state === "START_IDLE") {
    throw new TypeError("activePreparation conflicts with START_IDLE.");
  }
  return active ? Object.freeze({ preparationId:active.preparationId, version:active.version }) : null;
}

function normalizeReviewerRuntimes(value) {
  const runtimes = value.reviewerRuntimes === undefined
    ? { JUDGE:value.reviewerRuntime }
    : optionalObject(value.reviewerRuntimes, "reviewerRuntimes");
  const judge = optionalObject(runtimes?.JUDGE, "reviewerRuntimes.JUDGE");
  const critic = optionalObject(runtimes?.CRITIC, "reviewerRuntimes.CRITIC");
  return Object.freeze({
    JUDGE:judge && Object.freeze({ ...judge }),
    CRITIC:critic && Object.freeze({ ...critic }),
  });
}

export function normalizeDashboardState(value) {
  if (value == null) {
    return Object.freeze({
      run: null,
      preparation: null,
      activePreparation: undefined,
      reviewerRuntimes: normalizeReviewerRuntimes({}),
      preflight: null,
      workflow: normalizeWorkflow(null),
      sessions: new Map(),
      messages: [],
      deliveries: [],
      approvals: [],
      events: [],
      commandCapabilities: new Set(),
    });
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Dashboard state must be an object.");
  }
  const capabilities = optionalArray(value.commandCapabilities, "commandCapabilities");
  const workflow = normalizeWorkflow(value.workflow);
  const run = normalizeRun(value.run);
  if (["WORK", "RESULT"].includes(workflow.stage) && (!run || run.runId !== workflow.runId || run.version !== workflow.runVersion)) {
    throw new TypeError("run identity/version does not match workflow.");
  }
  const preparation = optionalObject(value.preparation, "preparation");
  if ((preparation || workflow.preparationId !== null || workflow.preparationVersion !== null)
    && (!preparation || typeof preparation.preparationId !== "string" || !preparation.preparationId
      || !Number.isSafeInteger(preparation.version) || preparation.version < 1
      || preparation.preparationId !== workflow.preparationId || preparation.version !== workflow.preparationVersion)) {
    throw new TypeError("preparation identity/version does not match workflow.");
  }
  const run = normalizeRun(value.run);
  if (["WORK", "RESULT"].includes(workflow.stage)) {
    if (!run || workflow.runId !== run.runId) throw new TypeError("workflow.runId does not match run.runId.");
    if (workflow.runVersion !== run.version) throw new TypeError("workflow.runVersion does not match run.version.");
    // workflowForRun projects capture/repair phases and legacy discussion states.
    const state = ({CREATED:"RUN_CREATED", CANDIDATE_CAPTURE:"VERIFYING", REPORT_REPAIR:"REVIEW_RUNNING",
      EVIDENCE_SUPPLEMENT:"REVIEW_RUNNING"})[run.phase]
      ?? (WORKFLOW_STATES.WORK.has(run.phase) || WORKFLOW_STATES.RESULT.has(run.phase) ? run.phase : "RECOVERY_REQUIRED");
    const stage = WORKFLOW_STATES.RESULT.has(state) ? "RESULT" : "WORK";
    if (workflow.state !== state || workflow.stage !== stage) throw new TypeError("workflow state/stage does not match run.phase.");
  } else if (run || workflow.runId !== null || workflow.runVersion !== null) {
    throw new TypeError("workflow cannot expose a run outside WORK or RESULT.");
  }
  let sequence = 0;
  const turnIds = new Set();
  for (const turn of optionalArray(preparation?.discussion, "preparation.discussion")) {
    if (turn.preparationId !== preparation.preparationId || !turn.turnId || turnIds.has(turn.turnId)
      || !Number.isSafeInteger(turn.sequence) || turn.sequence <= sequence
      || !["USER", "WEB_DESIGNER"].includes(turn.actor) || typeof turn.content !== "string"
      || (turn.actor === "WEB_DESIGNER" && !turn.deliveryId)) {
      throw new TypeError("preparation.discussion contains an invalid DiscussionTurn.");
    }
    sequence = turn.sequence; turnIds.add(turn.turnId);
  }
  return Object.freeze({
    workflow,
    preparation,
    activePreparation: normalizeActivePreparation(value.activePreparation, preparation, value.workflow),
    reviewerRuntimes: normalizeReviewerRuntimes(value),
    preflight: optionalObject(value.preflight, "preflight"),
    run,
    sessions: normalizeSessions(value.sessions),
    messages: optionalArray(value.messages, "messages"),
    deliveries: optionalArray(value.deliveries, "deliveries"),
    approvals: optionalArray(value.approvals, "approvals"),
    events: optionalArray(value.events, "events"),
    commandCapabilities: new Set(capabilities.filter((item) => typeof item === "string")),
  });
}

export function buildCommandEnvelope({
  type,
  requestId,
  run,
  payload = {},
  allowWithoutRun = false,
}) {
  if (typeof type !== "string" || !type) throw new TypeError("type is required.");
  if (typeof requestId !== "string" || !requestId) throw new TypeError("requestId is required.");
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("payload must be an object.");
  }

  if (!run) {
    if (!allowWithoutRun) throw new TypeError(`${type} requires a canonical run.`);
    return Object.freeze({
      type,
      requestId,
      payload: Object.freeze({ ...payload, expectedVersion: 0 }),
    });
  }

  if (typeof run.runId !== "string" || !run.runId) throw new TypeError("run.runId is required.");
  if (!Number.isSafeInteger(run.version) || run.version < 1) {
    throw new TypeError("run.version must be a positive safe integer.");
  }
  return Object.freeze({
    type,
    requestId,
    payload: Object.freeze({
      ...payload,
      runId: run.runId,
      expectedVersion: run.version,
    }),
  });
}

export function statusKind(status) {
  const normalized = String(status || "").toUpperCase();
  if (["READY", "WAITING", "COMPLETE", "RELAYED", "RESPONSE_COMPLETED", "BOUND"].includes(normalized)) {
    return "ok";
  }
  if ([
    "CREATING",
    "RUNNING",
    "STARTING_SESSIONS",
    "CODEX_TURN_PENDING",
    "CODEX_TURN_RUNNING",
    "CODEX_TO_WEB_PENDING",
    "WEB_TURN_RUNNING",
    "WEB_TO_CODEX_PENDING",
    "CONSENSUS_CHECK",
    "DISPATCHING",
    "SUBMITTED",
    "RESPONSE_STARTED",
  ].includes(normalized)) return "busy";
  if ([
    "FAILED",
    "DISCONNECTED",
    "AUTH_REQUIRED",
    "RECOVERY_REQUIRED",
    "AMBIGUOUS",
    "CANCELLED",
    "NOT_AVAILABLE",
  ].includes(normalized)) return "bad";
  return "neutral";
}

export function classifyMessageOrigin(message) {
  const source = String(message?.origin ?? message?.source ?? "").toUpperCase();
  if (["HUMAN", "USER", "MANUAL"].includes(source) || message?.humanAuthored === true) {
    return Object.freeze({ label: "HUMAN INPUT", cssClass: "human" });
  }
  if (["CONTROLLER", "CONTROLLER_RELAY", "RELAY"].includes(source)
      || message?.fromActor === "CONTROLLER") {
    return Object.freeze({ label: "CONTROLLER RELAY", cssClass: "relay" });
  }
  if (ACTORS.includes(message?.fromActor) || ACTORS.includes(message?.actor)) {
    return Object.freeze({ label: "AGENT OUTPUT", cssClass: "agent" });
  }
  return Object.freeze({ label: "UNCLASSIFIED", cssClass: "unknown" });
}

export function selectMessagesForActor(messages, actor, runId = null) {
  if (!ACTORS.includes(actor)) throw new TypeError(`Unknown actor: ${actor}`);
  return optionalArray(messages, "messages")
    .filter((message) => {
      if (!message || typeof message !== "object") return false;
      if (runId && message.runId !== runId) return false;
      if (message.actor === actor) return true;
      if (message.fromActor === actor) return true;
      return message.toActor === actor;
    })
    .sort((left, right) => Number(left.sequence ?? 0) - Number(right.sequence ?? 0));
}

export function deliveryState(delivery) {
  const state = String(delivery?.state ?? delivery?.status ?? "UNKNOWN").toUpperCase();
  return DELIVERY_STATES.has(state) ? state : "UNKNOWN";
}

export function sessionFieldRows(actor, session) {
  if (!ACTORS.includes(actor)) throw new TypeError(`Unknown actor: ${actor}`);
  if (!session) {
    return actor === "CODEX_AGENT"
      ? [["thread ID", "—"], ["active turn ID", "—"], ["sandbox", "—"], ["approval policy", "—"], ["last resumed", "—"]]
      : [["conversation ID", "—"], ["conversation URL", "—"], ["tab / window", "—"], ["login", "—"], ["binding confidence", "—"], ["last message ID", "—"]];
  }
  if (actor === "CODEX_AGENT") {
    return [
      ["thread ID", session.externalSessionId ?? session.threadId ?? "—"],
      ["active turn ID", session.activeTurnId ?? "—"],
      ["sandbox", session.sandbox ?? "—"],
      ["approval policy", session.approvalPolicy ?? "—"],
      ["last resumed", session.lastResumedAt ?? "—"],
    ];
  }
  return [
    ["conversation ID", session.conversationId ?? session.externalSessionId ?? "—"],
    ["conversation URL", session.conversationUrl ?? session.externalLocator ?? "—"],
    ["tab / window", `${session.tabId ?? "—"} / ${session.windowId ?? "—"}`],
    ["login", session.loginStatus ?? "—"],
    ["binding confidence", session.bindingConfidence ?? session.bindingStatus ?? "—"],
    ["last message ID", session.lastObservedAssistantMessageId ?? session.lastObservedMessageId ?? "—"],
  ];
}

export async function runCommandRecoveryScope(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}
export function recoverRunCommandLinks(serialized, scope, origin, runs) {
  try {
    const saved = JSON.parse(serialized || "null");
    if (saved?.scope !== scope || !Array.isArray(saved.requests)) return [];
    return saved.requests.flatMap(item => {
      const run = runs.find(run => run.runId === item?.runId);
      const root = run?.targetRoot ?? run?.projectRef?.targetRoot;
      if (item.origin !== origin || !root || root !== item.targetRoot
        || typeof item.requestId !== "string" || !item.requestId || item.requestId.length > 200) return [];
      return [{runId:item.runId, requestId:item.requestId, targetRoot:root, origin, status:"UNKNOWN_RESULT"}];
    });
  } catch { return []; }
}
