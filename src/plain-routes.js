import { approveBlindInput, blindObjective } from "./orchestration/blind-input.js";
import { webConversationProvider, CHATGPT_WEB_PROVIDER } from "./runtime/web/provider-registry.js";
import { collectSelectorDiagnostics } from "./orchestration/selector-diagnostics.js";
import { canonicalJson } from "./domain/canonical-json.js";
import { createHash, randomUUID } from "node:crypto";
import { readInitialJudgeRecovery } from "./plain-run-history.js";
import { runInitialJudgeRecovery } from "./orchestration/plain-worker-loop.js";
import path from "node:path";
import {
  ChatGptWebSessionAdapter,
  createWebSessionBinding,
  createReviewerWebProviderSessions,
  WebExtensionTransport,
} from "./runtime/web/index.js";
import { hasUnsettledDeliveries, observeExtensionRelease, reloadExtension } from "./runtime/web/live-update.js";
import { runPlainCriticContinuation, runPlainCrossReview, runPlainJudgeContinuation, runPlainWorkerLoop } from "./orchestration/plain-worker-loop.js";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy, readAcknowledgedCriticDraftCopy } from "./orchestration/plain-sequential-query.js";
import { registerPlainTodoRoutes } from "./orchestration/plain-todo-routes.js";
import { validLiveTodoTasks } from "./domain/plain-todo-ledger.js";
import { inspectPreDispatchLiveTodoRecovery, readPlainTodoLedger, verifyPreDispatchLiveTodoRecovery } from "./persistence/plain-todo-ledger.js";
import { findPlainDelivery, listPlainRuns, plainRunDirectory, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint, readPlainCrossReviewSource, readPlainRun, readReusablePlainDiff, readReusablePlainDiffSubset, recordPlainAck, recordPlainDiscard, recordPlainEvidence, recordPlainDiffDownload, recordPlainInstructionsDownload, retryablePreDispatchCriticContinuation, savePlainRun, verifyCopiedPlainDraft, verifyUnsentPlainDraft } from "./plain-run-history.js";
import { appendFile, realpath } from "node:fs/promises";
import { plainStartTabFailedFields, plainStartTabFailureDiagnostics } from "../public/plain-start-tab-checks.js";
import { verifyPlainStartTab, plainDeliveryOwnershipFingerprint, validatePlainStartTabs, verifyPlainStartTabs, validatePlainCoverageContract, waitForFocusedPlainStartTab, preflightPlainStartTab, clearVerifiedPlainDraftCopy, plainContinuationBlocked, createSequentialQueryTargetPreflight, createQueryPromptClearer } from "./plain-review-preflight.js";
export function registerPlainRoutes({
  outcome, extensionTransport, webSession, reviewerWebProviders, plainWorkerMode, plainRunRoot, plainTodoStartsInFlight, plainTodoRecoveryStartsInFlight, getLiveRuntime, app, requireDashboardMutation, requireCriticContinuationMutation, readDeliverySources, webOperationBusy, requireDashboardRead, collectPlainTabDiagnostics, requestComposerClear, runtimeConfig, plainReviewFixture, preservePendingDeliveries, runtime,
}) {
  if (webSession) {
    const provider = webConversationProvider(webSession.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider);
    if (!provider) throw new Error("The Web session provider is not registered.");
    function queriesFor(webSession, provider) {
      const sequentialQueries = createPlainSequentialQuery({ root:plainRunRoot, web:webSession, workspace:runtimeConfig?.workspace,
        inspectDraftTabs:target => collectSelectorDiagnostics(extensionTransport,
          target ? {inspectTabId:target.tabId} : {reviewRoots:true}),
        inspectQueryRecoveryTabs:() => collectSelectorDiagnostics(extensionTransport),
        inspectUnsentDraft:async ({tabId,documentId}) => (await collectSelectorDiagnostics(extensionTransport,
          {composerTarget:{tabId,documentId}})).composerFingerprint,
        verifyEmptyDraft:async ({tabId,documentId}) => {
          const observed = await collectSelectorDiagnostics(extensionTransport,
            {composerTarget:{tabId,documentId}});
          const fingerprint = observed.composerFingerprint;
          return fingerprint?.tabId === tabId && fingerprint.documentId === documentId
            && fingerprint.composerState === "EMPTY"
            && ["editable","hidden","nonEditable"].every(key => fingerprint.metrics?.[key]?.utf8Bytes === 0
              && fingerprint.metrics[key].hasNonWhitespace === false);
        },
        clearPromptCopy:async input => {
          const live = await getLiveRuntime();
          return createQueryPromptClearer({
            web:webSession, collect:collectPlainTabDiagnostics, clear:requestComposerClear,
            fingerprint:({tabId, documentId}) => collectSelectorDiagnostics(extensionTransport, {composerTarget:{tabId, documentId}}),
            isBusy:() => webOperationBusy(live, 0, true),
          })(input);
        },
        preflightReadOnly:async ({ runId, role, turnId, sessionId, binding, replacementTarget }) => {
          const matchesSaved = active => active?.runId === runId && active.sessionId === sessionId
            && active.tabId === binding.tabId && active.documentId === binding.documentId
            && active.bindingStatus === binding.bindingStatus;
          const bindingChanged = () => Object.assign(new Error("The saved Bridge binding changed before read-only preflight."),
            { code:"QUERY_BINDING_CHANGED" });
          const target = { tabId:binding.tabId, documentId:binding.documentId,
            conversationUrl:binding.conversationUrl ?? provider.rootUrl };
          const before = (await webSession.inspect())?.binding;
          if (!matchesSaved(before)) {
            if (role !== "JUDGE" || binding.bindingStatus !== "ROOT_READY"
              || target.conversationUrl !== provider.rootUrl || binding.conversationId !== null) throw bindingChanged();
            const observed = await collectPlainTabDiagnostics(target);
            const original = observed.tabs.find(tab => tab.tabId === target.tabId);
            const activeTarget = before?.tabId == null && before?.documentId == null ? observed.delivery : before;
            if (activeTarget?.tabId !== replacementTarget?.tabId || activeTarget?.documentId !== replacementTarget?.documentId
              || activeTarget?.bindingStatus !== "ROOT_READY" || original?.composerEmpty !== false
              || plainStartTabFailedFields(original,target).some(field => field !== "composerEmpty")
              || observed.delivery.currentDeliveryId !== null
              || observed.delivery.scopedDeliveries.some(owner => [target.tabId,replacementTarget.tabId].includes(owner.tabId))) {
              throw bindingChanged();
            }
            const requested = createWebSessionBinding({ ...binding, tabId:null, windowId:null, documentId:null,
              frameId:null, conversationUrl:null, conversationId:null, bindingStatus:"NEEDS_REBIND" });
            const restored = await webSession.rebind({ binding:requested, tabId:target.tabId, focus:false });
            if (!matchesSaved(restored) || (await webSession.inspect()).sessionReady !== true) throw bindingChanged();
          }
          const snapshot = await collectPlainTabDiagnostics(target);
          let result;
          try {
            const tab = verifyPlainStartTab(snapshot, target, true);
            result = { verified:true, tabId:tab.tabId, documentId:tab.documentId, composerEmpty:tab.composerEmpty,
              attachmentsPresent:tab.attachmentsPresent, conflictOwnership:false,
              visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true };
          } catch (error) {
            result = { verified:false, tabId:binding.tabId, documentId:binding.documentId,
              code:error.code ?? "QUERY_REBIND_PROOF_UNVERIFIED", failedChecks:error.failedChecks ?? null };
          }
          const after = (await webSession.inspect())?.binding;
          if (!matchesSaved(after)) {
            throw Object.assign(new Error("The saved Bridge binding changed during read-only preflight."), { code:"QUERY_BINDING_CHANGED" });
          }
          return { ...result, runId, role, turnId, sessionId };
        },
        preflightTarget:createSequentialQueryTargetPreflight({
          webSession, getSequentialQuery:runId => sequentialQueries.get(runId), collectPlainTabDiagnostics, preflightPlainStartTab, verifyPlainStartTab,
          collectSelectorDiagnostics, extensionTransport, plainRunRoot, readAcknowledgedCriticDraftCopy,
          findAcknowledgedPromptDraftCopy, getLiveRuntime, webOperationBusy, clearVerifiedPlainDraftCopy, workspace:runtimeConfig?.workspace,
          createWebSessionBinding, requestComposerClear, plainDeliveryOwnershipFingerprint,
        }),
        preflight:async ({ runId, role, sessionId, binding, reuseDraft }) => {
          const before = (await webSession.inspect())?.binding;
          if (!before || before.runId !== runId || before.sessionId !== sessionId
            || before.tabId !== binding.tabId || before.documentId !== binding.documentId
            || before.bindingStatus !== binding.bindingStatus
            || !["ROOT_READY", "BOUND"].includes(before.bindingStatus)) {
            throw Object.assign(new Error("The active browser binding changed before reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
          }
          const target = { tabId:binding.tabId, documentId:binding.documentId,
            conversationUrl:binding.conversationUrl ?? provider.rootUrl };
          const tab = await preflightPlainStartTab({ target, reuseDraft,
            collect:() => collectPlainTabDiagnostics(target),
            focus:() => webSession.focusCandidateTab({ tabId:target.tabId, url:target.conversationUrl,
              documentId:target.documentId, expiresAt:Date.now() + 10_000 }) });
          const verifiedSnapshot = await collectPlainTabDiagnostics(target);
          verifyPlainStartTab(verifiedSnapshot, target, true, reuseDraft);
          const after = (await webSession.inspect())?.binding;
          if (!after || after.runId !== runId || after.sessionId !== sessionId
            || after.tabId !== binding.tabId || after.documentId !== binding.documentId
            || after.bindingStatus !== binding.bindingStatus) {
            throw Object.assign(new Error("The browser binding changed during reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
          }
          return { verified:true, role, tabId:tab.tabId, documentId:tab.documentId,
            composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent,
            busy:tab.busy, generating:tab.generating, conflictOwnership:false,
            visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true,
            ownershipFingerprint:plainDeliveryOwnershipFingerprint(verifiedSnapshot) };
        },
        finalPreflight:async ({ runId, sessionId, binding, reuseDraft }) => {
          const active = (await webSession.inspect())?.binding;
          if (!active || active.runId !== runId || active.sessionId !== sessionId
            || active.tabId !== binding.tabId || active.documentId !== binding.documentId
            || active.bindingStatus !== binding.bindingStatus) {
            throw Object.assign(new Error("The Bridge binding changed before reviewer submission."), { code:"QUERY_BINDING_CHANGED" });
          }
          const target = { tabId:binding.tabId, documentId:binding.documentId,
            conversationUrl:binding.conversationUrl ?? provider.rootUrl };
          const snapshot = await collectPlainTabDiagnostics(target);
          const tab = verifyPlainStartTab(snapshot, target, true, reuseDraft);
          const after = (await webSession.inspect())?.binding;
          if (!after || after.runId !== runId || after.sessionId !== sessionId
            || after.tabId !== binding.tabId || after.documentId !== binding.documentId
            || after.bindingStatus !== binding.bindingStatus) {
            throw Object.assign(new Error("The Bridge binding changed during final reviewer preflight."), { code:"QUERY_BINDING_CHANGED" });
          }
          return { verified:true, tabId:tab.tabId, documentId:tab.documentId,
            visible:tab.pageState?.visibilityState === "visible", hasFocus:tab.pageState?.hasFocus === true,
            composerEmpty:tab.composerEmpty, attachmentsPresent:tab.attachmentsPresent,
            busy:tab.busy, generating:tab.generating, conflictOwnership:false,
            ownershipFingerprint:plainDeliveryOwnershipFingerprint(snapshot) };
        },
        onTurn:(runId, role, turnId) => {
          if (runtime.plainSequentialRun?.runId === runId) runtime.plainSequentialRun[role === "CRITIC" ? "criticTurnId" : "judgeTurnId"] = turnId;
        } });
      return sequentialQueries;
    }
    const queries = new Map([[provider.provider, queriesFor(webSession, provider)]]);
    for (const session of Object.values(reviewerWebProviders ?? {})) {
      const spec = webConversationProvider(session.runtimeIdentity?.provider);
      if (spec && !queries.has(spec.provider)) queries.set(spec.provider, queriesFor(session, spec));
    }
    const reader = queries.get(provider.provider);
    app.get("/api/plain-sequential-query", requireDashboardRead, async (req, res) => {
      try {
        if (typeof req.query.runId !== "string") return res.status(400).json({ code:"QUERY_RUN_ID_REQUIRED" });
        const run = await reader.get(req.query.runId);
        return run ? res.json({ run }) : res.status(404).json({ code:"QUERY_RUN_NOT_FOUND" });
      } catch (error) { return res.status(400).json({ code:error.code ?? "QUERY_READ_FAILED" }); }
    });
    app.post("/api/plain-sequential-query", requireDashboardMutation, async (req, res) => {
      if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
      if (runtime.plainWorkerRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const input = req.body ?? {};
      const sequentialQueries = queries.get(input.provider === undefined ? provider.provider : input.provider);
      if (!sequentialQueries) return res.status(400).json({ code:"INVALID_QUERY_PROVIDER" });
      let prior;
      try { prior = await sequentialQueries.findByRequestId(input.requestId, input.question, input.evidence); }
      catch (error) { return res.status(409).json({ code:error.code ?? "QUERY_REQUEST_CONFLICT" }); }
      if (prior) {
        if (runtime.plainSequentialRun?.status === "RUNNING") return res.status(202).json({ run:await sequentialQueries.get(prior.runId), duplicate:true });
        runtime.plainSequentialRun = { runId:prior.runId, status:"RUNNING" };
        void sequentialQueries.resume(prior.runId).then(run => { runtime.plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId }; },
          () => { runtime.plainSequentialRun = { runId:prior.runId, status:"RECOVERY_REQUIRED" }; });
        return res.status(202).json({ run:prior, duplicate:true });
      }
      if (runtime.plainSequentialRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_QUERY_BUSY" });
      runtime.plainSequentialRun = { runId:null, status:"RUNNING" };
      try {
        const live = await getLiveRuntime();
        if (webOperationBusy(live, 1, true) || hasUnsettledDeliveries(readDeliverySources(live))) {
          runtime.plainSequentialRun = null;
          return res.status(409).json({ code:"PLAIN_QUERY_BUSY", message:"기존 작업 또는 전송이 진행 중입니다." });
        }
      } catch (error) {
        runtime.plainSequentialRun = null;
        return res.status(503).json({ code:error.code ?? "PLAIN_QUERY_PREFLIGHT_FAILED" });
      }
      let created;
      try { created = await sequentialQueries.create(input); }
      catch (error) { runtime.plainSequentialRun = null; return res.status(400).json({ code:error.code ?? "QUERY_CREATE_FAILED" }); }
      runtime.plainSequentialRun = { runId:created.run.runId, status:"RUNNING" };
      void sequentialQueries.resume(created.run.runId).then(run => {
        runtime.plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId };
      }, () => { runtime.plainSequentialRun = { runId:created.run.runId, status:"RECOVERY_REQUIRED" }; });
      return res.status(202).json({ run:created.run, duplicate:created.duplicate });
    });
    app.post("/api/plain-sequential-query/:runId/inspect-prompt", requireDashboardMutation, async (req,res) => {
      if (runtime.plainWorkerRun?.status === "RUNNING" || runtime.plainSequentialRun?.status === "RUNNING")
        return res.status(409).json({code:"PLAIN_QUERY_BUSY"});
      try {
        const result = await queries.get("CHATGPT_WEB").inspectPrompt(req.params.runId,req.body);
        return res.json(result);
      } catch (error) { return res.status(409).json({code:error.code ?? "QUERY_INSPECTION_FAILED"}); }
    });
    app.post("/api/plain-sequential-query/:runId/approve-prompt", requireDashboardMutation, async (req,res) => {
      if (!/^query_[0-9a-f-]{36}$/u.test(req.params.runId)) return res.status(400).json({code:"INVALID_QUERY_RUN_ID"});
      try {
        const review = await queries.get("CHATGPT_WEB").approve(req.params.runId,req.body);
        return res.json({review});
      } catch (error) { return res.status(409).json({code:error.code ?? "QUERY_REVIEW_INVALID"}); }
    });
    app.post("/api/plain-sequential-query/:runId/resume", requireDashboardMutation, async (req, res) => {
      if (!/^query_[0-9a-f-]{36}$/u.test(req.params.runId)) return res.status(400).json({ code:"INVALID_QUERY_RUN_ID" });
      if (runtime.plainWorkerRun?.status === "RUNNING") return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      const prior = await reader.get(req.params.runId);
      if (!prior) return res.status(404).json({ code:"QUERY_RUN_NOT_FOUND" });
      if (runtime.plainSequentialRun?.status === "RUNNING") return res.status(202).json({ run:prior, duplicate:true });
      const savedProvider = prior.provider ?? CHATGPT_WEB_PROVIDER.provider;
      const sequentialQueries = queries.get(savedProvider);
      if (!sequentialQueries || (req.body?.provider !== undefined && req.body.provider !== savedProvider))
        return res.status(409).json({ code:"QUERY_PROVIDER_MISMATCH" });
      const request = req.body?.rebind;
      if (request !== undefined && ((request?.reuseUnsent !== undefined && typeof request.reuseUnsent !== "boolean")
        || request?.requestId !== prior.requestId || !["CRITIC", "JUDGE"].includes(request?.role)
        || !/^plain_turn_[0-9a-f-]{36}$/u.test(request?.turnId ?? "")
        || !Number.isSafeInteger(request?.target?.tabId) || !/^[a-f0-9-]{36}$/iu.test(request?.target?.documentId ?? ""))) {
        return res.status(400).json({ code:"QUERY_REBIND_REQUEST_INVALID" });
      }
      runtime.plainSequentialRun = { runId:prior.runId, status:"RUNNING" };
      void sequentialQueries.resume(prior.runId, request ?? null).then(run => {
        runtime.plainSequentialRun = { runId:run.runId, status:run.status,
          criticTurnId:run.roles?.CRITIC?.turnId, judgeTurnId:run.roles?.JUDGE?.turnId };
      }, () => { runtime.plainSequentialRun = { runId:prior.runId, status:"RECOVERY_REQUIRED" }; });
      return res.status(202).json({ run:prior, resumed:true });
    });
    registerPlainTodoRoutes({ app, root:plainRunRoot, requireDashboardRead, requireDashboardMutation });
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
        const todoLedger = selected ? await readPlainTodoLedger(plainRunRoot, selected.runId) : null;
        const canResumeSeedOnlyTodoRun = selected
          ? Boolean(await inspectPreDispatchLiveTodoRecovery(plainRunRoot, selected.runId)) : false;
        return res.json({ run, todoLedger, canPrepareReviewTab:plainWorkerMode && preservePendingDeliveries, canInspectComposerFingerprint:true,
          canResumeSeedOnlyTodoRun,
          runs: runs.map(({ runId, status, evidenceStatus, startedAt }) => ({ runId,
          status: status === "RUNNING" && runId !== runtime.plainWorkerRun?.runId ? "INTERRUPTED" : status, evidenceStatus, startedAt })) });
      } catch (error) {
        console.error("[bridge:plain-worker-read]", error);
        return res.status(500).json({ code: "PLAIN_RUN_READ_FAILED" });
      }
    });
    function workerSession(id = provider.provider) {
      if (!queries.has(id)) return null;
      return id === provider.provider ? webSession : reviewerWebProviders[id];
    }
    app.post("/api/plain-worker-loop", requireDashboardMutation, async (req, res) => {
      const selectedWeb = workerSession(req.body?.provider);
      if (!selectedWeb) return res.status(400).json({code:"INVALID_WORKER_PROVIDER"});
      const selectedProvider = webConversationProvider(selectedWeb.runtimeIdentity?.provider ?? provider.provider);
      const { objective:requestedObjective, blindAudit, targetRoot, reviewerOrder = "JUDGE_THEN_CRITIC", expectedDiffBytes, expectedDiffSha256,
        coverageContract, diffMode, sourceRunId, sourceFiles, independentOnly = false, todoTasks, requestId } = req.body ?? {};
      const blind = blindAudit !== undefined;
      if (blind && (!plainWorkerMode || reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || requestedObjective !== undefined
        || [coverageContract,diffMode,sourceRunId,sourceFiles,todoTasks,expectedDiffBytes,expectedDiffSha256].some(v=>v!==undefined))) {
        return res.status(400).json({code:"BLIND_INPUT_CONFLICT"});
      }
      const objective = blind ? blindObjective : requestedObjective;
      if (todoTasks !== undefined && (!validLiveTodoTasks(todoTasks) || reviewerOrder !== "JUDGE_THEN_CRITIC"
        || independentOnly || sourceRunId !== undefined || diffMode !== undefined || sourceFiles !== undefined
        || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(requestId ?? ""))) {
        return res.status(400).json({code:"TODO_LIVE_INPUT_INVALID"});
      }
      if (todoTasks === undefined && requestId !== undefined) return res.status(400).json({code:"INVALID_PLAIN_REQUEST_ID"});
      if (todoTasks !== undefined) {
        if (plainTodoStartsInFlight.has(requestId)) return res.status(409).json({code:"PLAIN_REQUEST_START_IN_PROGRESS"});
        plainTodoStartsInFlight.add(requestId);
        const releaseRequestId = () => plainTodoStartsInFlight.delete(requestId);
        res.once("finish", releaseRequestId);
        res.once("close", releaseRequestId);
      }
      if (req.body?.taggedReview === true) return res.status(400).json({ code:"PLAIN_FORMAT_ENFORCEMENT_REMOVED" });
      let startTabs;
      try { startTabs = validatePlainStartTabs(req.body?.startTabs, reviewerOrder, selectedProvider); }
      catch (error) { return res.status(400).json({ code:error.code }); }
      const hasExpectedDiffBytes = expectedDiffBytes !== undefined && expectedDiffBytes !== null && expectedDiffBytes !== "";
      const hasExpectedDiffSha256 = expectedDiffSha256 !== undefined && expectedDiffSha256 !== null && expectedDiffSha256 !== "";
      if (diffMode !== undefined && (diffMode !== "reuse" || typeof sourceRunId !== "string"
        || !Array.isArray(sourceFiles) || !sourceFiles.length || !hasExpectedDiffBytes || !hasExpectedDiffSha256)) {
        return res.status(400).json({ code:"INVALID_PLAIN_DIFF_SOURCE" });
      }
      let sharedCoverageContract;
      try { sharedCoverageContract = validatePlainCoverageContract(coverageContract, reviewerOrder, hasExpectedDiffBytes); }
      catch (error) { return res.status(400).json({ code:error.code }); }
      if (typeof objective !== "string" || !objective.trim() || objective.length > 16_000
        || typeof targetRoot !== "string" || !path.isAbsolute(targetRoot)
        || !["JUDGE_THEN_CRITIC", "CRITIC_INDEPENDENT_FIRST"].includes(reviewerOrder)
        || typeof independentOnly !== "boolean" || (independentOnly && reviewerOrder !== "CRITIC_INDEPENDENT_FIRST")
        || (sourceFiles !== undefined && (!independentOnly || typeof sourceRunId !== "string"))
        || hasExpectedDiffBytes !== hasExpectedDiffSha256
        || (hasExpectedDiffBytes && (!Number.isSafeInteger(expectedDiffBytes) || expectedDiffBytes < 1 || expectedDiffBytes > 1_048_576
          || typeof expectedDiffSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(expectedDiffSha256)))) {
        return res.status(400).json({ code: "INVALID_PLAIN_WORKER_INPUT" });
      }
      const expectedDiff = hasExpectedDiffBytes ? { utf8Bytes:expectedDiffBytes, sha256:expectedDiffSha256 } : null;
      const fixture = !blind && plainWorkerMode && preservePendingDeliveries && independentOnly && sourceRunId === undefined
        ? plainReviewFixture?.(objective.trim(), expectedDiff) : null;
      const coverageContractSha256 = sharedCoverageContract ? createHash("sha256").update(sharedCoverageContract).digest("hex") : null;
      const workspace = await realpath(targetRoot).catch(() => null);
      if (!workspace) return res.status(400).json({ code: "INVALID_PLAIN_WORKER_PROJECT" });
      if (plainWorkerMode && workspace !== await realpath(runtimeConfig.workspace)) {
        return res.status(400).json({ code: "ISOLATED_PROJECT_MISMATCH" });
      }
      let blindInput;
      if (blind) {
        try { blindInput = approveBlindInput(workspace,blindAudit); }
        catch (error) { return res.status(409).json({code:String(error.code).startsWith("BLIND_") ? error.code : "BLIND_INPUT_UNAVAILABLE"}); }
      }
      const requestFingerprint = todoTasks === undefined ? null : createHash("sha256").update(canonicalJson({
        objective:objective.trim(), targetRoot:workspace, reviewerOrder, todoTasks,
      })).digest("hex");
      if (requestId) {
        const prior = (await listPlainRuns(plainRunRoot)).find(item => item.clientRequestId === requestId);
        if (prior) return prior.clientRequestSha256 === requestFingerprint
          ? res.status(202).json({run:prior, existing:true})
          : res.status(409).json({code:"PLAIN_REQUEST_ID_CONFLICT"});
        if (runtime.plainWorkerRun?.status === "RUNNING" && runtime.plainWorkerRun.clientRequestId === requestId) {
          return runtime.plainWorkerRun.clientRequestSha256 === requestFingerprint
            ? res.status(202).json({run:runtime.plainWorkerRun, existing:true})
            : res.status(409).json({code:"PLAIN_REQUEST_ID_CONFLICT"});
        }
      }
      let reusedDiff = fixture?.source;
      if (sourceRunId !== undefined) {
        if (!plainWorkerMode || reviewerOrder !== "CRITIC_INDEPENDENT_FIRST" || typeof sourceRunId !== "string") {
          return res.status(400).json({ code:"INVALID_PLAIN_DIFF_SOURCE" });
        }
        reusedDiff = sourceFiles === undefined
          ? await readReusablePlainDiff(plainRunRoot, sourceRunId, expectedDiff, coverageContractSha256)
          : await readReusablePlainDiffSubset(plainRunRoot, sourceRunId, expectedDiff, sourceFiles);
        if (!reusedDiff) return res.status(409).json({ code:"PLAIN_DIFF_SOURCE_UNVERIFIED" });
      }
      if (!extensionTransport?.authenticated || !webSession) {
        return res.status(409).json({ code: "EXTENSION_NOT_AUTHENTICATED" });
      }
      let verifiedStartTabs = null;
      const firstRole = reviewerOrder === "CRITIC_INDEPENDENT_FIRST" ? "CRITIC" : "JUDGE";
      if (startTabs) {
        try {
          const snapshot = await collectPlainTabDiagnostics(startTabs[firstRole]);
          verifiedStartTabs = verifyPlainStartTabs(snapshot, startTabs, firstRole);
        } catch (error) {
          return res.status(409).json({ code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks });
        }
      }
      const live = await getLiveRuntime();
      if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1) || plainTodoRecoveryStartsInFlight.size > 0,
        unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
        safeTargetVerified:Boolean(verifiedStartTabs?.[firstRole]) || plainTodoRecoveryStartsInFlight.size > 0 })) {
        return res.status(409).json({ code: "PLAIN_WORKER_BUSY", message: "기존 작업 또는 전송이 진행 중입니다." });
      }
      /** @type {any} */
      const run = { provider:selectedProvider.provider, status: "RUNNING", evidenceStatus: "PENDING", runId: `plain_${randomUUID()}`,
        targetRoot:workspace, objective:objective.trim(),
        ...(blindInput ? {blindAudit:blindInput.manifest} : {}),
        ...(requestId ? {clientRequestId:requestId, clientRequestSha256:requestFingerprint} : {}),
        reviewerOrder, ...(todoTasks !== undefined ? { todoExecutionMode:"LIVE_V1" } : {}), ...(expectedDiff ? { expectedDiff } : {}),
        ...(independentOnly ? { independentOnly } : {}),
        ...(coverageContractSha256 ? { coverageContractSha256 } : {}),
        ...(reusedDiff ? { sourceRunId } : {}),
        ...(startTabs ? { startTabs } : {}),
        startedAt: new Date().toISOString() };
      const directory = plainRunDirectory(plainRunRoot, run.runId);
      runtime.plainWorkerRun = run;
      try {
        await savePlainRun(plainRunRoot, run);
      } catch (error) {
        runtime.plainWorkerRun = null;
        console.error("[bridge:plain-worker-save]", error);
        return res.status(500).json({ code: "PLAIN_RUN_SAVE_FAILED" });
      }
      runtime.freshPlainRun = run;
      let saved = false;
      const background = () => runPlainWorkerLoop({ outcome, blindInput, web: selectedWeb, config: { ...runtimeConfig, workspace }, objective: objective.trim(), reviewerOrder,
        onTurn:fixture?.onTurn,
        expectedDiff: expectedDiff ?? undefined, startTabs: startTabs ?? undefined,
        coverageContract:sharedCoverageContract ?? undefined, reusedDiff, independentOnly, todoTasks,
        verifyStartTab:async (selected, binding) => {
          const target = { ...(selected ?? {}), tabId:binding.tabId, documentId:binding.documentId,
            conversationUrl:binding.conversationUrl };
          if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
            throw Object.assign(new Error("Selected review tab binding changed."), { code:"PLAIN_START_TAB_CHANGED" });
          }
          await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
        }, directory, runId: run.runId }).then(async result => {
        if (result?.todoStatus === "BLOCKED") {
          run.status = "FAILED";
          run.evidenceStatus = "INCOMPLETE";
          run.error = `TODO_${result.todoReasonCode}`;
        } else {
          run.status = "COMPLETED";
          run.evidenceStatus = "VERIFIED";
        }
        run.todoTerminalReason = result?.todoReasonCode ?? null;
        await savePlainRun(plainRunRoot, run);
        saved = run.status === "COMPLETED";
        outcome?.event(saved ? "RUN_SAVED" : "RUN_FAILED", {}, saved ? undefined : "UNCLASSIFIED");
      }, async error => {
        console.error("[bridge:plain-worker]", error);
        if (/^WORKER_[A-Z_]{1,40}$/u.test(error.workerStage ?? "")) {
          Object.assign(run,{workerFailureStage:error.workerStage});
        }
        run.status = "FAILED";
        run.evidenceStatus = "INCOMPLETE";
        run.error = error.code ?? "PLAIN_WORKER_FAILED";
        await savePlainRun(plainRunRoot, run);
        outcome?.event("RUN_FAILED", {}, "UNCLASSIFIED");
      });
      (outcome ? outcome.observePlain(run.runId,background,() => saved) : background()).catch(error => console.error("[bridge:plain-worker-save]", error));
      return res.status(202).json({ run: { ...run, turns: [] } });
    });
    app.post("/api/plain-worker-loop/:runId/retry-seed-only-todo", requireDashboardMutation, async (req, res) => {
      const runId = req.params.runId;
      if (!/^plain_[a-f0-9-]{36}$/u.test(runId)) return res.status(400).json({code:"INVALID_PLAIN_RUN_ID"});
      if (runtime.plainWorkerRun?.status === "RUNNING" || runtime.plainContinuationStarting) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
      if (plainTodoRecoveryStartsInFlight.has(runId)) return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_IN_PROGRESS"});
      plainTodoRecoveryStartsInFlight.add(runId);
      try {
        const previous = await readPlainRun(plainRunRoot, runId);
        const objective = typeof req.body?.objective === "string" ? req.body.objective.trim() : "";
        const recoveryFingerprint = createHash("sha256").update(canonicalJson({
          objectiveSha256:createHash("sha256").update(objective).digest("hex"), startTab:req.body?.startTab ?? null,
        })).digest("hex");
        if (previous?.todoPreDispatchRecovery) {
          if (previous.todoPreDispatchRecovery.requestFingerprint === recoveryFingerprint) {
            return res.status(202).json({run:previous, resumed:true, existing:true});
          }
          return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_ALREADY_USED"});
        }
        if (!plainWorkerMode || !preservePendingDeliveries || !objective || objective.length > 16_000
          || !req.body?.startTab || !Number.isSafeInteger(req.body.startTab.tabId)
          || !/^[a-f0-9-]{36}$/iu.test(req.body.startTab.documentId ?? "")) {
          return res.status(400).json({code:"TODO_PRE_DISPATCH_RECOVERY_INPUT_INVALID"});
        }
        const candidate = await verifyPreDispatchLiveTodoRecovery(plainRunRoot, runId, {
          objective, tasks:(await inspectPreDispatchLiveTodoRecovery(plainRunRoot, runId))?.ledger.todos
            ?.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria})),
        });
        if (!candidate || previous?.runId !== runId) return res.status(409).json({code:"TODO_PRE_DISPATCH_RECOVERY_NOT_VERIFIED"});
        const selectedProvider = webConversationProvider(candidate.run?.provider ?? CHATGPT_WEB_PROVIDER.provider);
        const selectedWeb = selectedProvider && workerSession(selectedProvider.provider);
        if (!selectedWeb || (req.body?.provider !== undefined && req.body.provider !== selectedProvider.provider))
          return res.status(409).json({code:"WORKER_PROVIDER_MISMATCH"});
        const workspace = await realpath(runtimeConfig.workspace).catch(() => null);
        if (!workspace) return res.status(409).json({code:"INVALID_PLAIN_WORKER_PROJECT"});
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({code:"EXTENSION_NOT_AUTHENTICATED"});
        let startTabs;
        try { startTabs = validatePlainStartTabs({JUDGE:req.body.startTab}, "JUDGE_THEN_CRITIC", selectedProvider); }
        catch (error) { return res.status(400).json({code:error.code}); }
        let verifiedStartTabs;
        try {
          const snapshot = await collectPlainTabDiagnostics(startTabs.JUDGE);
          verifiedStartTabs = verifyPlainStartTabs(snapshot, startTabs, "JUDGE");
        } catch (error) {
          return res.status(409).json({code:error.code ?? "PLAIN_START_TAB_NOT_VERIFIED", failedChecks:error.failedChecks});
        }
        const live = await getLiveRuntime();
        if (runtime.plainWorkerRun?.status === "RUNNING" || runtime.plainContinuationStarting || plainContinuationBlocked({
          operationBusy:webOperationBusy(live, 1) || plainTodoRecoveryStartsInFlight.size > 1,
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
          safeTargetVerified:Boolean(verifiedStartTabs),
        })) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
        const run = candidate.run;
        run.status = "RUNNING";
        run.evidenceStatus = "PENDING";
        run.recoveredFromError = run.error;
        delete run.error;
        run.startTabs = {JUDGE:req.body.startTab};
        run.todoPreDispatchRecovery = {attempt:1, status:"STARTED", startedAt:new Date().toISOString(), requestFingerprint:recoveryFingerprint};
        await savePlainRun(plainRunRoot, run);
        runtime.plainWorkerRun = run;
        runtime.freshPlainRun = run;
        const directory = plainRunDirectory(plainRunRoot, runId);
        const todoTasks = candidate.ledger.todos.map(({ownerRole, title, acceptanceCriteria}) => ({ownerRole, title, acceptanceCriteria}));
        runPlainWorkerLoop({web:selectedWeb, config:{...runtimeConfig, workspace}, objective, reviewerOrder:"JUDGE_THEN_CRITIC",
          startTabs:run.startTabs, todoTasks,
          verifyStartTab:async (selected, binding) => {
            const target = {...(selected ?? {}), tabId:binding.tabId, documentId:binding.documentId, conversationUrl:binding.conversationUrl};
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Selected review tab binding changed."), {code:"PLAIN_START_TAB_CHANGED"});
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          }, directory, runId,
        }).then(async result => {
          if (result?.todoStatus === "BLOCKED") {
            run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = `TODO_${result.todoReasonCode}`;
            run.todoPreDispatchRecovery.status = "FAILED";
          } else {
            run.status = "COMPLETED"; run.evidenceStatus = "VERIFIED";
            run.todoPreDispatchRecovery.status = "COMPLETED";
          }
          run.todoTerminalReason = result?.todoReasonCode ?? null;
          await savePlainRun(plainRunRoot, run);
        }, async error => {
          console.error("[bridge:plain-worker-recovery]", error);
          run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = error.code ?? "PLAIN_WORKER_FAILED";
          run.todoPreDispatchRecovery.status = "FAILED";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => console.error("[bridge:plain-worker-recovery-save]", error));
        return res.status(202).json({run:{...run, turns:[]}, resumed:true});
      } catch (error) {
        console.error("[bridge:plain-worker-recovery-preflight]", error);
        return res.status(500).json({code:error.code ?? "TODO_PRE_DISPATCH_RECOVERY_FAILED"});
      } finally {
        plainTodoRecoveryStartsInFlight.delete(runId);
      }
    });
    app.post("/api/plain-worker-loop/:runId/cross-review", requireDashboardMutation, async (req, res) => {
      const sourceRunId = req.params.runId;
      const { startTab, evidence } = req.body ?? {};
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({ code:"DELIVERY_PRESERVATION_REQUIRED" });
      if (!/^plain_[a-f0-9-]{36}$/u.test(sourceRunId) || typeof evidence !== "string" || !evidence.trim()
        || Buffer.byteLength(evidence) > 32_000) return res.status(400).json({ code:"INVALID_PLAIN_CROSS_REVIEW" });
      let target;
      try { target = validatePlainStartTabs({ CRITIC:startTab }, "CRITIC_INDEPENDENT_FIRST").CRITIC; }
      catch (error) { return res.status(400).json({ code:error.code }); }
      if (runtime.plainContinuationStarting || runtime.plainWorkerRun?.status === "RUNNING") {
        return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
      }
      runtime.plainContinuationStarting = true;
      try {
        const digest = createHash("sha256").update(`cross-review:${sourceRunId}`).digest("hex").slice(0, 32);
        const runId = `plain_${digest.replace(/^(........)(....)(....)(....)(............)$/u, "$1-$2-$3-$4-$5")}`;
        const existing = await readPlainRun(plainRunRoot, runId);
        if (existing) return res.status(200).json({ runId, status:existing.status, evidenceStatus:existing.evidenceStatus });
        const source = await readPlainCrossReviewSource(plainRunRoot, sourceRunId);
        if (!source) return res.status(409).json({ code:"PLAIN_CROSS_REVIEW_SOURCE_UNVERIFIED" });
        const selectedProvider = webConversationProvider(source?.provider ?? CHATGPT_WEB_PROVIDER.provider);
        const selectedWeb = selectedProvider && workerSession(selectedProvider.provider);
        if (!selectedWeb || (req.body?.provider !== undefined && req.body.provider !== selectedProvider.provider))
          return res.status(409).json({code:"WORKER_PROVIDER_MISMATCH"});
        target.conversationUrl = selectedProvider.rootUrl;
        if (source.replies.reduce((sum, x) => sum + Buffer.byteLength(x.received), Buffer.byteLength(evidence)) > 125_000) {
          return res.status(400).json({ code:"PLAIN_CROSS_REVIEW_INPUT_TOO_LARGE" });
        }
        if (!extensionTransport?.authenticated) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
        const live = await getLiveRuntime();
        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);
        if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1),
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {
          return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
        }
        const run = { runId, provider:selectedProvider.provider, status:"RUNNING", evidenceStatus:"PENDING", crossReviewSourceRunId:sourceRunId,
          expectedDiff:{ utf8Bytes:source.diffBytes.length, sha256:source.worker.diffSha256.replace(/^sha256:/u, "") },
          startedAt:new Date().toISOString() };
        await savePlainRun(plainRunRoot, run);
        runtime.plainWorkerRun = runtime.freshPlainRun = run;
        runPlainCrossReview({ web:selectedWeb, directory:plainRunDirectory(plainRunRoot, runId), runId, source,
          startTab:target, coverageContract:evidence.trim(),
          verifyStartTab:async (_selected, binding) => {
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Cross-review tab changed."), { code:"PLAIN_START_TAB_CHANGED" });
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          },
        }).then(() => { run.status = "COMPLETED"; run.evidenceStatus = "VERIFIED"; }, error => {
          run.status = "FAILED"; run.evidenceStatus = "INCOMPLETE"; run.error = error.code ?? "PLAIN_CROSS_REVIEW_FAILED";
        }).then(() => savePlainRun(plainRunRoot, run))
          .catch(error => console.error("[bridge:plain-cross-review]", error));
        return res.status(202).json({ runId, status:run.status });
      } catch (error) {
        return res.status(409).json({ code:error.code ?? "PLAIN_CROSS_REVIEW_FAILED" });
      } finally { runtime.plainContinuationStarting = false; }
    });
    app.post("/api/plain-worker-loop/:runId/critic-continuation", requireCriticContinuationMutation, async (req, res) => {
      const { runId } = req.params;
      const { judgeTurnId, independent = false, startTab } = req.body ?? {};
      if (typeof independent !== "boolean" || (startTab !== undefined && (!Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
        || !/^[a-f0-9-]{36}$/u.test(startTab.documentId ?? ""))) || (independent && !startTab)) {
        return res.status(400).json({ code:"INVALID_CRITIC_START_TAB" });
      }

      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || typeof judgeTurnId !== "string"
        || !/^plain_turn_[0-9a-f-]{36}$/u.test(judgeTurnId)) return res.status(400).json({ code:"INVALID_CRITIC_CONTINUATION" });
      let ownsStart = false;
      let launched = false;
      let criticTurnId = null;
      let phase = "READ_RUN";
      const log = (event, code = null) => console.info("[bridge:plain-critic-continuation]", JSON.stringify({
        event, phase, runId, judgeTurnId, criticTurnId, code,
      }));
      const reject = (status, code, detail = {}) => {
        log("REJECTED", code);
        return res.status(status).json({ code, ...detail });
      };
      try {
        const run = await readPlainRun(plainRunRoot, runId);
        if (!run || run.status === "INVALID") return reject(404, "PLAIN_RUN_NOT_FOUND");
        const selectedProvider = webConversationProvider(run?.provider ?? CHATGPT_WEB_PROVIDER.provider);
        const selectedWeb = selectedProvider && workerSession(selectedProvider.provider);
        if (!selectedWeb || (req.body?.provider !== undefined && req.body.provider !== selectedProvider.provider))
          return res.status(409).json({code:"WORKER_PROVIDER_MISMATCH"});
        const target = startTab ? { tabId:startTab.tabId, documentId:startTab.documentId, conversationUrl:selectedProvider.rootUrl } : null;
        const existing = run.criticContinuation;
        criticTurnId = existing?.criticTurnId ?? null;
        const retryContinuation = retryablePreDispatchCriticContinuation(run, judgeTurnId, independent);
        if (existing) {
          if (existing.judgeTurnId !== judgeTurnId || Boolean(existing.independent) !== independent) {
            return reject(409, "CRITIC_CONTINUATION_CONFLICT");
          }
          if (existing.status === "COMPLETED") {
            log("REUSED_COMPLETION");
            return res.status(200).json({ continuation:existing });
          }
          if (!retryContinuation) return reject(409, "CRITIC_CONTINUATION_UNCERTAIN", { continuation:existing });
        }
        if (runtime.plainWorkerRun?.status === "RUNNING" || runtime.plainContinuationStarting) {
          return reject(409, "PLAIN_WORKER_BUSY");
        }
        runtime.plainContinuationStarting = true;
        ownsStart = true;
        phase = "VERIFY_JUDGE_CHECKPOINT";
        if (run.status !== "FAILED") return reject(409, "PLAIN_RUN_NOT_FAILED");
        const checkpoint = await readAcknowledgedJudgeCheckpoint(plainRunRoot, runId, judgeTurnId);
        if (!checkpoint) return reject(409, "PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE");
        log("VERIFIED");
        phase = "PREFLIGHT";
        if (!extensionTransport?.authenticated || !webSession) return reject(409, "EXTENSION_NOT_AUTHENTICATED");
        const live = await getLiveRuntime();
        if (target) verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);
        if (plainContinuationBlocked({operationBusy:webOperationBusy(live, 1),
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:Boolean(target)})) {
          return reject(409, "PLAIN_WORKER_BUSY", { message:"기존 작업 또는 전송이 진행 중입니다." });
        }
        /** @type {any} */
        const continuation = retryContinuation ?? { judgeTurnId, criticTurnId:`plain_turn_${randomUUID()}` };
        criticTurnId = continuation.criticTurnId;
        continuation.status = "RUNNING";
        delete continuation.error;
        continuation.startedAt = new Date().toISOString();
        if (independent) continuation.startTab = target;
        else if (target) continuation.criticStartTab = target;
        continuation.diffSha256 = checkpoint.diffSha256;
        run.criticContinuation = continuation;
        phase = "SAVE_RUNNING";
        await savePlainRun(plainRunRoot, run);
        const directory = plainRunDirectory(plainRunRoot, runId);
        runtime.plainWorkerRun = { runId, status:"RUNNING", judgeTurnId, criticTurnId:continuation.criticTurnId };
        launched = true;
        phase = "EXECUTE";
        log(retryContinuation ? "RESUMED" : "STARTED");
        runPlainCriticContinuation({ web:selectedWeb, config:runtimeConfig, checkpoint,
          directory, runId, judgeTurnId, independent, startTab:target, criticTurnId:continuation.criticTurnId,
          onTurn:turn => {
            console.info("[bridge:plain-critic-continuation-turn]", JSON.stringify({
              runId, judgeTurnId, criticTurnId, role:turn.role, turnId:turn.turnId, sessionId:turn.sessionId,
              receipt:turn.receipt ?? "WORKER_RESPONSE_SAVED", stage:turn.stage, code:turn.code,
              status:turn.status, reason:turn.reason, diffSha256:turn.diffSha256,
            }));
          },
          verifyStartTab:target ? async selected => {
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(selected), selected);
          } : undefined }).then(async result => {
          continuation.status = "COMPLETED";
          continuation.completedAt = new Date().toISOString();
          continuation.criticAnswerSha256 = createHash("sha256").update(result.critic).digest("hex");
          if (!independent) {
            run.status = "COMPLETED";
            run.evidenceStatus = "VERIFIED";
            delete run.error;
          }
          run.evidenceStatus = "VERIFIED";
          phase = "SAVE_COMPLETION";
          await savePlainRun(plainRunRoot, run);
          log("COMPLETED");
        }, async error => {
          continuation.status = "UNCONFIRMED";
          continuation.error = error.code ?? "CRITIC_CONTINUATION_UNCONFIRMED";
          log("FAILED", continuation.error);
          phase = "SAVE_FAILURE";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => log("FAILED", error.code ?? "CRITIC_CONTINUATION_SAVE_FAILED"))
          .finally(() => { runtime.plainWorkerRun = null; });
        return res.status(202).json({ continuation });
      } catch (error) {
        return reject(500, error.code ?? "CRITIC_CONTINUATION_FAILED");
      } finally {
        if (ownsStart) runtime.plainContinuationStarting = false;
        if (ownsStart && !launched) runtime.plainWorkerRun = null;
      }
    });
    app.post("/api/plain-worker-loop/:runId/initial-judge-recovery", requireCriticContinuationMutation, async (req, res) => {
      if (!plainWorkerMode || !preservePendingDeliveries) return res.status(409).json({code:"DELIVERY_PRESERVATION_REQUIRED"});
      const { runId } = req.params;
      const { turnId, startTab } = req.body ?? {};
      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || !/^plain_turn_[0-9a-f-]{36}$/u.test(turnId ?? "")
        || !Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
        || !/^[a-f0-9-]{36}$/u.test(startTab.documentId ?? "")) {
        return res.status(400).json({code:"INVALID_INITIAL_JUDGE_RECOVERY"});
      }
      if (runtime.plainContinuationStarting || runtime.plainWorkerRun?.status === "RUNNING") {
        return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
      }
      runtime.plainContinuationStarting = true;
      try {
        const saved = await readPlainRun(plainRunRoot, runId);
        const selectedProvider = webConversationProvider(saved?.provider ?? CHATGPT_WEB_PROVIDER.provider);
        const selectedWeb = selectedProvider && workerSession(selectedProvider.provider);
        if (!selectedWeb || (req.body?.provider !== undefined && req.body.provider !== selectedProvider.provider))
          return res.status(409).json({code:"WORKER_PROVIDER_MISMATCH"});
        const previousRecovery = saved?.firstJudgeRecovery;
        const retryingSafeBindFailure = previousRecovery?.turnId === turnId
          && previousRecovery.status === "RECOVERY_REQUIRED"
          && previousRecovery.error === "PREPARATION_TAB_OWNERSHIP_BIND_FAILED"
          && (previousRecovery.attempt ?? 1) === 1;
        if (previousRecovery?.turnId === turnId && !retryingSafeBindFailure) {
          return res.status(200).json({recovery:saved.firstJudgeRecovery});
        }
        const checkpoint = await readInitialJudgeRecovery(plainRunRoot, runId, turnId);
        if (!checkpoint) return res.status(409).json({code:"INITIAL_JUDGE_NOT_DISPATCHED_UNVERIFIED"});
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({code:"EXTENSION_NOT_AUTHENTICATED"});
        const target = {tabId:startTab.tabId, documentId:startTab.documentId, conversationUrl:selectedProvider.rootUrl};
        const { dispatch, run } = checkpoint;
        if (target.tabId === dispatch.tabId || target.documentId === dispatch.documentId) {
          return res.status(409).json({code:"INITIAL_JUDGE_FRESH_DOCUMENT_REQUIRED"});
        }
        if (webOperationBusy(await getLiveRuntime(), 1)) return res.status(409).json({code:"PLAIN_WORKER_BUSY"});
        const collect = async candidate => {
          const snapshot = await collectPlainTabDiagnostics(candidate);
          const delivery = snapshot.delivery;
          if (delivery?.scopedDeliveriesTruncated !== false || delivery?.currentDeliveryId !== null
            || delivery.lastAcknowledgedDelivery?.deliveryId === turnId || delivery.lastDeliveryDiscard?.deliveryId === turnId
            || delivery.scopedDeliveries?.some(owner => owner?.deliveryId === turnId || owner?.runId === runId
              || owner?.sessionId === dispatch.sessionId || owner?.tabId === dispatch.tabId)) {
            throw Object.assign(new Error("The original Judge ownership could not be excluded."), {code:"INITIAL_JUDGE_OWNERSHIP_UNVERIFIED"});
          }
          return snapshot;
        };
        verifyPlainStartTab(await collect(target), target);
        const recovery = { turnId, startTab:target, status:"RUNNING", attempt:retryingSafeBindFailure ? 2 : 1,
          ...(retryingSafeBindFailure ? { previousAttempt:{ startTab:previousRecovery.startTab,
            startedAt:previousRecovery.startedAt, error:previousRecovery.error } } : {}),
          startedAt:new Date().toISOString() };
        const { turns, ...metadata } = run;
        const state = { ...metadata, firstJudgeRecovery:recovery };
        await savePlainRun(plainRunRoot, state);
        runtime.plainWorkerRun = {runId, status:"RUNNING", judgeTurnId:turnId};
        runInitialJudgeRecovery({web:selectedWeb, config:runtimeConfig, directory:plainRunDirectory(plainRunRoot, runId),
          checkpoint, startTab:target, verifyStartTab:async candidate => {
            await waitForFocusedPlainStartTab(() => candidate.tabId === target.tabId
              ? collect(candidate) : collectPlainTabDiagnostics(candidate), candidate);
          }, onTurn:turn => {
            if (runtime.plainWorkerRun?.runId !== runId || !["DISPATCH_PENDING", "REBOUND_DISPATCH_PENDING"].includes(turn.receipt)) return;
            if (turn.role === "JUDGE") runtime.plainWorkerRun.judgeTurnId = turn.turnId;
            if (turn.role === "CRITIC") runtime.plainWorkerRun.criticTurnId = turn.turnId;
          } }).then(async () => {
            recovery.status = "COMPLETED";
            state.status = "COMPLETED";
            state.evidenceStatus = "VERIFIED";
            delete state.error;
            await savePlainRun(plainRunRoot, state);
          }, async error => {
            recovery.status = "RECOVERY_REQUIRED";
            Object.assign(recovery, {error:error.code ?? "INITIAL_JUDGE_RECOVERY_FAILED"});
            await savePlainRun(plainRunRoot, state);
          }).catch(error => console.error("[bridge:initial-judge-recovery-save]", error))
          .finally(() => { runtime.plainWorkerRun = null; });
        return res.status(202).json({recovery});
      } catch (error) {
        return res.status(409).json({code:error.code ?? "INITIAL_JUDGE_RECOVERY_UNAVAILABLE", failedChecks:error.failedChecks});
      } finally {
        runtime.plainContinuationStarting = false;
      }
    });
    app.post("/api/plain-worker-loop/:runId/judge-continuation", requireCriticContinuationMutation, async (req, res) => {
      const { runId } = req.params;
      const { failedJudgeTurnId, startTab, coverageContract } = req.body ?? {};
      const judgeOnly = failedJudgeTurnId === null;
      if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || (!judgeOnly
        && (typeof failedJudgeTurnId !== "string" || !/^plain_turn_[0-9a-f-]{36}$/u.test(failedJudgeTurnId)))
        || (startTab !== undefined && (!Number.isSafeInteger(startTab?.tabId) || startTab.tabId < 0
          || !/^[a-f0-9-]{36}$/iu.test(startTab?.documentId ?? "")))) return res.status(400).json({ code:"INVALID_JUDGE_CONTINUATION" });
      let ownsStart = false;
      let launched = false;
      try {
        const run = await readPlainRun(plainRunRoot, runId);
        if (!run || run.status === "INVALID") return res.status(404).json({ code:"PLAIN_RUN_NOT_FOUND" });
        const selectedProvider = webConversationProvider(run?.provider ?? CHATGPT_WEB_PROVIDER.provider);
        const selectedWeb = selectedProvider && workerSession(selectedProvider.provider);
        if (!selectedWeb || (req.body?.provider !== undefined && req.body.provider !== selectedProvider.provider))
          return res.status(409).json({code:"WORKER_PROVIDER_MISMATCH"});
        let sharedCoverage;
        if (judgeOnly) {
          try { sharedCoverage = validatePlainCoverageContract(coverageContract, run.reviewerOrder, Boolean(run.expectedDiff)); }
          catch (error) { return res.status(400).json({ code:error.code ?? "PLAIN_COVERAGE_INVALID" }); }
          const coverageHash = sharedCoverage ? createHash("sha256").update(sharedCoverage).digest("hex") : null;
          if (coverageHash !== (run.coverageContractSha256 ?? null)) {
            return res.status(409).json({ code:"PLAIN_COVERAGE_MISMATCH" });
          }
        }
        const existing = run.judgeContinuation;
        if (existing) {
          if (existing.failedJudgeTurnId !== failedJudgeTurnId) return res.status(409).json({ code:"JUDGE_CONTINUATION_CONFLICT" });
          if (startTab && existing.startTab && (startTab.tabId !== existing.startTab.tabId
            || startTab.documentId !== existing.startTab.documentId)) return res.status(409).json({ code:"JUDGE_CONTINUATION_TAB_CONFLICT" });
          if (judgeOnly && run.reconciledFromJournal && run.status === "COMPLETED" && run.evidenceStatus === "VERIFIED") {
            return res.status(200).json({ continuation:existing });
          }
          if (runtime.plainWorkerRun?.runId === runId && runtime.plainWorkerRun.status === "RUNNING") {
            return res.status(202).json({ continuation:existing });
          }
        }
        if (runtime.plainWorkerRun?.status === "RUNNING" || runtime.plainContinuationStarting) return res.status(409).json({ code:"PLAIN_WORKER_BUSY" });
        runtime.plainContinuationStarting = true;
        ownsStart = true;
        if (run.status !== "FAILED") return res.status(409).json({ code:"PLAIN_RUN_NOT_FAILED" });
        let continuation = existing ?? null;
        let checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        if (!checkpoint) return res.status(409).json({ code:"PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE" });
        if (existing?.status === "COMPLETED") {
          const validCompletion = checkpoint.judgeMode === "ACKNOWLEDGED"
            && existing.judgeAnswerSha256 === createHash("sha256").update(checkpoint.judgeAnswer).digest("hex")
            && (judgeOnly || (run.evidenceStatus === "VERIFIED" && checkpoint.crossMode === "ACKNOWLEDGED"
              && existing.crossReviewAnswerSha256 === createHash("sha256").update(checkpoint.crossReviewAnswer).digest("hex")));
          if (!validCompletion) return res.status(409).json({ code:"JUDGE_CONTINUATION_EVIDENCE_UNVERIFIED" });
          return res.status(200).json({ continuation:existing });
        }
        if (!judgeOnly && checkpoint.judgeMode === "NOT_DISPATCHED" && continuation) {
          continuation.priorJudgeTurnIds = [...(continuation.priorJudgeTurnIds ?? []), continuation.judgeTurnId];
          continuation.judgeTurnId = `plain_turn_${randomUUID()}`;
          checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        }
        if (checkpoint.crossMode === "NOT_DISPATCHED" && continuation) {
          continuation.priorCrossReviewTurnIds = [...(continuation.priorCrossReviewTurnIds ?? []), continuation.crossReviewTurnId];
          continuation.crossReviewTurnId = `plain_turn_${randomUUID()}`;
          checkpoint = await readAcknowledgedCriticCheckpoint(plainRunRoot, runId, failedJudgeTurnId, continuation);
        }
        if (!checkpoint) return res.status(409).json({ code:"PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE" });
        if (!extensionTransport?.authenticated || !webSession) return res.status(409).json({ code:"EXTENSION_NOT_AUTHENTICATED" });
        const live = await getLiveRuntime();
        const criticStartTab = checkpoint.criticBinding.tabId !== null && checkpoint.criticBinding.documentId
          ? { tabId:checkpoint.criticBinding.tabId, documentId:checkpoint.criticBinding.documentId,
            conversationUrl:checkpoint.criticBinding.conversationUrl, conversationId:checkpoint.criticBinding.conversationId }
          : null;
        if (existing?.criticStartTab && criticStartTab && (existing.criticStartTab.tabId !== criticStartTab.tabId
          || existing.criticStartTab.documentId !== criticStartTab.documentId
          || existing.criticStartTab.conversationUrl !== criticStartTab.conversationUrl
          || existing.criticStartTab.conversationId !== criticStartTab.conversationId)) {
          return res.status(409).json({ code:"JUDGE_CONTINUATION_CRITIC_TAB_CONFLICT" });
        }
        const verifyJudgeTarget = Boolean(startTab && (checkpoint.judgeMode === "NOT_DISPATCHED" || (judgeOnly && checkpoint.judgeMode === "READY"))
          && verifyPlainStartTab(await collectPlainTabDiagnostics(startTab), startTab));
        const verifyCriticTarget = Boolean(!judgeOnly && checkpoint.judgeMode === "ACKNOWLEDGED"
          && ["READY", "NOT_DISPATCHED"].includes(checkpoint.crossMode) && criticStartTab
          && verifyPlainStartTab(await collectPlainTabDiagnostics(criticStartTab), criticStartTab));
        if (judgeOnly && checkpoint.judgeMode === "READY" && !verifyJudgeTarget) {
          return res.status(409).json({ code:"PLAIN_START_TAB_NOT_VERIFIED" });
        }
        const operationBusy = webOperationBusy(live, 1);
        const pendingJudge = judgeOnly && checkpoint.pendingJudge;
        let verifyJudgeRecovery = false;
        if (!operationBusy && pendingJudge) {
          const observed = await selectedWeb.inspectDelivery();
          const completed = observed.completedDelivery;
          const bound = completed?.binding;
          verifyJudgeRecovery = observed.currentDeliveryId === pendingJudge.turnId
            && observed.runId === runId && observed.sessionId === pendingJudge.sessionId
            && observed.extensionBusy === false && observed.pageBusy === false && observed.generating === false
            && completed?.turnId === pendingJudge.turnId && bound?.runId === runId
            && bound.sessionId === pendingJudge.sessionId && bound.tabId === pendingJudge.tabId
            && bound.documentId === pendingJudge.documentId && bound.frameId === pendingJudge.frameId
            && Boolean(bound.conversationId) && bound.conversationUrl === observed.conversationUrl
            && !observed.scopedDeliveries?.some(owner => owner.runId === runId || owner.sessionId === pendingJudge.sessionId
              || owner.tabId === pendingJudge.tabId || owner.documentId === pendingJudge.documentId);
        }
        if (plainContinuationBlocked({ operationBusy,
          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)),
          safeTargetVerified:verifyJudgeTarget || verifyCriticTarget || verifyJudgeRecovery || (judgeOnly && checkpoint.judgeMode === "ACKNOWLEDGED") })) {
          return res.status(409).json({ code:"PLAIN_WORKER_BUSY", message:"기존 작업 또는 전송이 진행 중입니다." });
        }
        continuation ??= { status:"RUNNING", phase:"JUDGE", failedJudgeTurnId,
          judgeTurnId:`plain_turn_${randomUUID()}`, crossReviewTurnId:`plain_turn_${randomUUID()}`,
          diffSha256:checkpoint.diffSha256, startedAt:new Date().toISOString() };
        if (startTab) continuation.startTab = startTab;
        if (criticStartTab) continuation.criticStartTab = criticStartTab;
        continuation.status = "RUNNING";
        continuation.phase = checkpoint.crossMode === "ACKNOWLEDGED" ? "COMPLETED"
          : checkpoint.crossMode === "UNCERTAIN" || checkpoint.crossMode === "RESPONSE_SAVED" ? "CROSS_REVIEW_RECOVERY"
          : checkpoint.judgeMode === "ACKNOWLEDGED" ? "CROSS_REVIEW"
          : checkpoint.judgeMode === "UNCERTAIN" || checkpoint.judgeMode === "RESPONSE_SAVED" ? "JUDGE_RECOVERY" : "JUDGE";
        continuation.updatedAt = new Date().toISOString();
        continuation.error = undefined;
        run.judgeContinuation = continuation;
        await savePlainRun(plainRunRoot, run);
        if (checkpoint.judgeMode === "ACKNOWLEDGED" && (judgeOnly || checkpoint.crossMode === "ACKNOWLEDGED")) {
          continuation.status = "COMPLETED";
          continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "COMPLETED";
          continuation.judgeAnswerSha256 = createHash("sha256").update(checkpoint.judgeAnswer).digest("hex");
          if (!judgeOnly) run.evidenceStatus = "VERIFIED";
          await savePlainRun(plainRunRoot, run);
          return res.status(200).json({ continuation });
        }
        const directory = plainRunDirectory(plainRunRoot, runId);
        runtime.plainWorkerRun = { runId, status:"RUNNING", ...(judgeOnly ? {judgeTurnId:continuation.judgeTurnId} : {}) };
        launched = true;
        runPlainJudgeContinuation({ web:selectedWeb, directory, runId, continuation, coverageContract:sharedCoverage,
          verifyStartTab:async (target, binding) => {
            if (binding.tabId !== target.tabId || binding.documentId !== target.documentId) {
              throw Object.assign(new Error("Selected review tab binding changed."), { code:"PLAIN_START_TAB_CHANGED" });
            }
            await waitForFocusedPlainStartTab(() => collectPlainTabDiagnostics(target), target);
          }, onTurn:async turn => {
          if (turn.role === "JUDGE" && turn.receipt === "DISPATCH_PENDING") continuation.phase = "JUDGE_DISPATCHED";
          else if (turn.role === "JUDGE" && turn.receipt === "ACK_CONFIRMED") continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "CROSS_REVIEW";
          else if (turn.role === "CRITIC" && turn.turnId === continuation.crossReviewTurnId
            && turn.receipt === "DISPATCH_PENDING") continuation.phase = "CROSS_REVIEW_DISPATCHED";
          else if (turn.role === "CRITIC" && turn.turnId === continuation.crossReviewTurnId
            && turn.receipt === "ACK_CONFIRMED") continuation.phase = "COMPLETED";
          continuation.updatedAt = new Date().toISOString();
          await savePlainRun(plainRunRoot, run);
        } }).then(async result => {
          continuation.status = "COMPLETED";
          continuation.phase = judgeOnly ? "JUDGE_ACKNOWLEDGED" : "COMPLETED";
          continuation.completedAt = new Date().toISOString();
          continuation.judgeAnswerSha256 = createHash("sha256").update(result.judge).digest("hex");
          if (!judgeOnly) {
            continuation.crossReviewAnswerSha256 = createHash("sha256").update(result.critic).digest("hex");
            run.evidenceStatus = "VERIFIED";
          }
          await savePlainRun(plainRunRoot, run);
        }, async error => {
          continuation.status = "UNCONFIRMED";
          continuation.error = error.code ?? "JUDGE_CONTINUATION_UNCONFIRMED";
          await savePlainRun(plainRunRoot, run);
        }).catch(error => console.error("[bridge:plain-judge-continuation-save]", error))
          .finally(() => { runtime.plainWorkerRun = null; });
        return res.status(202).json({ continuation });
      } catch (error) {
        console.error("[bridge:plain-judge-continuation]", error);
        const status = error.code?.startsWith("PLAIN_START_TAB_") ? 409 : 500;
        return res.status(status).json({ code:error.code ?? "JUDGE_CONTINUATION_FAILED" });
      } finally {
        if (ownsStart) runtime.plainContinuationStarting = false;
        if (ownsStart && !launched) runtime.plainWorkerRun = null;
      }
    });
  }
}
