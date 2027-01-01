---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/plain-role-loop-worker.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/plain-role-loop-worker.mjs)


[구현](../../../../scripts/plain-role-loop-worker.mjs) · <code>SHA-256 fa3f5bb1a8650ea3fb1c982624c414bc3ec7ea55b946ff74e3eeb465db88db3a</code>

**외부 공개 이름** <code>submitPlainCliWorkerTurn</code><br><code>plainCliReviewResult</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → plainCliReviewResult L13 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/plain-role-loop.mjs](plain-role-loop.mjs.md) | 10 | <code>import { plainCliReviewResult, submitPlainCliWorkerTurn }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [plain-role-loop-worker.mjs:1](../../../../scripts/plain-role-loop-worker.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [plain-role-loop-worker.mjs:4](../../../../scripts/plain-role-loop-worker.mjs#L4) · 열 8 <code>async submitPlainCliWorkerTurn(worker, text)</code> | <code>5 handle ← await worker.submitTurn({text})</code><br><code>8 answer.trim()</code><br><code>8 new Error("Worker returned no answer.")</code> | <code>9 {result, answer}</code><br><code>throw 8 new Error("Worker returned no answer.")</code> | <code>6 result = await handle.completion</code><br><code>7 answer = result.text</code> | <code>8 if ((typeof answer !== "string") &#124;&#124; !answer.trim()) → Throw</code> |
| [plain-role-loop-worker.mjs:13](../../../../scripts/plain-role-loop-worker.mjs#L13) · 열 8 <code>plainCliReviewResult(answer, capture, artifactStore, initial)</code> | <code>15 diffBytes ← artifactStore.read(diffSha256)</code><br><code>16 Buffer.isBuffer(diffBytes)</code><br><code>16 createHash("sha256").update(diffBytes).digest("hex")</code><br><code>17 new Error("The Worker Diff artifact failed verification.")</code><br><code>19 diff ← diffBytes.toString("utf8")</code><br><code>20 Buffer.from(diff, "utf8").equals(diffBytes)</code><br><code>21 new Error("The Worker must produce a nonempty UTF-8 Git Diff.")</code> | <code>23 {received: answer, diff, diffBytes, diffSha256}</code><br><code>throw 17 new Error("The Worker Diff artifact failed verification.")</code><br><code>throw 21 new Error("The Worker must produce a nonempty UTF-8 Git Diff.")</code> | <code>14 diffSha256 = capture.artifact.sha256</code> | <code>16 if (!Buffer.isBuffer(diffBytes) &#124;&#124; (&#96;sha256:${createHash("sha256").update(diffBytes).digest("hex")}&#96; !== diffSha256)) → Throw</code><br><code>20 if (initial &amp;&amp; (!diffBytes.length &#124;&#124; !Buffer.from(diff, "utf8").equals(diffBytes))) → Throw</code> |
