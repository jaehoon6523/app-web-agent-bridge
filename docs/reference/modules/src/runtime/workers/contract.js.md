---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/workers/contract.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/workers/contract.js)


[구현](../../../../../../src/runtime/workers/contract.js) · <code>SHA-256 31a7030ffaba31d48f7381cea9d3494388d9dbef43b20fbf327305ccab276fb5</code>

**외부 공개 이름** <code>validateWorkerAdapter</code><br><code>normalizeWorkerCompletion</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/workers/generic-jsonl-worker.js](generic-jsonl-worker.js.md) | 5 | <code>import { normalizeWorkerCompletion, validateWorkerAdapter }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [contract.js:1](../../../../../../src/runtime/workers/contract.js#L1) · 열 1 <code>module</code> | — | — | <code>requiredMethods = &#91;"start", "submitTurn", "interrupt", "inspect", "close"&#93;</code> | — |
| [contract.js:9](../../../../../../src/runtime/workers/contract.js#L9) · 열 8 <code>validateWorkerAdapter(worker)</code> | <code>10 new TypeError("Worker adapter is required.")</code><br><code>12 new TypeError(&#96;Worker adapter must implement ${method}().&#96;)</code><br><code>14 new TypeError("Worker provider is required.")</code> | <code>15 worker</code><br><code>throw 10 new TypeError("Worker adapter is required.")</code><br><code>throw 12 new TypeError(&#96;Worker adapter must implement ${method}().&#96;)</code><br><code>throw 14 new TypeError("Worker provider is required.")</code> | — | <code>10 if (!worker &#124;&#124; (typeof worker !== "object")) → Throw</code><br><code>11 ForOf const method of requiredMethods</code><br><code>12 if (typeof worker&#91;method&#93; !== "function") → Throw</code><br><code>14 if ((typeof worker.provider !== "string") &#124;&#124; !worker.provider) → Throw</code> |
| [contract.js:18](../../../../../../src/runtime/workers/contract.js#L18) · 열 8 <code>normalizeWorkerCompletion(value, fallback = {})</code> | <code>19 new Error("Worker completion must be an object.")</code><br><code>20 new Error("Worker completion requires turnId.")</code><br><code>21 new Error("Worker completion status must be completed.")</code><br><code>22 new Error("Worker completion requires text.")</code><br><code>23 Object.freeze({provider: (value.provider &#124;&#124; fallback.provider), model: ((value.model &#124;&#124; fallback.model) &#124;&#124; null), sessionId: (((value.sessionId &#124;&#124; value.threadId) &#124;&#124; fallback.sessionId) &#124;&#124; null), threadId: (((value.threadId &#124;&#124; value.sessionId) &#124;&#124; fallback.sessionId) &#124;&#124; null), turnId: value.turnId, status: value.status, text: value.text, usage: ((value.usage &amp;&amp; (typeof value.usage === "object")) ? value.usage : null), metadata: ((value.metadata &amp;&amp; (typeof value.metadata === "object")) ? value.metadata : null)})</code> | <code>23 Object.freeze({provider: (value.provider &#124;&#124; fallback.provider), model: ((value.model &#124;&#124; fallback.model) &#124;&#124; null), sessionId: (((value.sessionId &#124;&#124; value.threadId) &#124;&#124; fallback.sessionId) &#124;&#124; null), threadId: (((value.threadId &#124;&#124; value.sessionId) &#124;&#124; fallback.sessionId) &#124;&#124; null), turnId: value.turnId, status: value.status, text: value.text, usage: ((value.usage &amp;&amp; (typeof value.usage === "object")) ? value.usage : null), metadata: ((value.metadata &amp;&amp; (typeof value.metadata === "object")) ? value.metadata : null)})</code><br><code>throw 19 new Error("Worker completion must be an object.")</code><br><code>throw 20 new Error("Worker completion requires turnId.")</code><br><code>throw 21 new Error("Worker completion status must be completed.")</code><br><code>throw 22 new Error("Worker completion requires text.")</code> | — | <code>19 if (!value &#124;&#124; (typeof value !== "object")) → Throw</code><br><code>20 if ((typeof value.turnId !== "string") &#124;&#124; !value.turnId) → Throw</code><br><code>21 if (value.status !== "completed") → Throw</code><br><code>22 if (typeof value.text !== "string") → Throw</code> |
