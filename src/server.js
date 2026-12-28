import { installServerLifecycle } from "./diagnostics/server-lifecycle.js";
/** @typedef {ReturnType<typeof loadConfig>} RuntimeConfig */
import { createDeliveryRecoveryAudit } from "./diagnostics/delivery-recovery-audit.js";
import { readPersistedDelivery } from "./diagnostics/persisted-delivery.js";
import { enqueueAgentReport } from "./diagnostics/report-store.js";
import { diagnosticFailure } from "./diagnostics/diagnostic-schema.js";
import { createAutomaticAgentReport } from "./diagnostics/agent-report.js";
import { ResourceClosureError, isResourceClosureFailure } from "./persistence/resource-closure.js";
import { PreparationService } from "./orchestration/preparation-service.js";
import { hasPersistedWorkForAbandonment } from "./persistence/abandonment-safety.js";
import { historyWorkerClosureEvidence } from "./persistence/code-change-history-job.js";
import { installDeliveryOwnershipInspection } from "./orchestration/delivery-ownership.js";
import { assertQueuedPreparationAck, createDeliveryRecoveryActions } from "./orchestration/delivery-recovery-actions.js";
import { createHash, randomUUID } from "node:crypto";
import { createExtensionIdentityPairing } from "./runtime/web/extension-pairing.js";
import { GitChangeWorkspace } from "./repository/git-change-workspace.js";
import http from "node:http";
import { createServerObserver, diagnosticErrorCode } from "./diagnostics/server-observer.js";
import { closeSteps } from "./diagnostics/shutdown.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { performance } from "node:perf_hooks";
import express from "express";
import { WebSocket, WebSocketServer } from "ws";
import { installDecisionEvidenceStorage } from "./evidence/decision-evidence-store.js";
import { createPlainEvidenceRecoveryScope } from "./orchestration/plain-evidence-recovery.js";
import { loadConfig } from "./config.js";
import { conversationRoot } from "./conversation-store.js";
import { AuditProjectSettings } from "./orchestration/audit-project-settings.js";
import { defaultReviewerConfiguration, supportedWebReviewerProviders } from "./orchestration/reviewer-settings.js";
import { isTerminalRunPhase } from "./domain/run-state-machine.js";
import {
  CHATGPT_WEB_PROVIDER,
  createWebSessionBinding,
  createReviewerWebProviderSessions,
  WebExtensionTransport,
} from "./runtime/web/index.js";
import { createLiveDiscussionRuntime } from "./runtime/live-discussion-runtime.js";
import { LocalAuthError, LocalSessionAuthenticator } from "./security/local-auth.js";
import { copyExtensionSecret } from "./security/extension-clipboard.js";
import { DashboardController } from "./orchestration/dashboard-controller.js";
import { hasUnsettledDeliveries, observeExtensionRelease, reloadExtension } from "./runtime/web/live-update.js";
import { closeAcknowledgedPlainTab } from "./orchestration/plain-role-loop.js";
import { findPlainDelivery, listPlainRuns, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainCrossReviewSource, readPlainRun, readReusablePlainDiff, readReusablePlainDiffSubset, recordPlainAck, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyCopiedPlainDraft, verifyUnsentPlainDraft } from "./plain-run-history.js";
import { detachedQueryLedger, findAbandonableQueryDelivery, recordQueryDiscard, readQueryPromptInspectionTarget } from "./orchestration/plain-sequential-query.js";
import { appendFile, realpath } from "node:fs/promises";
import { createOutcomeJournal } from "./diagnostics/outcome/file-journal.js";
import { createBridgeObserver } from "./diagnostics/outcome/bridge-adapter.js";
export { verifyPlainStartTab, validatePlainStartTabs, verifyPlainStartTabs, validatePlainCoverageContract, preflightPlainStartTab, verifyPlainDraftCopy, clearVerifiedPlainDraftCopy, preparePlainReviewTab, plainContinuationBlocked, createSequentialQueryTargetPreflight } from "./plain-review-preflight.js";
import { registerDashboardRoutes } from "./dashboard-routes.js";
const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);
const publicDir = path.resolve(dirname, "../public");
const MAX_LOCAL_MESSAGE_BYTES = 1024 * 1024;
const LIVE_ORCHESTRATION_UNAVAILABLE =
  "Connect the browser extension and configure the required providers to start a live run.";

function writeUpgradeRejection(socket, statusLine, message = "") {
  const body = message ? `${message}\n` : "";
  socket.write([
    `HTTP/1.1 ${statusLine}`,
    "Connection: close",
    "Content-Type: text/plain; charset=utf-8",
    `Content-Length: ${Buffer.byteLength(body)}`,
    "",
    body,
  ].join("\r\n"));
  socket.destroy();
}
/** @param {{runtimeConfig?: RuntimeConfig, createLiveRuntime?: typeof createLiveDiscussionRuntime, writeExtensionClipboard?: typeof copyExtensionSecret, onDiagnostic?: (event:any) => void, preservePendingDeliveries?: boolean, plainReviewFixture?: any}} [options] */
export function createBridgeServer({
  runtimeConfig,
  createLiveRuntime = createLiveDiscussionRuntime,
  writeExtensionClipboard = copyExtensionSecret,
  onDiagnostic,
  preservePendingDeliveries = false,
  plainReviewFixture,
} = {}) {
  if (!runtimeConfig || typeof runtimeConfig !== "object") {
    throw new TypeError("createBridgeServer requires runtimeConfig.");
  }
  const plainRunRoot = conversationRoot(path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")));
  const journal = runtimeConfig.outcomeMode && runtimeConfig.outcomeMode !== "OFF" && runtimeConfig.persistence?.databasePath
    ? createOutcomeJournal(runtimeConfig.persistence.databasePath) : undefined;
  const outcome = createBridgeObserver({mode:runtimeConfig.outcomeMode, journal, lookupAck:journal?.lookup});
  let agentReport;
  const diagnostics = createServerObserver(event => {
    try {onDiagnostic?.(event);} catch { /* Diagnostic callbacks cannot alter operation results. */ }
    if (["runtime.initialization.failed","preparation.initialization.failed","preparation.mutation.failed"].includes(event.type))
      void agentReport?.incident({code:event.code ?? "SERVER_STAGE_FAILED",details:{stage:event.type === "runtime.initialization.failed"
        ? "RUNTIME_INITIALIZATION" : event.type === "preparation.initialization.failed" ? "PREPARATION_INITIALIZATION" : "PREPARATION_MUTATION"}},"CONTROLLER");
    if (event.type === "request.completed" && event.status >= 400) void agentReport?.incident({code:"HTTP_REQUEST_FAILED",httpStatus:event.status,route:event.route,at:event.at,
      details:{stage:"HTTP"}},"CONTROLLER_HTTP","HTTP");
  });
  const projectSettings = new AuditProjectSettings({
    filename: path.join(runtimeConfig.persistence?.databasePath
      ? path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")) : path.join(runtimeConfig.workspace || process.cwd(), ".agent-controller"), "audit-project.json"),
    fallbackFile: runtimeConfig.auditProjectFile,
  });
  let auditSettings = projectSettings.snapshot();

  const extensionConfigured = runtimeConfig.demoMode === false
    && runtimeConfig.webExtension?.enabled === true;
  const extensionPairing = extensionConfigured ? createExtensionIdentityPairing({
    directory: path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")),
    configuredIdentity: runtimeConfig.webExtension.expectedExtensionIdentity,
    sharedSecret: runtimeConfig.webExtension.sharedSecret,
  }) : null;
  const extensionTransport = extensionConfigured
    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,
        expectedExtensionIdentity: extensionPairing.identity })
    : null;
  const reviewerWebProviders = extensionTransport
    ? createReviewerWebProviderSessions({
        transport:extensionTransport,
        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,
      })
    : null;
  const webSession = reviewerWebProviders?.[CHATGPT_WEB_PROVIDER.provider] ?? null;
  const plainWorkerMode = process.env.BRIDGE_ISOLATED_PLAIN_WORKER === "1";
  let plainWorkerRun = null;
  const plainTodoStartsInFlight = new Set();
  const plainTodoRecoveryStartsInFlight = new Set();
  let plainSequentialRun = null;
  let freshPlainRun = null;
  const evidenceRecovery = createPlainEvidenceRecoveryScope();
  if (extensionTransport) installDecisionEvidenceStorage(extensionTransport,
    path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller"),
    receipt => console.info("[bridge:decision-evidence]", receipt),
    { allowPrepare: context => !preservePendingDeliveries
      || (freshPlainRun?.status === "RUNNING" && context?.runId === freshPlainRun.runId)
      || (plainWorkerRun?.judgeTurnId && context?.runId === plainWorkerRun.runId && context.turnId === plainWorkerRun.judgeTurnId)
      || (plainWorkerRun?.criticTurnId && context?.runId === plainWorkerRun.runId && context.turnId === plainWorkerRun.criticTurnId)
      || (["RUNNING", "RECOVERY_REQUIRED"].includes(plainSequentialRun?.status)
        && plainSequentialRun?.runId && context?.runId === plainSequentialRun.runId
        && [plainSequentialRun.criticTurnId, plainSequentialRun.judgeTurnId].includes(context.turnId))
      || (evidenceRecovery.current && context?.runId === evidenceRecovery.current.runId
        && context.turnId === evidenceRecovery.current.deliveryId && context.conversationId === evidenceRecovery.current.conversationId
        && (!evidenceRecovery.current.documentId || context.documentId === evidenceRecovery.current.documentId) && context.userMessageId === evidenceRecovery.current.userMessageId
        && context.phase === "COMPLETED") });
let plainContinuationStarting = false;
  const dashboardAuth = runtimeConfig.dashboard?.token
    ? new LocalSessionAuthenticator({
        token: runtimeConfig.dashboard.token,
        allowedOrigins: [runtimeConfig.baseUrl],
      })
    : null;
  // Browser sessions use a separate, process-lifetime token, never the .env secret.
  // DASHBOARD_TOKEN is optional and only adds a stable credential for explicit
  // local API/automation clients.
  const browserSession = LocalSessionAuthenticator.issue({ allowedOrigins: [runtimeConfig.baseUrl] });
  function verifyDashboardAuthorization(authorization) {
    if (dashboardAuth !== null) {
      try {
        dashboardAuth.verifyAuthorizationHeader(authorization);
        return;
      } catch (error) {
        if (!(error instanceof LocalAuthError)) throw error;
      }
    }
    browserSession.authenticator.verifyAuthorizationHeader(authorization);
  }

  function verifyDashboardOrigin(origin) {
    browserSession.authenticator.verifyOrigin(origin);
  }

  function verifyLocalBrowser(req) {
    const peer = req.socket.remoteAddress;
    if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer)
        || req.get("host") !== new URL(runtimeConfig.baseUrl).host
        || req.get("sec-fetch-site") !== "same-origin") {
      throw new LocalAuthError("Open the dashboard at the configured local server address.", "LOCAL_BROWSER_REQUIRED", 403);
    }
    browserSession.authenticator.verifyOrigin(req.get("origin"));
  }
  function sendDashboardAuthFailure(res, error, fallbackStatus) {
    const localAuthError = error instanceof LocalAuthError;
    res.status(localAuthError ? error.statusCode : fallbackStatus).json({
      code:localAuthError ? error.code : "DASHBOARD_AUTH_FAILED",
      error:error.message,
    });
  }
  let liveRuntime = null;
  let liveRuntimePromise = null;
  const runtimeClosureFailures = [];
  let runtimeAttempt = 0;
  let closing = false;
  let updating = false;
  let autoAckInFlight = false;
  let lastAutoAckAttempt = null;
  let preparationAckEvidence = null;
  let dashboardMutations = 0;
  const extensionRelease = observeExtensionRelease(extensionTransport);
  const releaseStatus = () => ({
    serverVersion:process.env.BRIDGE_MANAGED_RELEASE ?? null,
    serverProcessId:process.pid,
    extensionVersion:extensionRelease()?.version ?? null,
    extensionBuildId:extensionRelease()?.buildId ?? null,
    extensionBootId:extensionRelease()?.bootId ?? null,
    runtimeReady:liveRuntime !== null && preparationService !== null,
  });
  const runtimeInitialization = new AbortController();

  function retainRuntimeClosureFailure(error, attempt) {
    if (error?.code === "LIVE_RUNTIME_CLEANUP_FAILED" && isResourceClosureFailure(error)
      && !runtimeClosureFailures.includes(error)) {
      runtimeClosureFailures.push(error);
      diagnostics.emit("runtime.initialization.closure", {
        attempt,
        operationCode:diagnosticErrorCode(error.operationError),
        resources:error.resourceFailures.map(failure => ({
          owner:failure.resourceOwner, stage:failure.failureStage, code:diagnosticErrorCode(failure.error),
          closureEvidence:failure.closureEvidence ?? null,
        })),
      });
    }
  }

  async function getLiveRuntime() {
    if (closing) throw new Error("Server is shutting down.");
    if (runtimeConfig.demoMode) {
      throw new Error("Demo mode cannot create a live discussion runtime.");
    }
    if (!webSession) {
      throw new Error("Web extension integration is not configured.");
    }
    if (liveRuntime !== null) {
      await liveRuntime.codeChanges?.store?.prepareForRead?.({signal:runtimeInitialization.signal});
      return liveRuntime;
    }
    if (liveRuntimePromise === null) {
      const attempt = ++runtimeAttempt;
      diagnostics.emit("runtime.initialization.started", {attempt});
      let initialization;
      try {
        initialization = createLiveRuntime({
          runtimeConfig:{ ...runtimeConfig, outcome, auditProject:auditSettings.project },
          webSession,
          reviewerWebProviders,
          initializationSignal:runtimeInitialization.signal,
          onDiagnostic:event => diagnostics.emit(event.type, event),
        });
      } catch (error) {
        retainRuntimeClosureFailure(error, attempt);
        diagnostics.emit("runtime.initialization.failed",{attempt, code:diagnosticErrorCode(error)});
        throw error;
      }
      liveRuntimePromise = initialization
        .then((runtime) => {
          liveRuntime = runtime;
          diagnostics.emit("runtime.initialization.completed", {attempt});
          return runtime;
        })
        .catch((error) => {
          // Operation rejection alone does not prove failed resource closure.
          retainRuntimeClosureFailure(error, attempt);
          diagnostics.emit("runtime.initialization.failed",{attempt, code:diagnosticErrorCode(error)});
          throw error;
        })
        .finally(() => {
          liveRuntimePromise = null;
        });
    }
    return liveRuntimePromise;
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(diagnostics.middleware);
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; form-action 'none'",
    );
    next();
  });
  const reviewerProviders = supportedWebReviewerProviders();
  function livePreflight() {
    const audit = auditSettings;
    const provider = runtimeConfig.codeWorker?.provider ?? "codex";
    const codeWorkerExecutableConfigured = provider === "codex"
      ? runtimeConfig.codex?.executablePath != null
      : runtimeConfig.codeWorker?.executablePath != null;
    const checks = {
      demoModeDisabled: runtimeConfig.demoMode === false,
      codeWorkerExecutableConfigured,
      discussionCodexExecutableConfigured: runtimeConfig.codex?.executablePath != null,
      extensionConfigured,
      extensionAuthenticated: Boolean(extensionTransport?.responsive),
      webAdapterAvailable: webSession !== null,
      commandAuthenticationConfigured: true,
      staticDashboardTokenConfigured: dashboardAuth !== null,
      auditProjectConfigured: audit.project !== null,
    };
    const commonKeys = ["demoModeDisabled", "extensionAuthenticated", "webAdapterAvailable", "commandAuthenticationConfigured"];
    const codeChangeKeys = [...commonKeys, "codeWorkerExecutableConfigured", "auditProjectConfigured"];
    const discussionKeys = [...commonKeys, "discussionCodexExecutableConfigured"];
    const missingFor = (keys) => keys.filter((key) => !checks[key]);
    const missing = missingFor(codeChangeKeys);
    const discussionMissing = missingFor(discussionKeys);
    return Object.freeze({
      checks,
      missing,
      discussionMissing,
      readyForProvisioning: missing.length === 0,
      readyForDiscussion: discussionMissing.length === 0,
      lastWebBinding: extensionTransport?.responsive && extensionTransport.snapshot.binding
        ? { bindingStatus:extensionTransport.snapshot.binding.bindingStatus,
            conversationUrl:extensionTransport.snapshot.binding.conversationUrl,
            sessionId:extensionTransport.snapshot.binding.sessionId }
        : null,
      workerProvider: provider,
      reviewerProviders,
      defaultReviewerProvider: CHATGPT_WEB_PROVIDER.provider,
      project: audit.project ? {
        projectId: audit.project.projectId,
        targetRoot: audit.project.targetRoot,
        requirementsId: audit.project.requirements.requirementsId,
        revision: audit.project.requirements.revision,
        requirements: audit.project.requirements,
        policy: audit.project.policy,
        reviewers: audit.project.reviewers,
        verifications: audit.project.verifications.map(({ verificationId, purpose }) => ({ verificationId, purpose })),
      } : null,
      projectError: audit.error,
    });
  }

  function requireDashboardMutation(req, res, next, { allowPlainRun = false } = {}) {
    try {
      verifyDashboardOrigin(req.get("origin"));
      verifyDashboardAuthorization(req.get("authorization"));
      if (updating || autoAckInFlight || (!allowPlainRun && (plainWorkerRun?.status === "RUNNING"
        || (plainSequentialRun?.status === "RUNNING" && !req.path.startsWith("/api/plain-sequential-query"))))) return res.status(503).json({code:"RUN_BUSY", message:"Bridge가 작업 또는 전송 상태를 확인하고 있습니다."});
      dashboardMutations++;
      let pending = true;
      const finished = () => {
        if (!pending) return;
        pending = false;
        dashboardMutations--;
        if (preparationAckEvidence?.pending && !dashboardMutations) scheduleAutoAck();
      };
      res.once("finish", finished);
      res.once("close", finished);
      next();
    } catch (error) {
      sendDashboardAuthFailure(res, error, 401);
    }
  }
  const requireCriticContinuationMutation = (req, res, next) =>
    requireDashboardMutation(req, res, next, { allowPlainRun:true });

  const dashboard = new DashboardController({
    getRuntime: getLiveRuntime,
    runtimeReadTimeoutMs: runtimeConfig.dashboard?.runtimeReadTimeoutMs,
    preflight: livePreflight,
    webSession,
    transport: extensionTransport,
  });
  const commandReceipts = new Map();
  let invalidAbandonmentInFlight = false, deliveryRecoveryInFlight = 0, promotionInFlight = false;
  const runBusy = () => Object.assign(new Error("진행 중인 작업을 먼저 종료하세요."), {code:"RUN_BUSY"});
  let preparationService = null;
  async function prepareManagedRelease() {
    await getLiveRuntime();
    preparations();
  }
  function preparations() {
    if (closing) throw Object.assign(new Error("Server is shutting down."), {code:"SERVER_CLOSING"});
    if (preparationService) return preparationService;
    const started = performance.now();
    diagnostics.emit("preparation.initialization.started");
    try {
      preparationService = new PreparationService({
        filename: path.join(path.dirname(projectSettings.filename), "preparations.sqlite"),
        onFailure:event => {void agentReport.incident(event,"PREPARATION_SERVICE","PREPARE");},
        web: webSession,
        available: () => Boolean(extensionTransport?.authenticated),
        checkTarget: GitChangeWorkspace.checkTarget,
        /** @param {string | null} conversationUrl
         * @param {{preparationOnly?: boolean, targetRoot?: string}} [options]
         */
        assertStart: async (conversationUrl, { preparationOnly = false, targetRoot } = {}) => {
          const live = await getLiveRuntime();
          if (live.codeChanges?.pendingReviewFor(conversationUrl)) {
            throw Object.assign(new Error("이 대화에 미확인 검토 전송이 있습니다. 기존 전송 상태를 확인하거나 다른 대화를 선택하세요."),
              { code:"REVIEW_DELIVERY_PENDING" });
          }
          if (dashboard.preparationBlocked(live, { preparationOnly, targetRoot })) throw runBusy();
        },
        assertInvalidAbandonment: () => {
          if (liveRuntimePromise || runtimeClosureFailures.some(error => error.resourceFailures.length === 0
            || error.resourceFailures.some(failure => !historyWorkerClosureEvidence(failure.error)))) {
            throw Object.assign(new Error("Runtime initialization or resource closure has an unconfirmed owner."),
              {code:"ABANDONMENT_OWNER_UNCONFIRMED"});
          }
          if (closing || dashboard.isDispatching() || deliveryRecoveryInFlight
            || [...commandReceipts.values()].some(receipt => !receipt.completed)
            || liveRuntime?.codeChanges?.jobs?.size || liveRuntime?.codeChanges?.workers?.size
            || liveRuntime?.codeChanges?.reviewerWebBusy?.() || webSession?.activeTurnId
            || hasPersistedWorkForAbandonment(runtimeConfig.persistence.databasePath)) throw runBusy();
        },
        findRun: async (id) => (await getLiveRuntime()).codeChanges?.get(id) ?? null,
        approve: async (context) => {
          const live = await getLiveRuntime();
          if (!live.codeChanges || !livePreflight().readyForDiscussion) throw new Error("CLI와 웹 연결 상태를 확인하세요.");
          if (dashboard.preparationBlocked(live, { targetRoot:context.targetRoot })) throw runBusy();
          const repository = GitChangeWorkspace.prepareTarget(context.targetRoot);
          const projectId = context.preparationId;
          const project = {
            projectId, targetRoot: context.targetRoot,
            requirements: { requirementsId: projectId + "-requirements", revision: String(context.version),
              authority: "REQUIREMENTS_JSON", sourceRoles: [], unresolvedQuestions: [],
              items: context.agreement.requirements.map((item, index) => ({
                requirementId: "R" + (index + 1), statement: item.statement, acceptanceCriteria: item.acceptanceCriteria,
                required: true, sourceRefs: [],
                verificationMethod: { kinds: ["CODE_SNAPSHOT"], description: "코드 스냅샷 검토 (실행 검증 없음)" },
              })) },
            policy: { maxIterations: 3, maxEvidenceRounds: 3, maxFormatRepairs: 2, totalTimeoutMs: 1800000, turnTimeoutMs: 600000 },
            reviewers: structuredClone(context.reviewers ?? auditSettings.project?.reviewers ?? defaultReviewerConfiguration()),
            verifications: [],
          };
          auditSettings = projectSettings.save(project, projectSettings.snapshot().version);
          live.codeChanges.project = structuredClone(auditSettings.project);
          const result = await live.codeChanges.startPrepared({ objective: context.objective, conversationUrl: context.conversationUrl }, context);
          return { ...result, repository };
        },
      });
      diagnostics.emit("preparation.initialization.completed",{elapsedMs:performance.now()-started});
    } catch (error) {
      diagnostics.emit("preparation.initialization.failed",{code:diagnosticErrorCode(error),elapsedMs:performance.now()-started});
      throw error;
    }
    return preparationService;
  }


  const readDeliverySources = (live) => {
    const contexts = Object.values(preparations().data.contexts);
    return { contexts, runs: live.codeChanges?.list() ?? [], discussionStore: live.store };
  };
  function webOperationBusy(live, ownMutations = 0, ownSequentialRun = false) {
    return closing || updating || autoAckInFlight || dashboardMutations > ownMutations
      || plainWorkerRun?.status === "RUNNING" || (!ownSequentialRun && plainSequentialRun?.status === "RUNNING") || dashboard.isDispatching() || deliveryRecoveryInFlight
      || invalidAbandonmentInFlight || pairingMutation || [...commandReceipts.values()].some(receipt => !receipt.completed)
      || preparations().jobs.size || live.codeChanges?.jobs.size || live.codeChanges?.workers.size
      || live.codeChanges?.reviewerWebBusy() || webSession?.activeTurnId || promotionInFlight;
  }
  async function recoverStoredAck(live) {
    if (preservePendingDeliveries) return;
    const peer = extensionRelease();
    if (!peer?.bootId || !extensionTransport.responsive || webOperationBusy(live)) return;
    const candidates = readDeliverySources(live).runs.flatMap(run => (run.conversationBindings ?? []).flatMap(binding => {
      const id = binding.activeDeliveryId;
      return id && run.reviewDiscussions?.some(item => item.discussionId === id && item.status === "UNCONFIRMED")
        && run.webDeliveryReceipts?.some(item => item.deliveryId === id && item.state === "ACK_PENDING")
        ? [{ currentDeliveryId:id, runId:run.runId, sessionId:binding.sessionId, conversationUrl:binding.conversationUrl }]
        : [];
    }));
    const service = preparations(), preparation = service.current, session = preparation?.webSession;
    const delivery = preparation?.lifecycle === "ACTIVE"
      ? preparation.deliveries.find(item => item.deliveryId === session.activeDeliveryId
        && item.cancelRequestedAt && item.processingState === "ACK_PENDING" && item.response?.rawText)
      : null;
    const queued = delivery && session.conversationUrl
      ? { currentDeliveryId:delivery.deliveryId, runId:preparation.preparationId,
        sessionId:session.sessionId, conversationUrl:session.conversationUrl }
      : null;
    if (candidates.length + Number(Boolean(queued)) !== 1) return;
    const target = queued ?? candidates[0];
    const evidence = preparationAckEvidence;
    const revision = queued && evidence?.deliveryId === queued.currentDeliveryId ? evidence.revision : 0;
    const attempt = queued ? `preparation:${queued.currentDeliveryId}:${peer.bootId}:${revision}`
      : `advisory:${target.currentDeliveryId}:${peer.bootId}`;
    if (attempt === lastAutoAckAttempt) return;
    if (revision) evidence.pending = false;
    autoAckInFlight = true;
    lastAutoAckAttempt = attempt;
    try {
      if (queued) {
        const snapshot = await deliveryRecovery.inspect(queued);
        assertQueuedPreparationAck(snapshot, delivery.response.rawText);
        if (extensionRelease()?.bootId !== peer.bootId) {
          throw Object.assign(new Error("The extension reconnected during ACK verification."), {code:"EXTENSION_CHANGED"});
        }
        await service.execute("web.reconcile", {
          requestId:randomUUID(), preparationId:queued.runId, expectedVersion:preparation.version,
          sessionId:queued.sessionId, conversationId:session.conversationId,
          conversationUrl:queued.conversationUrl, deliveryId:queued.currentDeliveryId,
        });
      } else {
        await deliveryRecovery.acknowledge(target, {automatic:true});
      }
      console.info("[bridge.ack]", JSON.stringify({status:"RECOVERED", deliveryId:target.currentDeliveryId}));
    } catch (error) {
      console.info("[bridge.ack]", JSON.stringify({status:"DEFERRED", deliveryId:target.currentDeliveryId,
        code:error.code ?? "ACK_UNCONFIRMED"}));
    } finally {
      autoAckInFlight = false;
      if (preparationAckEvidence && preparationAckEvidence !== evidence) scheduleAutoAck();
    }
  }
  async function prepareUpdate(version, { expectedParkedBuildId = null, expectedBuildId = null, keepServing = false } = {}) {
    if (preservePendingDeliveries && !/^build-[a-f0-9]{64}$/u.test(expectedParkedBuildId ?? "")) {
      return {status:"BUSY", reason:"DELIVERY_PRESERVATION_ENABLED"};
    }
    if (!preservePendingDeliveries && expectedParkedBuildId) return {status:"BUSY", reason:"DELIVERY_PRESERVATION_REQUIRED"};
    const live = await getLiveRuntime();
    const peer = extensionRelease();
    if (!peer || peer.reloadProtocol !== 1 || !peer.bootId || !extensionTransport.responsive) {
      return {status:"BUSY", reason:"EXTENSION_NOT_READY"};
    }
    if (preservePendingDeliveries && (peer.parkedReloadProtocol !== 1 || !peer.extensionIdentity)) {
      return {status:"BUSY", reason:"PARKED_RELOAD_PROTOCOL_UNSUPPORTED"};
    }
    if (!preservePendingDeliveries && !webOperationBusy(live) && hasUnsettledDeliveries(readDeliverySources(live))) {
      await recoverStoredAck(live);
    }
    if (webOperationBusy(live) || hasUnsettledDeliveries(readDeliverySources(live))) {
      return {status:"BUSY", reason:"ACTIVE_WORK_OR_DELIVERY"};
    }
    if (extensionRelease()?.bootId !== peer.bootId) return {status:"BUSY", reason:"EXTENSION_NOT_READY"};
    updating = true;
    try {
      const result = await reloadExtension(extensionTransport, peer, version, {
        expectedParkedBuildId, expectedBuildId, confirmDetached:p=>detachedQueryLedger(plainRunRoot,p),
        confirmQuery:async p => Boolean(await readQueryPromptInspectionTarget(plainRunRoot,p.runId,p.turnId,p.conversationUrl,p)) });
      if (keepServing || result.status !== "RELOADED") updating = false;
      return result;
    } catch (error) {
      updating = false;
      throw error;
    }
  }
  const deliverySources = async expected => {
    const sources = readDeliverySources(await getLiveRuntime());
    const plainDelivery = expected ? (await findPlainDelivery(plainRunRoot, expected)
      ?? await findAbandonableQueryDelivery(plainRunRoot, expected)) : null;
    if (plainDelivery?.runStatus === "RUNNING" && plainDelivery.runId !== plainWorkerRun?.runId) {
      plainDelivery.runStatus = "INTERRUPTED";
    }
    return { ...sources, plainDelivery };
  };
  let pairingMutation = false;
  async function pairingOwnerBusy() {
    if (extensionTransport.authenticated || dashboard.isDispatching()) return true;
    const live = await getLiveRuntime();
    const { contexts, runs, discussionStore } = readDeliverySources(live);
    return extensionTransport.authenticated || dashboard.isDispatching()
      || preparations().busy || contexts.some(context => context.webSession?.activeDeliveryId
        || (context.deliveries ?? []).some(delivery => delivery.processingState === "ACK_PENDING"))
      || runs.some(run => (run.conversationBindings ?? []).some(binding => binding.activeDeliveryId)
        || (run.webDeliveryReceipts ?? []).some(receipt => receipt.state === "ACK_PENDING"))
      || (discussionStore?.listRuns?.() ?? []).some(run => !isTerminalRunPhase(run.phase)
        || discussionStore.listAgentSessions(run.runId).some(session => session.activeTurnId))
      || preparations().jobs.size || live.codeChanges?.jobs.size || live.codeChanges?.workers.size
      || live.codeChanges?.busy() || live.codeChanges?.reviewerWebBusy();
  }
  app.get("/api/extension-pairing", requireDashboardRead, async (_req, res) => {
    if (!extensionPairing || !extensionTransport) return res.status(503).json({ code: "PAIRING_UNAVAILABLE" });
    const candidate = extensionTransport.pendingPairing;
    let approvalAvailable = false;
    if (candidate && !pairingMutation) {
      try {
        approvalAvailable = !(await pairingOwnerBusy()) && !pairingMutation
          && extensionTransport.pendingPairing?.identity === candidate.identity;
      } catch { /* Approval requires a readable ownership state. */ }
    }
    res.json({ status: extensionTransport.authenticated ? "CONNECTED" : extensionTransport.pendingPairing ? "PENDING" : "NONE",
      currentIdentity: extensionPairing.identity, candidate: extensionTransport.pendingPairing,
      authenticated: extensionTransport.authenticated, approvalAvailable });
  });
  app.post("/api/extension-pairing", requireDashboardMutation, async (req, res) => {
    if (!extensionPairing || !extensionTransport) return res.status(503).json({ code: "PAIRING_UNAVAILABLE" });
    if (pairingMutation) return res.status(409).json({ code: "PAIRING_BUSY" });
    pairingMutation = true;
    try {
      const candidate = extensionTransport.pendingPairing;
      if (!candidate || req.body?.candidateIdentity !== candidate.identity
        || req.body?.expectedCurrentIdentity !== extensionPairing.identity
        || req.body?.unresolvedStateConfirmed !== true) {
        throw Object.assign(new Error("The verified candidate or operator confirmation changed."), { code: "PAIRING_CHANGED" });
      }
      if (await pairingOwnerBusy()) {
        throw Object.assign(new Error("An active delivery or operation prevents extension pairing."), { code: "WEB_SESSION_BUSY" });
      }
      if (extensionTransport.pendingPairing?.identity !== candidate.identity) {
        throw Object.assign(new Error("The verified candidate expired or changed."), { code: "PAIRING_CHANGED" });
      }
      const result = extensionPairing.approve(candidate.identity, req.body.expectedCurrentIdentity);
      extensionTransport.acceptPairedIdentity(result.identity);
      res.json({ status: result.auditConfirmed === false ? "APPROVED_AUDIT_UNCONFIRMED" : "APPROVED",
        identity: result.identity, authenticated: extensionTransport.authenticated });
    } catch (error) {
      res.status(409).json({ code: error.code ?? "PAIRING_UNAVAILABLE", error: "연결 후보를 승인하지 못했습니다. 상태를 다시 확인하세요." });
    } finally { pairingMutation = false; }
  });
  installDeliveryOwnershipInspection({ transport: extensionTransport, getSources: deliverySources, preservePendingDeliveries,
    preparationFiles:[path.join(path.dirname(projectSettings.filename), "preparations.sqlite"),
      process.env.BRIDGE_PREPARATION_ORIGIN_DB].filter(Boolean) });
  const deliveryRecovery = createDeliveryRecoveryActions({ outcome, getSources: deliverySources, web: webSession,
    recordQueryDiscard: (owner, confirmed) => recordQueryDiscard(plainRunRoot, owner, confirmed),
    recordPlainDiscard: (owner, role) => recordPlainDiscard(plainRunRoot, owner, role),
    recordPlainAck: (owner, role, conversationId) => recordPlainAck(plainRunRoot, owner, role, conversationId),
    cleanupRecoveredPlainTab: async record => {
      const { binding } = await webSession.inspect();
      const write = turn => appendFile(path.join(plainRunDirectory(plainRunRoot, record.runId), "transcript.jsonl"),
        JSON.stringify(turn) + "\n", { flush:true });
      if (binding?.runId !== record.runId || binding.sessionId !== record.sessionId
        || binding.conversationId !== record.conversationId || binding.conversationUrl !== record.conversationUrl) {
        await write({ runId:record.runId, role:record.role, turnId:record.deliveryId, receipt:"TAB_CLEANUP",
          status:"SKIPPED", reason:"RECOVERED_BINDING_UNCONFIRMED" });
        return;
      }
      await closeAcknowledgedPlainTab(webSession, write, record.role, { ...binding, deliveryId:record.deliveryId });
    },
    recordPlainEvidence: (owner, role, evidence) => recordPlainEvidence(plainRunRoot, owner, role, evidence),
    refreshPlainEvidence: record => evidenceRecovery.run(record, () => webSession.inspectDelivery({ refreshCompleted:true })),
    audit: createDeliveryRecoveryAudit({
      directory: path.join(path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")), "delivery-recovery"),
      observe: record => agentReport?.observeRecovery(record),
    }),
    getServices: async () => ({ preparationService: preparations(), codeChanges: (await getLiveRuntime()).codeChanges }) });
  function scheduleAutoAck() {
    if (preservePendingDeliveries) return;
    setImmediate(() => {
      if (closing) return;
      void getLiveRuntime().then(recoverStoredAck).catch(() => {});
    });
  }
  extensionTransport?.on("state", state => {
    if (!state.authenticated) {
      preparationAckEvidence = null;
      if (lastAutoAckAttempt?.startsWith("preparation:")) lastAutoAckAttempt = null;
    }
  });
  extensionTransport?.on("message", message => {
    if (message.type === "extension.hello") {
      const peer = extensionRelease();
      console.info("[bridge:extension:hello]", JSON.stringify({ version:peer?.version ?? null,
        buildId:peer?.buildId ?? null, bootId:peer?.bootId ?? null }));
      scheduleAutoAck();
      return;
    }
    if (message.type === "extension.delivery.reconcile-decision") {
      const value = message.payload ?? {};
      const deliveryId = typeof value.deliveryId === "string" && /^plain_turn_[a-f0-9-]{36}$/u.test(value.deliveryId)
        ? value.deliveryId : null;
      const runId = typeof value.runId === "string" && /^plain_[a-f0-9-]{36}$/u.test(value.runId) ? value.runId : null;
      const sessionId = typeof value.sessionId === "string" && value.sessionId.length <= 128 ? value.sessionId : null;
      if (deliveryId && runId && sessionId && ["HELD", "ELIGIBLE_TO_RELEASE", "RELEASED", "RELEASE_FAILED"].includes(value.decision)
        && typeof value.reason === "string" && value.reason.length <= 64) {
        const peer = extensionRelease();
        console.info("[bridge:delivery:unsent-reconcile-decision]", JSON.stringify({ runId, sessionId,
          deliveryId, decision:value.decision, reason:value.reason, scope:value.scope ?? null,
          legacy:value.legacy === true, serverStatus:value.serverStatus ?? null,
          recordCount:value.recordCount ?? null, recordKind:value.recordKind ?? null,
          recordState:value.recordState ?? null, recordActive:value.recordActive ?? null,
          unsentOwnerVerified:value.unsentOwnerVerified ?? null, runStatus:value.runStatus ?? null,
          responseStored:value.responseStored ?? null, errorCode:value.errorCode ?? null,
          extensionVersion:peer?.version ?? null, extensionBuildId:peer?.buildId ?? null,
          extensionBootId:peer?.bootId ?? null }));
      }
      return;
    }
    if (message.type !== "extension.delivery.evidence-changed") return;
    const { deliveryId, runId, sessionId, revision } = message.payload ?? {};
    const current = preparationService?.current;
    if (!deliveryId || !sessionId || current?.lifecycle !== "ACTIVE"
      || runId !== current.preparationId || sessionId !== current.webSession.sessionId
      || deliveryId !== current.webSession.activeDeliveryId
      || !current.deliveries.some(delivery => delivery.deliveryId === deliveryId && delivery.cancelRequestedAt)
      || !Number.isSafeInteger(revision) || revision <= (preparationAckEvidence?.revision ?? 0)) return;
    preparationAckEvidence = { deliveryId, revision, pending:true };
    scheduleAutoAck();
  });

  function requireDashboardRead(req, res, next) {
    try {
      verifyDashboardAuthorization(req.get("authorization"));
      next();
    } catch (error) {
      sendDashboardAuthFailure(res, error, 401);
    }
  }

  let copyingExtensionSecret = false;
  app.post("/api/dashboard/copy-extension-secret", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      verifyLocalBrowser(req);
      browserSession.authenticator.verifyAuthorizationHeader(req.get("authorization"));
    } catch (error) {
      return sendDashboardAuthFailure(res, error, 403);
    }
    if (!extensionConfigured) return res.status(409).json({code:"EXTENSION_NOT_CONFIGURED"});
    if (copyingExtensionSecret) return res.status(409).json({code:"COPY_IN_PROGRESS"});
    copyingExtensionSecret = true;
    try {
      await writeExtensionClipboard(runtimeConfig.webExtension.sharedSecret);
      res.json({copied:true});
    } catch (error) {
      res.status(503).json({code:error.message === "WINDOWS_REQUIRED" ? "WINDOWS_REQUIRED" : "CLIPBOARD_WRITE_FAILED"});
    } finally {
      copyingExtensionSecret = false;
    }
  });

  app.post("/api/dashboard/session", (req, res) => {
    try {
      verifyLocalBrowser(req);
      res.json({
        token: browserSession.token,
        staticTokenConfigured: dashboardAuth !== null,
        plainWorkerAvailable: Boolean(webSession),
      });
    } catch (error) {
      sendDashboardAuthFailure(res, error, 403);
    }
  });

  agentReport = createAutomaticAgentReport({ transport:extensionTransport,
    collectDelivery:observed => readPersistedDelivery({databasePath:runtimeConfig.persistence.databasePath,
      preparationPath:path.join(path.dirname(projectSettings.filename),"preparations.sqlite")},observed),
    directory:path.join(path.dirname(runtimeConfig.persistence?.databasePath ?? path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller", "controller.sqlite")), "diagnostics"),
    root:runtimeConfig.workspace ?? process.cwd(), onFailure:event => diagnostics.emit("agent.report.failed", event),
    onDiagnostic:event => diagnostics.emit(event.type,event) });

  registerDashboardRoutes({
    outcome, diagnostics, extensionTransport, webSession, reviewerWebProviders, plainWorkerMode, plainRunRoot, plainTodoStartsInFlight, plainTodoRecoveryStartsInFlight, extensionRelease, releaseStatus, getLiveRuntime, app, livePreflight, requireDashboardMutation, requireCriticContinuationMutation, dashboard, commandReceipts, runBusy, preparations, readDeliverySources, webOperationBusy, deliveryRecovery, scheduleAutoAck, requireDashboardRead, projectSettings, runtimeConfig, plainReviewFixture, preservePendingDeliveries,
    runtime: {
      withPlainEvidenceRecovery: evidenceRecovery.run,
      get agentReport() { return agentReport; },
      get liveRuntime() { return liveRuntime; },
      get invalidAbandonmentInFlight() { return invalidAbandonmentInFlight; }, set invalidAbandonmentInFlight(value) { invalidAbandonmentInFlight = value; },
      get deliveryRecoveryInFlight() { return deliveryRecoveryInFlight; }, set deliveryRecoveryInFlight(value) { deliveryRecoveryInFlight = value; },
      get promotionInFlight() { return promotionInFlight; }, set promotionInFlight(value) { promotionInFlight = value; },
      get preparationService() { return preparationService; },
      get plainWorkerRun() { return plainWorkerRun; }, set plainWorkerRun(value) { plainWorkerRun = value; },
      get plainSequentialRun() { return plainSequentialRun; }, set plainSequentialRun(value) { plainSequentialRun = value; },
      get freshPlainRun() { return freshPlainRun; }, set freshPlainRun(value) { freshPlainRun = value; },
      get plainContinuationStarting() { return plainContinuationStarting; }, set plainContinuationStarting(value) { plainContinuationStarting = value; },
    },
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Unknown API route." });
  });
  app.use(["/runs", "/approvals"], (_req, res) => {
    res.status(503).json({ error: LIVE_ORCHESTRATION_UNAVAILABLE });
  });
  app.get("/favicon.ico", (_req, res) => res.status(204).end());
  app.use(express.static(publicDir));
  app.use((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.status(404).json({ error: "Unknown route." });
      return;
    }
    res.sendFile(path.join(publicDir, "index.html"));
  });

  const server = http.createServer(app);
  server.prependListener("request", diagnostics.received);
  server.on("connection", diagnostics.connected);
  // Own accepted TCP connections that have not reached an HTTP request or
  // upgrade. Node's HTTP idle-connection close does not reap every such peer.
  // This ownership is independent of diagnostic instrumentation.
  const unrequestedSockets = new Set();
  let httpClosing = false;
  server.on("connection", socket => {
    unrequestedSockets.add(socket);
    socket.once("close", () => unrequestedSockets.delete(socket));
    if (httpClosing && socket.bytesRead === 0) socket.destroy();
  });
  server.prependListener("request", req => unrequestedSockets.delete(req.socket));
  server.prependListener("upgrade", req => unrequestedSockets.delete(req.socket));
  const extensionWss = new WebSocketServer({
    noServer: true,
    clientTracking: true,
    maxPayload: MAX_LOCAL_MESSAGE_BYTES,
  });

  server.on("upgrade", (req, socket, head) => {
    diagnostics.upgrade(req);
    const rejectUpgrade = (statusLine, message = "") => {
      diagnostics.upgrade(req, "REJECTED", Number(statusLine.slice(0, 3)));
      writeUpgradeRejection(socket, statusLine, message);
    };
    if (closing) {
      rejectUpgrade("503 Service Unavailable", "Server is shutting down.");
      return;
    }
    let url;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      rejectUpgrade("400 Bad Request");
      return;
    }

    if (url.pathname === "/ws/dashboard") {
      rejectUpgrade("503 Service Unavailable", LIVE_ORCHESTRATION_UNAVAILABLE);
      return;
    }

    if (url.pathname === "/ws/extension") {
      if (url.search !== "") {
        rejectUpgrade(
          "400 Bad Request",
          "The extension WebSocket URL must not contain a query string.",
        );
        return;
      }
      if (runtimeConfig.demoMode) {
        rejectUpgrade(
          "409 Conflict",
          "Demo mode does not accept extension connections.",
        );
        return;
      }
      if (!extensionTransport) {
        rejectUpgrade(
          "503 Service Unavailable",
          "Web extension integration is not configured.",
        );
        return;
      }
      extensionWss.handleUpgrade(req, socket, head, (ws) => {
        diagnostics.upgrade(req, "ACCEPTED", 101, ws);
        extensionWss.emit("connection", ws, req);
      });
      return;
    }

    rejectUpgrade("404 Not Found");
  });

  extensionWss.on("connection", (ws) => {
    extensionTransport?.attach(ws);
  });

  let closePromise = null;
  async function close() {
    if (closePromise) return closePromise;
    closing = true;
    const diagnosticClose = agentReport.close();
    runtimeInitialization.abort(Object.assign(new Error("Server is shutting down."), {code:"SERVER_CLOSING"}));
    diagnostics.beginShutdown();
    closePromise = closeSteps([
      ["agentReport.close", () => diagnosticClose],
      ["dashboard.close", () => dashboard.close()],
      ["preparationService.close", () => preparationService?.close()],
      ["extension websocket terminate", () => { for (const ws of extensionWss.clients) {
        // CLOSING peers may never finish their TCP half-close. Shutdown owns
        // these upgraded sockets too; do not wait for the peer close timeout.
        if (ws.readyState !== WebSocket.CLOSED) {
          ws.terminate();
        }
      } }],
      ...Array.from(new Set(Object.values(reviewerWebProviders ?? {})), session =>
        /** @type {[string, () => any]} */ ([session === webSession ? "webSession.close" : "reviewerSession.close", () => session.close()])),
      ["extensionTransport.close", () => extensionTransport?.close()],
      ["runtime initialization", async () => {
        if (liveRuntimePromise) await liveRuntimePromise.catch(() => {});
        if (runtimeClosureFailures.length === 1) throw runtimeClosureFailures[0];
        if (runtimeClosureFailures.length > 1) {
          const failures = [...runtimeClosureFailures];
          const resourceFailures = failures.flatMap(error => error.resourceFailures);
          // Keep each attempt as its own cause graph, in observation order.
          throw new ResourceClosureError({resourceOwner:"BridgeServer", failureStage:"runtime.initialization",
            operationError:failures[0].operationError, cause:failures[0], errors:failures,
            cleanupErrors:resourceFailures.map(failure => failure.error), resourceFailures,
            code:"LIVE_RUNTIME_CLEANUP_FAILED"});
        }
      }],
      ["runtime.close", () => liveRuntime?.close()],
      ["extension websocket close", () => new Promise(resolve => extensionWss.close(error => {
        diagnostics.emit("shutdown.websocket.close.callback", {errorCode:diagnosticErrorCode(error)});
        // Preserve the existing close policy; expose callback errors as evidence.
        resolve(undefined);
      }))],
      ["HTTP server close", () => {
        diagnostics.emit("shutdown.http.inventory", diagnostics.socketInventory("http-close-start"));
        if (!server.listening) return;
        httpClosing = true;
        const closed = new Promise((resolve, reject) => server.close(error => {
          diagnostics.emit("shutdown.http.close.callback", {errorCode:diagnosticErrorCode(error)});
          diagnostics.emit("shutdown.http.inventory", diagnostics.socketInventory("http-close-callback"));
          if (error) reject(error);
          else resolve(undefined);
        }));
        // Stop accepting before reclaiming silent connections. A partial HTTP
        // header has bytesRead > 0 and must retain the existing drain policy;
        // parsed requests and upgraded sockets already have their own owner.
        for (const socket of unrequestedSockets) {
          if (socket.bytesRead === 0) socket.destroy();
        }
        return closed;
      }],
    ], diagnostics.emit);
    return closePromise;
  }

  function listen() {
    return new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        diagnostics.emit("server.listening");
        resolve(server.address());
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(runtimeConfig.port, runtimeConfig.host);
    });
  }

  return Object.freeze({
    app,
    close,
    extensionTransport,
    extensionWss,
    listen,
    getLiveRuntime,
    server,
    webSession,
    socketInventory:diagnostics.socketInventory,
    prepareUpdate,
    releaseStatus,
    prepareManagedRelease,
  });
}

/** @param {RuntimeConfig} [runtimeConfig] @param {{onDiagnostic?: (event:any) => void}} [options] */
export async function main(runtimeConfig = undefined, { onDiagnostic } = {}) {
  if (!runtimeConfig) {
    try {runtimeConfig = loadConfig();}
    catch (error) {
      try {await enqueueAgentReport(path.join(process.cwd(),".agent-controller","diagnostics"),"startup",
        {source:"CONTROLLER_BOOTSTRAP",stage:"CONFIG",status:"UNAVAILABLE",failure:diagnosticFailure(error,"CONFIG_FAILED")});}
      catch (loggingError) {console.error(JSON.stringify({loggingFailure:diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")}));}
      throw error;
    }
  }
  const pendingStages = new Set(), failedStages = new Set();
  const report = event => {
    if (event.type === "runtime.initialization.closure") console.error(`[bridge.runtime] ${JSON.stringify(event)}`);
    if (event.type.startsWith("shutdown.")) {
      if (event.type === "shutdown.stage.start") pendingStages.add(event.stage);
      if (event.type === "shutdown.stage.done" || event.type === "shutdown.stage.error") pendingStages.delete(event.stage);
      if (event.type === "shutdown.stage.error") failedStages.add(event.stage);
      console.error(`[bridge.shutdown] ${JSON.stringify(event)}`);
    }
    try { onDiagnostic?.(event); } catch { /* Diagnostics are observational. */ }
  };
  const bridge = createBridgeServer({ runtimeConfig, onDiagnostic:report,
    preservePendingDeliveries:process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES === "1" });
  const diagnosticDirectory = path.join(path.dirname(runtimeConfig.persistence.databasePath),"diagnostics");
  try {
    await bridge.listen();
    try {await enqueueAgentReport(diagnosticDirectory,"startup",{source:"CONTROLLER_BOOTSTRAP",stage:"LISTENING",status:"OBSERVED"});}
    catch (loggingError) {report({type:"agent.report.failed",...diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")});}
  } catch (error) {
    try {await enqueueAgentReport(diagnosticDirectory,"startup",{source:"CONTROLLER_BOOTSTRAP",stage:"HTTP_LISTEN",status:"UNAVAILABLE",
      failure:diagnosticFailure(error,"SERVER_LISTEN_FAILED")});}
    catch (loggingError) {report({type:"agent.report.failed",...diagnosticFailure(loggingError,"DIAGNOSTIC_LOG_WRITE_FAILED")});}
    throw error;
  }

  console.log(`\nHTTP server listening at ${runtimeConfig.baseUrl}`);
  console.log("Dashboard API responsiveness: not yet verified");
  console.log("Runtime initialization: not started (lazy)");
  console.log(`Mode: ${runtimeConfig.demoMode ? "DEMO (transport disabled)" : "LIVE"}`);
  console.log(`Extension connection: ${bridge.extensionTransport?.authenticated ? "connected" : "disconnected"}`);
  console.log("Reviewer readiness: not yet verified");
  console.log(`Extension integration: ${bridge.extensionTransport ? "configured" : "not configured"}`);
  console.log("");

  installServerLifecycle(bridge, report, pendingStages, failedStages);
  return bridge;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === filename;
if (isMain) {
  void main().catch((error) => {
    console.error("Bridge startup failed:", error.message);
    process.exitCode = 1;
  });
}
