import { randomUUID } from "node:crypto";
import { sha256Text } from "../domain/canonical-json.js";
import { calculateRunPolicyHash, freezeRunPolicy } from "../domain/run-policy.js";
import {
  createRunLimits,
  createInitialRunState,
  requestPause,
  resumeRun,
  setRunBlocker,
  transitionRunState,
} from "../domain/run-state-machine.js";
import { RunBlockerType, RunOutcomeType, RunPhase } from "../domain/vocabulary.js";
import { runOutcomeHash } from "../persistence/run-outcomes.js";

export class RunServiceError extends Error {
  constructor(message, code = "RUN_SERVICE_ERROR") {
    super(message);
    this.name = "RunServiceError";
    this.code = code;
  }
}

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${name} must be a non-empty string.`);
  }
  return value;
}

function requiredExpectedVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError("expectedVersion must be a positive safe integer.");
  }
  return value;
}

function requireCreateRunInput(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("createRun input must be a plain object.");
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("createRun input must be a plain object.");
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new TypeError("createRun input must not contain symbol properties.");
  }
  const allowed = new Set(["runId", "objective", "policy"]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new TypeError(`createRun input contains unsupported property ${JSON.stringify(key)}.`);
    }
  }
  if (!Object.hasOwn(value, "objective") || !Object.hasOwn(value, "policy")) {
    throw new TypeError("createRun input requires objective and policy.");
  }
  return value;
}

export class RunService {
  #store;
  #clock;
  #idFactory;
  #activeCommands = new Set();

  constructor({ store, clock = () => new Date().toISOString(), idFactory = randomUUID }) {
    if (!store || typeof store.createRun !== "function"
      || typeof store.appendEventAndUpdateProjection !== "function"
      || typeof store.getRun !== "function"
      || typeof store.createApproval !== "function"
      || typeof store.withTransaction !== "function") {
      throw new TypeError("RunService requires a compatible SQLite store.");
    }
    if (typeof clock !== "function" || typeof idFactory !== "function") {
      throw new TypeError("clock and idFactory must be functions.");
    }
    this.#store = store;
    this.#clock = clock;
    this.#idFactory = idFactory;
  }

  createRun(input) {
    const { run, frozenLimits } = this.prepareRun(input);
    this.#store.createRun(run, {
      eventId: `event_${this.#idFactory()}`,
      eventType: "RUN_CREATED",
      payload: run,
      createdAt: run.createdAt,
      runLimits: frozenLimits,
    });
    return run;
  }

  // Validate and allocate the run identity without writing a durable record.
  prepareRun(input) {
    const request = requireCreateRunInput(input);
    const runId = Object.hasOwn(request, "runId")
      ? request.runId
      : `run_${this.#idFactory()}`;
    const { objective } = request;
    requiredString(runId, "runId");
    requiredString(objective, "objective");
    const frozenPolicy = freezeRunPolicy(request.policy);
    const policyHash = calculateRunPolicyHash(frozenPolicy);
    const frozenLimits = createRunLimits(frozenPolicy.limits);
    const at = this.#clock();
    const run = createInitialRunState({
      runId,
      mode: frozenPolicy.mode,
      objective,
      objectiveHash: sha256Text(objective),
      policyHash,
      maxTurns: frozenLimits.maxTurns,
      createdAt: at,
    });
    return { run, frozenLimits };
  }

  getRun(runId) {
    requiredString(runId, "runId");
    return this.#store.getRun(runId);
  }

  pause({ runId, expectedVersion }) {
    return this.#write(runId, expectedVersion, "RUN_PAUSED", (current, at) => requestPause(current, {
      expectedVersion,
      updatedAt: at,
    }));
  }

  stop({ runId, expectedVersion }) {
    const outcome = { type: "CANCELLED", cancelledBy: "HUMAN" };
    return this.#store.withTransaction(() => {
      const next = this.#write(runId, expectedVersion, "RUN_COMPLETED", (current, at) => {
      if (["RUNTIME_APPROVAL", "RECOVERY_CONFIRMATION"].includes(current.blocker?.type)) {
        throw new RunServiceError("Resolve the pending approval or recovery operation first.", "RUN_BLOCKER_ALREADY_PRESENT");
      }
      return transitionRunState(current, {
        to: RunPhase.CANCELLED,
        blocker: null,
        expectedVersion,
        updatedAt: at,
      });
      }, { outcome, outcomeHash: runOutcomeHash(outcome) });
      this.#store.saveRunOutcome({ runId, outcome, createdAt: next.updatedAt });
      return next;
    });
  }

  failProvisioning({ runId, expectedVersion, errorCode }) {
    requiredString(errorCode, "errorCode");
    const outcome = { type: RunOutcomeType.FAILED, errorCode };
    const outcomeHash = runOutcomeHash(outcome);
    return this.#store.withTransaction(() => {
      const failed = this.#write(runId, expectedVersion, "RUN_COMPLETED", (current, at) => transitionRunState(current, {
        to: RunPhase.FAILED,
        blocker: null,
        expectedVersion,
        updatedAt: at,
      }), { outcome, outcomeHash });
      this.#store.saveRunOutcome({ runId, outcome, createdAt: failed.updatedAt });
      return failed;
    });
  }

  resume({ runId, expectedVersion }) {
    return this.#write(runId, expectedVersion, "RUN_RESUMED", (current, at) => resumeRun(current, {
      expectedVersion,
      updatedAt: at,
    }));
  }

  requestRuntimeApproval({ runId, expectedVersion, approvalId, scope }) {
    requiredString(runId, "runId");
    requiredString(approvalId, "approvalId");
    requiredExpectedVersion(expectedVersion);
    return this.#exclusive(runId, () => {
      const current = this.#requireRun(runId);
      if (current.version !== expectedVersion) {
        throw new RunServiceError(
          `Run version conflict: expected ${expectedVersion}, current ${current.version}.`,
          "RUN_VERSION_CONFLICT",
        );
      }
      if (current.blocker !== null) {
        throw new RunServiceError(
          `Run ${runId} already has an unresolved blocker.`,
          "RUN_BLOCKER_ALREADY_PRESENT",
        );
      }
      const at = this.#clock();
      const blocker = { type: RunBlockerType.RUNTIME_APPROVAL, approvalId };
      const next = setRunBlocker(current, {
        expectedVersion,
        blocker,
        updatedAt: at,
      });
      return this.#store.withTransaction((store) => {
        const approval = store.createApproval({
          approvalId,
          runId,
          status: "PENDING",
          scope,
          createdAt: at,
          updatedAt: at,
        });
        this.#persist(current, next, "RUNTIME_APPROVAL_REQUESTED", {
          approvalId,
          scopeHash: approval.scopeHash,
        }, at);
        return Object.freeze({ run: next, approval });
      });
    });
  }

  #write(runId, expectedVersion, eventType, reducer, details = {}) {
    requiredString(runId, "runId");
    requiredExpectedVersion(expectedVersion);
    return this.#exclusive(runId, () => {
      const current = this.#requireRun(runId);
      if (current.version !== expectedVersion) {
        throw new RunServiceError(
          `Run version conflict: expected ${expectedVersion}, current ${current.version}.`,
          "RUN_VERSION_CONFLICT",
        );
      }
      const at = this.#clock();
      const next = reducer(current, at);
      if (next === current) return current;
      this.#persist(current, next, eventType, details, at);
      return next;
    });
  }

  #persist(current, next, eventType, details, at) {
    this.#store.appendEventAndUpdateProjection({
      runId: current.runId,
      expectedVersion: current.version,
      eventId: `event_${this.#idFactory()}`,
      eventType,
      payload: { run: next, details },
      createdAt: at,
      nextRun: next,
    });
  }

  #requireRun(runId) {
    const run = this.#store.getRun(runId);
    if (!run) throw new RunServiceError(`Run ${runId} does not exist.`, "RUN_NOT_FOUND");
    return run;
  }

  #exclusive(runId, operation) {
    if (this.#activeCommands.has(runId)) {
      throw new RunServiceError(`Run ${runId} already has an active command.`, "RUN_COMMAND_IN_PROGRESS");
    }
    this.#activeCommands.add(runId);
    try {
      return operation();
    } finally {
      this.#activeCommands.delete(runId);
    }
  }
}

export { RunPhase };
