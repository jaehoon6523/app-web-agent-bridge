import { exactTodoKeys, isTodoRunId, todoError } from "../domain/plain-todo-ledger.js";
import { assignPlainTodo, inspectPlainTodoLedger, seedPlainTodoLedger } from "../persistence/plain-todo-ledger.js";

// Both mutation and inspection use the existing dashboard security boundary.
// No handler dispatches an agent, resolves a TODO or authorizes Apply.
export function registerPlainTodoRoutes({ app, root, requireDashboardRead, requireDashboardMutation }) {
  const route = "/api/plain-worker-loop/:runId/todos";
  const respond = handler => async (req, res) => {
    try {
      if (!isTodoRunId(req.params.runId)) throw todoError("TODO_INPUT_INVALID", "Invalid plain Run ID.");
      return await handler(req, res);
    } catch (error) {
      if (error.code === "TODO_INPUT_INVALID") return res.status(400).json({code:error.code});
      if (["TODO_REVISION_CONFLICT", "TODO_CANDIDATE_UNAVAILABLE", "TODO_ASSIGNMENT_CONFLICT"].includes(error.code)) {
        return res.status(409).json({code:error.code});
      }
      if (error.code === "TODO_LEDGER_INVALID") return res.status(409).json({code:error.code, readOnly:true});
      console.error("[bridge:plain-todo-ledger]", error);
      return res.status(500).json({code:"TODO_LEDGER_IO_FAILED"});
    }
  };
  app.get(route, requireDashboardRead, respond(async (req, res) =>
    res.json(await inspectPlainTodoLedger(root, req.params.runId))));
  app.post(route, requireDashboardMutation, respond(async (req, res) => {
    const { body } = req;
    if (exactTodoKeys(body, ["command", "candidate", "todos"]) && body.command === "SEED") {
      const ledger = await seedPlainTodoLedger(root, req.params.runId, body.candidate, body.todos);
      return res.status(201).json({ledger});
    }
    if (exactTodoKeys(body, ["command", "todoId", "expectedRevision", "expectedHeadHash"]) && body.command === "ASSIGN") {
      const {todoId, expectedRevision, expectedHeadHash} = body;
      const ledger = await assignPlainTodo(root, req.params.runId, {todoId, expectedRevision, expectedHeadHash});
      return res.json({ledger});
    }
    throw todoError("TODO_INPUT_INVALID", "Only explicit SEED and ASSIGN commands are supported.");
  }));
}
