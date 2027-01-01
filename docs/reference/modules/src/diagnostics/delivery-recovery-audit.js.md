---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/delivery-recovery-audit.js

[모듈 색인](../../README.md) · [소스](../../../../../src/diagnostics/delivery-recovery-audit.js)


[구현](../../../../../src/diagnostics/delivery-recovery-audit.js) · <code>SHA-256 d8eb64fa1a8c1c5c7ac26ac78d233dfa5daf7de1a574dcf6e30854e608271f9a</code>

**외부 공개 이름** <code>createDeliveryRecoveryAudit</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs/promises</code> | <code>import fs</code> | <code>fs → λ@8.10</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → λ@8.10</code> |
| 3 | <code>node:crypto</code> | <code>import { createHash, randomUUID }</code> | <code>createHash → digest L10 · 열 20</code><br><code>randomUUID → λ@8.10</code> |
| 4 | [src/diagnostics/diagnostic-schema.js](diagnostic-schema.js.md) | <code>import { diagnosticId, diagnosticToken }</code> | <code>diagnosticId → λ@8.10</code><br><code>diagnosticToken → λ@8.10</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 3 | <code>import { createDeliveryRecoveryAudit }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [delivery-recovery-audit.js:1](../../../../../src/diagnostics/delivery-recovery-audit.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [delivery-recovery-audit.js:7](../../../../../src/diagnostics/delivery-recovery-audit.js#L7) · 열 8 <code>createDeliveryRecoveryAudit({ directory, observe = async record =&gt; { void record; } })</code> | — | <code>8 L8 · 열 10</code> | — | — |
| [delivery-recovery-audit.js:7](../../../../../src/diagnostics/delivery-recovery-audit.js#L7) · 열 68 <code>async λ(record)</code><br>↳ <code>createDeliveryRecoveryAudit L7 · 열 8</code> | — | — | — | — |
| [delivery-recovery-audit.js:8](../../../../../src/diagnostics/delivery-recovery-audit.js#L8) · 열 10 <code>async λ(event)</code><br>↳ <code>createDeliveryRecoveryAudit L7 · 열 8</code><br><code>event.input</code><br><code>event.phase</code><br><code>event.code</code><br><code>input.currentDeliveryId</code><br><code>input.sessionId</code><br><code>input.runId</code><br><code>input.conversationUrl</code><br><code>input.reason?.trim</code><br><code>input.noAutomaticResendConfirmed</code><br><code>input.terminalDiscardConfirmed</code><br><code>input.pageStateUnconfirmedConfirmed</code><br><code>event.idempotent</code> | <code>11 randomUUID()</code><br><code>11 new Date().toISOString()</code><br><code>12 diagnosticToken(event.phase)</code><br><code>12 diagnosticToken(event.code)</code><br><code>13 diagnosticId(input.currentDeliveryId)</code><br><code>13 diagnosticId(input.sessionId)</code><br><code>13 diagnosticId(input.runId)</code><br><code>14 digest(JSON.stringify(&#91;input.currentDeliveryId, input.sessionId, input.runId, input.conversationUrl&#93;))</code><br><code>14 JSON.stringify(&#91;input.currentDeliveryId, input.sessionId, input.runId, input.conversationUrl&#93;)</code><br><code>15 digest(input.reason?.trim())</code><br><code>15 input.reason?.trim()</code><br><code>22 await fs.mkdir(directory, {recursive: true, mode: 0o700})</code><br><code>23 file ← await fs.open(path.join(directory, "events.jsonl"), "a", 0o600)</code><br><code>23 path.join(directory, "events.jsonl")</code><br><code>24 await file.writeFile((JSON.stringify(record) + "\n"))</code><br><code>24 JSON.stringify(record)</code><br><code>24 await file.sync()</code><br><code>25 await file.close()</code><br><code>27 await observe({...record, phase: "FAILED", code: "DELIVERY_AUDIT_WRITE_FAILED", resultStatus: "UNKNOWN", disposalStatus: "UNVERIFIED"})</code><br><code>29 Object.assign(new Error("Recovery audit could not be persisted; inspect this target before retrying."), {code: "DELIVERY_AUDIT_WRITE_FAILED"})</code><br><code>29 new Error("Recovery audit could not be persisted; inspect this target before retrying.")</code><br><code>31 await observe(record)</code> | <code>throw 29 Object.assign(new Error("Recovery audit could not be persisted; inspect this target before retrying."), {code: "DELIVERY_AUDIT_WRITE_FAILED"})</code> | <code>9 input = (event.input ?? {})</code><br><code>11 record = {source: "DELIVERY_RECONCILIATION", diagnosticId: randomUUID(), observedAt: new Date().toISOString(), phase: diagnosticToken(event.phase), code: diagnosticToken(event.code), deliveryId: diagnosticId(input.currentDeliveryId), sessionId: diagnosticId(input.sessionId), runId: diagnosticId(input.runId), targetHash: digest(JSON.stringify(&#91;input.currentDeliveryId, input.sessionId, input.runId, input.conversationUrl&#93;)), reasonHash: digest(input.reason?.trim()), noAutomaticResend: (input.noAutomaticResendConfirmed === true), terminalDiscardConfirmed: (input.terminalDiscardConfirmed === true), pageStateUnconfirmedConfirmed: (input.pageStateUnconfirmedConfirmed === true), resultStatus: ((event.phase === "COMPLETED") ? "COMPLETION_RESPONSE_UNCONFIRMED" : "UNKNOWN"), disposalStatus: ((event.phase === "COMPLETED") ? "BOTH_DISCARDED" : "UNVERIFIED"), idempotent: (event.idempotent === true)}</code> | <code>26 Catch </code> |
| [delivery-recovery-audit.js:10](../../../../../src/diagnostics/delivery-recovery-audit.js#L10) · 열 20 <code>digest(value)</code><br>↳ <code>λ@8.10</code> | <code>10 createHash("sha256").update(String((value ?? ""))).digest("hex")</code><br><code>10 String((value ?? ""))</code> | <code>createHash("sha256").update(String((value ?? ""))).digest("hex")</code> | — | — |
