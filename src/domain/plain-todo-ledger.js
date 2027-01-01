import { randomUUID } from "node:crypto";
import { canonicalJson, sha256CanonicalJson, sha256Text } from "./canonical-json.js";

export const TODO_LEDGER_VERSION = 1;
export const TODO_LIMIT = 100;
export const TODO_ROLES = Object.freeze(["WORKER", "JUDGE", "CRITIC"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const digest = /^sha256:[0-9a-f]{64}$/u;
export const isTodoRunId = value => typeof value === "string" && value.startsWith("plain_") && uuid.test(value.slice(6));
const isUuid = value => typeof value === "string" && uuid.test(value);
const isDigest = value => typeof value === "string" && digest.test(value);
const text = (value, limit) => typeof value === "string" && Boolean(value.trim()) && value.length <= limit;

export function todoError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function exactTodoKeys(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function validTodoCandidate(value) {
  return validWorkerObservation(value) && value.diffUtf8Bytes > 0;
}

export function validWorkerObservation(value) {
  return exactTodoKeys(value, ["workerTurnId", "workerThreadId", "diffSha256", "diffUtf8Bytes", "workerAnswerSha256"])
    && isUuid(value.workerTurnId) && text(value.workerThreadId, 256) && isDigest(value.diffSha256)
    && Number.isSafeInteger(value.diffUtf8Bytes) && value.diffUtf8Bytes >= 0 && isDigest(value.workerAnswerSha256)
    && (value.diffUtf8Bytes !== 0 || value.diffSha256 === sha256Text(""));
}

export function validTaskInput(value) {
  return exactTodoKeys(value, ["ownerRole", "title", "acceptanceCriteria"])
    && TODO_ROLES.includes(value.ownerRole) && text(value.title, 512) && text(value.acceptanceCriteria, 4000);
}

export function seedTodoPayload(candidate, tasks) {
  if (!validTodoCandidate(candidate) || !Array.isArray(tasks) || tasks.length < 1 || tasks.length > TODO_LIMIT
    || !tasks.every(validTaskInput)) throw todoError("TODO_INPUT_INVALID", "Invalid candidate or explicit TODO list.");
  return { candidate:structuredClone(candidate), todos:tasks.map(task => ({ todoId:randomUUID(), ...task })) };
}

function validTaskList(todos) {
  return Array.isArray(todos) && todos.length > 0 && todos.length <= TODO_LIMIT
    && todos.every(todo => {
      if (!exactTodoKeys(todo, ["todoId", "ownerRole", "title", "acceptanceCriteria"]) || !isUuid(todo.todoId)) return false;
      const {todoId, ...task} = todo;
      return validTaskInput(task);
    }) && new Set(todos.map(todo => todo.todoId)).size === todos.length;
}

function validSeed(payload) {
  return exactTodoKeys(payload, ["candidate", "todos"]) && validTodoCandidate(payload.candidate)
    && validTaskList(payload.todos);
}

export const LIVE_TODO_PHASES = Object.freeze(["WORKER_INITIAL", "JUDGE", "CRITIC", "WORKER_FOLLOWUP"]);
export const LIVE_TODO_MAX_ROUNDS = 3;
export const liveTodoRole = phase => phase.startsWith("WORKER_") ? "WORKER" : phase;
export function validLiveTodoTasks(tasks) {
  return Array.isArray(tasks) && tasks.length >= 3 && tasks.length <= TODO_LIMIT && tasks.every(validTaskInput)
    && TODO_ROLES.every(role => tasks.some(task => task.ownerRole === role))
    && tasks.reduce((size, task) => size + task.title.length + task.acceptanceCriteria.length, 0) <= 16_000;
}
export function seedLiveTodoPayload(objectiveSha256, tasks, maxRounds = LIVE_TODO_MAX_ROUNDS) {
  if (!isDigest(objectiveSha256) || !validLiveTodoTasks(tasks)) throw todoError("TODO_INPUT_INVALID", "Live TODOs require explicit tasks for all three roles.");
  if (!Number.isSafeInteger(maxRounds) || maxRounds < 1 || maxRounds > LIVE_TODO_MAX_ROUNDS) throw todoError("TODO_INPUT_INVALID", "Invalid TODO round limit.");
  return { objectiveSha256, maxRounds, verdictProtocol:2, todos:tasks.map(task => ({ todoId:randomUUID(), ...task })) };
}

function validLiveSeed(payload) {
  return (exactTodoKeys(payload, ["objectiveSha256", "todos"]) || exactTodoKeys(payload, ["objectiveSha256", "maxRounds", "todos"])
    || (exactTodoKeys(payload, ["objectiveSha256", "maxRounds", "todos", "verdictProtocol"]) && payload.verdictProtocol === 2
      && Number.isSafeInteger(payload.maxRounds)))
    && isDigest(payload.objectiveSha256) && (payload.maxRounds === undefined
      || (Number.isSafeInteger(payload.maxRounds) && payload.maxRounds >= 1 && payload.maxRounds <= LIVE_TODO_MAX_ROUNDS))
    && validTaskList(payload.todos) && TODO_ROLES.every(role => payload.todos.some(todo => todo.ownerRole === role))
    && payload.todos.reduce((size, todo) => size + todo.title.length + todo.acceptanceCriteria.length, 0) <= 16_000;
}
const reviewTurn = value => typeof value === "string" && value.startsWith("plain_turn_") && isUuid(value.slice(11));
function validLiveCapture(value, phase) {
  const {workerCount, ...candidate} = value ?? {};
  return Number.isSafeInteger(workerCount) && workerCount >= 1 && (phase === "WORKER_FOLLOWUP" ? validWorkerObservation(candidate) : validTodoCandidate(candidate));
}
const livePhaseFor = (ledger, fail) => {
  const last = ledger.execution.at(-1);
  if (!last) return { phase:"WORKER_INITIAL", round:1 };
  if (last.status !== "RETURNED") fail();
  if (last.phase === "WORKER_INITIAL" || last.phase === "WORKER_FOLLOWUP") return { phase:"JUDGE", round:ledger.round };
  if (last.phase === "JUDGE") return { phase:"CRITIC", round:ledger.round };
  if (last.phase === "CRITIC" && ledger.decisions.at(-1)?.round === ledger.round
    && ledger.todos.some(todo => todo.status !== "RESOLVED")
    && (ledger.verdictProtocol !== 2 || (ledger.round < ledger.maxRounds && liveTodoReworkIds(ledger).length))) {
    return { phase:"WORKER_FOLLOWUP", round:ledger.round };
  }
  fail();
};
const approval = value => ["APPROVED", "NEEDS_WORK", "INSUFFICIENT"].includes(value);
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const verdict = sentence => {
  const value = sentence.toLocaleLowerCase();
  if (/(근거.{0,8}부족|판단.{0,8}불가|확인할 수 없|불명확|insufficient evidence|cannot verify|unable to verify|unclear)/u.test(value)) return "INSUFFICIENT";
  if (/(승인되지|승인할 수 없|통과하지 못|충족하지 못|해결되지|not approved|not satisfied|does not satisfy|not complete|not completed|not correct|not accepted)/u.test(value)) return "NEEDS_WORK";
  if (/(미해결|미충족|누락|부족|수정.{0,8}필요|보완.{0,8}필요|needs? work|must fix|missing|incomplete|does not meet|fails?)/u.test(value)) return "NEEDS_WORK";
  if (/(해결|충족|완료|승인|통과|문제.{0,5}없|적절|approved|satisf(?:y|ies|ied)|satisfied|complete|meets? the|passes?|looks good|no changes needed|correct)/u.test(value)) return "APPROVED";
  return null;
};
/** Conservative natural-language interpretation: absent or conflicting evidence remains unresolved. */
export function classifyLiveTodoApproval(answer, todo) {
  if (typeof answer !== "string" || !answer.trim() || !todo || typeof todo.title !== "string") return "INSUFFICIENT";
  const anchors = [todo.todoId, todo.title].filter(value => typeof value === "string" && value.trim());
  const sentences = answer.split(/(?<=[.!?。！？\n])\s*/u).filter(Boolean);
  const directlyAnchored = sentences.filter(sentence => anchors.some(anchor =>
    new RegExp(escapeRegExp(anchor), "iu").test(sentence)));
  const id = typeof todo.todoId === "string" ? todo.todoId : null;
  const idOnLine = id ? new RegExp(`\\b${escapeRegExp(id)}\\b`, "iu") : null;
  const isTodoIdHeading = line => {
    const value = line.trim();
    const structured = /^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|\*\*|TODO\b|TASK\b)/iu.test(value);
    return structured && Boolean(idOnLine?.test(value));
  };
  const isSectionOrItemBoundary = line => {
    const value = line.trim();
    if (!value) return false;
    if (/^(?:#{1,6}\s+|[-*_]{3,}$|={3,}$)/u.test(value)) return true;
    if (/^(?:[-*+]\s+|\d+[.)]\s+)(?:TODO\b|TASK\b|REQUIREMENT\b|AC\b)/iu.test(value)) return true;
    if (/^\*\*(?:TODO\b|TASK\b|REQUIREMENT\b|OVERALL\b|SUMMARY\b|CONCLUSION\b)/iu.test(value)) return true;
    return Boolean(id && new RegExp(`\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b`, "iu")
      .test(value.replace(new RegExp(escapeRegExp(id), "iu"), "")));
  };
  const isMultiItemVerdict = sentence => /(?:\b(?:both|all|several|multiple)\b.{0,80}\b(?:todos?|tasks?|items?|requirements?)\b|\b(?:todos?|tasks?|items?|requirements?)\b.{0,80}\b(?:both|all|several|multiple)\b|둘\s*다|여러\s*(?:TODO|항목)|모든\s*(?:TODO|항목))/iu.test(sentence);
  const lines = answer.split(/\r?\n/u);
  const scopedSentences = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!isTodoIdHeading(lines[index])) continue;
    const block = [];
    for (let next = index + 1; next < lines.length; next += 1) {
      if (isTodoIdHeading(lines[next]) || isSectionOrItemBoundary(lines[next])) break;
      block.push(lines[next]);
    }
    scopedSentences.push(...block.join("\n").split(/(?<=[.!?。！？\n])\s*/u).filter(Boolean));
  }
  const outcomes = [...new Set([...directlyAnchored, ...scopedSentences]
    .filter(sentence => !isMultiItemVerdict(sentence)).map(verdict).filter(Boolean))];
  return outcomes.length === 1 ? outcomes[0] : "INSUFFICIENT";
}
export function summarizeLiveTodoApprovals(values) {
  if (!Array.isArray(values) || !values.length || values.some(value => !approval(value))) return "INSUFFICIENT";
  if (values.includes("INSUFFICIENT")) return "INSUFFICIENT";
  if (values.includes("NEEDS_WORK")) return "NEEDS_WORK";
  return "APPROVED";
}

/** Parse only the explicit, role- and Turn-bound verdict block of a new-protocol response. */
export function parseLiveTodoVerdicts(answer, role, turnId, todos) {
  const fail = reason => todos.map(({todoId}) => ({todoId, approval:"INSUFFICIENT", reason}));
  if (!["JUDGE", "CRITIC"].includes(role) || !reviewTurn(turnId) || typeof answer !== "string") return fail("MARKER_INVALID");
  const lines = answer.replace(/\r\n/gu, "\n").split("\n").map(line => line.replace(/[ \t]+$/u, "")).filter(Boolean);
  const markers = lines.map((line, index) => /^\s*판정시작(?:\s|$)/u.test(line) ? index : -1).filter(index => index >= 0);
  if (markers.length !== 1 || lines[markers[0]] !== `판정시작 ${role} ${turnId}`) return fail("MARKER_INVALID");
  const allowed = new Set(todos.map(todo => todo.todoId)), results = new Map();
  for (const line of lines.slice(markers[0] + 1)) {
    const match = /^판정 ([0-9a-f-]+) (통과|반려|근거부족)$/u.exec(line);
    if (!match || !allowed.has(match[1])) return fail("FORMAT_INVALID");
    const [, id, verdict] = match;
    if (results.has(id)) results.set(id, {approval:"INSUFFICIENT", reason:"ID_DUPLICATE"});
    else results.set(id, {approval:({통과:"APPROVED", 반려:"NEEDS_WORK", 근거부족:"INSUFFICIENT"})[verdict],
      reason:verdict === "근거부족" ? "EXPLICIT_INSUFFICIENT" : null});
  }
  return todos.map(({todoId}) => ({todoId, ...(results.get(todoId) ?? {approval:"INSUFFICIENT", reason:"ID_MISSING"})}));
}

/** The same bound decision snapshot governs the prompt and the replayed assignment. */
export function liveTodoReworkIds(ledger) {
  const pending = ledger.todos.filter(todo => todo.status !== "RESOLVED");
  if (!ledger.candidate || pending.some(todo => todo.status !== "OPEN" || !todo.decision
    || todo.decision.round !== ledger.round || todo.decision.candidateDiffSha256 !== ledger.candidate.diffSha256
    || !reviewTurn(todo.decision.judgeTurnId) || !reviewTurn(todo.decision.criticTurnId)
    || !isDigest(todo.decision.judgeResponseSha256) || !isDigest(todo.decision.criticResponseSha256)
    || !approval(todo.decision.judgeApproval) || !approval(todo.decision.criticApproval))) {
    throw todoError("TODO_REWORK_DECISION_INVALID", "Current candidate and round decisions are required.");
  }
  return pending.filter(todo => [todo.decision.judgeApproval, todo.decision.criticApproval].includes("NEEDS_WORK"))
    .map(todo => todo.todoId);
}
function replayLiveTodo(prior, event, identity, fail) {
  const execution = prior.execution;
  const last = execution.at(-1);
  const p = event.payload;
  if (prior.terminal) fail();
  if (last?.observationOnly && (event.type !== "RUN_TERMINATED" || p?.status !== "BLOCKED"
    || p.reasonCode !== (last.evidence.diffUtf8Bytes === 0 ? "NO_REWORK_DIFF" : "NO_DIFF_PROGRESS"))) fail();
  if (event.type === "ROLE_STARTED") {
    const expected = livePhaseFor(prior, fail);
    const hasRound = Object.hasOwn(p ?? {}, "round");
    if (!exactTodoKeys(p, hasRound ? ["phase", "round", "promptSha256", "turnId", "diffSha256", "instructionsSha256"]
      : ["phase", "promptSha256", "turnId", "diffSha256", "instructionsSha256"])
      || p.phase !== expected.phase || (hasRound && p.round !== expected.round) || !isDigest(p.promptSha256)) fail();
    const phase = expected.phase;
    const role = liveTodoRole(phase);
    if (role === "WORKER" ? (p.turnId !== null || p.diffSha256 !== null || p.instructionsSha256 !== null)
      : (!reviewTurn(p.turnId) || !prior.candidate || p.diffSha256 !== prior.candidate.diffSha256
        || (p.instructionsSha256 !== null && !isDigest(p.instructionsSha256))
        || execution.some(item => item.turnId === p.turnId))) fail();
    const rework = phase === "WORKER_FOLLOWUP" && prior.verdictProtocol === 2 ? new Set(liveTodoReworkIds(prior)) : null;
    return { ...prior, ...identity, execution:[...execution, { ...p, round:expected.round, role, status:"STARTED", startedAt:event.createdAt }],
      todos:prior.todos.map(todo => todo.status === "OPEN"
        && (rework ? rework.has(todo.todoId) : phase === "WORKER_FOLLOWUP" || todo.ownerRole === role)
        ? { ...todo, status:"ASSIGNED", assignedRole:role, assignedAt:event.createdAt } : {...todo}) };
  }
  if (event.type === "ROUND_DECIDED") {
    if (!last || last.phase !== "CRITIC" || last.status !== "RETURNED"
      || (prior.verdictProtocol === 2 && prior.decisions.at(-1)?.round === prior.round)
      || !exactTodoKeys(p, ["round", "candidateDiffSha256", "judge", "critic", "todos"])
      || p.round !== prior.round || p.candidateDiffSha256 !== prior.candidate?.diffSha256
      || !exactTodoKeys(p.judge, ["turnId", "responseSha256", "approval"])
      || !exactTodoKeys(p.critic, ["turnId", "responseSha256", "approval"])
      || p.judge.turnId !== execution.at(-2)?.turnId || p.critic.turnId !== last.turnId
      || !isDigest(p.judge.responseSha256) || !isDigest(p.critic.responseSha256)
      || (prior.verdictProtocol === 2 && (p.judge.responseSha256 !== execution.at(-2)?.evidence?.responseSha256
        || p.critic.responseSha256 !== last.evidence?.responseSha256))
      || !approval(p.judge.approval) || !approval(p.critic.approval)
      || !Array.isArray(p.todos) || p.todos.length !== prior.todos.filter(todo => todo.status !== "RESOLVED").length) fail();
    const seen = new Set();
    const pending = prior.todos.filter(todo => todo.status !== "RESOLVED");
    const decided = pending.map(todo => {
      const row = p.todos.find(item => item?.todoId === todo.todoId);
      if (!row || !exactTodoKeys(row, ["todoId", "judgeApproval", "criticApproval", "outcome", "reasonCode"])
        || seen.has(row.todoId) || !approval(row.judgeApproval) || !approval(row.criticApproval)) fail();
      seen.add(row.todoId);
      const outcome = row.judgeApproval === "APPROVED" && row.criticApproval === "APPROVED" ? "RESOLVED" : "OPEN";
      const reasonCode = outcome === "RESOLVED" ? "BOTH_REVIEWERS_APPROVED"
        : row.judgeApproval === "INSUFFICIENT" || row.criticApproval === "INSUFFICIENT" ? "REVIEW_EVIDENCE_INSUFFICIENT" : "REVIEW_REQUIRES_WORK";
      if (row.outcome !== outcome || row.reasonCode !== reasonCode) fail();
      return { ...todo, status:outcome, assignedRole:null, assignedAt:null, decision:{round:p.round, candidateDiffSha256:p.candidateDiffSha256,
        judgeApproval:row.judgeApproval, criticApproval:row.criticApproval, reasonCode,
        judgeTurnId:p.judge.turnId, criticTurnId:p.critic.turnId,
        judgeResponseSha256:p.judge.responseSha256, criticResponseSha256:p.critic.responseSha256} };
    });
    if (seen.size !== pending.length) fail();
    if (p.judge.approval !== summarizeLiveTodoApprovals(decided.map(todo => todo.decision.judgeApproval))
      || p.critic.approval !== summarizeLiveTodoApprovals(decided.map(todo => todo.decision.criticApproval))) fail();
    const byId = new Map(decided.map(todo => [todo.todoId, todo]));
    const todos = prior.todos.map(todo => byId.get(todo.todoId) ?? {...todo});
    return { ...prior, ...identity, todos, decisions:[...prior.decisions, structuredClone(p)] };
  }
  if (event.type === "RUN_TERMINATED") {
    if (!exactTodoKeys(p, ["round", "status", "reasonCode", "openTodoIds"])
      || p.round !== prior.round || !["RESOLVED", "BLOCKED"].includes(p.status)
      || !["ALL_REQUIRED_TODOS_RESOLVED", "ROUND_LIMIT_REACHED", "NO_DIFF_PROGRESS", "NO_REWORK_DIFF",
        "EXECUTION_FAILED", "SUBMISSION_UNCERTAIN", ...(prior.verdictProtocol === 2 ? ["REVIEW_EVIDENCE_INSUFFICIENT"] : [])].includes(p.reasonCode)
      || !Array.isArray(p.openTodoIds) || new Set(p.openTodoIds).size !== p.openTodoIds.length
      || canonicalJson([...p.openTodoIds].sort()) !== canonicalJson(prior.todos.filter(todo => todo.status !== "RESOLVED").map(todo => todo.todoId).sort())) fail();
    if (p.status === "RESOLVED" ? (p.reasonCode !== "ALL_REQUIRED_TODOS_RESOLVED" || p.openTodoIds.length !== 0
      || prior.todos.some(todo => todo.status !== "RESOLVED"))
      : p.reasonCode === "ALL_REQUIRED_TODOS_RESOLVED" || p.openTodoIds.length === 0
        || (p.reasonCode === "ROUND_LIMIT_REACHED" && prior.round < prior.maxRounds)) fail();
    if (p.reasonCode === "REVIEW_EVIDENCE_INSUFFICIENT"
      && (last?.phase !== "CRITIC" || last.status !== "RETURNED" || prior.decisions.at(-1)?.round !== prior.round
        || prior.round >= prior.maxRounds || liveTodoReworkIds(prior).length)) fail();
    if (prior.verdictProtocol === 2) {
      const decided = last?.phase === "CRITIC" && last.status === "RETURNED" && prior.decisions.at(-1)?.round === prior.round;
      const observed = last?.phase === "WORKER_FOLLOWUP" && last.status === "RETURNED" && last.observationOnly;
      if ((p.reasonCode === "ALL_REQUIRED_TODOS_RESOLVED" && !decided)
        || (p.reasonCode === "ROUND_LIMIT_REACHED" && (!decided || prior.round < prior.maxRounds))
        || (p.reasonCode === "NO_REWORK_DIFF" && (!observed || last.evidence.diffUtf8Bytes !== 0))
        || (p.reasonCode === "NO_DIFF_PROGRESS" && (!observed || !last.evidence.diffUtf8Bytes))
        || (p.reasonCode === "EXECUTION_FAILED" && (last?.phase !== "WORKER_FOLLOWUP" || last.status !== "STARTED"))
        || p.reasonCode === "SUBMISSION_UNCERTAIN") fail();
    }
    return { ...prior, ...identity, terminal:{...structuredClone(p), at:event.createdAt} };
  }
  const observationOnly = event.type === "FOLLOWUP_OBSERVED";
  if ((observationOnly && last?.phase !== "WORKER_FOLLOWUP") || (!observationOnly && event.type !== "ROLE_RETURNED") || !last || last.status !== "STARTED"
    || !exactTodoKeys(p, ["phase", "evidence"]) || p.phase !== last.phase) fail();
  const e = p.evidence;
  if (last.role === "WORKER") {
    const workerCount = execution.filter(item => item.role === "WORKER").length;
    const {workerCount:observedWorkerCount, ...candidate} = e ?? {};
    if (!validLiveCapture(e, last.phase) || execution.some(item => item.evidence?.workerTurnId === candidate.workerTurnId)
      || (last.phase === "WORKER_FOLLOWUP" && candidate.workerThreadId !== prior.candidate?.workerThreadId)) fail();
    if (observedWorkerCount !== workerCount) fail();
    if (observationOnly) {
      if (candidate.diffUtf8Bytes !== 0 && (candidate.diffSha256 !== prior.candidate.diffSha256
        || candidate.diffUtf8Bytes !== prior.candidate.diffUtf8Bytes)) fail();
      return {...prior, ...identity, execution:[...execution.slice(0,-1), {...last, status:"RETURNED",
        observationOnly:true, returnedAt:event.createdAt, evidence:structuredClone(e)}]};
    }
    if (!validTodoCandidate(candidate)
      || (prior.verdictProtocol === 2 && last.phase === "WORKER_FOLLOWUP"
        && candidate.diffSha256 === prior.candidate?.diffSha256)) fail();
  } else if (!exactTodoKeys(e, ["turnId", "sessionId", "conversationId", "userMessageId", "assistantMessageId", "captureId", "responseSha256"])
    || e.turnId !== last.turnId || e.sessionId !== `web_${event.runId}_${last.role}` || !isDigest(e.responseSha256)
    || !isUuid(e.captureId) || ![e.conversationId,e.userMessageId,e.assistantMessageId].every(value => text(value, 2048))
    || execution.some(item => item.role !== last.role && item.evidence?.conversationId === e.conversationId)) fail();
  const isWorkerFollowup = last.phase === "WORKER_FOLLOWUP";
  const {workerCount:_workerCount, ...workerCandidate} = last.role === "WORKER" ? e : {};
  return { ...prior, ...identity, ...(last.phase === "WORKER_INITIAL" || isWorkerFollowup ? {candidate:structuredClone(workerCandidate)} : {}),
    ...(isWorkerFollowup ? {round:prior.round + 1, todos:prior.todos.map(todo => todo.status === "RESOLVED"
      ? {...todo} : ({...todo,status:"OPEN",assignedRole:null,assignedAt:null,decision:null}))} : {}),
    execution:[...execution.slice(0,-1), { ...last, status:"RETURNED", returnedAt:event.createdAt, evidence:structuredClone(e) }] };
}

/** Events record explicit task assignments and observed execution; none resolves a TODO. */
export function buildTodoEvent(runId, prior, type, payload) {
  if (!isTodoRunId(runId)) throw todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.");
  const content = { schemaVersion:TODO_LEDGER_VERSION, runId, revision:(prior?.revision ?? 0) + 1,
    previousHash:prior?.headHash ?? null, actor:"CONTROLLER_OPERATOR", type, payload:structuredClone(payload), createdAt:new Date().toISOString() };
  const event = { ...content, hash:sha256CanonicalJson(content) };
  // Validate before publication, not just during later replay.
  replayTodoEvent(runId, prior, event);
  return event;
}

/** @returns {any} */
export function replayTodoEvent(runId, prior, event) {
  const fail = () => { throw todoError("TODO_LEDGER_INVALID", "TODO event identity, hash, revision or transition is invalid."); };
  if (!isTodoRunId(runId) || !exactTodoKeys(event, ["schemaVersion", "runId", "revision", "previousHash", "actor", "type", "payload", "createdAt", "hash"])
    || event.schemaVersion !== TODO_LEDGER_VERSION || event.actor !== "CONTROLLER_OPERATOR" || event.runId !== runId || (prior && prior.runId !== runId)
    || event.revision !== (prior?.revision ?? 0) + 1 || event.previousHash !== (prior?.headHash ?? null)
    || !text(event.createdAt, 64) || !Number.isFinite(Date.parse(event.createdAt)) || !isDigest(event.hash)) fail();
  const {hash, ...content} = event;
  if (sha256CanonicalJson(content) !== hash) fail();
  const identity = { schemaVersion:TODO_LEDGER_VERSION, runId, revision:event.revision, headHash:hash };
  if (!prior) {
    if (event.type === "LIVE_SEED") {
      if (!validLiveSeed(event.payload)) fail();
      return { ...identity, mode:"LIVE", objectiveSha256:event.payload.objectiveSha256,
        ...(event.payload.verdictProtocol === 2 ? {verdictProtocol:2} : {}),
        maxRounds:event.payload.maxRounds ?? LIVE_TODO_MAX_ROUNDS, round:1, candidate:null, execution:[], decisions:[], terminal:null,
        todos:event.payload.todos.map(todo => ({ ...todo, status:"OPEN", assignedRole:null, assignedAt:null })) };
    }
    if (event.type !== "SEED" || !validSeed(event.payload)) fail();
    return { ...identity, candidate:structuredClone(event.payload.candidate),
      todos:event.payload.todos.map(todo => ({ ...todo, status:"OPEN", assignedAt:null })) };
  }
  if (prior.mode === "LIVE") return replayLiveTodo(prior, event, identity, fail);
  if (event.type !== "ASSIGN" || !exactTodoKeys(event.payload, ["todoId"]) || !isUuid(event.payload.todoId)) fail();
  const selected = prior.todos.find(todo => todo.todoId === event.payload.todoId);
  if (!selected || selected.status !== "OPEN") fail();
  return { ...identity, candidate:structuredClone(prior.candidate), todos:prior.todos.map(todo =>
    todo.todoId === selected.todoId ? { ...todo, status:"ASSIGNED", assignedAt:event.createdAt } : {...todo}) };
}

export function sameTodoCandidate(a, b) {
  return validTodoCandidate(a) && validTodoCandidate(b) && canonicalJson(a) === canonicalJson(b);
}
