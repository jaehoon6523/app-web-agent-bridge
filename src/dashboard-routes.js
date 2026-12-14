import { readSettledRoleAssessments } from "./orchestration/review-response-recovery.js";
import { randomUUID } from "node:crypto";
import { collectSelectorDiagnostics } from "./orchestration/selector-diagnostics.js";
import { handleMessageDomInspection } from "./orchestration/message-dom-inspection.js";
import { chooseProjectFolder } from "./repository/folder-picker.js";
import { diagnosticErrorCode } from "./diagnostics/server-observer.js";
import path from "node:path";
import process from "node:process";
import { nowIso } from "./utils.js";
import { redactForEvidence } from "./security/redaction.js";
import { canonicalJson } from "./domain/canonical-json.js";
import { hasUnsettledDeliveries } from "./runtime/web/live-update.js";
import { runPlainWorkerLoop } from "./orchestration/plain-worker-loop.js";
import { listPlainRuns, plainRunDirectory, savePlainRun } from "./plain-run-history.js";
import { realpath } from "node:fs/promises";

export function registerDashboardRoutes({
  app, agentReport, dashboard, diagnostics, requireDashboardRead, requireDashboardMutation,
  extensionTransport, deliveryRecovery, preparations, scheduleAutoAck, plainWorkerMode,
  runtimeConfig, projectSettings, outcome, getLiveRuntime, readDeliverySources, webOperationBusy, webSession,
  commandReceipts, runBusy, livePreflight, releaseStatus, observeDashboardState, runtime,
}) {
  app.get("/api/agent-diagnostics",requireDashboardRead,async (_req,res) => {
    try {await agentReport.refresh("EXPORT");res.json(await agentReport.export());}
    catch {res.status(503).json({code:"DIAGNOSTIC_EXPORT_UNAVAILABLE"});}
  });

  app.get("/api/message-dom-inspection", requireDashboardRead,
    (req, res) => handleMessageDomInspection(extensionTransport, req, res));

  app.get("/api/selector-diagnostics", requireDashboardRead, async (_req, res) => {
    try { const snapshot = await collectSelectorDiagnostics(extensionTransport);
      await agentReport.observe(snapshot); res.json(snapshot); }
    catch (error) { await agentReport.failure(error); res.status(503).json({ code:error.code ?? "TAB_INSPECTION_FAILED", error:"탭 진단을 수집하지 못했습니다." }); }
  });

  app.get("/api/delivery-review", requireDashboardRead, async (req, res) => {
    try { const result = await deliveryRecovery.inspect(req.query); await agentReport.observeDelivery(result); res.json(result); }
    catch (error) { await agentReport.deliveryFailure(error); res.status(503).json({ code: "DELIVERY_INSPECTION_UNAVAILABLE", error: "전송 기록을 확인할 수 없습니다. 기록을 보존했습니다." }); }
  });
  app.post("/api/delivery-review/discard", requireDashboardMutation, async (req, res) => {
    if (runtime.invalidAbandonmentInFlight) { res.status(409).json({code:"RUN_BUSY"}); return; }
    runtime.deliveryRecoveryInFlight++;
    try { res.json(await deliveryRecovery.discard(req.body)); }
    catch (error) { res.status(409).json({ code: error.code ?? "DELIVERY_RECOVERY_FAILED", error: redactForEvidence(error.message) }); }
    finally { runtime.deliveryRecoveryInFlight--; }
  });
  app.post("/api/delivery-review/ack", requireDashboardMutation, async (req, res) => {
    if (runtime.invalidAbandonmentInFlight) { res.status(409).json({code:"RUN_BUSY"}); return; }
    runtime.deliveryRecoveryInFlight++;
    try { res.json(await deliveryRecovery.acknowledge(req.body)); }
    catch (error) { res.status(409).json({ code: error.code ?? "ACK_UNCONFIRMED", error: redactForEvidence(error.message) }); }
    finally { runtime.deliveryRecoveryInFlight--; }
  });

  app.post("/api/project/folder", requireDashboardMutation, async (_req, res) => {
    try { res.json(await chooseProjectFolder()); }
    catch (error) { res.status(400).json({ error: redactForEvidence(error.message) }); }
  });
  for (const legacy of ["/api/project/prepare", "/api/project/proposal", "/api/project/proposal/session"]) {
    app.all(legacy, requireDashboardMutation, (_req, res) => res.status(410).json({
      code: "PREPARATION_API_REQUIRED", message: "Use the canonical preparation API.",
    }));
  }
  const preparationRoute = (type) => async (req, res) => {
    let ownsAbandonment = false;
    try {
      const input = { ...req.body, ...(req.params.id ? { preparationId: req.params.id } : {}) };
      const command = type === "web" ? input.command : type;
      if (typeof command !== "string" || (type === "web" && !["web.inspect", "web.focus", "web.stop", "web.reconcile", "web.rebind"].includes(command))) {
        throw Object.assign(new Error("Invalid Web command."), { code: "INVALID_COMMAND" });
      }
      if (type === "preparation.discard" && input.abandonInvalidResponseConfirmed === true) {
        if (runtime.invalidAbandonmentInFlight) throw runBusy();
        ownsAbandonment = runtime.invalidAbandonmentInFlight = true;
      }
      diagnostics.stage(req, "preparation.mutation.started");
      const result = await preparations().execute(command, input);
      if (type === "preparation.cancel" && result.lifecycle === "ACTIVE") res.once("finish", scheduleAutoAck);
      diagnostics.stage(req, "preparation.mutation.completed");
      res.status(type === "preparation.start" || type === "preparation.reply" ? 202 : 200).json(result);
    } catch (error) {
      diagnostics.stage(req, "preparation.mutation.failed",{code:diagnosticErrorCode(error)});
      res.status(error.code === "INVALID_INPUT" || error.code === "INVALID_COMMAND" ? 400 : 409).json({
        code: error.code ?? "PREPARATION_FAILED", message: redactForEvidence(error.message),
        retryable: false, workflowStage: runtime.preparationService?.current?.stage ?? "START",
        preparationId: runtime.preparationService?.current?.preparationId ?? null,
        runId: runtime.preparationService?.current?.resultingRunId ?? null, details: error.details ?? null,
      });
    } finally {
      if (ownsAbandonment) runtime.invalidAbandonmentInFlight = false;
    }
  };
  if (webSession) {
    const plainRunRoot = path.dirname(runtimeConfig.persistence.databasePath);
    app.get("/api/plain-worker-loop", requireDashboardRead, async (req, res) => {
      try {
        if (req.query.runId !== undefined && (typeof req.query.runId !== "string" || !/^plain_[0-9a-f-]{36}$/u.test(req.query.runId))) {
          return res.status(400).json({ code: "INVALID_PLAIN_RUN_ID" });
        }
        const runs = await listPlainRuns(plainRunRoot);
        const selected = req.query.runId ? runs.find(item => item.runId === req.query.runId) : runs[0];
        if (req.query.runId && !selected) return res.status(404).json({ code: "PLAIN_RUN_NOT_FOUND" });
        const run = selected?.status === "RUNNING" && selected.runId !== runtime.plainWorkerRun?.runId
          ? { ...selected, status: "INTERRUPTED" } : selected ?? null;
        return res.json({ run, runs: runs.map(({ runId, status, startedAt }) => ({ runId,
          status: status === "RUNNING" && runId !== runtime.plainWorkerRun?.runId ? "INTERRUPTED" : status, startedAt })) });
      } catch (error) {
        console.error("[bridge:plain-worker-read]", error);
        return res.status(500).json({ code: "PLAIN_RUN_READ_FAILED" });
      }
    });
    app.post("/api/plain-worker-loop", requireDashboardMutation, async (req, res) => {
      const { objective, targetRoot } = req.body ?? {};
      if (typeof objective !== "string" || !objective.trim() || objective.length > 16_000
        || typeof targetRoot !== "string" || !path.isAbsolute(targetRoot)) {
        return res.status(400).json({ code: "INVALID_PLAIN_WORKER_INPUT" });
      }
      const workspace = await realpath(targetRoot).catch(() => null);
      if (!workspace) return res.status(400).json({ code: "INVALID_PLAIN_WORKER_PROJECT" });
      if (plainWorkerMode && workspace !== await realpath(runtimeConfig.workspace)) {
        return res.status(400).json({ code: "ISOLATED_PROJECT_MISMATCH" });
      }
      if (!extensionTransport?.authenticated || !webSession) {
        return res.status(409).json({ code: "EXTENSION_NOT_AUTHENTICATED" });
      }
      const live = await getLiveRuntime();
      if (webOperationBusy(live, 1) || hasUnsettledDeliveries(readDeliverySources(live))) {
        return res.status(409).json({ code: "PLAIN_WORKER_BUSY", message: "기존 작업 또는 전송이 진행 중입니다." });
      }
      const run = { status: "RUNNING", runId: `plain_${randomUUID()}`, startedAt: new Date().toISOString() };
      const directory = plainRunDirectory(plainRunRoot, run.runId);
      runtime.plainWorkerRun = run;
      try {
        await savePlainRun(plainRunRoot, run);
      } catch (error) {
        runtime.plainWorkerRun = null;
        console.error("[bridge:plain-worker-save]", error);
        return res.status(500).json({ code: "PLAIN_RUN_SAVE_FAILED" });
      }
      let saved = false;
      const background = () => runPlainWorkerLoop({ outcome, web: webSession, config: { ...runtimeConfig, workspace }, objective: objective.trim(),
        directory, runId: run.runId }).then(async () => {
        run.status = "COMPLETED";
        await savePlainRun(plainRunRoot, run);
        saved = true;
        outcome?.event("RUN_SAVED");
      }, async error => {
        console.error("[bridge:plain-worker]", error);
        run.status = "FAILED";
        run.error = error.code ?? "PLAIN_WORKER_FAILED";
        await savePlainRun(plainRunRoot, run);
        outcome?.event("RUN_FAILED", {}, "UNCLASSIFIED");
      });
      (outcome ? outcome.observePlain(run.runId,background,() => saved) : background()).catch(error => console.error("[bridge:plain-worker-save]", error));
      return res.status(202).json({ run: { ...run, turns: [] } });
    });
  }
  if (plainWorkerMode) {
    app.post(["/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"],
      requireDashboardMutation, (_req, res) => res.status(409).json({ code: "ISOLATED_PLAIN_WORKER_ONLY" }));
  }
  app.post("/api/preparations", requireDashboardMutation, preparationRoute("preparation.start"));
  app.post("/api/preparations/tab-focus", requireDashboardMutation, async (req, res) => {
    try { res.json(await preparations().focusCandidateTab(req.body ?? {})); }
    catch (error) { res.status(409).json({ code:error.code ?? "TAB_FOCUS_FAILED", message:redactForEvidence(error.message) }); }
  });
  app.post("/api/preparations/web", requireDashboardMutation, preparationRoute("web"));
  for (const action of ["reply", "approve", "cancel", "discard"]) {
    app.post("/api/preparations/:id/" + action, requireDashboardMutation, preparationRoute("preparation." + action));
  }

  app.get("/api/project", requireDashboardRead, (_req, res) => {
    res.json({ ...projectSettings.snapshot(), defaults: { targetRoot: runtimeConfig.workspace || process.cwd(), executable: process.execPath } });
  });
  app.put("/api/project", requireDashboardMutation, (_req, res) => res.status(410).json({
    code: "PREPARATION_API_REQUIRED", message: "Project settings are saved by preparation approval.",
  }));

  app.post("/api/commands", requireDashboardMutation, async (req, res) => {
    try {
      if (runtime.invalidAbandonmentInFlight) throw runBusy();
      if (!req.body || typeof req.body.type !== "string" || typeof req.body.requestId !== "string") {
        res.status(400).json({ error: "Command type and requestId are required." });
        return;
      }
      if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(req.body.requestId)) {
        diagnostics.stage(req, "command.request.correlated", {commandRequestId:req.body.requestId});
      }
      if (req.body.type === "run.start") throw new Error("작업 시작은 준비 합의 승인으로만 가능합니다.");
      const requestHash = canonicalJson(req.body);
      let receipt = commandReceipts.get(req.body.requestId);
      if (receipt && receipt.requestHash !== requestHash) {
        res.status(409).json({ error: "requestId was already used for a different command." });
        return;
      }
      if (!receipt) {
        if (commandReceipts.size >= 256) {
          const completed = [...commandReceipts.entries()].find(([, item]) => item.completed);
          if (!completed) {
            res.status(429).json({ error: "Too many commands in progress." });
            return;
          }
          commandReceipts.delete(completed[0]);
        }
        receipt = { requestHash, completed: false, result: null };
        receipt.result = dashboard.executeDurable(req.body).finally(() => { receipt.completed = true; });
        commandReceipts.set(req.body.requestId, receipt);
      }
      const payload = await receipt.result;
      res.json({ type: "command.result", requestId: req.body.requestId, payload });
    } catch (error) {
      if (error.code === "REVIEW_DISCUSSION_UNCONFIRMED") res.once("finish", scheduleAutoAck);
      res.status(error.code === "RUN_VERSION_CONFLICT" || error.code === "RUN_BUSY" ? 409 : 400)
        .json({ type: "command.error", requestId: req.body?.requestId,
          payload: { message: redactForEvidence(error.message), code: error.code || "COMMAND_FAILED" } });
    }
  });

  app.get("/api/health", async (_req, res) => {
    const preflight = livePreflight();
    const web = await webSession?.inspect();
    const codexReady = runtime.liveRuntime?.manager?.status === "READY";
    const webReady = preflight.checks.extensionAuthenticated && web?.sessionReady === true;
    const bound = webReady && web?.binding?.bindingStatus === "BOUND";
    const discussionRuntimeReady = Boolean(codexReady && bound);
    const preparation = runtime.preparationService?.current;
    const activePreparation = preparation?.lifecycle === "ACTIVE" ? preparation : null;
    const preparationBinding = webReady && activePreparation
      && web?.binding?.runId === activePreparation.preparationId
      && web.binding.sessionId === activePreparation.webSession.sessionId
      && ["ROOT_READY", "BOUND"].includes(web.binding.bindingStatus)
      ? web.binding.bindingStatus : null;
    res.json({
      ok: true,
      at: nowIso(),
      demoMode: runtimeConfig.demoMode,
      coreOrchestrationReady: runtime.liveRuntime !== null,
      fakeVerticalSliceVerified: null,
      codexRuntimeReady: codexReady,
      codeWorkerProvider: preflight.workerProvider,
      codeWorkerConfigured: preflight.checks.codeWorkerExecutableConfigured,
      codeChangeProvisioningReady: preflight.readyForProvisioning,
      webRuntimeReady: webReady,
      liveSessionBindingReady: Boolean(bound),
      discussionRuntimeReady,
      liveOrchestrationReady: discussionRuntimeReady,
      discussionCodexStatus:runtime.liveRuntime?.manager?.status ?? "ON_DEMAND",
      preparation: {
        dependenciesReady:runtime.liveRuntime !== null && runtime.preparationService !== null && preflight.checks.extensionAuthenticated,
        tabStatus:!preflight.checks.extensionAuthenticated ? "EXTENSION_DISCONNECTED"
          : preparationBinding ?? (activePreparation ? "BINDING_UNCONFIRMED" : "BINDS_ON_START"),
      },
      webConnected: preflight.checks.extensionAuthenticated,
      release:releaseStatus(),
      liveCompositionConfigured: preflight.checks.discussionCodexExecutableConfigured,
    });
  });
  app.get("/api/preflight", (_req, res) => {
    res.json(livePreflight());
  });
  app.post("/api/runs/start", requireDashboardMutation, (_req, res) => res.status(410).json({
    code: "PREPARATION_API_REQUIRED", message: "Start a run by approving a preparation.",
  }));
  app.get("/api/review-assessments", requireDashboardRead, async (req, res) => {
    const {runId, candidateId, reviewId} = req.query;
    if (![runId, candidateId, reviewId].every(value => typeof value === "string" && value.length > 0 && value.length <= 200)) {
      return res.status(400).json({error:"A run, candidate and review must be specified."});
    }
    res.set("Cache-Control", "no-store");
    try {
      const service = (await getLiveRuntime()).codeChanges;
      const run = service?.get(runId);
      const review = run?.reviews?.at(-1);
      if (!run || run.candidate?.candidateId !== candidateId || review?.reviewId !== reviewId
        || review.candidateId !== candidateId) return res.status(404).json({error:"Review not found for the current candidate."});
      const result = readSettledRoleAssessments(service, run, review);
      return res.json({runId, candidateId, reviewId, auditManifestHash:review.auditManifestHash, ...result});
    } catch {
      return res.status(503).json({error:"Review assessments are unavailable."});
    }
  });
  app.get("/api/state", requireDashboardRead, async (req, res) => {
    try {
      if (req.query.runId !== undefined && typeof req.query.runId !== "string") {
        res.status(400).json({ error: "runId must be a string." });
        return;
      }
      const service = preparations();
      diagnostics.emit("state.snapshot.started");
      const baseSnapshot = await dashboard.snapshot(req.query.runId || null,
        event => diagnostics.stage(req, event.type, event),
        service.current?.lifecycle === "ACTIVE" ? service.current.targetRoot : undefined);
      diagnostics.emit("state.snapshot.completed");
      diagnostics.emit("state.projection.started");
      const snapshot = await service.project(baseSnapshot,
        { runId: req.query.runId || null, start: req.query.view === "start" });
      diagnostics.emit("state.projection.completed");
      if (typeof req.query.requestId === "string") {
        snapshot.requestResult = service.receipt(req.query.requestId);
        if (snapshot.requestResult.status === "NOT_FOUND") {
          if (baseSnapshot.runtimeAvailability?.ready === false) {
            snapshot.requestResult = { requestId:req.query.requestId, status:"UNAVAILABLE" };
          } else {
            const live = await getLiveRuntime();
            const receipt = live.codeChanges?.store?.receipt(req.query.requestId);
            if (receipt) {
              const settled = receipt.status === "COMPLETED";
              snapshot.requestResult = {
                requestId:req.query.requestId,
                status:settled ? (JSON.parse(String(receipt.result_json)).error ? "FAILED" : "COMPLETED") : "PROCESSING",
              };
            }
          }
        }
      }
      // Keep one active diagnostic observation and only the newest pending
      // state. Dashboard polling must not wait for Git or report fsync/locks,
      // or build an unbounded diagnostic queue while storage is delayed.
      observeDashboardState(snapshot);
      res.json(snapshot);
    } catch (error) {
      diagnostics.emit("state.read.failed");
      res.status(503).json({ error: redactForEvidence(error.message) });
    }
  });
}
