---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/abandonment-safety.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/abandonment-safety.js)


[구현](../../../../../src/persistence/abandonment-safety.js) · <code>SHA-256 906fc64efab2310e8133af45ad4c3992604a38b0b87a7630b552159aafe5c281</code>

**외부 공개 이름** <code>hasPersistedWorkForAbandonment</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/run-state-machine.js](../domain/run-state-machine.js.md) | <code>import { isTerminalRunPhase }</code> | <code>isTerminalRunPhase → phases.some&#91;0&#93;@12.23</code> |
| 2 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256CanonicalJson }</code> | <code>sha256CanonicalJson → runs.some&#91;0&#93;@16.24</code> |
| 3 | [src/persistence/code-change-store.js](code-change-store.js.md) | <code>import { terminalCodeChangeStages }</code> | <code>terminalCodeChangeStages → runs.some&#91;0&#93;@16.24</code> |
| 4 | [src/persistence/sqlite-database.js](sqlite-database.js.md) | <code>import { DatabaseSync }</code> | <code>DatabaseSync → hasPersistedWorkForAbandonment L6 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 10 | <code>import { hasPersistedWorkForAbandonment }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [abandonment-safety.js:1](../../../../../src/persistence/abandonment-safety.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [abandonment-safety.js:6](../../../../../src/persistence/abandonment-safety.js#L6) · 열 8 <code>hasPersistedWorkForAbandonment(databasePath)</code> | <code>8 db ← new DatabaseSync(databasePath, {readOnly: true})</code><br><code>10 db.exec("PRAGMA busy_timeout=0; BEGIN")</code><br><code>11 phases ← db.prepare("SELECT DISTINCT json_extract(run_json, '$.phase') AS phase FROM runs").all()</code><br><code>12 phases.some(L12 · 열 23)</code><br><code>13 db.prepare("SELECT 1 FROM agent_sessions WHERE json_extract(session_json, '$.activeTurnId') IS NOT NULL LIMIT 1").get()</code><br><code>14 db.prepare("SELECT 1 FROM audit_command_receipts WHERE status IS NOT 'COMPLETED' LIMIT 1").get()</code><br><code>15 runs ← db.prepare("SELECT run_id, version, record_json, record_hash FROM code_change_runs").all()</code><br><code>16 runs.some(L16 · 열 24)</code><br><code>25 db.close()</code><br><code>27 Object.assign(new Error("Could not verify whether another run owns active work.", {cause}), {code: "ABANDONMENT_SAFETY_UNAVAILABLE"})</code><br><code>27 new Error("Could not verify whether another run owns active work.", {cause})</code> | <code>12 true</code><br><code>14 true</code><br><code>16 runs.some(L16 · 열 24)</code><br><code>throw 27 Object.assign(new Error("Could not verify whether another run owns active work.", {cause}), {code: "ABANDONMENT_SAFETY_UNAVAILABLE"})</code> | — | <code>12 if phases.some(L12 · 열 23) → Return</code><br><code>13 if (db.prepare("SELECT 1 FROM agent_sessions WHERE json_extract(session_json, '$.activeTurnId') IS NOT NULL LIMIT 1").get() &#124;&#124; db.prepare("SELECT 1 FROM audit_command_receipts WHERE status IS NOT 'COMPLETED' LIMIT 1").get()) → Return</code><br><code>26 Catch cause</code> |
| [abandonment-safety.js:12](../../../../../src/persistence/abandonment-safety.js#L12) · 열 23 <code>phases.some&#91;0&#93;({phase})</code><br>↳ <code>hasPersistedWorkForAbandonment L6 · 열 8</code> | <code>12 isTerminalRunPhase(phase)</code> | <code>!isTerminalRunPhase(phase)</code> | — | — |
| [abandonment-safety.js:16](../../../../../src/persistence/abandonment-safety.js#L16) · 열 24 <code>runs.some&#91;0&#93;(row)</code><br>↳ <code>hasPersistedWorkForAbandonment L6 · 열 8</code> | <code>17 run ← JSON.parse(String(row.record_json))</code><br><code>17 String(row.record_json)</code><br><code>18 sha256CanonicalJson(run)</code><br><code>19 new Error("Invalid current code change record.")</code><br><code>21 terminalCodeChangeStages.has(run.stage)</code><br><code>22 run.conversationBindings?.some(L22 · 열 45)</code><br><code>23 run.webDeliveryReceipts?.some(L23 · 열 44)</code> | <code>21 ((!terminalCodeChangeStages.has(run.stage) &#124;&#124; run.conversationBindings?.some(binding =&gt; binding.activeDeliveryId)) &#124;&#124; run.webDeliveryReceipts?.some(receipt =&gt; receipt.state === "ACK_PENDING"))</code><br><code>throw 19 new Error("Invalid current code change record.")</code> | — | <code>18 if (((run.runId !== row.run_id) &#124;&#124; (run.version !== row.version)) &#124;&#124; (sha256CanonicalJson(run) !== row.record_hash)) → Throw</code> |
| [abandonment-safety.js:22](../../../../../src/persistence/abandonment-safety.js#L22) · 열 45 <code>run.conversationBindings?.some&#91;0&#93;(binding)</code><br>↳ <code>runs.some&#91;0&#93;@16.24</code> | — | <code>binding.activeDeliveryId</code> | — | — |
| [abandonment-safety.js:23](../../../../../src/persistence/abandonment-safety.js#L23) · 열 44 <code>run.webDeliveryReceipts?.some&#91;0&#93;(receipt)</code><br>↳ <code>runs.some&#91;0&#93;@16.24</code> | — | <code>(receipt.state === "ACK_PENDING")</code> | — | — |
