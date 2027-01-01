import { DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, validateDashboardRuntimeReadTimeout } from "../domain/dashboard-read-policy.js";
import { performance } from "node:perf_hooks";
import { diagnosticErrorCode } from "../diagnostics/server-observer.js";
import { createDiscussionRunPolicy } from "../domain/run-policy.js";
import { isTerminalRunPhase } from "../domain/run-state-machine.js";
import { canonicalConversationUrl } from "../runtime/web/binding.js";
import { redactForEvidence } from "../security/redaction.js";
import { publicCodeChange } from "../security/public-code-change.js";
import { sha256CanonicalJson } from "../domain/canonical-json.js";
import { projectRunActivity } from "./project-activity.js";

function reject(message, code = "INVALID_COMMAND") {
  throw Object.assign(new Error(message), { code });
}

function preserveArtifactReferences(value, hashes) {
  if (typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value)) hashes.add(value);
  else if (value && typeof value === "object") for (const child of Object.values(value)) preserveArtifactReferences(child, hashes);
}

function provisioningErrorMessage(error) {
  const code = error?.details?.cause?.code;
  const guidance = {
    NEEDS_REBIND: "Open the entered ChatGPT conversation URL in the browser with the connected extension, leave exactly one matching tab open, then retry Start.",
    AMBIGUOUS: "Close duplicate tabs for this conversation, leave one exact tab open, then retry Start.",
    REBIND_TAB_REQUIRED: "Select the exact ChatGPT conversation tab before reconnecting.",
    REBIND_CONVERSATION_MISMATCH: "The selected tab does not match the requested conversation URL.",
    CONTENT_SCRIPT_UNAVAILABLE: "Refresh the exact ChatGPT tab and verify the extension is enabled.",
    COMPOSER_UNAVAILABLE: "Wait for the ChatGPT composer to load, then refresh and reconnect.",
    UI_CONTRACT_CHANGED: "Wait for the ChatGPT composer to load. If it remains unavailable, refresh the conversation tab and check the extension, then retry Start.",
    SESSION_AUTH_REQUIRED: "Sign in to ChatGPT in the connected browser, open the entered conversation URL, then retry Start.",
  }[code];
  return guidance ? `${error.message} [${code}] ${guidance}` : error.message;
}

function dashboardRunSummary(run) {
  return {
    runId:run?.runId ?? run?.id ?? null,
    objective:run?.objective ?? "",
    phase:run?.phase ?? run?.status ?? "UNKNOWN",
    targetRoot:run?.projectRef?.targetRoot ?? run?.targetRoot ?? null,
    preparationId:run?.preparationId ?? null,
    conversationUrl:run?.conversationUrl ?? null,
    parentRunId:run?.followUp?.runId ?? run?.parentRunId ?? null,
    createdAt:run?.createdAt ?? null,
    updatedAt:run?.updatedAt ?? null,
    archivedAt:run?.archivedAt ?? null,
    activity:projectRunActivity(run),
  };
}

/** Authenticated dashboard projection and commands over the existing runtime. */
export class DashboardController {
  #getRuntime;
  #runtimeReadTimeoutMs;
  #preflight;
  #webSession;
  #transport;
  #starting = false;
  #jobs = new Map();
  #errors = new Map();
  #closed = false;
  #drafts = new Map();
  #receipts = new Map();
  #onDiagnostic;
  #snapshotSequence = 0;

  constructor({ getRuntime, preflight, webSession, transport, runtimeReadTimeoutMs = DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, onDiagnostic = undefined }) {
    this.#runtimeReadTimeoutMs = validateDashboardRuntimeReadTimeout(runtimeReadTimeoutMs);
    this.#getRuntime = getRuntime;
    this.#preflight = preflight;
    this.#webSession = webSession;
    this.#transport = transport;
    this.#onDiagnostic = onDiagnostic;
  }

  isDispatching() { return this.#starting || this.#jobs.size > 0; }

  /** @param {any} live
   * @param {{preparationOnly?: boolean, codeRuns?: any[], discussionRuns?: any[], targetRoot?: string}} [options]
   */
  preparationBlocked(live, { preparationOnly = false, codeRuns, discussionRuns, targetRoot } = {}) {
    return this.isDispatching() || Boolean(this.#webSession?.activeTurnId)
      || Boolean(live.codeChanges?.busy?.({ preparationOnly, runs:codeRuns, targetRoot }))
      || (discussionRuns ?? live.store.listRuns()).some((run) => !isTerminalRunPhase(run.phase));
  }

  #discussionDeleteBlock(run) {
    if (!isTerminalRunPhase(run.phase)) return {code:"RUN_NOT_TERMINAL", message:"Only finished runs can be deleted."};
    if (this.#jobs.has(run.runId)) return {code:"RUN_BUSY", message:"Wait for the run to finish."};
    return null;
  }

  async snapshot(runId = null, onDiagnostic = this.#onDiagnostic, targetRoot = undefined) {
    const snapshotId = ++this.#snapshotSequence;
    let stepSequence = 0;
    // Fixed stage names and local counters only; never include run contents,
    // identifiers, paths or error messages. Reads retain their synchronous order.
    const begin = (stage, detail = {}) => {
      if (typeof onDiagnostic !== "function") return (_status, _error = undefined) => {};
      const context = { snapshotId, stepId:++stepSequence, ...detail };
      const started = performance.now();
      const emit = (status, error = undefined) => {
        try { onDiagnostic({type:`state.snapshot.${stage}.${status}`, ...context,
          ...(status === "started" ? {} : {elapsedMs:performance.now()-started}),
          ...(status === "failed" ? {errorCode:diagnosticErrorCode(error)} : {})}); }
        catch { /* Diagnostic failures cannot change a snapshot or its errors. */ }
      };
      emit("started");
      return emit;
    };
    const read = (stage, operation, detail = {}) => {
      const finish = begin(stage, detail);
      try { const value = operation(); finish("completed"); return value; }
      catch (error) { finish("failed", error); throw error; }
    };
    let live;
    let runtimeReadTimer;
    const runtimeRead = begin("runtime");
    try {
      // Bound this read only; runtime initialization remains shared with commands.
      live = await Promise.race([
        this.#getRuntime(),
        new Promise((_, rejectRead) => {
          runtimeReadTimer = setTimeout(() => rejectRead(Object.assign(
            new Error("Live runtime initialization is still pending."),
            { code:"LIVE_RUNTIME_READ_TIMEOUT" },
          )), this.#runtimeReadTimeoutMs);
        }),
      ]);
      runtimeRead("completed");
    } catch (error) {
      runtimeRead("failed", error);
      return {
        run:null,
        runs:[],
        sessions:[],
        messages:[],
        deliveries:[],
        approvals:[],
        events:[],
        outcome:null,
        commandCapabilities:[],
        preflight:read("preflight", () => this.#preflight()),
        error:null,
        runtimeAvailability:{
          ready:false,
          code:typeof error?.code === "string" && error.code ? error.code : "LIVE_RUNTIME_UNAVAILABLE",
          message:redactForEvidence(error?.message || "Live runtime is unavailable."),
        },
        dataKnowledge:{ runs:{ status:"UNAVAILABLE" } },
        starting:this.#starting,
        drafts:{},
      };
    } finally {
      clearTimeout(runtimeReadTimer);
    }
    const store = live.store;
    const codeRuns = read("code-runs", () => live.codeChanges?.list() ?? []);
    const discussionRuns = read("discussion-runs", () => [...store.listRuns()]);
    const preparationStartBlocked = this.preparationBlocked(live, { preparationOnly:true, codeRuns, discussionRuns });
    const preparationApprovalBlocked = preparationStartBlocked || this.preparationBlocked(live, { codeRuns, discussionRuns, targetRoot });
    const codeSnapshots = codeRuns.map((r, index) => {
      const preflight = read("preflight", () => this.#preflight());
      return read("code-run", () => live.codeChanges.snapshot(r.runId, preflight).run,
        {scope:"list", index, count:codeRuns.length});
    });
    const runs = read("sort", () => [...discussionRuns, ...codeSnapshots]
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))));
    const run = runId ? read("selected-run", () => store.getRun(runId)) : runs.at(-1) ?? null;
    const codeRun = codeRuns.find((r) => r.runId === (runId || run?.runId));
    if (codeRun) {
      const preflight = read("preflight", () => this.#preflight());
      const snapshot = read("code-run", () => live.codeChanges.snapshot(codeRun.runId, preflight), {scope:"selected"});
      return {
        ...snapshot,
        preparationStartBlocked,
        preparationApprovalBlocked,
        runs:read("summaries", () => runs.map(dashboardRunSummary)),
        runtimeAvailability:{ ready:true, code:null, message:null },
        dataKnowledge:{ runs:{ status:runs.length ? "AVAILABLE_NONEMPTY" : "AVAILABLE_EMPTY" } },
      };
    }
    if (runId && !run) reject("Run not found.", "RUN_NOT_FOUND");
    const commands = ["state.get", "evidence.export"];
    const sessions = run ? read("sessions", () => store.listAgentSessions(run.runId)) : [];
    const runtimes = run ? read("runtime-sessions", () => live.composition.getRuntimeSessions(run.runId)) : null;
    if (run && !isTerminalRunPhase(run.phase)) {
      commands.push("run.pause", "run.stop");
      const deliveries = read("deliveries", () => store.listDeliveries(run.runId));
      const restorable = !runtimes && !run.blocker && deliveries.some((d) => d.state === "PENDING")
        && deliveries.every((d) => ["PENDING", "RELAYED", "RESPONSE_COMPLETED"].includes(d.state));
      if ((runtimes && run.paused && !this.#errors.has(run.runId)) || (restorable && read("preflight", () => this.#preflight()).readyForProvisioning)) commands.push("run.resume");
      if (run.activeActor && runtimes) commands.push("run.interrupt");
      if (run.activeActor === "CODEX_AGENT" && runtimes?.CODEX_AGENT?.steer) commands.push("run.steer");
    }
    if (run && !this.#discussionDeleteBlock(run)) commands.push("run.delete");
    if (run && !run.activeActor && !this.#jobs.has(run.runId)) {
      commands.push("web.session.focus", "web.session.rebind");
    }
    const messages = run ? read("messages", () => store.listAgentMessages(run.runId)) : [];
    const inputs = run ? read("turn-inputs", () => store.listAgentTurnInputs(run.runId)) : [];
    return {
      run,
      preparationStartBlocked,
      preparationApprovalBlocked,
      runs:read("summaries", () => runs.map(dashboardRunSummary)),
      sessions: sessions.map((session) => ({
        ...session,
        ...(session.actor === "CHATGPT_WEB_AGENT" && this.#transport?.snapshot?.binding?.runId === run.runId
          ? this.#transport.snapshot.binding : {}),
        activeTurnId: runtimes?.[session.actor]?.activeTurnId ?? session.activeTurnId,
      })),
      messages: [
        ...messages,
        ...inputs.map((input, index) => ({
          messageId: input.inputId, runId: input.runId, toActor: input.targetActor,
          fromActor: "CONTROLLER", origin: "CONTROLLER", kind: input.kind,
          content: JSON.stringify(input.payload, null, 2), createdAt: input.createdAt,
          sequence: index + 0.5,
        })),
      ],
      deliveries: run ? read("deliveries", () => store.listDeliveries(run.runId)) : [],
      approvals: run ? read("approvals", () => store.listApprovals({ runId: run.runId })) : [],
      events: run ? read("events", () => store.listDomainEvents(run.runId)) : [],
      outcome: run ? read("outcome", () => store.getRunOutcome(run.runId)) : null,
      commandCapabilities: commands,
      preflight: read("preflight", () => this.#preflight()),
      runtimeAvailability:{ ready:true, code:null, message:null },
      dataKnowledge:{ runs:{ status:runs.length ? "AVAILABLE_NONEMPTY" : "AVAILABLE_EMPTY" } },
      error: run ? this.#errors.get(run.runId) ?? (runtimes || isTerminalRunPhase(run.phase)
        ? null : "이 실행은 이전 서버 세션의 기록입니다. 자동 재전송하지 않습니다. 기록을 확인한 뒤 중단하고 새 실행을 시작하세요.") : null,
      starting: this.#starting,
      drafts: this.#drafts.get(run?.runId) ?? {},
    };
  }

  #launch(live, runId) {
    if (this.#jobs.has(runId) || this.#closed) return;
    const drafts = {};
    this.#drafts.set(runId, drafts);
    const listeners = Object.entries(live.composition.getRuntimeSessions(runId) || {}).map(([actor, session]) =>
      /** @type {any} */ (session).onEvent((event) => {
        if (event.type === "TEXT_DELTA") drafts[actor] = String(drafts[actor] || "") + String(event.delta ?? event.payload?.text ?? event.payload?.delta ?? "");
        if (["TURN_COMPLETED", "TURN_FAILED", "TURN_INTERRUPTED"].includes(event.type)) drafts[actor] = "";
      }));
    const job = Promise.resolve().then(() => live.composition.dispatchUntilSettled({ runId }))
      .catch((error) => {
        if (!this.#closed && !isTerminalRunPhase(live.store.getRun(runId)?.phase)) this.#errors.set(runId, redactForEvidence(error.message || "Run failed."));
      }).finally(() => {
        for (const unsubscribe of listeners) if (typeof unsubscribe === "function") unsubscribe();
        this.#jobs.delete(runId);
      });
    this.#jobs.set(runId, job);
  }

  /** @param {{type: string, payload?: any}} command */
  async execute({ type, payload = {} }) {
    if (this.#closed) reject("Server is shutting down.");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) reject("Invalid command payload.");
    const live = await this.#getRuntime();
    if (type === "state.get") return this.snapshot(payload.runId ?? null);
    if (this.#starting) reject("Session provisioning is still in progress.", "RUN_BUSY");
    if (live.codeChanges?.get(payload.runId)) {
      if (type !== "run.delete") return publicCodeChange(await live.codeChanges.command(type, payload));
      const history = live.codeChanges.store.history(payload.runId);
      const removed = new Set();
      for (const record of history) preserveArtifactReferences(record, removed);
      const result = await live.codeChanges.command(type, payload);
      const remaining = live.store.listArtifactHashes();
      for (const record of live.codeChanges.store.list()) {
        for (const version of live.codeChanges.store.history(record.runId)) preserveArtifactReferences(version, remaining);
      }
      for (const hash of removed) {
        live.artifactStore?.removeIfUnreferenced?.(hash, remaining);
        live.artifactStore?.removePrivateResponseIfUnreferenced?.(hash, remaining);
      }
      return result;
    }
    if (type === "run.start") {
      if (this.#starting || this.#jobs.size || live.codeChanges?.busy()) reject("Another run is active.", "RUN_BUSY");
      const preflight = this.#preflight();
      if (!(payload.mode === "DISCUSSION" ? preflight.readyForDiscussion ?? preflight.readyForProvisioning : preflight.readyForProvisioning)) reject("Check project configuration and browser extension before starting.", "PREFLIGHT_INCOMPLETE");
      if (live.store.listRuns().some((run) => !isTerminalRunPhase(run.phase))) reject("Stop the unfinished run before starting another.", "RUN_BUSY");
      if (payload.expectedVersion !== 0) reject("New runs require expectedVersion 0.");
      if (payload.mode === "CODE_CHANGE" || payload.mode === undefined) {
        if (!live.codeChanges) reject("Code change runtime is unavailable.");
        const allowed = new Set(["objective", "conversationUrl", "mode", "expectedVersion"]);
        if (Object.keys(payload).some((key) => !allowed.has(key))) reject("Project settings must come from server configuration.");
        this.#starting = true;
        try { return await live.codeChanges.start(payload); }
        catch (error) { error.message = provisioningErrorMessage(error); throw error; }
        finally { this.#starting = false; }
      }
      if (payload.mode !== "DISCUSSION") reject("Only DISCUSSION mode is supported.");
      if (typeof payload.objective !== "string" || !payload.objective.trim()) reject("Enter an objective.");
      if (!canonicalConversationUrl(payload.conversationUrl)) reject("Enter an exact ChatGPT conversation URL.");
      const policy = createDiscussionRunPolicy({ maxTurns: payload.maxTurns });
      this.#starting = true;
      try {
        const result = await live.composition.provisionRun({ objective: payload.objective.trim(), policy, webConversationUrl: payload.conversationUrl });
        this.#launch(live, result.run.runId);
        return { runId: result.run.runId };
      } catch (error) {
        error.message = provisioningErrorMessage(error);
        if (error.details?.runId) this.#errors.set(error.details.runId, redactForEvidence(error.message));
        throw error;
      } finally { this.#starting = false; }
    }
    const run = live.store.getRun(payload.runId);
    if (!run) reject("Run not found.", "RUN_NOT_FOUND");
    if (payload.expectedVersion !== run.version) reject("Run changed; refresh and try again.", "RUN_VERSION_CONFLICT");
    const input = { runId: run.runId, expectedVersion: run.version };
    const sessions = live.composition.getRuntimeSessions(run.runId);
    switch (type) {
      case "run.delete": {
        const blocker = this.#discussionDeleteBlock(run);
        if (blocker) reject(blocker.message, blocker.code);
        const runArtifacts = live.store.listArtifactHashes(run.runId);
        live.store.deleteRun(run.runId);
        const remainingArtifacts = live.store.listArtifactHashes();
        for (const codeRun of live.codeChanges?.list() ?? []) {
          preserveArtifactReferences(codeRun, remainingArtifacts);
        }
        for (const hash of runArtifacts) live.artifactStore?.removeIfUnreferenced?.(hash, remainingArtifacts);
        if (this.#drafts.has(run.runId)) this.#drafts.delete(run.runId);
        this.#errors.delete(run.runId);
        return { runId: run.runId, deleted: true };
      }
      case "run.pause": return live.composition.runService.pause(input);
      case "run.resume":
        if (this.#errors.has(run.runId)) reject("Inspect the failed run before restarting.", "RECOVERY_REQUIRED");
        if (!sessions) {
          this.#starting = true;
          try { await live.composition.restorePendingRun(run.runId); }
          finally { this.#starting = false; }
        }
        live.composition.runService.resume(input);
        this.#launch(live, run.runId);
        return { runId: run.runId };
      case "run.stop": {
        const active = sessions?.[run.activeActor];
        const turnId = active?.activeTurnId;
        const stopped = live.composition.runService.stop(input);
        if (turnId) await active.interrupt({ turnId });
        return stopped;
      }
      case "run.interrupt": {
        const session = sessions?.[run.activeActor];
        if (!session || payload.actor !== run.activeActor || !payload.turnId || payload.turnId !== session.activeTurnId) reject("Active turn changed.");
        live.composition.runService.pause(input);
        return session.interrupt({ turnId: payload.turnId });
      }
      case "run.steer": {
        const session = sessions?.[payload.actor];
        if (payload.actor !== "CODEX_AGENT" || run.activeActor !== payload.actor || !session?.steer || payload.turnId !== session.activeTurnId) reject("Steering requires the active Codex turn.");
        if (typeof payload.text !== "string" || !payload.text.trim()) reject("Enter steering text.");
        return session.steer({ turnId: payload.turnId, text: payload.text });
      }
      case "web.session.focus":
      case "web.session.rebind": {
        if (run.activeActor || this.#jobs.has(run.runId)) reject("Wait for the active turn to finish.");
        const record = live.store.listAgentSessions(run.runId).find((s) => s.actor === "CHATGPT_WEB_AGENT");
        const binding = this.#transport?.snapshot?.binding;
        if (record?.sessionId !== payload.sessionId || binding?.runId !== run.runId) reject("Exact Web session binding is unavailable.");
        return this.#webSession.resume({ binding, focus: type === "web.session.focus" });
      }
      case "evidence.export":
        return redactForEvidence({ ...(await this.snapshot(run.runId)), proposals: live.store.listProposalArtifacts(run.runId) });
      default: reject(`Unsupported command: ${type}`, "COMMAND_UNAVAILABLE");
    }
  }

  async executeDurable(command) {
    if (typeof command.requestId !== "string" || !command.requestId || command.requestId.length > 200) reject("A bounded command requestId is required.");
    const live = await this.#getRuntime();
    const store = live.codeChanges?.store;
    if (!store) reject("Durable command storage is unavailable.");
    const hash = sha256CanonicalJson(command);
    const existing = store.receipt(command.requestId);
    if (existing && existing.request_hash !== hash) reject("requestId was already used for a different command.", "RUN_VERSION_CONFLICT");
    if (this.#receipts.has(command.requestId)) return this.#receipts.get(command.requestId);
    if (existing) {
      if (existing.status !== "COMPLETED") {
        let targetState;
        const p = command.payload;
        if (existing.status === "INTENT" && command.type === "code.apply"
          && typeof p?.runId === "string" && p.runId && existing.run_id === p.runId) {
          try {
            const run = live.codeChanges.get(p.runId);
            const candidate = run?.candidate, review = run?.reviews?.at(-1), capture = run?.capture, app = run?.application;
            const bound = (value, ...others) => typeof value === "string" && value.length > 0 && others.every(other => other === value);
            if (run?.runId === p.runId && run.stage === "APPLIED" && app?.status === "APPLIED"
              && candidate?.runId === p.runId && bound(p.candidateId, candidate.candidateId, app.candidateId)
              && bound(p.reviewId, review?.reviewId, app.reviewId)
              && bound(p.artifactHash, capture?.artifact?.sha256, candidate.patchHash)
              && bound(p.baseCommit, run.baseCommit, capture?.baseCommit, candidate.baseCommit, app.baseCommit)) {
              const observation = live.codeChanges.reconcile(run);
              const targets = observation?.observations?.filter(o => o.source === "target");
              const applications = observation?.observations?.filter(o => o.source === "application");
              if (observation?.runId === p.runId && observation.readOnly === true && targets?.length === 1
                && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(targets[0].head ?? "") && typeof targets[0].clean === "boolean"
                && targets[0].state !== "UNAVAILABLE" && applications?.length === 1
                && ["APPLIED", "NOT_APPLIED", "AMBIGUOUS"].includes(applications[0].state)) targetState = applications[0].state;
            }
          } catch { /* Unavailable observations retain the existing recovery response. */ }
        }
        if (targetState) reject(`Run APPLIED; receipt INTENT; target ${targetState}. Inspect run.reconcile. No automatic resubmission.`, "RECOVERY_REQUIRED");
        reject("Previous command outcome is uncertain; inspect the run before acting. No automatic resubmission.", "RECOVERY_REQUIRED");
      }
      const result = JSON.parse(String(existing.result_json));
      if (result.error) reject(result.error.message, result.error.code);
      return publicCodeChange(result.payload);
    }
    store.beginCommand(command.requestId, hash, command.payload?.runId ?? null);
    const promise = this.execute(command).then((payload) => {
      const publicPayload = publicCodeChange(payload);
      store.finishCommand(command.requestId, { payload: publicPayload }); return publicPayload;
    }, (error) => {
      store.finishCommand(command.requestId, { error: { message: redactForEvidence(error.message), code: error.code || "COMMAND_FAILED" } }); throw error;
    }).finally(() => this.#receipts.delete(command.requestId));
    this.#receipts.set(command.requestId, promise);
    return promise;
  }

  close() { this.#closed = true; }

  async waitUntilSettled(runId) {
    await this.#jobs.get(runId);
    if (this.#errors.has(runId)) reject(this.#errors.get(runId), "LIVE_RUN_FAILED");
    const live = await this.#getRuntime();
    const run = live.store.getRun(runId);
    return { runId, status: run.phase, outcome: live.store.getRunOutcome(runId) };
  }
}
