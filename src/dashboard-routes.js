import path from "node:path";
import { appendFile, mkdir, realpath } from "node:fs/promises";
import { adjacentPlainCopyConflict, verifiedAcknowledgedPlainDraft } from "./plain-run-history.js";
import { registerConversationRoutes } from "./conversation-store.js";
import { webConversationProvider, webConversationProviderForUrl, CHATGPT_WEB_PROVIDER } from "./runtime/web/provider-registry.js";
import { readSettledRoleAssessments } from "./orchestration/review-response-recovery.js";
import { collectSelectorDiagnostics } from "./orchestration/selector-diagnostics.js";
import { handleMessageDomInspection } from "./orchestration/message-dom-inspection.js";
import { chooseProjectFolder } from "./repository/folder-picker.js";
import { nowIso } from "./utils.js";
import { redactForEvidence } from "./security/redaction.js";
import { canonicalJson } from "./domain/canonical-json.js";
import { createHash, randomUUID } from "node:crypto";
import { createServerObserver, diagnosticErrorCode } from "./diagnostics/server-observer.js";
import process from "node:process";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "./orchestration/plain-sequential-query.js";
import { findPlainDelivery, listPlainRuns, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainCrossReviewSource, readPlainRun, readReusablePlainDiff, readReusablePlainDiffSubset, recordPlainAck, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyUnsentPlainDraft } from "./plain-run-history.js";
import { createPlainDeliveryPromotionService } from "./orchestration/promotion-service.js";
import { plainStartTabFailedFields, plainStartTabFailureDiagnostics } from "../public/plain-start-tab-checks.js";
import { preflightPlainStartTab, readPlainTabOwnership, verifyPlainDraftCopy, preparePlainReviewTab } from "./plain-review-preflight.js";
import { registerPlainRoutes } from "./plain-routes.js";
import { pendingQueryDraftTurn, readQueryPromptInspectionTarget } from "./orchestration/plain-sequential-query.js";
export function registerDashboardRoutes({
  outcome, diagnostics, extensionTransport, webSession, reviewerWebProviders, plainWorkerMode, plainRunRoot, plainTodoStartsInFlight, plainTodoRecoveryStartsInFlight, extensionRelease, releaseStatus, getLiveRuntime, app, livePreflight, requireDashboardMutation, requireCriticContinuationMutation, dashboard, commandReceipts, runBusy, preparations, readDeliverySources, webOperationBusy, deliveryRecovery, scheduleAutoAck, requireDashboardRead, projectSettings, runtimeConfig, plainReviewFixture, preservePendingDeliveries, runtime,
}) {
  const plainPromotion = webSession && deliveryRecovery ? createPlainDeliveryPromotionService({root:plainRunRoot,
    evidenceRoot:path.join(runtimeConfig.workspace ?? process.cwd(), ".agent-controller"),
    web:webSession, deliveryRecovery, withEvidenceRecovery:runtime.withPlainEvidenceRecovery,
    recordEvidence:(owner, role, evidence) => recordPlainEvidence(plainRunRoot, owner, role, evidence)}) : null;
  app.get("/api/agent-diagnostics",requireDashboardRead,async (_req,res) => {
    try {await runtime.agentReport.refresh("EXPORT");res.json(await runtime.agentReport.export());}
    catch {res.status(503).json({code:"DIAGNOSTIC_EXPORT_UNAVAILABLE"});}
  });

  async function inspectStoredPlainPrompt(req, res, owner, { openMissing = false, copyProbe = false, assistantOnly = false, downloadProbe = false, editProbe = false, inspectControls = false, recoverInstructions = false, recoverDiff = false } = {}) {
    const delivery = await findPlainDelivery(plainRunRoot, owner, { compareCopy:copyProbe });
    const observed = recoverInstructions || recoverDiff ? delivery?.savedConversation
      : delivery?.observedConversation ?? (downloadProbe || openMissing ? delivery?.savedConversation : null);
    // The original dispatch can still be recorded at the start page. For this
    // read-only probe, use the conversation verified on the submitted document.
    if (!observed || delivery.conversationUrl !== owner.conversationUrl
      || (delivery.conversationUrl !== observed.conversationUrl && delivery.conversationUrl !== webConversationProviderForUrl(observed.conversationUrl)?.rootUrl)) {
      return res.status(404).json({ code:"PLAIN_OBSERVATION_UNAVAILABLE" });
    }
    const attachment = owner.fileName === "review-instructions.txt" ? delivery.expectedAttachment?.instructions : delivery.expectedAttachment;
    if (downloadProbe && !attachment) return res.status(404).json({ code:"PLAIN_ATTACHMENT_UNAVAILABLE" });
    return handleMessageDomInspection(extensionTransport, req, res, { ...observed, runId:delivery.runId,
      controllerMessageId:delivery.deliveryId, expectedBodySha256:delivery.expectedBodySha256,
      expectedDiffSha256:delivery.expectedDiffSha256, openMissing, copyProbe, assistantOnly, editProbe, inspectControls,
      ...(copyProbe ? { expectedCopyBody:delivery.expectedCopyBody } : {}),
      ...(downloadProbe ? { attachment } : {}),
      extensionVersion:extensionRelease()?.version }, recoverInstructions
      ? observation => recordPlainInstructionsDownload(plainRunRoot, delivery, observation)
      : recoverDiff ? observation => recordPlainDiffDownload(plainRunRoot, delivery, observation) : undefined);
  }
  app.get("/api/message-dom-inspection", requireDashboardRead, async (req, res) => {
    if (typeof req.query.runId === "string" && req.query.runId.startsWith("query_")) {
      const { runId, controllerMessageId, conversationUrl } = req.query;
      if (typeof controllerMessageId !== "string" || typeof conversationUrl !== "string") {
        return res.status(400).json({ code:"INVALID_DOM_INSPECTION_REQUEST" });
      }
      const target = await readQueryPromptInspectionTarget(plainRunRoot, runId, controllerMessageId, conversationUrl);
      if (!target) return res.status(404).json({ code:"QUERY_OBSERVATION_UNAVAILABLE" });
      return handleMessageDomInspection(extensionTransport, req, res, target);
    }
    // For Plain runs, derive the probe target exclusively from the stored failed delivery.
    if (req.query.currentDeliveryId !== undefined) return inspectStoredPlainPrompt(req, res, req.query, {
      inspectControls:req.query.inspectControls === "1",
    });
    if (req.query.userMessageId !== undefined) return res.status(400).json({ code:"INVALID_DOM_INSPECTION_REQUEST" });
    return handleMessageDomInspection(extensionTransport, req, res);
  });
  app.post("/api/message-dom-inspection/open-plain-tab", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { openMissing:true });
  });
  app.post("/api/message-dom-inspection/copy-plain-prompt", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { copyProbe:true, assistantOnly:req.body?.assistantOnly === true });
  });
  app.post("/api/message-dom-inspection/download-plain-attachment", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { downloadProbe:true });
  });
  app.post("/api/message-dom-inspection/recover-plain-diff", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, { ...req.body, fileName:"review.diff" }, { downloadProbe:true, recoverDiff:true });
  });
  app.post("/api/message-dom-inspection/recover-plain-instructions", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, { ...req.body, fileName:"review-instructions.txt" }, { downloadProbe:true, recoverInstructions:true });
  });
  app.post("/api/message-dom-inspection/edit-plain-prompt-probe", requireDashboardMutation, (req, res) => {
    return inspectStoredPlainPrompt(req, res, req.body ?? {}, { editProbe:true });
  });

  app.get("/api/selector-diagnostics", requireDashboardRead, async (req, res) => {
    const { tabId, documentId, protectedRead } = req.query;
    if (tabId !== undefined || documentId !== undefined || protectedRead !== undefined) {
      const readProtected = protectedRead === "1";
      if (typeof tabId !== "string" || !/^\d+$/u.test(tabId) || !Number.isSafeInteger(Number(tabId))
        || (!(readProtected && documentId === undefined)
          && (typeof documentId !== "string" || !/^[a-f0-9-]{36}$/iu.test(documentId)))) {
        return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
      }
      res.set("Cache-Control", "no-store");
      try {
        return res.json(await collectSelectorDiagnostics(extensionTransport, { composerTarget:{
          tabId:Number(tabId), documentId:documentId ?? null, ...(readProtected ? { protectedRead:true } : {}),
        } }));
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" });
      }
    }
    try { const snapshot = await collectSelectorDiagnostics(extensionTransport);
      await runtime.agentReport.observe(snapshot); res.json(snapshot); }
    catch (error) { await runtime.agentReport.failure(error); res.status(503).json({ code:error.code ?? "TAB_INSPECTION_FAILED", error:"탭 진단을 수집하지 못했습니다." }); }
  });
  const collectPlainTabDiagnostics = async (target, options = {}) => {
    const snapshot = await collectSelectorDiagnostics(extensionTransport, { ...options, ...(target ? { inspectTabId:target.tabId } : {}) });
    return target || preservePendingDeliveries
      ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) }
      : snapshot;
  };
  app.post("/api/plain-worker-loop/tab-preflight", requireDashboardMutation, async (req, res) => {
    const provider = webConversationProvider(req.body?.provider === undefined
      ? webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider : req.body.provider);
    const selected = provider && (reviewerWebProviders?.[provider.provider]
      ?? (provider.provider === (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider) ? webSession : null));
    if (!selected) return res.status(400).json({code:"INVALID_WORKER_PROVIDER"});
    const { tabId, documentId, role } = req.body ?? {};
    if (!Number.isSafeInteger(tabId) || tabId < 0 || !/^[a-f0-9-]{36}$/iu.test(documentId ?? "")) {
      return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
    }
    if (role !== "CRITIC" && role !== "JUDGE") return res.status(400).json({ code:"INVALID_PLAIN_ROLE" });
    const requestId = randomUUID();
    try {
      const target = { tabId, documentId, conversationUrl:provider.rootUrl };
      const tab = await preflightPlainStartTab({ target, role,
        collect:() => collectPlainTabDiagnostics(target, { requestId }),
        focus:() => selected.focusCandidateTab({ tabId, url:target.conversationUrl, documentId, expiresAt:Date.now() + 10_000 }) });
      res.json({ verified:true, tab:{ tabId:tab.tabId, documentId:tab.documentId, url:tab.url ?? tab.pageUrl,
        composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent, busy:tab.busy,
        generating:tab.generating, pageState:tab.pageState } });
    } catch (error) {
      res.status(409).json({ requestId, code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED",
        failedChecks:error.failedChecks, diagnostics:error.diagnostics
          ?? plainStartTabFailureDiagnostics(null, { tabId, documentId, conversationUrl:provider.rootUrl },
            error.code === "TAB_INSPECTION_TIMEOUT" ? "EXTENSION_RESPONSE_TIMEOUT" : "EXTENSION_REQUEST") });
    }
  });
  app.post("/api/plain-worker-loop/prepare-review-tab", requireDashboardMutation, async (req, res) => {
    const provider = webConversationProvider(req.body?.provider === undefined
      ? webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider : req.body.provider);
    const selected = provider && (reviewerWebProviders?.[provider.provider]
      ?? (provider.provider === (webSession?.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider) ? webSession : null));
    if (!selected) return res.status(400).json({code:"INVALID_WORKER_PROVIDER"});
    const { role, parkDelivery, freshOnly = false } = req.body ?? {};
    if (!["CRITIC", "JUDGE"].includes(role)) return res.status(400).json({ code:"INVALID_PLAIN_ROLE" });
    if (typeof freshOnly !== "boolean" || (freshOnly && parkDelivery !== undefined)) {
      return res.status(400).json({ code:"INVALID_PLAIN_START_TAB" });
    }
    if (!plainWorkerMode || !preservePendingDeliveries) {
      return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
    }
    try {
      if (!extensionTransport?.authenticated || !webSession) {
        return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
      }
      const live = await getLiveRuntime();
      if (webOperationBusy(live, 1)) return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const parkFailedDelivery = parkDelivery === undefined ? undefined : {
        runId:parkDelivery?.runId, sessionId:parkDelivery?.sessionId, currentDeliveryId:parkDelivery?.currentDeliveryId,
        verify:async owner => {
          const record = await findPlainDelivery(plainRunRoot, owner);
          const diagnostics = record?.failure?.diagnostics;
          if (record?.runStatus !== "FAILED") return false;
          if (record.state === "ACK_PENDING" && record.evidenceVerified === false) {
            return owner.hasCompletedDelivery === true && record.savedConversation?.tabId === owner.tabId
              && record.savedConversation?.conversationUrl === owner.observedConversationUrl
              && record.savedConversation?.userMessageId === owner.lastObservedUserMessageId;
          }
          if (diagnostics?.documentId !== owner.documentId) return false;
          if (record.state === "NOT_DISPATCHED") {
            return record.unsentOwnerVerified === true && diagnostics.sendAttempted === false
              && diagnostics.browserDispatchStarted === false && owner.observedConversationUrl === owner.conversationUrl;
          }
          return record.state === "UNRESOLVED" && record.observedConversation?.tabId === owner.tabId
            && record.observedConversation?.conversationUrl === owner.observedConversationUrl;
        },
      };
      const tab = await preparePlainReviewTab({ web:selected, collect:target => collectSelectorDiagnostics(extensionTransport,
        target ? { inspectTabId:target.tabId } : { reviewRoots:true }),
        role, parkFailedDelivery, freshOnly });
      res.json({ verified:true, tab:{ tabId:tab.tabId, documentId:tab.documentId,
        composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent, busy:tab.busy, generating:tab.generating,
        freshComposer:tab.freshComposer } });
    } catch (error) {
      const stage = error.details?.stage;
      res.status(409).json({ code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks,
        ...(typeof stage === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(stage) ? { stage } : {}) });
    }
  });
  app.post("/api/selector-diagnostics/restore-receiver", requireDashboardMutation, async (_req, res) => {
    try {
      const snapshot = await collectSelectorDiagnostics(extensionTransport, { restoreBoundReceiver:true, timeoutMs:16000 });
      await runtime.agentReport.observe(snapshot);
      res.json(snapshot);
    } catch (error) { res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" }); }
  });
  app.post("/api/selector-diagnostics/restore-review-tab-receiver", requireDashboardMutation, async (req, res) => {
    const { tabId } = req.body ?? {};
    if (!Number.isSafeInteger(tabId) || tabId < 0) return res.status(400).json({ code:"INVALID_RECEIVER_TARGET" });
    try {
      res.set("Cache-Control", "no-store");
      res.json(await collectSelectorDiagnostics(extensionTransport, { receiverTabId:tabId, timeoutMs:20000 }));
    } catch (error) { res.status(409).json({ code:error.code ?? "TAB_INSPECTION_FAILED" }); }
  });
  async function requestComposerClear({ tabId, documentId, expectedDraft = null, verified = false, reviewOwner = null }) {
    const requestId = randomUUID();
    return new Promise(resolve => {
      const finish = payload => {
        clearTimeout(timer);
        extensionTransport.off("message", receive);
        resolve(payload);
      };
      const receive = message => {
        if (message.type === "extension.composer.cleared" && message.requestId === requestId) finish(message.payload);
      };
      const timer = setTimeout(() => finish(null), 10_000);
      extensionTransport.on("message", receive);
      try {
        extensionTransport.send({ type:verified ? "controller.composer.clear-verified" : "controller.composer.clear",
          requestId, payload:{ tabId, documentId, expiresAt:Date.now() + 9000, ...(expectedDraft ? { expectedDraft } : {}),
            ...(reviewOwner ? { reviewOwner } : {}) } });
      } catch { finish(null); }
    });
  }
  function requestExtensionTabOperation(type, responseType, payload) {
    const requestId = randomUUID();
    return new Promise(resolve => {
      const finish = result => { clearTimeout(timer); extensionTransport.off("message", receive); resolve(result); };
      const receive = message => { if (message.type === responseType && message.requestId === requestId) finish(message.payload); };
      const timer = setTimeout(() => finish({ status:"UNCONFIRMED", reason:"EXTENSION_RESPONSE_TIMEOUT" }), 20_000);
      extensionTransport.on("message", receive);
      try { extensionTransport.send({ type, requestId, payload }); }
      catch { finish({ status:"UNCONFIRMED", reason:"EXTENSION_SEND_FAILED" }); }
    });
  }
  app.post("/api/selector-diagnostics/cleanup-eligible-tabs", requireDashboardMutation, async (req, res) => {
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    const targets = req.body?.targets;
    if (!Array.isArray(targets) || targets.length === 0 || targets.length > 200 || targets.some(item =>
      !Number.isSafeInteger(item?.tabId) || !Number.isSafeInteger(item?.windowId)
      || !/^[a-f0-9-]{36}$/iu.test(item?.documentId ?? "")
      || typeof item?.conversationUrl !== "string" || typeof item?.sessionId !== "string"
      || typeof item?.runId !== "string" || typeof item?.deliveryId !== "string")) {
      return res.status(400).json({ code:"CONFIRMED_TAB_TARGETS_REQUIRED" });
    }
    const result = await requestExtensionTabOperation("controller.tabs.cleanup-eligible", "extension.tabs.cleanup-result", { targets });
    if (result?.status === "FAILED" || result?.status === "UNCONFIRMED") return res.status(409).json(result);
    res.json(result);
  });
  app.post("/api/selector-diagnostics/close-unowned-tab", requireDashboardMutation, async (req, res) => {
    const { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed } = req.body ?? {};
    if (userConfirmed !== true || !Number.isSafeInteger(tabId) || !Number.isSafeInteger(windowId)
      || !/^[a-f0-9-]{36}$/iu.test(documentId ?? "")
      || typeof conversationUrl !== "string" || !/^https:\/\/(?:chatgpt\.com|claude\.ai)\//u.test(conversationUrl)
      || (conversationId !== null && typeof conversationId !== "string")) {
      return res.status(400).json({ code:"INVALID_CONFIRMED_TAB_TARGET" });
    }
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    const result = await requestExtensionTabOperation("controller.tabs.close-unowned-confirmed",
      "extension.tabs.close-result", { tabId, windowId, documentId, conversationUrl, conversationId, userConfirmed:true });
    if (result?.status !== "CLOSED") return res.status(409).json(result);
    res.json(result);
  });
  async function clearComposer(req, res, verified = null) {
    const { tabId, documentId, runId, turnId, verifyOnly } = req.body ?? {};
    if (verifyOnly !== undefined && (verified !== "copy" || typeof verifyOnly !== "boolean")) {
      return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
    }
    if (!Number.isSafeInteger(tabId) || tabId < 0 || !/^[a-f0-9-]{36}$/u.test(documentId ?? "")) {
      return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
    }
    if (!extensionTransport?.authenticated) return res.status(503).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
    let expectedDraft, reviewOwner, sourceRole;
    if (verified) {
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
      const queryCopy = verified === "copy" && /^query_[a-f0-9-]{36}$/u.test(runId ?? "");
      if ((!queryCopy && !/^plain_[a-f0-9-]{36}$/u.test(runId ?? "")) || !/^plain_turn_[a-f0-9-]{36}$/u.test(turnId ?? "")) {
        return res.status(400).json({ code:"INVALID_COMPOSER_TARGET" });
      }
      if (queryCopy) {
        expectedDraft = await readAcknowledgedCriticDraftCopy(plainRunRoot, runId, turnId,
          { tabId, documentId, workspace:runtimeConfig.workspace }).catch(() => null);
        sourceRole = "CRITIC";
      } else {
        const run = await readPlainRun(plainRunRoot, runId).catch(() => null);
        if (verified === "copy") {
          const workspace = await realpath(runtimeConfig.workspace).catch(() => null);
          const targetRoot = typeof run?.targetRoot === "string" ? await realpath(run.targetRoot).catch(() => null) : null;
          if (!workspace || workspace !== targetRoot) return res.status(409).json({ code:"COMPOSER_SOURCE_WORKSPACE_MISMATCH" });
          const source = verifiedAcknowledgedPlainDraft(run, turnId, { tabId, documentId });
          if (source?.code) return res.status(409).json({ code:source.code });
          expectedDraft = source?.fingerprint;
          sourceRole = source?.role;
          if (expectedDraft) {
            const conflict = await adjacentPlainCopyConflict(plainRunRoot, run, workspace, expectedDraft)
              .catch(() => "COMPOSER_SOURCE_ORDER_UNKNOWN");
            if (conflict) return res.status(409).json({code:conflict});
          }
        } else expectedDraft = verifyUnsentPlainDraft(run, turnId);
      }
      if (!expectedDraft) return res.status(409).json({ code:"UNSENT_DRAFT_NOT_VERIFIED" });
    }
    if (verified === "copy") {
      try {
        const live = await getLiveRuntime();
        const isBusy = () => webOperationBusy(live, 1);
        if (isBusy()) return res.status(409).json({ code:"WEB_SESSION_BUSY" });
        reviewOwner = await verifyPlainDraftCopy({ web:webSession,
          target:{ tabId, documentId, conversationUrl:CHATGPT_WEB_PROVIDER.rootUrl }, expectedDraft, isBusy,
          collect:() => collectSelectorDiagnostics(extensionTransport, { inspectTabId:tabId }),
          fingerprint:() => collectSelectorDiagnostics(extensionTransport, { composerTarget:{ tabId, documentId } }),
        });
        if (verifyOnly) return res.json({ verified:true, tabId, documentId });
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "COMPOSER_BIND_UNCONFIRMED" });
      }
    }
    let recordClear;
    if (reviewOwner) {
      const [, targetRunId, targetRole] = /^web_((?:plain|query)_[a-f0-9-]{36})_(CRITIC|JUDGE)$/u.exec(reviewOwner.sessionId);
      const directory = path.join(path.dirname(runtimeConfig.persistence.databasePath),"diagnostics");
      let targetTurnId = null;
      if (targetRunId.startsWith("query_")) {
        targetTurnId = await pendingQueryDraftTurn(plainRunRoot, targetRunId, targetRole, { ...reviewOwner, tabId, documentId })
          .catch(() => null);
      } else {
        const target = await readPlainRun(plainRunRoot, targetRunId).catch(() => null);
        const matches = target?.turns.filter(turn => turn.receipt === "DISPATCH_PENDING" && turn.role === targetRole
          && turn.sessionId === reviewOwner.sessionId && turn.tabId === tabId && turn.documentId === documentId);
        if (matches?.length === 1) targetTurnId = matches[0].turnId;
      }
      const evidence = { requestId:randomUUID(), sourceRunId:runId, sourceRole, sourceTurnId:turnId,
        targetRunId, targetRole, targetTurnId, targetSessionId:reviewOwner.sessionId, windowId:reviewOwner.windowId,
        tabId, documentId, ...expectedDraft };
      recordClear = (stage, code) => appendFile(path.join(directory,"composer-recovery.jsonl"),
        JSON.stringify({ ...evidence, stage, code, at:new Date().toISOString() })+"\n",{mode:0o600,flush:true});
      try {
        await mkdir(directory,{recursive:true});
        await recordClear("VERIFIED","COMPOSER_CLEAR_PENDING");
      } catch {
        return res.status(409).json({ code:"COMPOSER_AUDIT_WRITE_FAILED" });
      }
    }
    const result = await requestComposerClear({ tabId, documentId, expectedDraft, reviewOwner, verified:Boolean(verified) });
    const cleared = result?.empty === true && result.tabId === tabId && result.documentId === documentId;
    const code = /^[A-Z_]{1,80}$/u.test(result?.code ?? "") ? result.code : "COMPOSER_CLEAR_UNCONFIRMED";
    try { await recordClear?.(cleared ? "CLEARED" : "CLEAR_FAILED", cleared ? "CLEARED" : code); }
    catch { return res.status(409).json({ code:"COMPOSER_AUDIT_WRITE_FAILED" }); }
    if (cleared) {
      return res.json({ tabId, documentId, empty:true });
    }
    return res.status(409).json({ code });
  }
  app.post("/api/composer/clear", requireDashboardMutation, (req, res) => clearComposer(req, res));
  app.post("/api/composer/clear-verified-unsent", requireDashboardMutation, (req, res) => clearComposer(req, res, "unsent"));
  app.post("/api/composer/clear-verified-review-copy", requireDashboardMutation, (req, res) => clearComposer(req, res, "copy"));

  app.get("/api/delivery-review", requireDashboardRead, async (req, res) => {
    try { const result = await deliveryRecovery.inspect(req.query); await runtime.agentReport.observeDelivery(result); res.json(result); }
    catch (error) { await runtime.agentReport.deliveryFailure(error); res.status(503).json({ code: "DELIVERY_INSPECTION_UNAVAILABLE", error: "전송 기록을 확인할 수 없습니다. 기록을 보존했습니다." }); }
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
  app.post("/api/delivery/promote-unconfirmed", requireDashboardMutation, async (req, res) => {
    const input = req.body ?? {};
    const required = ["deliveryId", "runId", "sessionId", "conversationUrl", "conversationId", "documentId",
      "userMessageId", "assistantMessageId", "role", "operator", "reason"];
    const missing = required.filter(key => typeof input[key] !== "string" || !input[key].trim());
    if (missing.length) return res.status(400).json({code:"PROMOTION_INPUT_INVALID", missing});
    if (runtime.promotionInFlight) return res.status(409).json({code:"PROMOTION_BUSY"});
    if (!plainPromotion) return res.status(503).json({code:"PROMOTION_UNAVAILABLE"});
    let live;
    try { live = await getLiveRuntime(); }
    catch { return res.status(503).json({code:"PROMOTION_RUNTIME_UNAVAILABLE"}); }
    if (webOperationBusy(live, 1)) return res.status(409).json({code:"PROMOTION_BUSY"});
    runtime.promotionInFlight = true;
    try {
      const result = await plainPromotion.promote(input);
      return res.json(result);
    } catch (error) {
      return res.status(409).json({code:/^[A-Z0-9_]{1,80}$/u.test(error.code ?? "") ? error.code : "PROMOTION_FAILED"});
    } finally { runtime.promotionInFlight = false; }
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

  registerPlainRoutes({outcome, extensionTransport, webSession, reviewerWebProviders, plainWorkerMode, plainRunRoot, plainTodoStartsInFlight, plainTodoRecoveryStartsInFlight, getLiveRuntime, app, requireDashboardMutation, requireCriticContinuationMutation, readDeliverySources, webOperationBusy, requireDashboardRead, collectPlainTabDiagnostics, requestComposerClear, runtimeConfig, plainReviewFixture, preservePendingDeliveries, runtime});

  if (plainWorkerMode) {
    app.post(["/api/commands", "/api/preparations", "/api/preparations/web", "/api/preparations/:id/:action"],
      requireDashboardMutation, (_req, res) => res.status(409).json({ code: "ISOLATED_PLAIN_WORKER_ONLY" }));
  }
  app.post("/api/preparations", requireDashboardMutation, preparationRoute("preparation.start"));
  app.post("/api/preparations/tab-focus", requireDashboardMutation, async (req, res) => {
    diagnostics.stage(req, "tab-focus.started");
    try {
      const result = await preparations().focusCandidateTab(req.body ?? {});
      diagnostics.stage(req, "tab-focus.completed"); res.json(result);
    } catch (error) {
      diagnostics.stage(req, "tab-focus.failed", {code:diagnosticErrorCode(error)});
      res.status(409).json({ code:error.code ?? "TAB_FOCUS_FAILED", message:redactForEvidence(error.message),
        ...(error.code === "TAB_FOCUS_STALE" && error.details?.executionOutcome === "SUCCEEDED"
          ? {executionOutcome:"SUCCEEDED", applicable:false} : {}) });
    }
  });
  app.post("/api/preparations/web", requireDashboardMutation, preparationRoute("web"));
  for (const action of ["reply", "approve", "cancel", "discard"]) {
    app.post("/api/preparations/:id/" + action, requireDashboardMutation, preparationRoute("preparation." + action));
  }

  registerConversationRoutes(app,requireDashboardRead,plainRunRoot,requireDashboardMutation);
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
      preservePendingDeliveries,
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
              const result = receipt.status === "COMPLETED" ? JSON.parse(String(receipt.result_json)) : null;
              snapshot.requestResult = {
                requestId:req.query.requestId,
                status:result?.error ? "FAILED" : receipt.status === "COMPLETED" ? "COMPLETED" : "PROCESSING",
                ...(result?.error ? { error:result.error } : {}),
              };
            }
          }
        }
      }
      res.json(snapshot);
    } catch (error) {
      diagnostics.emit("state.read.failed");
      res.status(503).json({ error: redactForEvidence(error.message) });
    }
  });
}
