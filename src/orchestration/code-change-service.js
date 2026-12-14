import { recoverAcknowledgedReviews, canResumeAcknowledgedReview, criticReviewContinuation } from "./review-response-recovery.js";
import { observeSynchronousStage } from "../diagnostics/synchronous-stage.js";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { closeSteps } from "../diagnostics/shutdown.js";
import { CodeChangeStore, terminalCodeChangeStages as terminal } from "../persistence/code-change-store.js";
import { GitChangeWorkspace } from "../repository/git-change-workspace.js";
import { createRegisteredCodeWorker } from "../runtime/workers/registry.js";
import { canonicalConversationUrl, extractConversationId } from "../runtime/web/binding.js";
import { validateAuditProject } from "./audit-project.js";
import { requirementsRef, exactObject, uniqueItems, nonempty } from "../domain/audit-contract.js";
import { evidenceRecord, excerpt, patchFileExcerpt } from "../evidence/candidate-evidence.js";
import { auditCandidate, auditContext, discussReviewRole, performVerification, rebindReviewRole } from "./audit-round.js";
import { evaluateCodeReview } from "../domain/code-review.js";
import { canonicalJson } from "../domain/canonical-json.js";
import { auditManifestMatchesRun } from "../domain/audit-manifest.js";
import { validateAgreedWorkOrder } from "../domain/review-coordination.js";
import { redactForEvidence } from "../security/redaction.js";
import { publicCodeChange } from "../security/public-code-change.js";
import { buildCodeWorkerPrompt, workerOutputSchema } from "./code-change-prompts.js";
import { createWorkerApprovalAuthority } from "./worker-approval-authority.js";
import { workerProvenance } from "../domain/worker-provenance.js";
import { createReviewerWebRuntime } from "./reviewer-web-runtime.js";
import { hasMultiReviewAuthority, hasReviewerIndependenceAuthority, projectWorkerRuntime, retryableAuditReview, retryableUnsentInitialReview, retryableWorkerTimeout } from "./code-change-runtime-policy.js";

const stopped = new Set([...terminal, "STOPPING", "RECOVERY_REQUIRED", "HOLD", "AWAITING_APPLY"]);
const REVIEWER_READ_DEGRADATION_CODES = new Set([
  "REVIEWER_PROVIDER_UNAVAILABLE",
  "REVIEWER_PROVIDER_MISMATCH",
]);

function disjointDirectories(left, right) {
  const outside = (from, to) => {
    const relative = path.relative(from, to);
    return path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep);
  };
  return outside(left, right) && outside(right, left);
}

function independentFailedRun(run, targetRoot) {
  const turn = run.workerTurns?.at(-1);
  if (!targetRoot || run.stage !== "RECOVERY_REQUIRED" || run.terminationReason !== "EXECUTION_UNCERTAIN"
    || !run.workspaceRoot || run.application || run.capture || run.candidate
    || run.captures?.length || run.candidates?.length || run.conversationBindings?.length
    || run.reviewTurnId || run.webDeliveryReceipts?.length
    || turn?.status !== "failed" || !turn.finishedAt || turn.turnId !== run.workerTurnId
    || !run.events?.some(({type, payload}) => type === "WORKER_RUNTIME_EVENT"
      && payload?.runtimeType === "TURN_FAILED" && payload.sourceMethod === "turn/completed"
      && payload.turnId === turn.turnId)) return false;
  try {
    const target = fs.realpathSync.native(targetRoot);
    const previous = fs.realpathSync.native(run.targetRoot);
    const workspace = fs.realpathSync.native(run.workspaceRoot);
    // A Git file can point to the same repository through a linked worktree.
    // Only existing, standalone repositories qualify for concurrent recovery.
    return disjointDirectories(target, previous) && disjointDirectories(target, workspace)
      && [target, previous].every(root => {
        const git = path.join(root, ".git");
        const stat = fs.lstatSync(git);
        return stat.isDirectory() && !stat.isSymbolicLink()
          && path.relative(git, fs.realpathSync.native(git)) === ""
          && !fs.existsSync(path.join(git, "commondir"));
      });
  } catch {
    return false;
  }
}

export class CodeChangeService {
  constructor({ outcome = undefined, filename, store = null, artifactStore, webSession, reviewerWebSessions = null, reviewerWebProviders = null, codex, workerConfig = null, project = null, createWorker = createRegisteredCodeWorker, onDiagnostic = null }) {
    this.store = store ?? new CodeChangeStore(filename); this.artifactStore = artifactStore; this.web = webSession; this.codex = codex;
    this.project = project; this.workerConfig = workerConfig ?? { provider: "codex", model: null };
    const reviewers = createReviewerWebRuntime({ webSession, reviewerWebSessions, reviewerWebProviders,
      configuredProvider:(role) => this.project?.reviewers?.[role]?.provider ?? null });
    this.reviewerWeb = reviewers.adapter; this.reviewerWebAdapters = reviewers.adapters;
    this.createWorker = createWorker;
    this.onDiagnostic = onDiagnostic;
    this.outcome = outcome;
    this.jobs = new Map(); this.workers = new Map(); this.controls = new Map();
    this.workerInspections = new Map(); this.closed = false; this.closePromise = null;
    observeSynchronousStage(onDiagnostic, "runtime.initialization.code-recovery", () => this.recover());
  }
  list() { return this.store.list(); }
  get(id) { return this.store.get(id); }
  blocksNewRun(run, targetRoot) {
    if (this.jobs.has(run.runId) || this.workers.has(run.runId)) return true;
    if (terminal.has(run.stage)) return false;
    if (independentFailedRun(run, targetRoot)) return false;
    // A timed-out audit keeps its delivery and frozen candidate for recovery.
    return !(run.stage === "RECOVERY_REQUIRED" && run.terminationReason === "TOTAL_TIME_LIMIT"
      && run.application == null && run.workerTurns?.at(-1)?.status === "completed"
      && run.candidate?.patchHash && run.candidate.patchHash === run.capture?.artifact?.sha256);
  }
  /** @param {{preparationOnly?: boolean, runs?: ReturnType<CodeChangeService["list"]>, targetRoot?: string}} [options] */
  busy({ preparationOnly = false, runs, targetRoot } = {}) {
    return this.jobs.size > 0 || this.workers.size > 0 || this.reviewerWebBusy()
      || (runs ?? this.list()).some((run) => (!preparationOnly
        || (run.stage !== "RECOVERY_REQUIRED" && run.stage !== "AWAITING_APPLY"))
        && this.blocksNewRun(run, targetRoot));
  }
  pendingReviewFor(conversationUrl) {
    const targetUrl = canonicalConversationUrl(conversationUrl);
    return Boolean(targetUrl && this.list().some((run) => (run.conversationBindings ?? []).some((binding) =>
      binding.activeDeliveryId && canonicalConversationUrl(binding.conversationUrl) === targetUrl)));
  }
  reviewerWebBusy() {
    return this.reviewerWebAdapters().some((adapter) => Boolean(adapter.activeTurnId));
  }
  reviewerWebForTurn(turnId) {
    if (typeof turnId !== "string" || !turnId) return null;
    return this.reviewerWebAdapters().find((adapter) => adapter.activeTurnId === turnId) ?? null;
  }
  canManageFinishedRun(run) {
    return terminal.has(run.stage) && !this.jobs.has(run.runId) && !this.workers.has(run.runId)
      && !this.reviewerWebForTurn(run.reviewTurnId);
  }
  canRetryReview(run) {
    return (retryableAuditReview(run) || canResumeAcknowledgedReview(run))
      && !this.jobs.has(run.runId) && !this.workers.has(run.runId) && !this.reviewerWebBusy();
  }
  update(id, changes) {
    const run = this.get(id);
    const at = new Date().toISOString();
    const event = changes.stage && changes.stage !== run.stage
      ? [{ eventId: `event_${randomUUID()}`, type: "STAGE_CHANGED", createdAt: at, payload: { previous: run.stage, stage: changes.stage, reason: changes.terminationReason ?? changes.error ?? null } }] : [];
    return this.store.save({ ...run, ...redactForEvidence(changes), events: [...(changes.events ?? run.events ?? []), ...event] }, run.version);
  }
  assertActive(id) {
    const run = this.get(id);
    if (this.closed || this.controls.get(id)?.signal.aborted || !run || stopped.has(run.stage)) throw new Error("Run is stopped or requires recovery.");
  }
  ensureCandidateCodeSnapshots(id) {
    const run = this.get(id);
    if (!run?.candidate?.candidateId || !run.capture?.files) return run;
    const existing = new Set(run.evidence
      .filter((e) => e.candidateId === run.candidate.candidateId && e.kind === "CODE_SNAPSHOT")
      .map((e) => e.result?.path)
      .filter(Boolean));
    const changed = new Set(run.candidate.changedFiles ?? []);
    const snapshots = [];
    for (const file of run.capture.files) {
      if (!changed.has(file.path) || existing.has(file.path) || !["100644", "100755"].includes(file.mode)) continue;
      this.artifactStore.verify(file.contentRef.sha256);
      const content = this.artifactStore.read(file.contentRef.sha256);
      if (content.includes(0)) continue;
      snapshots.push(evidenceRecord(this.artifactStore, run.candidate.candidateId, "CODE_SNAPSHOT",
        content.toString("utf8"), {
          path: file.path,
          candidateTree: run.candidate.candidateTree,
          sourceContentHash: file.contentRef.sha256,
        }));
    }
    if (!snapshots.length) return run;
    return this.update(id, { evidence: [...run.evidence, ...snapshots] });
  }
  async wait(id, promise) {
    this.assertActive(id);
    const control = this.controls.get(id), run = this.get(id);
    let timer, abort;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        abort = () => reject(new Error("Run was interrupted; no further work is permitted."));
        control.signal.addEventListener("abort", abort, { once: true });
        timer = setTimeout(() => reject(new Error("External turn timed out; execution state requires recovery.")),
          Math.min(run.policy.turnTimeoutMs, Math.max(1, Date.parse(run.deadlineAt) - Date.now())));
      })]);
    } finally { clearTimeout(timer); control.signal.removeEventListener("abort", abort); }
  }
  recordWorkerRuntimeEvent(id, event) {
    if (!event || event.type === "TEXT_DELTA") return;
    const run = this.get(id);
    if (!run || terminal.has(run.stage)) return;
    const payload = redactForEvidence({
      runtimeType: event.type,
      sourceMethod: event.sourceMethod ?? null,
      threadId: event.threadId ?? null,
      turnId: event.turnId ?? null,
      itemId: event.itemId ?? null,
      toolType: event.toolType ?? null,
      status: event.status ?? null,
      error: event.error ?? null,
      requestId: event.requestId ?? null,
      reason: event.reason ?? null,
      command: event.command ?? null,
      cwd: event.cwd ?? null,
      grantRoot: event.grantRoot ?? null,
      availableDecisions: event.availableDecisions ?? null,
      exitCode: event.exitCode ?? null,
      aggregatedOutput: event.aggregatedOutput ?? null,
      changes: event.changes ?? null,
    });
    this.update(id, { events: [...(run.events ?? []), {
      eventId: `event_${randomUUID()}`,
      type: "WORKER_RUNTIME_EVENT",
      createdAt: new Date().toISOString(),
      payload,
    }] });
  }
  respondToWorkerApproval(id, worker, event, decision) {
    if (typeof worker?.respondToApproval !== "function") {
      throw new Error("Worker approval response capability is unavailable.");
    }
    if (!decision) throw new Error("Worker approval request has no safe supported decision.");
    const response = worker.respondToApproval({
      requestId: event.requestId,
      turnId: event.turnId,
      decision,
    });
    const run = this.get(id);
    if (run && !terminal.has(run.stage)) {
      this.update(id, { events: [...(run.events ?? []), {
        eventId: `event_${randomUUID()}`,
        type: "WORKER_APPROVAL_RESPONDED",
        createdAt: new Date().toISOString(),
        payload: redactForEvidence({
          requestId: event.requestId,
          threadId: event.threadId ?? null,
          turnId: event.turnId ?? null,
          sourceMethod: event.sourceMethod ?? null,
          decision,
        }),
      }] });
    }
    return response;
  }
  async waitForWorkerCompletion(id, worker, handle, workspace) {
    this.assertActive(id);
    const run = this.get(id);
    const intervalMs = Math.max(250, Math.min(2_000, Math.floor(run.policy.turnTimeoutMs / 20)));
    let stopped = false, probing = false;
    const updateInspection = (value) => {
      if (stopped || !this.get(id)) return;
      this.workerInspections.set(id, Object.freeze({
        turnId: handle.turnId,
        inspectedAt: new Date().toISOString(),
        ...value,
      }));
    };
    const timer = setInterval(() => {
      if (stopped || probing) return;
      probing = true;
      Promise.resolve(worker.inspect()).then((inspection) => {
        let diff = null;
        try { diff = workspace?.inspectDiff?.() ?? null; }
        catch (error) { diff = { error: redactForEvidence(error.message) }; }
        updateInspection({
          runtimeStatus: inspection?.runtimeStatus ?? null,
          activeTurnId: inspection?.activeTurnId ?? null,
          lastTerminalTurnId: inspection?.lastTerminalTurnId ?? null,
          lastTerminalStatus: inspection?.lastTerminalStatus ?? null,
          diff,
        });
      }).catch((error) => {
        updateInspection({
          error: redactForEvidence(error.message),
        });
      }).finally(() => { probing = false; });
    }, intervalMs);
    try {
      return await this.wait(id, handle.completion);
    } finally {
      stopped = true;
      clearInterval(timer);
    }
  }
  recover() {
    for (const run of this.list()) {
      if (run.schemaVersion !== 3) {
        if (!terminal.has(run.stage)) this.update(run.runId, { stage: "RECOVERY_REQUIRED", auditResult: "UNVERIFIED_LEGACY", error: "Historical approval predates the current evidence/authority contract and cannot authorize application." });
        continue;
      }
      this.outcome?.restoreAcknowledged?.(run, this.artifactStore);
      if (run.stage === "AWAITING_APPLY" || run.stage === "APPLYING") {
        try {
          this.assertApprovalCandidate(run);
          this.artifactStore.verify(run.capture.artifact.sha256);
          if (run.stage === "APPLYING") {
            if (!run.application || run.application.candidateId !== run.candidate.candidateId || run.application.reviewId !== run.reviews.at(-1).reviewId) throw new Error("Application binding mismatch.");
            const state = GitChangeWorkspace.targetApplicationState({ capture: run.capture, targetRoot: run.targetRoot, artifactStore: this.artifactStore });
            this.update(run.runId, { stage: state === "APPLIED" ? "APPLIED" : state === "NOT_APPLIED" ? "AWAITING_APPLY" : "RECOVERY_REQUIRED",
              application: { ...run.application, status: state }, error: state === "AMBIGUOUS" ? "Target differs from base and approved candidate." : null });
          }
          continue;
        } catch (error) { this.update(run.runId, { stage: "RECOVERY_REQUIRED", error: error.message }); continue; }
      }
      if (!terminal.has(run.stage) && run.stage !== "HOLD") {
        if (run.stage !== "RECOVERY_REQUIRED") {
          this.update(run.runId, { stage: "RECOVERY_REQUIRED", error: "Server restarted during execution. No automatic resubmission or patch application." });
        }
        recoverAcknowledgedReviews(this, run.runId);
      }
    }
  }
  async startPrepared(input, preparation) {
    if (preparation.agreement.status !== "APPROVED" || !preparation.reservedRunId) throw new Error("An approved preparation is required.");
    const existing = this.get(preparation.reservedRunId);
    if (existing) {
      if (existing.preparationId !== preparation.preparationId) throw new Error("Preparation/run identity mismatch.");
      return { runId: existing.runId, status: "ACCEPTED" };
    }
    return this.start(input, preparation);
  }
  async start(input, preparation = null) {
    if (this.closed || this.busy({ targetRoot:preparation?.targetRoot })) throw new Error("Another code change is unfinished.");
    if (this.pendingReviewFor(input.conversationUrl)) {
      throw Object.assign(new Error("This conversation has an unresolved reviewer delivery."), { code:"REVIEW_DELIVERY_PENDING" });
    }
    nonempty(input.objective, "objective");
    // Project settings are supplied by the server, never selected by a browser command.
    const project = validateAuditProject(this.project);
    const ref = requirementsRef(project.requirements);
    const earlier = this.list().filter((r) => r.requirementsRef?.requirementsId === ref.requirementsId);
    if (earlier.some((r) => r.requirementsRef.revision === ref.revision && r.requirementsRef.hash !== ref.hash)) throw new Error("Changed requirements must use a new revision; previous audit authority cannot be reused.");
    const conversationUrl = canonicalConversationUrl(input.conversationUrl), conversationId = extractConversationId(conversationUrl);
    if (!conversationUrl || !conversationId) throw new TypeError("An exact ChatGPT conversation is required.");
    const target = GitChangeWorkspace.preflight(project.targetRoot);
    const runId = preparation?.reservedRunId ?? `code_${randomUUID()}`, createdAt = new Date().toISOString();
    this.store.save({ schemaVersion: 3, runId, mode: "CODE_CHANGE", stage: "CREATED", objective: input.objective,
      preparationId: preparation?.preparationId ?? null, preparationSnapshot: preparation,
      followUp: preparation?.followUp ?? null,
      projectRef: { projectId: project.projectId, targetRoot: target.targetRoot }, ...target,
      workspaceRoot: null, requirements: project.requirements, requirementsRef: ref,
      requirementsChange: earlier.at(-1)?.requirementsRef && earlier.at(-1).requirementsRef.hash !== ref.hash
        ? { previousRef: earlier.at(-1).requirementsRef, currentRef: ref, effect: "Previous reviews remain historical and do not approve this run." } : null,
      policy: project.policy, verifications: project.verifications, maxIterations: project.policy.maxIterations,
      conversationUrl, conversationId, iteration: 0, evidenceRounds: 0, captures: [], capture: null, candidate: null,
      candidates: [], evidence: [], findings: [], reviews: [], requests: [], verificationIntents: [], supplementResults: [],
      conversationBindings: [], auditManifests: [], reviewArtifacts: [], plans: [], agreedWorkOrders: [], coordinationEvents: [],
      coordination: { phase:"NOT_STARTED", activeRole:null, auditManifestHash:null, activePlanId:null, agreedWorkOrderId:null },
      worker: { provider: this.workerConfig.provider, model: this.workerConfig.model ?? null },
      workerTurns: [],
      userDecisions: [], userInterventions: [], reviewDiscussions: [], operatorNotes: [], messages: [], events: [{ eventId: `event_${randomUUID()}`, type: "RUN_ACCEPTED", createdAt, payload: { stage: "CREATED" } }],
      auditResult: null, application: null, terminationReason: null, missingInformation: [], error: null, createdAt,
      deadlineAt: new Date(Date.now() + project.policy.totalTimeoutMs).toISOString() });
    this.controls.set(runId, new AbortController());
    const totalTimer = setTimeout(() => {
      const run = this.get(runId);
      if (this.jobs.has(runId) && !stopped.has(run.stage)) {
        void this.terminate(runId).catch(() => {});
        this.update(runId, { stage: "RECOVERY_REQUIRED", terminationReason: "TOTAL_TIME_LIMIT", error: "Total time limit reached; verify external termination before recovery." });
      }
    }, project.policy.totalTimeoutMs);
    const job = Promise.resolve().then(() => this.execute(runId)).catch(async (error) => {
      const run = this.get(runId);
      if (!this.closed && !stopped.has(run.stage)) {
        await this.terminate(runId);
        this.update(runId, { stage: "RECOVERY_REQUIRED", error: error.message, terminationReason: Date.now() >= Date.parse(run.deadlineAt) ? "TOTAL_TIME_LIMIT" : "EXECUTION_UNCERTAIN" });
      }
    }).finally(() => { clearTimeout(totalTimer); this.jobs.delete(runId); });
    this.jobs.set(runId, job);
    return { runId, status: "ACCEPTED" };
  }
  async execute(runId) {
    if (this.outcome) return this.outcome.observeAudit(runId, () => this.executeObserved(runId), () => this.get(runId));
    return this.executeObserved(runId);
  }
  async executeObserved(runId) {
    this.assertActive(runId);
    this.workerInspections.delete(runId);
    const run = this.update(runId, { stage: "PROVISIONING" });
    const root = path.join(path.dirname(run.targetRoot), ".bridge-worktrees");
    fs.mkdirSync(root, { recursive: true });
    const workspace = GitChangeWorkspace.create({ targetRoot: run.targetRoot, workspaceRoot: path.join(root, runId), artifactStore: this.artifactStore });
    if (workspace.baseCommit !== run.baseCommit) throw new Error("Target base changed after run acceptance.");
    this.update(runId, { workspaceRoot: workspace.root });
    return this.executeIterations(runId, workspace);
  }
  async executeIterations(runId, workspace) {
    let run;
    while (true) {
      this.assertActive(runId);
      run = this.get(runId);
      if (run.stage === "REWORK" && run.iteration > 0) this.assertReworkAuthority(run);
      run = this.update(runId, { stage: "WORKER_RUNNING", iteration: run.iteration + 1, auditResult: null });
      const creation = this.createWorker({ workerConfig: this.workerConfig, workspace, codex: this.codex,
        persistThreadId: async (value) => { this.assertActive(runId); this.update(runId, { workerThread: value }); },
        persistCapture: async (value) => { this.assertActive(runId); this.update(runId, { stage: "CANDIDATE_CAPTURE", capture: value.capture, workerTurnId: value.turnId }); } });
      creation.then(async (worker) => { if (this.controls.get(runId)?.signal.aborted || this.closed) await worker.close(); }).catch(() => {});
      const worker = await this.wait(runId, creation);
      this.workers.set(runId, worker);
      const approvalAuthority = createWorkerApprovalAuthority(workspace.root);
      const unsubscribeWorkerEvents = typeof worker.onEvent === "function"
        ? worker.onEvent((event) => {
          try {
            this.recordWorkerRuntimeEvent(runId, event);
            approvalAuthority.observe(event);
            if (event?.type === "APPROVAL_REQUESTED") {
              this.respondToWorkerApproval(runId, worker, event, approvalAuthority.decide(event));
            }
          } catch (error) {
            const current = this.get(runId);
            if (current && !terminal.has(current.stage)) {
              this.update(runId, { events: [...(current.events ?? []), {
                eventId: `event_${randomUUID()}`,
                type: "WORKER_APPROVAL_RESPONSE_FAILED",
                createdAt: new Date().toISOString(),
                payload: { error: redactForEvidence(error.message), requestId: event?.requestId ?? null },
              }] });
            }
            this.controls.get(runId)?.abort();
          }
        })
        : null;
      let completed;
      try {
        this.assertActive(runId); await this.wait(runId, worker.start()); this.assertActive(runId);
        const text = buildCodeWorkerPrompt(run);
        const startedAt = new Date().toISOString();
        const inputRef = this.artifactStore.put(redactForEvidence(text), { mimeType: "text/plain", redacted: true });
        const handle = await this.wait(runId, worker.submitTurn({ text, outputSchema: workerOutputSchema }));
        this.assertActive(runId);
        const submitted = this.get(runId);
        this.update(runId, { workerTurnId: handle.turnId, events: [...(submitted.events ?? []), {
          eventId: `event_${randomUUID()}`, type: "WORKER_TURN_SUBMITTED", createdAt: new Date().toISOString(),
          payload: { turnId: handle.turnId, provider: this.workerConfig.provider },
        }] });
        try {
          const waitForResult = () => this.waitForWorkerCompletion(runId, worker, handle, workspace);
          completed = await (this.outcome
            ? this.outcome.step("Worker구현", waitForResult, "worker")
            : waitForResult());
          this.assertActive(runId);
          const finishedAt = new Date().toISOString();
          const outputRef = this.artifactStore.put(redactForEvidence(completed.text), { mimeType: "text/plain", redacted: true });
          const current = this.get(runId);
          this.update(runId, { worker: {
              provider: completed.provider || this.workerConfig.provider,
              model: completed.model || this.workerConfig.model || null,
              sessionId: completed.sessionId || completed.threadId || current.workerThread || null,
              provenance:workerProvenance(this.workerConfig, completed),
            },
            workerTurns: [...(current.workerTurns ?? []), {
              turnId: handle.turnId,
              sessionId: completed.sessionId || completed.threadId || current.workerThread || null,
              provider: completed.provider || this.workerConfig.provider,
              model: completed.model || this.workerConfig.model || null,
              provenance:workerProvenance(this.workerConfig, completed),
              startedAt,
              finishedAt,
              durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
              status: "completed",
              inputRef,
              outputRef,
              usage: completed.usage ?? null,
              metadata: completed.metadata ?? null,
            }] });
        } catch (error) {
          const finishedAt = new Date().toISOString();
          const current = this.get(runId);
          this.update(runId, { workerTurns: [...(current.workerTurns ?? []), {
            turnId: handle.turnId, sessionId: current.workerThread ?? null,
            provider: this.workerConfig.provider, model: this.workerConfig.model ?? null,
            startedAt, finishedAt,
            durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
            status: "failed", inputRef, outputRef: null, usage: null,
            metadata: { error: redactForEvidence(error.message) },
          }] });
          throw error;
        }
      } finally {
        unsubscribeWorkerEvents?.();
        approvalAuthority.clear();
        await worker.close();
        this.workers.delete(runId);
      }
      this.assertActive(runId);
      if (GitChangeWorkspace.preflight(run.targetRoot).baseCommit !== run.baseCommit) throw new Error("Target changed during implementation; inspect the target before proceeding.");
      const capture = completed.capture;
      workspace.assertCandidate(capture);
      this.outcome?.event("CANDIDATE_CHECKED");
      let report;
      try { report = JSON.parse(completed.text); this.validateWorkerReport(report, run); }
      catch (error) { throw new Error(`Worker report is incomplete; candidate retained for recovery: ${error.message}`); }
      this.outcome?.event("REPORT_VALIDATED");
      const candidateId = `candidate_${randomUUID()}`;
      const candidate = { candidateId, runId, iteration: run.iteration, baseCommit: capture.baseCommit,
        candidateTree: capture.candidateTree, patchHash: capture.artifact.sha256, changedFiles: capture.changedFiles, unchanged: capture.unchanged };
      const readPatch = () => this.artifactStore.read(capture.artifact.sha256).toString("utf8");
      const patch = this.outcome ? this.outcome.sync("Diff수집", readPatch, "worker") : readPatch();
      run = this.get(runId);
      const findings = run.findings.map((f) => {
        const response = report.findingResponses.find((r) => r.findingId === f.findingId);
        return response ? { ...f, status: "FIX_SUBMITTED", history: [...f.history, { status: "FIX_SUBMITTED", candidateId, at: new Date().toISOString(), reason: response.explanation }] } : f;
      });
      this.update(runId, { stage: "VERIFYING", candidate, capture, candidates: [...run.candidates, candidate], findings,
        evidenceRounds: 0,
        evidence: [...run.evidence, evidenceRecord(this.artifactStore, candidateId, "PATCH", patch, { unchanged: capture.unchanged }),
          evidenceRecord(this.artifactStore, candidateId, "AGENT_CLAIM", report, {}, "AGENT")],
        messages: [...run.messages, { messageId: `worker_${run.iteration}`, fromActor: (completed.provider || this.workerConfig.provider) === "codex" ? "CODEX_AGENT" : "CODE_WORKER", workerProvider: completed.provider || this.workerConfig.provider, candidateId, content: completed.text, createdAt: new Date().toISOString() }] });
      this.outcome?.event("CANDIDATE", candidate);
      this.ensureCandidateCodeSnapshots(runId);
      for (const verification of run.verifications) await performVerification(this, runId, workspace, verification);
      this.assertActive(runId);
      await auditCandidate(this, runId, workspace);
      if (this.get(runId).stage !== "REWORK") return;
    }
  }
  assertReworkAuthority(run) {
    const workOrder = run.agreedWorkOrders?.at(-1);
    validateAgreedWorkOrder(workOrder, { runId:run.runId, baseCandidateId:run.candidate?.candidateId });
    if (run.coordination?.agreedWorkOrderId !== workOrder.workOrderId) {
      throw new Error("Current rework is not authorized by the frozen AGREED_WORK_ORDER.");
    }
    const plan = (run.plans ?? []).find((item) => item.planId === workOrder.planId
      && item.planHash === workOrder.planHash && item.planBasisHash === workOrder.planBasisHash);
    if (!plan) throw new Error("AGREED_WORK_ORDER does not identify a persisted frozen plan.");
    const control = (run.coordinationEvents ?? []).find((item) => item.controlEventId === workOrder.acceptedControlEventId);
    if (!control?.packetRef?.sha256 || control.type !== "PLAN_RESPONSE" || control.role !== "CRITIC"
      || control.bindingId !== workOrder.acceptedByBindingId) {
      throw new Error("AGREED_WORK_ORDER lacks a durable Critic acceptance event from the accepted binding.");
    }
    this.artifactStore.verify(control.packetRef.sha256);
    const packet = JSON.parse(this.artifactStore.read(control.packetRef.sha256).toString("utf8"));
    if (packet.type !== "PLAN_RESPONSE" || packet.decision !== "ACCEPT"
      || packet.runId !== run.runId || packet.candidateId !== run.candidate.candidateId
      || packet.planId !== workOrder.planId || packet.planHash !== workOrder.planHash
      || packet.planBasisHash !== workOrder.planBasisHash) {
      throw new Error("Critic acceptance event does not match AGREED_WORK_ORDER.");
    }
    return workOrder;
  }
  validateWorkerReport(report, run) {
    exactObject(report, ["summary", "requirementClaims", "findingResponses", "unverified"]);
    nonempty(report.summary, "worker summary"); uniqueItems(report.requirementClaims, "requirementId", "worker claims");
    uniqueItems(report.findingResponses, "findingId", "worker finding responses");
    const open = run.findings.filter((f) => ["OPEN", "FIX_SUBMITTED"].includes(f.status));
    if (report.requirementClaims.length !== run.requirements.items.length || report.requirementClaims.some((c) => !run.requirements.items.some((r) => r.requirementId === c.requirementId))) throw new Error("Every requirement needs a claim.");
    if (report.findingResponses.length !== open.length || report.findingResponses.some((r) => !open.some((f) => f.findingId === r.findingId))) throw new Error("Every unresolved finding needs a response.");
    for (const item of report.requirementClaims) nonempty(item.claim, "claim");
    for (const item of report.findingResponses) nonempty(item.explanation, "fix explanation");
    if (!Array.isArray(report.unverified) || report.unverified.some((i) => typeof i !== "string")) throw new Error("unverified must be a string array.");
  }
  assertApprovalCandidate(run) {
    const review = run.reviews?.at(-1);
    const manifestRecord = (run.auditManifests ?? []).find((item) =>
      item.auditManifestHash === review?.auditManifestHash && item.candidateId === run.candidate?.candidateId);
    let manifest = null;
    if (manifestRecord?.contentRef?.sha256) {
      this.artifactStore.verify(manifestRecord.contentRef.sha256);
      manifest = JSON.parse(this.artifactStore.read(manifestRecord.contentRef.sha256).toString("utf8"));
    }
    if (run.schemaVersion !== 3 || !review || review.decision !== "PASS" || run.auditResult !== "PASS"
      || review.candidateId !== run.candidate?.candidateId || run.capture.candidateTree !== run.candidate.candidateTree
      || run.capture.artifact.sha256 !== run.candidate.patchHash || run.capture.baseCommit !== run.baseCommit
      || canonicalJson(requirementsRef(run.requirements)) !== canonicalJson(run.requirementsRef)
      || canonicalJson(review.requirementsRef) !== canonicalJson(run.requirementsRef)
      || !manifestRecord || !manifest || manifest.auditManifestHash !== review.auditManifestHash
      || !auditManifestMatchesRun(manifest, run)
      || review.reviewerRoles?.length !== 2
      || !review.reviewerRoles.includes("JUDGE") || !review.reviewerRoles.includes("CRITIC")
      || !hasReviewerIndependenceAuthority(review)) {
      throw new Error("Approval does not identify a valid independently reviewed candidate.");
    }
    for (const evidence of run.evidence.filter((e) => e.candidateId === run.candidate.candidateId)) this.artifactStore.verify(evidence.contentRef.sha256);
    if (evaluateCodeReview(review.report, auditContext(run, review.requestId)).decision !== "PASS") throw new Error("Required findings or evidence prevent application.");
  }
  reconcile(run) {
    const observations = [];
    let classification = "CONSISTENT";
    try {
      const target = GitChangeWorkspace.inspectTarget(run.targetRoot);
      observations.push({ source: "target", head: target.head, clean: target.status === "", status: target.status, observedAt: target.observedAt });
      if (run.baseCommit && target.head !== run.baseCommit) classification = "RECOVERY_REQUIRED";
    } catch (error) {
      observations.push({ source: "target", state: "UNAVAILABLE", reason: error.message });
      classification = "RECOVERY_REQUIRED";
    }
    const workspaceExists = typeof run.workspaceRoot === "string" && run.workspaceRoot !== "" && fs.existsSync(run.workspaceRoot);
    observations.push({ source: "workspace", state: workspaceExists ? "PRESENT" : run.workspaceRoot ? "MISSING" : "NOT_CREATED", path: run.workspaceRoot ?? null });
    if (run.workspaceRoot && !workspaceExists && !terminal.has(run.stage)) classification = "ORPHANED";
    observations.push({ source: "controller", localJob: this.jobs.has(run.runId), workerAttached: this.workers.has(run.runId), stage: run.stage });
    if (run.stage === "RECOVERY_REQUIRED") classification = "RECOVERY_REQUIRED";
    if (classification === "CONSISTENT" && ["HOLD", "AWAITING_APPLY"].includes(run.stage)
      && !this.jobs.has(run.runId) && !this.workers.has(run.runId)) classification = "RECOVERABLE";
    if (run.capture && ["AWAITING_APPLY", "APPLYING", "APPLIED", "RECOVERY_REQUIRED"].includes(run.stage)) {
      try {
        const applicationState = GitChangeWorkspace.targetApplicationState({
          capture: run.capture, targetRoot: run.targetRoot, artifactStore: this.artifactStore,
        });
        observations.push({ source: "application", state: applicationState });
        if (run.stage === "AWAITING_APPLY" && applicationState !== "NOT_APPLIED") classification = "RECOVERY_REQUIRED";
        if (run.stage === "APPLIED" && applicationState !== "APPLIED") classification = "RECOVERY_REQUIRED";
        if (run.stage === "APPLYING") classification = "RECOVERY_REQUIRED";
      } catch (error) {
        observations.push({ source: "application", state: "UNAVAILABLE", reason: error.message });
        classification = "RECOVERY_REQUIRED";
      }
    }
    const allowedActions = [];
    if (classification === "RECOVERY_REQUIRED" && run.stage === "RECOVERY_REQUIRED"
      && !this.jobs.has(run.runId) && !this.workers.has(run.runId)) {
      allowedActions.push("run.abandon");
    }
    if ((classification === "RECOVERABLE" || (classification === "RECOVERY_REQUIRED"
      && (canResumeAcknowledgedReview(run) || retryableUnsentInitialReview(run))))
      && this.canRetryReview(run)) {
      allowedActions.push(run.terminationReason === "USER_DECISION_REQUIRED" ? "code.decision.reply" : "code.review.retry");
    }
    if (classification === "RECOVERABLE" && run.stage === "AWAITING_APPLY" && hasMultiReviewAuthority(run)) allowedActions.push("code.apply");
    return redactForEvidence({ runId: run.runId, classification, observations, allowedActions, readOnly: true, observedAt: new Date().toISOString() });
  }
  async terminate(id) {
    this.controls.get(id)?.abort();
    const run = this.get(id), results = [];
    const worker = this.workers.get(id);
    if (worker) {
      try { await worker.close(); results.push({ actor: "CLI", confirmed: true }); }
      catch (error) { results.push({ actor: "CLI", confirmed: false, reason: error.message }); }
    }
    if ((["REVIEW_RUNNING", "REPORT_REPAIR"].includes(run.stage) && run.reviewTurnId)
      || (this.reviewerWebForTurn(run.reviewTurnId))) {
      const role = ["JUDGE","CRITIC"].includes(run.coordination?.activeRole) ? run.coordination.activeRole : null;
      const reviewer = this.reviewerWebForTurn(run.reviewTurnId) ?? (role ? this.reviewerWeb(role) : this.web);
      try { await reviewer.interrupt({ turnId: run.reviewTurnId }); results.push({ actor: "WEB", confirmed: true }); }
      catch (error) { results.push({ actor: "WEB", confirmed: false, reason: error.message }); }
    }
    if (run.stage === "PROVISIONING") results.push({ actor: "WEB_PROVISIONING", confirmed: false, reason: "Provisioning cancellation cannot be confirmed." });
    return results;
  }
  async command(type, payload) {
    const run = this.get(payload.runId);
    if (!run || run.version !== payload.expectedVersion) throw Object.assign(new Error("Run changed; refresh."), { code: "RUN_VERSION_CONFLICT" });
    if (type === "run.archive" || type === "run.unarchive") {
      if (!this.canManageFinishedRun(run)) {
        throw Object.assign(new Error("Only settled finished runs can be archived or restored."), { code:"RUN_NOT_TERMINAL" });
      }
      const archiving = type === "run.archive";
      if (archiving === Boolean(run.archivedAt)) {
        throw Object.assign(new Error(archiving ? "Run is already archived." : "Run is not archived."), { code:"RUN_ARCHIVE_STATE_INVALID" });
      }
      const at = new Date().toISOString();
      return this.update(run.runId, {
        archivedAt:archiving ? at : null,
        events:[...(run.events ?? []), {
          eventId:`event_${randomUUID()}`,
          type:archiving ? "RUN_ARCHIVED" : "RUN_UNARCHIVED",
          createdAt:at, payload:{ archivedAt:archiving ? at : null },
        }],
      });
    }
    if (type === "code.review.rebind") {
      if (run.stage !== "HOLD" || run.terminationReason !== "WEB_BINDING_REQUIRED"
        || this.jobs.has(run.runId) || this.workers.has(run.runId) || this.reviewerWebBusy()
        || !["JUDGE","CRITIC"].includes(payload.role)
        || !Number.isSafeInteger(payload.selectedTabId)) {
        throw Object.assign(new Error("Reviewer tab recovery is unavailable or the selected tab is invalid."), {
          code:"REVIEW_BINDING_RECOVERY_UNAVAILABLE",
        });
      }
      const eligible = (run.coordination?.bindingCandidates ?? []).find((candidate) =>
        candidate.tabId === payload.selectedTabId);
      if (!eligible) {
        throw Object.assign(new Error("The selected Web tab is not one of the recorded reviewer recovery candidates."), {
          code:"DELIVERY_RECOVERY_MISMATCH",
        });
      }
      const reviewerBinding = (run.conversationBindings ?? []).find((binding) => binding.role === payload.role);
      if (!reviewerBinding?.provider || eligible.provider !== reviewerBinding.provider) {
        throw Object.assign(new Error("The selected reviewer tab belongs to a different Web provider."), {
          code:"WEB_SESSION_PROVIDER_MISMATCH",
        });
      }
      return rebindReviewRole(this, run.runId, { role:payload.role, tabId:payload.selectedTabId });
    }
    if (type === "run.delete") {
      if (!this.canManageFinishedRun(run)) {
        throw Object.assign(new Error("Only settled finished runs can be deleted."), { code:"RUN_NOT_TERMINAL" });
      }
      if (run.workspaceRoot && fs.existsSync(run.workspaceRoot)) {
        new GitChangeWorkspace({ workspaceRoot:run.workspaceRoot, baseCommit:run.baseCommit,
          artifactStore:this.artifactStore, targetRoot:run.targetRoot }).cleanup();
      }
      this.store.deleteFinished(run.runId, run.version);
      this.controls.delete(run.runId);
      this.workerInspections.delete(run.runId);
      return { runId:run.runId, deleted:true };
    }
    if (type === "evidence.export") return publicCodeChange({ ...run, historyProof:this.store.historyProof(run.runId) });
    if (type === "evidence.get") {
      const e = run.evidence?.find((e) => e.evidenceId === payload.evidenceId);
      if (!e) throw new Error("Unknown evidence in this run.");
      if (payload.patchPath !== undefined) {
        const candidate = run.candidate;
        if (!candidate || e.kind !== "PATCH" || e.valid === false || e.candidateId !== candidate.candidateId
          || !candidate.changedFiles?.includes(payload.patchPath)) throw new Error("Unknown patch file in the current candidate.");
        const patch = this.artifactStore.read(e.contentRef.sha256).toString("utf8");
        const start = payload.startLine ?? 1;
        const end = payload.endLine ?? start + 199;
        if (!Number.isSafeInteger(end)) throw new Error("Requested range must contain 1..1000 lines.");
        const location = patchFileExcerpt(patch, payload.patchPath, start, end - start + 1);
        return { ...e, patchPath:payload.patchPath, patchLocationFound:Boolean(location), ...location };
      }
      return { ...e, ...excerpt(this.artifactStore.read(e.contentRef.sha256).toString("utf8"), payload.startLine, payload.endLine) };
    }
    if (type === "run.reconcile") return this.reconcile(run);
    if (type === "run.note.add") {
      if (!["NOTE","DECISION"].includes(payload.kind)) {
        throw Object.assign(new Error("Operator note kind must be NOTE or DECISION."), { code:"OPERATOR_NOTE_KIND_INVALID" });
      }
      if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 4000) {
        throw Object.assign(new Error("Operator note text must contain 1–4000 characters."), { code:"OPERATOR_NOTE_TEXT_INVALID" });
      }
      const createdAt = new Date().toISOString();
      const note = {
        noteId:`note_${randomUUID()}`,
        actor:"LOCAL_AUTHENTICATED_USER",
        kind:payload.kind,
        text:payload.text.trim(),
        phase:run.stage,
        candidateId:run.candidate?.candidateId ?? null,
        requirementsRef:run.requirementsRef ?? null,
        createdAt,
      };
      const updated = this.update(run.runId, {
        operatorNotes:[...(run.operatorNotes ?? []), note],
        events:[...(run.events ?? []), { eventId:`event_${randomUUID()}`, type:"OPERATOR_NOTE_ADDED",
          createdAt, payload:{ noteId:note.noteId, kind:note.kind, phase:note.phase, candidateId:note.candidateId } }],
      });
      return { runId:run.runId, noteId:note.noteId, status:"RECORDED", version:updated.version };
    }
    if (type === "code.worker.intervene") {
      if (payload.kind === "REQUIREMENTS_CHANGE") {
        throw Object.assign(new Error("Requirements or acceptance criteria cannot be changed inside an active implementation turn. Stop this run and start a new preparation."), {
          code: "INTERVENTION_REQUIRES_NEW_PREPARATION",
        });
      }
      if (!["GUIDANCE", "QUESTION"].includes(payload.kind)) {
        throw Object.assign(new Error("Worker intervention kind must be GUIDANCE or QUESTION."), { code:"INTERVENTION_KIND_INVALID" });
      }
      if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 4000) {
        throw Object.assign(new Error("Worker intervention text must contain 1–4000 characters."), { code:"INTERVENTION_TEXT_INVALID" });
      }
      const worker = this.workers.get(run.runId);
      if (run.stage !== "WORKER_RUNNING" || !worker || typeof worker.steer !== "function" || !run.workerTurnId) {
        throw Object.assign(new Error("The active Worker turn does not support live intervention right now."), { code:"WORKER_INTERVENTION_UNAVAILABLE" });
      }
      if (payload.turnId !== run.workerTurnId) {
        throw Object.assign(new Error("The Worker turn changed; refresh before sending the intervention."), { code:"WORKER_TURN_CHANGED" });
      }
      const interventionId = `intervention_${randomUUID()}`;
      const createdAt = new Date().toISOString();
      const intervention = {
        interventionId, actor:"LOCAL_AUTHENTICATED_USER", kind:payload.kind, text:payload.text.trim(),
        turnId:run.workerTurnId, status:"PENDING", createdAt, updatedAt:createdAt,
      };
      this.update(run.runId, { userInterventions:[...(run.userInterventions ?? []), intervention] });
      try {
        const steerText = `[USER_INTERVENTION:${intervention.kind}]\nThis message may clarify the current implementation, but it does not modify approved requirements or acceptance criteria. If it conflicts with the approved requirements, keep the approved requirements and report the conflict.\nUser text:\n${intervention.text}`;
        await worker.steer({ turnId:run.workerTurnId, text:steerText });
        const current = this.get(run.runId), deliveredAt = new Date().toISOString();
        this.update(run.runId, {
          userInterventions:(current.userInterventions ?? []).map((item) => item.interventionId === interventionId
            ? { ...item, status:"DELIVERED", updatedAt:deliveredAt } : item),
          events:[...(current.events ?? []), { eventId:`event_${randomUUID()}`, type:"WORKER_INTERVENTION_DELIVERED", createdAt:deliveredAt,
            payload:{ interventionId, turnId:intervention.turnId, kind:intervention.kind } }],
        });
        return { runId:run.runId, interventionId, turnId:intervention.turnId, status:"DELIVERED" };
      } catch (error) {
        const current = this.get(run.runId), failedAt = new Date().toISOString();
        this.update(run.runId, {
          userInterventions:(current.userInterventions ?? []).map((item) => item.interventionId === interventionId
            ? { ...item, status:"FAILED", error:redactForEvidence(error.message), updatedAt:failedAt } : item),
          events:[...(current.events ?? []), { eventId:`event_${randomUUID()}`, type:"WORKER_INTERVENTION_FAILED", createdAt:failedAt,
            payload:{ interventionId, turnId:intervention.turnId, kind:intervention.kind, error:redactForEvidence(error.message) } }],
        });
        throw Object.assign(new Error(`Worker intervention was not confirmed: ${error.message}`), { code:"WORKER_INTERVENTION_FAILED" });
      }
    }
    if (type === "code.review.discuss") {
      if (!["HOLD","AWAITING_APPLY"].includes(run.stage) || !run.candidate?.candidateId
        || this.jobs.has(run.runId) || this.workers.has(run.runId) || this.reviewerWebBusy()) {
        throw Object.assign(new Error("Reviewer discussion is available only for a settled frozen candidate."), { code:"REVIEW_DISCUSSION_UNAVAILABLE" });
      }
      if (!["JUDGE","CRITIC"].includes(payload.role)) {
        throw Object.assign(new Error("Reviewer role must be JUDGE or CRITIC."), { code:"REVIEW_DISCUSSION_ROLE_INVALID" });
      }
      if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 4000) {
        throw Object.assign(new Error("Reviewer discussion text must contain 1–4000 characters."), { code:"REVIEW_DISCUSSION_TEXT_INVALID" });
      }
      if ((run.reviewDiscussions ?? []).some((item) => item.status === "UNCONFIRMED")) {
        throw Object.assign(new Error("A previous reviewer discussion delivery is unconfirmed. Discard or recover it before sending another message."), {
          code:"REVIEW_DISCUSSION_RECOVERY_REQUIRED",
        });
      }
      const binding = (run.conversationBindings ?? []).find((item) =>
        item.role === payload.role && item.conversationUrl && item.conversationId && item.activeDeliveryId === null);
      if (!binding) {
        throw Object.assign(new Error(`${payload.role} does not have an exact settled conversation binding.`), { code:"REVIEW_DISCUSSION_BINDING_REQUIRED" });
      }
      const discussionId = `review_discussion_${randomUUID()}`;
      const createdAt = new Date().toISOString();
      const discussion = {
        discussionId, actor:"LOCAL_AUTHENTICATED_USER", role:payload.role,
        candidateId:run.candidate.candidateId,
        auditManifestHash:run.coordination?.auditManifestHash ?? run.reviews?.at(-1)?.auditManifestHash ?? null,
        text:payload.text, response:null, status:"PENDING", createdAt, updatedAt:createdAt,
      };
      this.update(run.runId, { reviewDiscussions:[...(run.reviewDiscussions ?? []), discussion] });
      try {
        const discuss = () => discussReviewRole(this, run.runId, {
          role:discussion.role, discussionId, text:discussion.text,
        });
        const result = await (this.outcome ? this.outcome.observe(run.runId, discuss) : discuss());
        const current = this.get(run.runId), deliveredAt = new Date().toISOString();
        this.update(run.runId, {
          reviewDiscussions:(current.reviewDiscussions ?? []).map((item) => item.discussionId === discussionId
            ? { ...item, status:"DELIVERED", response:result.response, updatedAt:deliveredAt } : item),
          events:[...(current.events ?? []), { eventId:`event_${randomUUID()}`, type:"REVIEW_DISCUSSION_DELIVERED", createdAt:deliveredAt,
            payload:{ discussionId, role:discussion.role, candidateId:discussion.candidateId } }],
        });
        return { runId:run.runId, discussionId, role:discussion.role, status:"DELIVERED", response:result.response };
      } catch (error) {
        const current = this.get(run.runId), failedAt = new Date().toISOString();
        const uncertain = error.discussionDispatchStarted === true;
        this.update(run.runId, {
          reviewDiscussions:(current.reviewDiscussions ?? []).map((item) => item.discussionId === discussionId
            ? { ...item, status:uncertain ? "UNCONFIRMED" : "FAILED",
              response:error.discussionResponse ?? null, error:redactForEvidence(error.message), updatedAt:failedAt } : item),
          events:[...(current.events ?? []), { eventId:`event_${randomUUID()}`,
            type:uncertain ? "REVIEW_DISCUSSION_UNCONFIRMED" : "REVIEW_DISCUSSION_FAILED", createdAt:failedAt,
            payload:{ discussionId, role:discussion.role, candidateId:discussion.candidateId,
              error:redactForEvidence(error.message) } }],
        });
        throw Object.assign(new Error(uncertain
          ? "Reviewer discussion delivery outcome is unconfirmed. It will not be resent automatically."
          : `Reviewer discussion was not sent: ${error.message}`), {
          code:uncertain ? "REVIEW_DISCUSSION_UNCONFIRMED" : (error.code ?? "REVIEW_DISCUSSION_FAILED"),
        });
      }
    }
    if (type === "code.review.discuss.discard") {
      const discussion = (run.reviewDiscussions ?? []).find((item) =>
        item.discussionId === payload.discussionId && item.status === "UNCONFIRMED");
      if (!discussion || !["HOLD","AWAITING_APPLY"].includes(run.stage)
        || this.jobs.has(run.runId) || this.workers.has(run.runId) || this.reviewerWebBusy()) {
        throw Object.assign(new Error("No settled unconfirmed reviewer discussion is available to discard."), { code:"REVIEW_DISCUSSION_DISCARD_UNAVAILABLE" });
      }
      if (payload.unresolvedResultConfirmed !== true || payload.noAutomaticResendConfirmed !== true
        || typeof payload.reason !== "string" || payload.reason.trim().length < 3) {
        throw Object.assign(new Error("Confirm the unknown result, no automatic resend, and provide a discard reason."), { code:"DISCARD_CONFIRMATION_REQUIRED" });
      }
      const binding = (run.conversationBindings ?? []).find((item) =>
        item.role === discussion.role && item.activeDeliveryId === discussion.discussionId);
      if (!binding) throw Object.assign(new Error("Reviewer discussion delivery identity changed."), { code:"DELIVERY_RECOVERY_MISMATCH" });
      await this.reviewerWeb(discussion.role, binding.provider ?? null).discardDelivery({
        currentDeliveryId:discussion.discussionId,
        sessionId:binding.sessionId,
        runId:run.runId,
        conversationUrl:binding.conversationUrl,
        unresolvedResultConfirmed:true,
        noAutomaticResendConfirmed:true,
        reason:payload.reason.trim(),
      });
      const current = this.get(run.runId), discardedAt = new Date().toISOString();
      this.update(run.runId, {
        reviewDiscussions:(current.reviewDiscussions ?? []).map((item) => item.discussionId === discussion.discussionId
          ? { ...item, status:"DISCARDED", discardReason:payload.reason.trim(), updatedAt:discardedAt } : item),
        conversationBindings:(current.conversationBindings ?? []).map((item) => item.bindingId === binding.bindingId
          ? { ...item, activeDeliveryId:null, bindingStatus:"NEEDS_REBIND", updatedAt:discardedAt } : item),
        events:[...(current.events ?? []), { eventId:`event_${randomUUID()}`, type:"REVIEW_DISCUSSION_DISCARDED", createdAt:discardedAt,
          payload:{ discussionId:discussion.discussionId, role:discussion.role } }],
      });
      return { runId:run.runId, discussionId:discussion.discussionId, status:"DISCARDED" };
    }
    if (type === "code.review.retry" || type === "code.decision.reply") {
      const needsDecision = run.stage === "HOLD" && run.terminationReason === "USER_DECISION_REQUIRED";
      if ((type === "code.decision.reply") !== needsDecision) throw new Error("This review requires a user answer, or is not waiting for one.");
      const resumeAcknowledged = type === "code.review.retry" && canResumeAcknowledgedReview(run);
      const pendingCritic = type === "code.review.retry" ? criticReviewContinuation(run) : null;
      if (!this.canRetryReview(run)) {
        throw new Error("Only a settled review hold or legacy single-review candidate can be re-audited.");
      }
      let decision = null;
      if (needsDecision) {
        const questions = (run.missingInformation ?? []).filter((item) => item.status === "NEEDS_USER_DECISION");
        if (!questions.length || questions.length > 20 || !Array.isArray(payload.responses)
          || payload.responses.length !== questions.length
          || new Set(payload.responses.map((item) => item?.requestItemId)).size !== questions.length
          || questions.some((question) => !payload.responses.some((item) => item.requestItemId === question.requestItemId))
          || payload.responses.some((item) => typeof item.answer !== "string" || !item.answer.trim() || item.answer.length > 4000)) {
          throw new Error("Answer every pending reviewer question once (up to 4000 characters each).");
        }
        decision = { decisionId:`decision_${randomUUID()}`, candidateId:run.candidate.candidateId,
          requirementsRef:run.requirementsRef, responses:payload.responses.map((item) => ({ requestItemId:item.requestItemId, answer:item.answer.trim() })),
          at:new Date().toISOString() };
      }
      const target = GitChangeWorkspace.preflight(run.targetRoot);
      if (target.baseCommit !== run.baseCommit) {
        throw new Error("Target HEAD changed after candidate capture; review retry is refused.");
      }
      if (!run.workspaceRoot || !fs.existsSync(run.workspaceRoot)) {
        throw new Error("Candidate worktree is unavailable; review retry is refused.");
      }
      if (canonicalJson(requirementsRef(run.requirements)) !== canonicalJson(run.requirementsRef)) {
        throw new Error("Requirements changed after candidate capture; review retry is refused.");
      }
      const workspace = new GitChangeWorkspace({
        workspaceRoot: run.workspaceRoot,
        baseCommit: run.baseCommit,
        artifactStore: this.artifactStore,
        targetRoot: run.targetRoot,
      });
      workspace.assertCandidate(run.capture);
      this.artifactStore.verify(run.capture.artifact.sha256);
      this.ensureCandidateCodeSnapshots(run.runId);
      this.workerInspections.delete(run.runId);
      this.controls.set(run.runId, new AbortController());
      const retryAt = new Date().toISOString();
      const previousError = run.error;
      const previousReason = run.terminationReason;
      const reset = this.update(run.runId, {
        stage: "REVIEW_RUNNING", reviewTurnId: resumeAcknowledged ? run.reviewTurnId : null, auditResult: null,
        ...(pendingCritic ? { reviewRecovery:pendingCritic }
          : run.reviewRecovery ? { reviewRecovery:{ ...run.reviewRecovery, status:resumeAcknowledged ? "RESUMING" : "CLOSED" } } : {}),
        error: null, terminationReason: null, missingInformation: [], stopRequested: false,
        userDecisions:decision ? [...(run.userDecisions ?? []), decision] : run.userDecisions ?? [],
        deadlineAt: new Date(Date.now() + run.policy.totalTimeoutMs).toISOString(),
        recoveryAttempts: [...(run.recoveryAttempts ?? []), {
          kind: resumeAcknowledged || pendingCritic ? "ACKNOWLEDGED_REVIEW_CONTINUATION" : decision ? "USER_DECISION_REVIEW" : run.stage === "AWAITING_APPLY" ? "MULTI_REVIEW_AUTHORITY_UPGRADE" : "AUDIT_REPORT_RETRY",
          at: retryAt, previousError, previousReason,
          candidateId: run.candidate.candidateId, patchHash: run.candidate.patchHash,
        }],
      });
      const totalTimer = setTimeout(() => {
        const current = this.get(run.runId);
        if (this.jobs.has(run.runId) && !stopped.has(current.stage)) {
          void this.terminate(run.runId).catch(() => {});
          this.update(run.runId, { stage: "RECOVERY_REQUIRED", terminationReason: "TOTAL_TIME_LIMIT", error: "Total time limit reached; verify external termination before recovery." });
        }
      }, run.policy.totalTimeoutMs);
      const continuation = async () => {
        this.assertActive(run.runId);
        await auditCandidate(this, run.runId, workspace);
        const current = this.get(run.runId);
        if (current.stage === "REWORK") await this.executeIterations(run.runId, workspace);
      };
      const job = Promise.resolve().then(() => this.outcome ? this.outcome.observeAudit(run.runId, continuation, () => this.get(run.runId)) : continuation()).catch(async (error) => {
        const current = this.get(run.runId);
        if (!this.closed && !stopped.has(current.stage)) {
          await this.terminate(run.runId);
          this.update(run.runId, {
            stage: "RECOVERY_REQUIRED",
            error: error.message,
            terminationReason: Date.now() >= Date.parse(current.deadlineAt) ? "TOTAL_TIME_LIMIT" : "EXECUTION_UNCERTAIN",
          });
        }
      }).finally(() => { clearTimeout(totalTimer); this.jobs.delete(run.runId); });
      this.jobs.set(run.runId, job);
      return { runId: reset.runId, status: decision ? "USER_DECISION_ACCEPTED" : "REVIEW_RETRY_ACCEPTED", candidateId: run.candidate.candidateId };
    }
    if (type === "run.retry") {
      if (!retryableWorkerTimeout(run) || this.jobs.has(run.runId) || this.workers.has(run.runId)) {
        throw new Error("Only a settled pre-candidate Worker timeout can be retried.");
      }
      const target = GitChangeWorkspace.preflight(run.targetRoot);
      if (target.baseCommit !== run.baseCommit) {
        throw new Error("Target HEAD changed after the failed Worker turn; retry is refused.");
      }
      if (run.workspaceRoot && fs.existsSync(run.workspaceRoot)) {
        const oldWorkspace = new GitChangeWorkspace({
          workspaceRoot: run.workspaceRoot,
          baseCommit: run.baseCommit,
          artifactStore: this.artifactStore,
          targetRoot: run.targetRoot,
        });
        oldWorkspace.cleanup();
      } else if (run.workspaceRoot) {
        GitChangeWorkspace.pruneMissingWorktrees(run.targetRoot);
      }
      this.controls.set(run.runId, new AbortController());
      const previousError = run.error;
      const previousTurnId = run.workerTurns?.at(-1)?.turnId ?? null;
      const retryAt = new Date().toISOString();
      const reset = this.update(run.runId, {
        stage: "CREATED", workspaceRoot: null, workerThread: null, workerTurnId: null,
        error: null, terminationReason: null, stopRequested: false,
        deadlineAt: new Date(Date.now() + run.policy.totalTimeoutMs).toISOString(),
        recoveryAttempts: [...(run.recoveryAttempts ?? []), {
          kind: "WORKER_TIMEOUT_RETRY", at: retryAt, previousError, previousTurnId,
        }],
      });
      const totalTimer = setTimeout(() => {
        const current = this.get(run.runId);
        if (this.jobs.has(run.runId) && !stopped.has(current.stage)) {
          void this.terminate(run.runId).catch(() => {});
          this.update(run.runId, { stage: "RECOVERY_REQUIRED", terminationReason: "TOTAL_TIME_LIMIT", error: "Total time limit reached; verify external termination before recovery." });
        }
      }, run.policy.totalTimeoutMs);
      const job = Promise.resolve().then(() => this.execute(run.runId)).catch(async (error) => {
        const current = this.get(run.runId);
        if (!this.closed && !stopped.has(current.stage)) {
          await this.terminate(run.runId);
          this.update(run.runId, { stage: "RECOVERY_REQUIRED", error: error.message, terminationReason: Date.now() >= Date.parse(current.deadlineAt) ? "TOTAL_TIME_LIMIT" : "EXECUTION_UNCERTAIN" });
        }
      }).finally(() => { clearTimeout(totalTimer); this.jobs.delete(run.runId); });
      this.jobs.set(run.runId, job);
      return { runId: reset.runId, status: "RETRY_ACCEPTED" };
    }
    if (type === "run.abandon") {
      if (run.stage !== "RECOVERY_REQUIRED" || this.jobs.has(run.runId) || this.workers.has(run.runId)) throw new Error("Recovery abandonment requires settled local work; stop active work or restart after checking external termination.");
      if (payload.externalTerminationConfirmed !== true || payload.targetInspected !== true) throw new Error("Confirm external termination and target inspection before abandonment.");
      nonempty(payload.reason, "Recovery reason");
      const targetObservation = GitChangeWorkspace.inspectTarget(run.targetRoot);
      // This is an authenticated operator attestation, never an automated claim of remote termination.
      return this.update(run.runId, { stage: "CANCELLED", stopRequested: true, terminationReason: "RECOVERY_ABANDONED",
        recovery: { kind: "OPERATOR_ATTESTATION", actor: "LOCAL_AUTHENTICATED_USER", reason: payload.reason.trim(),
          externalTerminationConfirmed: true, targetInspected: true, targetObservation, at: new Date().toISOString(),
          previousReason: run.terminationReason, previousError: run.error } });
    }
    if (type === "run.stop") {
      if (terminal.has(run.stage) || run.stage === "APPLYING") throw new Error("Command unavailable for this run.");
      this.update(run.runId, { stage: "STOPPING", stopRequested: true });
      const results = await this.terminate(run.runId);
      if (["PROVISIONING", "RECOVERY_REQUIRED", "VERIFYING", "EVIDENCE_SUPPLEMENT"].includes(run.stage)) results.push({ actor: "EXTERNAL", confirmed: false, reason: "External state cannot be confirmed at stop acceptance." });
      if (["REVIEW_RUNNING", "REPORT_REPAIR"].includes(run.stage) && run.reviewTurnId
        && !results.some((r) => r.actor === "WEB")) {
        const role = ["JUDGE","CRITIC"].includes(run.coordination?.activeRole) ? run.coordination.activeRole : null;
        const reviewer = this.reviewerWebForTurn(run.reviewTurnId) ?? (role ? this.reviewerWeb(role) : this.web);
        try { await reviewer.interrupt({ turnId: run.reviewTurnId }); results.push({ actor: "WEB", confirmed: true }); }
        catch (error) { results.push({ actor: "WEB", confirmed: false, reason: error.message }); }
      }
      const uncertain = results.some((r) => !r.confirmed) || (this.jobs.has(run.runId) && !this.workers.has(run.runId) && run.stage === "WORKER_RUNNING");
      return this.update(run.runId, { stage: uncertain ? "RECOVERY_REQUIRED" : "CANCELLED", stopResults: results, terminationReason: uncertain ? "STOP_UNCERTAIN" : "USER_STOP" });
    }
    if (type !== "code.apply" || run.stage !== "AWAITING_APPLY" || this.jobs.has(run.runId) || run.stopRequested) throw new Error("Command unavailable for this code change.");
    this.assertApprovalCandidate(run);
    const capture = run.capture, review = run.reviews.at(-1);
    if (payload.candidateId !== run.candidate.candidateId || payload.reviewId !== review.reviewId
      || payload.artifactHash !== capture.artifact.sha256 || payload.baseCommit !== run.baseCommit) throw new Error("Approval does not identify the reviewed candidate.");
    const workspace = new GitChangeWorkspace({ workspaceRoot: run.workspaceRoot, baseCommit: run.baseCommit, artifactStore: this.artifactStore, targetRoot: run.targetRoot });
    const application = { applicationId: `application_${randomUUID()}`, candidateId: run.candidate.candidateId, reviewId: review.reviewId, baseCommit: run.baseCommit, status: "APPLYING", createdAt: new Date().toISOString() };
    this.update(run.runId, { stage: "APPLYING", application });
    try {
      const applied = workspace.apply({ capture, targetRoot: run.targetRoot });
      return this.update(run.runId, { stage: "APPLIED", application: { ...application, status: "APPLIED", result: applied }, applied });
    } catch (error) {
      this.update(run.runId, { stage: "RECOVERY_REQUIRED", application: { ...application, status: "UNCERTAIN", result: { error: error.message } }, error: error.message });
      throw error;
    }
  }
  snapshot(runId, preflight) {
    const record = this.get(runId);
    const reviewerProjection = (role) => {
      const configuredProvider = record?.reviewers?.[role]?.provider ?? this.project?.reviewers?.[role]?.provider ?? null;
      try {
        const adapter = this.reviewerWeb(role);
        const identity = adapter?.runtimeIdentity;
        return { adapter, runtime:identity ? {
          actor:identity.actor ?? null, provider:identity.provider ?? null,
          providerEvidence:identity.providerEvidence ?? "UNAVAILABLE",
          model:identity.model ?? null, modelEvidence:identity.modelEvidence ?? "UNOBSERVED",
          availability:"AVAILABLE", errorCode:null,
        } : { actor:null, provider:configuredProvider, providerEvidence:"UNAVAILABLE",
          model:null, modelEvidence:"UNOBSERVED", availability:"UNAVAILABLE", errorCode:null } };
      } catch (error) {
        if (!REVIEWER_READ_DEGRADATION_CODES.has(error?.code)) throw error;
        return { adapter:null, runtime:{ actor:null, provider:configuredProvider, providerEvidence:"CONFIGURED",
          model:null, modelEvidence:"UNOBSERVED",
          availability:error.code === "REVIEWER_PROVIDER_MISMATCH" ? "MISMATCH" : "UNAVAILABLE",
          errorCode:error.code } };
      }
    };
    const reviewerProjections = { JUDGE:reviewerProjection("JUDGE"), CRITIC:reviewerProjection("CRITIC") };
    const reviewerRuntimes = { JUDGE:reviewerProjections.JUDGE.runtime, CRITIC:reviewerProjections.CRITIC.runtime };
    return publicCodeChange({ run: { ...record, phase: record.stage, blocksNewRun: this.blocksNewRun(record),
      currentTurn: record.iteration * 2, maxTurns: record.maxIterations * 2,
      activeActor: record.stage === "WORKER_RUNNING"
        ? (record.worker?.provider === "codex" ? "CODEX_AGENT" : "CODE_WORKER")
        : ["REVIEW_RUNNING", "REPORT_REPAIR"].includes(record.stage)
          ? (["JUDGE","CRITIC"].includes(record.coordination?.activeRole)
            ? reviewerRuntimes[record.coordination.activeRole].actor ?? "WEB_REVIEWER_AGENT" : "WEB_REVIEWER_AGENT")
          : null },
      sessions: record.conversationBindings ?? [], messages: record.messages,
      deliveries: (record.conversationBindings ?? []).filter((item) => item.activeDeliveryId).map((item) => ({ bindingId:item.bindingId, deliveryId:item.activeDeliveryId, role:item.role })),
      approvals: record.application ? [record.application] : [], events: record.events ?? [],
      findings: record.findings ?? [], assessments: record.reviews?.at(-1)?.report.assessments ?? [], evidence: record.evidence ?? [],
      outcome: { type: record.stage, auditResult: record.auditResult, applicationStatus: record.application?.status ?? "NOT_APPLIED", reason: record.terminationReason },
      error: record.error, drafts: {}, starting: record.stage === "PROVISIONING", preflight,
      reviewerRuntime:reviewerRuntimes.JUDGE, reviewerRuntimes,
      workerRuntime: projectWorkerRuntime(record, preflight, this.workerInspections.get(runId) ?? null),
      commandCapabilities: ["state.get", "evidence.export", "evidence.get", "run.reconcile", "run.note.add",
        ...(["HOLD","AWAITING_APPLY"].includes(record.stage) && !this.jobs.has(runId) && !this.workers.has(runId)
          && !this.reviewerWebBusy()
          && (record.reviewDiscussions ?? []).some((item) => item.status === "UNCONFIRMED")
          ? ["code.review.discuss.discard"] : []),
        ...(["HOLD","AWAITING_APPLY"].includes(record.stage) && !this.jobs.has(runId) && !this.workers.has(runId)
          && !this.reviewerWebBusy()
          && !(record.reviewDiscussions ?? []).some((item) => item.status === "UNCONFIRMED")
          && (record.conversationBindings ?? []).some((item) =>
            ["JUDGE","CRITIC"].includes(item.role) && item.conversationUrl && item.conversationId && item.activeDeliveryId === null)
          ? ["code.review.discuss"] : []),
        ...(record.stage === "HOLD" && record.terminationReason === "WEB_BINDING_REQUIRED"
          && !this.jobs.has(runId) && !this.workers.has(runId) && !this.reviewerWebBusy()
          && (record.coordination?.bindingCandidates?.length ?? 0) > 0
          && ["JUDGE","CRITIC"].includes(record.coordination?.activeRole)
          && typeof reviewerProjections[record.coordination.activeRole]?.adapter?.rebind === "function"
          ? ["code.review.rebind"] : []),
        ...(this.canManageFinishedRun(record)
          ? ["run.delete", record.archivedAt ? "run.unarchive" : "run.archive"]
          : []),
        ...(record.stage === "WORKER_RUNNING" && typeof record.workerTurnId === "string" && record.workerTurnId
          && typeof this.workers.get(runId)?.steer === "function"
          ? ["code.worker.intervene"] : []),
        ...(!terminal.has(record.stage) && record.stage !== "APPLYING" ? ["run.stop"] : []),
        ...(retryableWorkerTimeout(record) && !this.jobs.has(runId) && !this.workers.has(runId) ? ["run.retry"] : []),
        ...(this.canRetryReview(record)
          ? [record.terminationReason === "USER_DECISION_REQUIRED" ? "code.decision.reply" : "code.review.retry"] : []),
        ...(record.stage === "RECOVERY_REQUIRED" && !this.jobs.has(runId) && !this.workers.has(runId) ? ["run.abandon"] : []),
        ...(record.stage === "AWAITING_APPLY" && !this.jobs.has(runId) && record.schemaVersion === 3 && hasMultiReviewAuthority(record) ? ["code.apply"] : [])] });
  }
  async close() {
    if (this.closePromise) return this.closePromise;
    this.closed = true;
    this.closePromise = closeSteps([
      ["registered workers close", async () => {
        const failures = [];
        for (const id of new Set([...this.jobs.keys(), ...this.workers.keys()])) {
          try {
            const results = await this.terminate(id);
            for (const result of results) if (result.actor === "CLI" && !result.confirmed) {
              failures.push(new Error(`Worker resource closure failed: ${result.reason}`));
            }
          } catch (error) { failures.push(error); }
        }
        if (failures.length) throw new AggregateError(failures, "Worker resource closure failed");
      }],
      ["worker jobs settle", () => Promise.allSettled([...this.jobs.values()])],
      ["worker SQLite store close", () => { this.workerInspections.clear(); return this.store.close(); }],
    ], (type,detail) => this.onDiagnostic?.({type,...detail}));
    return this.closePromise;
  }
}
