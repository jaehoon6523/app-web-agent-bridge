import { sha256Text } from "../domain/canonical-json.js";
import { liveTodoRole, todoError } from "../domain/plain-todo-ledger.js";
import { seedLivePlainTodoLedger, startLiveTodoRole, observeLiveTodoRole, readPlainTodoLedger,
  decideLiveTodoRound, terminateLiveTodoRun } from "../persistence/plain-todo-ledger.js";

/** Opt-in bridge from the real role loop to durable TODO execution observations. */
export async function createPlainTodoExecution(root, runId, objective, tasks) {
  let ledger = await seedLivePlainTodoLedger(root, runId, objective, tasks);
  return {
    runId,
    objectiveSha256:sha256Text(objective),
    decorate(phase, text) {
      const role = liveTodoRole(phase);
      const open = ledger.todos.filter(todo => todo.status !== "RESOLVED");
      const assigned = open.filter(todo => todo.ownerRole === role
        || (phase === "WORKER_FOLLOWUP" && todo.status !== "RESOLVED" && todo.decision &&
          [todo.decision.judgeApproval,todo.decision.criticApproval].includes("NEEDS_WORK")));
      const shared = phase === "WORKER_INITIAL" ? [] : open.filter(todo => !assigned.includes(todo));
      if (!assigned.length && !shared.length) throw todoError("TODO_ROLE_UNASSIGNED", "No TODO for this role.");
      const reviewGuidance = role === "JUDGE" || role === "CRITIC"
        ? "\n\n각 항목을 현재 첨부 Diff의 근거로 살펴봐. 자연어로 완료 여부를 분명히 하고 TODO ID나 제목을 언급해. 부족한 근거와 필요한 수정도 설명해. JSON이나 정해진 서식은 쓰지 마."
        : "";
      const sharedCriteria = shared.length ? "\n\n공동 검증 기준 (담당자 변경 없음, 각 ID별로 검토):\n"
        + shared.map(todo => "- TODO " + todo.todoId + ": " + todo.acceptanceCriteria).join("\n") : "";
      return `${text}${sharedCriteria}\n\nController가 할당한 ${role} 작업 (응답은 자유로운 자연어):\n${assigned.map(todo => `- TODO ${todo.todoId}: ${todo.title}\n  완료 기준: ${todo.acceptanceCriteria}`).join("\n")}${reviewGuidance}`;
    },
    async before(phase, text, turnId = null, attachment = null) {
      await startLiveTodoRole(root, runId, {phase, promptSha256:sha256Text(text), turnId,
        diffSha256:attachment ? `sha256:${attachment.sha256}` : null,
        instructionsSha256:attachment?.instructions ? `sha256:${attachment.instructions.sha256}` : null});
    },
    async after(phase, turnId, rawText, diffBytes) {
      await observeLiveTodoRole(root, runId, phase, turnId, sha256Text(rawText), diffBytes);
      ledger = await readPlainTodoLedger(root, runId);
    },
    async decideRound(judgeAnswer, criticAnswer) {
      ledger = await decideLiveTodoRound(root, runId, {judgeAnswer, criticAnswer});
      if (ledger.todos.every(todo => todo.status === "RESOLVED")) {
        ledger = await terminateLiveTodoRun(root, runId, "ALL_REQUIRED_TODOS_RESOLVED");
      }
      return ledger;
    },
    async terminate(reasonCode) {
      ledger = await terminateLiveTodoRun(root, runId, reasonCode);
      return ledger;
    },
    snapshot() {
      return ledger;
    },
  };
}
