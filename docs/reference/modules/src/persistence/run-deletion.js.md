---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/run-deletion.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/run-deletion.js)


[구현](../../../../../src/persistence/run-deletion.js) · <code>SHA-256 a0bf714999f60f3527a54c95351aaaad3cd3f639cb3752785bc8e44c8ec5cc01</code>

**외부 공개 이름** <code>deleteRunEntity</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 80 | <code>import { deleteRunEntity }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [run-deletion.js:1](../../../../../src/persistence/run-deletion.js#L1) · 열 1 <code>module</code> | <code>1 TERMINAL_PHASES ← new Set(&#91;"COMPLETE", "FAILED", "CANCELLED"&#93;)</code> | — | <code>TERMINAL_PHASES = new Set(&#91;"COMPLETE", "FAILED", "CANCELLED"&#93;)</code> | — |
| [run-deletion.js:3](../../../../../src/persistence/run-deletion.js#L3) · 열 8 <code>deleteRunEntity(database, runId, PersistenceError)</code> | <code>4 row ← database.prepare("SELECT run_json FROM runs WHERE run_id = ?").get(runId)</code><br><code>6 run ← JSON.parse(row.run_json)</code><br><code>7 TERMINAL_PHASES.has(run.phase)</code><br><code>8 new PersistenceError("Only terminal runs can be deleted", "RUN_NOT_TERMINAL")</code><br><code>10 database.exec("DROP TRIGGER run_limits_cannot_be_deleted")</code><br><code>11 database.prepare("UPDATE agent_turn_inputs SET source_message_id = NULL WHERE run_id = ?").run(runId)</code><br><code>16 database.prepare(&#96;DELETE FROM ${table} WHERE run_id = ?&#96;).run(runId)</code><br><code>17 database.prepare("DELETE FROM runs WHERE run_id = ?").run(runId)</code><br><code>18 database.exec(&#96; CREATE TRIGGER run_limits_cannot_be_deleted BEFORE DELETE ON run_limits BEGIN SELECT RAISE(ABORT, 'run limit configuration is immutable'); END; &#96;)</code> | <code>5 false</code><br><code>25 true</code><br><code>throw 8 new PersistenceError("Only terminal runs can be deleted", "RUN_NOT_TERMINAL")</code> | — | <code>5 if !row → Return</code><br><code>7 if !TERMINAL_PHASES.has(run.phase) → Throw</code><br><code>12 ForOf const table of &#91;"proposal_artifacts", "run_outcomes", "agent_packets", "delivery_attempts", "agent_messages", "agent_turn_inputs", "approvals", "recovery_operations", "run_projections", "domain_events", "agent_sessions", "run_limits"&#93;</code> |
