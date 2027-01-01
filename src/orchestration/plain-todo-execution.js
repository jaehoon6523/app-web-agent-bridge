import { sha256Text } from "../domain/canonical-json.js";
import { liveTodoRole, liveTodoReworkIds, todoError } from "../domain/plain-todo-ledger.js";
import { seedLivePlainTodoLedger, startLiveTodoRole, observeLiveTodoRole, readPlainTodoLedger,
  decideLiveTodoRound, terminateLiveTodoRun } from "../persistence/plain-todo-ledger.js";

/** Opt-in bridge from the real role loop to durable TODO execution observations. */
export async function createPlainTodoExecution(root, runId, objective, tasks) {
  let ledger = await seedLivePlainTodoLedger(root, runId, objective, tasks);
  return {
    runId,
    objectiveSha256:sha256Text(objective),
    decorate(phase, text, turnId = null) {
      const role = liveTodoRole(phase);
      const open = ledger.todos.filter(todo => todo.status !== "RESOLVED");
      if (ledger.verdictProtocol === 2) {
        if (role === "JUDGE" || role === "CRITIC") {
          if (!/^plain_turn_[0-9a-f-]{36}$/u.test(turnId ?? "")) throw todoError("TODO_TURN_INVALID", "A current review Turn is required.");
          return `${text}\n\n미해결 항목 전체를 현재 Diff와 완료 기준으로 각각 검토해. 담당자는 유지돼. 근거를 먼저 설명하고 마지막에 지정된 시작 줄을 한 번 그대로 써. 각 ID의 판정을 빈 줄로 분리해 한 줄씩 써. 다른 판정문을 인용하거나 예시를 반복하지 마. 표·목록·코드·강조·추신은 쓰지 마. 결과는 통과, 반려, 근거부족 중 하나야.\n\n`
            + open.map(t => `TODO ${t.todoId} (${t.ownerRole}): ${t.title}\n완료 기준: ${t.acceptanceCriteria}`).join("\n")
            + `\n\n시작 줄: 판정시작 ${role} ${turnId}\n판정 줄 형식: 판정 <TODO ID> <결과>`;
        }
        const ids = phase === "WORKER_FOLLOWUP" ? new Set(liveTodoReworkIds(ledger)) : null;
        const assigned = open.filter(t => ids ? ids.has(t.todoId) : t.ownerRole === role);
        if (!assigned.length) throw todoError("TODO_ROLE_UNASSIGNED", "No TODO for this role.");
        return `${text}\n\nController가 할당한 ${role} 작업:\n${assigned.map(t => `- TODO ${t.todoId}: ${t.title}\n  완료 기준: ${t.acceptanceCriteria}`).join("\n")}`;
      }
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
    async decideRound(judgeAnswer, criticAnswer, diagnose) {
      ledger = await decideLiveTodoRound(root, runId, {judgeAnswer, criticAnswer, diagnose});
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
