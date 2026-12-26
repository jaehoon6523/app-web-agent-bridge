import { stageBlindInput } from "./blind-input.js";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ArtifactStore } from "../evidence/artifact-store.js";
import { GitChangeWorkspace } from "../repository/git-change-workspace.js";
import { createCodeChangeWorker } from "../runtime/code-change-worker.js";
import { runPlainRoleLoop } from "./plain-role-loop.js";
import { createPlainTodoExecution } from "./plain-todo-execution.js";
import { plainDiffHashMatches, readAcknowledgedCriticCheckpoint, readAcknowledgedJudgeCheckpoint } from "../plain-run-history.js";

export async function runPlainWorkerLoop({ blindInput = undefined, web, config, objective, directory, runId, onTurn = undefined, reviewerOrder, expectedDiff = undefined, startTabs, verifyStartTab, coverageContract = undefined, reusedDiff = undefined, independentOnly = false, todoTasks, outcome = undefined }) {
  await mkdir(directory, { recursive: true });
  const transcript = path.join(directory, "transcript.jsonl");
  const record = async turn => {
    await appendFile(transcript, JSON.stringify(turn) + "\n", { flush: true });
    outcome?.event("TRANSCRIPT_APPENDED", turn);
    onTurn?.(turn);
  };
  if (todoTasks !== undefined && (reusedDiff || independentOnly || reviewerOrder === "CRITIC_INDEPENDENT_FIRST")) {
    throw Object.assign(new Error("Live TODO execution requires a fresh standard Worker Run."), {code:"TODO_LIVE_RUN_INVALID"});
  }
  const todoExecution = todoTasks === undefined ? undefined
    : await createPlainTodoExecution(path.dirname(directory), runId, objective, todoTasks);
  const options = { outcome, reviewerOrder, blindInput,
    onAmbiguity:entry=>appendFile(path.join(directory,"turn-boundaries.jsonl"),JSON.stringify(entry)+"\n",{flush:true}), expectedDiff, startTabs, verifyStartTab, coverageContract, independentOnly, todoExecution };
  if (reusedDiff) {
    const { worker, diffBytes } = reusedDiff;
    return runPlainRoleLoop(web, objective, record, async ({ text }) => {
      await writeFile(path.join(directory, `${worker.turnId}.diff`), diffBytes, { flag:"wx" });
      await record({ ...worker, ...(reusedDiff.subset ? { sent:text, answer:"Verified subset of the saved source snapshot." } : {}),
        runId, sourceRunId:worker.runId, receipt:"DIFF_REUSED" });
      return { received:worker.answer, diff:diffBytes.toString("utf8"), diffBytes, diffSha256:worker.diffSha256 };
    }, runId, options);
  }
  const artifacts = new ArtifactStore(path.join(directory, "artifacts"));
  const workspace = GitChangeWorkspace.create({ targetRoot: blindInput ? stageBlindInput(directory, blindInput) : config.workspace,
    workspaceRoot: path.join(directory, "worktree"), artifactStore: artifacts });
  let threadId;
  let worker;
  let independentReviewsAcknowledged = false;
  let stage = "WORKER_CREATE", failed = false;
  try {
    if (blindInput && !(await readFile(path.join(workspace.root,"review.diff"))).equals(blindInput.bytes)) {
      throw Object.assign(new Error("Worker checkout differs from frozen input."),{code:"BLIND_INPUT_MISMATCH"});
    }
    worker = await createCodeChangeWorker({ workspace, executablePath: config.codex.executablePath,
      authPathKeys: config.codex.authPathKeys, approvalPolicy: "never", model: config.codeWorker.model,
      persistThreadId: async binding => {
        await writeFile(path.join(directory, "worker-thread.json"), JSON.stringify(binding), { flag: "wx" });
        threadId = binding.threadId;
      },
      persistCapture: async ({ turnId, capture }) =>
        writeFile(path.join(directory, `${turnId}.diff`), blindInput?.bytes ?? artifacts.read(capture.artifact.sha256), { flag: "wx" }),
    });
    stage = "WORKER_START";
    await worker.start();
    stage = "";
    const result = await runPlainRoleLoop(web, objective, record, async ({ runId, text, initial }) => {
      stage = "WORKER_SUBMIT";
      const handle = await worker.submitTurn({ text });
      stage = "WORKER_COMPLETION";
      const result = await handle.completion;
      stage = "WORKER_RESULT";
      if (!threadId || result.threadId !== threadId) throw new Error("Worker thread changed.");
      const answer = result.text;
      if (typeof answer !== "string" || !answer.trim()) throw new Error("Worker returned no response text.");
      stage = "WORKER_DIFF_READ";
      const readPatch = () => artifacts.read(result.capture.artifact.sha256);
      const patch = outcome ? outcome.sync("Diff읽기", readPatch) : readPatch();
      const diff = patch.toString("utf8");
      stage = "WORKER_TRANSCRIPT";
      await record({ role: "WORKER", runId, threadId, turnId: result.turnId, sent: text,
        received: answer, diffSha256: blindInput?.manifest.sha256 ?? result.capture.artifact.sha256,
        ...(blindInput ? {workerOutputSha256:result.capture.artifact.sha256, inputSource:"BLIND_SNAPSHOT"} : {}),
        changedFiles: result.capture.changedFiles });
      stage = "WORKER_DIFF_VALIDATION";
      if (!blindInput && initial && (!patch.length || !Buffer.from(diff).equals(patch))) {
        throw new Error("The Worker must produce a nonempty UTF-8 Git Diff.");
      }
      stage = "";
      const capture = result.capture;
      return { received: answer, diff, diffBytes:patch, diffSha256: capture.artifact.sha256, turnId:result.turnId };
    }, runId, options);
    independentReviewsAcknowledged = independentOnly;
    return result;
  } catch (error) {
    failed = true;
    if (stage && error instanceof Error && Object.isExtensible(error) && !("workerStage" in error)) {
      Object.assign(error,{workerStage:stage});
    }
    if (todoExecution) {
      const active = todoExecution.snapshot().execution.at(-1);
      const explicitlyUnsent = error.details?.dispatchStatus === "NOT_DISPATCHED"
        || error.details?.sendAttempted === false || error.details?.browserDispatchStarted === false;
      const reason = active?.role !== "WORKER" && active?.status === "STARTED" && !explicitlyUnsent
        ? "SUBMISSION_UNCERTAIN" : "EXECUTION_FAILED";
      await todoExecution.terminate(reason).catch(() => {});
    }
    throw error;
  } finally {
    try {
      await worker?.close();
    } catch (error) {
      if (failed) console.error("[bridge:plain-worker-cleanup]", error.code ?? "CLOSE_FAILED");
      else if (!independentReviewsAcknowledged || error.code !== "CODEX_TRANSPORT_CLOSED"
        || error.cause?.code !== "CHILD_CLOSE_DEADLINE") throw error;
      else await record({ runId, role:"WORKER", receipt:"WORKER_CLEANUP", status:"UNCONFIRMED",
        code:error.code, reason:error.cause.code });
    }
  }
}

/** @param {{web:any,config:any,directory:string,runId:string,judgeTurnId:string,checkpoint:NonNullable<Awaited<ReturnType<typeof readAcknowledgedJudgeCheckpoint>>>,onTurn?:(turn:any)=>void|Promise<void>,independent?:boolean,startTab?:any,verifyStartTab?:(tab:any,binding?:any)=>Promise<void>,criticTurnId?:string}} options */
export async function runPlainCriticContinuation({ web, config, directory, runId, judgeTurnId, checkpoint, onTurn = () => {}, independent, startTab, verifyStartTab, criticTurnId }) {
  if (checkpoint?.runId !== runId || checkpoint.turnId !== judgeTurnId) throw Object.assign(new Error("A verified acknowledged Judge checkpoint is required, with no prior Critic dispatch."), {
    code:"PLAIN_JUDGE_CHECKPOINT_UNAVAILABLE",
  });
  const transcript = path.join(directory, "transcript.jsonl");
  const record = async turn => {
    await appendFile(transcript, JSON.stringify(turn) + "\n", { flush:true });
    await onTurn?.(turn);
  };
  if (independent) return runPlainRoleLoop(web, checkpoint.objective, record, null, runId, { resumeCritic:checkpoint,
    independentCritic:true, startTabs:{ CRITIC:startTab }, turnIds:{ CRITIC:criticTurnId }, verifyStartTab });

  const original = checkpoint.worker;
  if (!config?.workspace || !config?.codex?.executablePath || !original?.threadId) {
    throw Object.assign(new Error("The saved Worker thread is unavailable for continuation."), { code:"PLAIN_WORKER_THREAD_UNAVAILABLE" });
  }
  const artifacts = new ArtifactStore(path.join(directory, "artifacts"));
  const workspace = new GitChangeWorkspace({ workspaceRoot:path.join(directory, "worktree"),
    baseCommit:GitChangeWorkspace.inspectTarget(config.workspace).head, artifactStore:artifacts, targetRoot:config.workspace });
  if (!plainDiffHashMatches(workspace.capture().artifact.sha256, checkpoint.diffSha256)) {
    throw Object.assign(new Error("The original worktree no longer matches its saved Diff."), { code:"PLAIN_WORKER_DIFF_CHANGED" });
  }
  const worker = await createCodeChangeWorker({ workspace, executablePath:config.codex.executablePath,
    authPathKeys:config.codex.authPathKeys, approvalPolicy:"never", model:config.codeWorker.model,
    persistThreadId:async binding => {
      if (binding.threadId !== original.threadId) throw new Error("Worker thread changed during continuation.");
    },
    persistCapture:async ({turnId, capture}) => writeFile(path.join(directory, `${turnId}.diff`),
      artifacts.read(capture.artifact.sha256), { flag:"wx" }),
  });
  try {
    await worker.resume({ threadId:original.threadId });
    return await runPlainRoleLoop(web, checkpoint.objective, record, async ({ text, initial }) => {
      if (initial) throw new Error("A continuation cannot restart implementation.");
      const result = await (await worker.submitTurn({ text })).completion;
      if (result.threadId !== original.threadId || typeof result.text !== "string" || !result.text.trim()) {
        throw new Error("The follow-up Worker response could not be bound.");
      }
      await record({ role:"WORKER", runId, threadId:result.threadId, turnId:result.turnId,
        sent:text, received:result.text, diffSha256:result.capture.artifact.sha256, changedFiles:result.capture.changedFiles });
      return { received:result.text, turnId:result.turnId };
    }, runId, { acknowledgedJudge:checkpoint,
      savedWorker:{ received:checkpoint.workerAnswer, diffBytes:checkpoint.diffBytes, diffSha256:checkpoint.diffSha256 },
      startTabs:{ CRITIC:startTab }, turnIds:{ CRITIC:criticTurnId }, verifyStartTab });
  } finally {
    await worker.close();
  }
}

/** @param {{web:any,directory:string,runId:string,continuation:any,onTurn?:(turn:any)=>void|Promise<void>,verifyStartTab?:(tab:any,binding?:any)=>Promise<void>,coverageContract?:any}} options */
export async function runPlainJudgeContinuation({ web, directory, runId, continuation, onTurn = () => {}, verifyStartTab, coverageContract }) {
  const checkpoint = await readAcknowledgedCriticCheckpoint(path.dirname(directory), runId,
    continuation.failedJudgeTurnId, continuation);
  if (!checkpoint) throw Object.assign(new Error("A verified acknowledged Critic checkpoint and a confirmed pre-dispatch Judge failure are required."), {
    code:"PLAIN_CRITIC_CHECKPOINT_UNAVAILABLE",
  });
  const transcript = path.join(directory, "transcript.jsonl");
  const record = async turn => {
    await appendFile(transcript, JSON.stringify(turn) + "\n", { flush:true });
    await onTurn?.(turn);
  };
  return runPlainRoleLoop(web, checkpoint.objective, record, null, runId, {
    resumeJudge:checkpoint,
    judgeOnly:continuation.failedJudgeTurnId === null,
    coverageContract,
    turnIds:{ JUDGE:continuation.judgeTurnId, CRITIC:continuation.crossReviewTurnId },
    resumePending:{ ...(checkpoint.pendingJudge ? { JUDGE:checkpoint.pendingJudge } : {}),
      ...(checkpoint.pendingCrossReview ? { CRITIC:checkpoint.pendingCrossReview } : {}) },
    startTabs:{ ...(continuation.startTab ? { JUDGE:continuation.startTab } : {}),
      ...(continuation.criticStartTab ? { CRITIC:continuation.criticStartTab } : {}) },
    verifyStartTab,
  });
}

export async function runInitialJudgeRecovery({ web, config, directory, checkpoint, startTab, verifyStartTab, onTurn }) {
  const { run, worker:original, dispatch, diffBytes } = checkpoint;
  const artifacts = new ArtifactStore(path.join(directory, "artifacts"));
  const workspace = new GitChangeWorkspace({ workspaceRoot:path.join(directory, "worktree"),
    baseCommit:GitChangeWorkspace.inspectTarget(config.workspace).head, artifactStore:artifacts, targetRoot:config.workspace });
  if (workspace.capture().artifact.sha256 !== dispatch.diffSha256) {
    throw Object.assign(new Error("The original worktree no longer matches its saved Diff."), {code:"PLAIN_WORKER_DIFF_CHANGED"});
  }
  const transcript = path.join(directory, "transcript.jsonl");
  const record = async turn => {
    await appendFile(transcript, JSON.stringify(turn) + "\n", {flush:true});
    await onTurn?.(turn);
  };
  const worker = await createCodeChangeWorker({ workspace, executablePath:config.codex.executablePath,
    authPathKeys:config.codex.authPathKeys, approvalPolicy:"never", model:config.codeWorker.model,
    persistThreadId:async binding => {
      if (binding.threadId !== original.threadId) throw new Error("Worker thread changed during recovery.");
    },
    persistCapture:async ({turnId, capture}) => writeFile(path.join(directory, `${turnId}.diff`),
      artifacts.read(capture.artifact.sha256), {flag:"wx"}),
  });
  try {
    await worker.resume({threadId:original.threadId});
    const objective = original.sent.split("\n사용자 요구사항 원문:\n", 2)[1]?.split("\n\n이 요구사항을 할당된 작업 공간에서 직접 수행해.", 1)[0];
    if (!objective) throw new Error("The initial Worker objective could not be recovered.");
    return await runPlainRoleLoop(web, objective, record, async ({text, initial}) => {
      if (initial) throw new Error("Recovery cannot restart implementation.");
      const result = await (await worker.submitTurn({text})).completion;
      if (result.threadId !== original.threadId || typeof result.text !== "string" || !result.text.trim()) {
        throw new Error("The follow-up Worker response could not be bound.");
      }
      await record({role:"WORKER", runId:run.runId, threadId:result.threadId, turnId:result.turnId,
        sent:text, received:result.text, diffSha256:result.capture.artifact.sha256, changedFiles:result.capture.changedFiles});
      return {received:result.text, turnId:result.turnId};
    }, run.runId, {
      initialJudge:dispatch, savedWorker:{received:original.received, diffBytes, diffSha256:dispatch.diffSha256},
      startTabs:{JUDGE:startTab}, verifyStartTab,
    });
  } finally {
    await worker.close();
  }
}

export async function runPlainCrossReview({ web, directory, runId, source, startTab, verifyStartTab, coverageContract }) {
  await mkdir(directory, { recursive:true });
  const transcript = path.join(directory, "transcript.jsonl");
  const record = turn => appendFile(transcript, JSON.stringify(turn) + "\n", { flush:true });
  await writeFile(path.join(directory, `${source.worker.turnId}.diff`), source.diffBytes, { flag:"wx" });
  await record({ ...source.worker, runId, sourceRunId:source.worker.runId, receipt:"DIFF_REUSED" });
  return runPlainRoleLoop(web, "", record, null, runId, {
    resumeJudge:{
      runId, workerAnswer:source.worker.answer, diffBytes:source.diffBytes,
      diffSha256:source.worker.diffSha256.replace(/^sha256:/u, ""),
      criticAnswer:source.replies[0].received, judgeAnswer:source.replies[1].received,
    },
    startTabs:{ CRITIC:startTab }, verifyStartTab, coverageContract,
  });
}
