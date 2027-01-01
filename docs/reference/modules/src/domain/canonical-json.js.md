---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/canonical-json.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/canonical-json.js)


[구현](../../../../../src/domain/canonical-json.js) · <code>SHA-256 58e07e63c82dcb2b1318f369521efd5b767afcfcdd84584e21a6e4a6a9376f0f</code>

**외부 공개 이름** <code>CanonicalJsonError</code><br><code>canonicalJson</code><br><code>sha256Text</code><br><code>sha256CanonicalJson</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 3 | <code>CanonicalJsonError</code> | <code>TypeError</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → sha256Text L92 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/certify.js](../../scripts/certify.js.md) | 5 | <code>import { canonicalJson }</code> |
| [scripts/e2e/helpers/operations.mjs](../../scripts/e2e/helpers/operations.mjs.md) | 9 | <code>import { sha256CanonicalJson }</code> |
| [src/dashboard-routes.js](../dashboard-routes.js.md) | 12 | <code>import { canonicalJson }</code> |
| [src/domain/agent-blocked.js](agent-blocked.js.md) | 2 | <code>import { sha256CanonicalJson }</code> |
| [src/domain/agent-messages.js](agent-messages.js.md) | 2 | <code>import { sha256CanonicalJson, sha256Text }</code> |
| [src/domain/agent-packets.js](agent-packets.js.md) | 1 | <code>import { sha256CanonicalJson }</code> |
| [src/domain/audit-contract.js](audit-contract.js.md) | 1 | <code>import { sha256CanonicalJson }</code> |
| [src/domain/audit-manifest.js](audit-manifest.js.md) | 1 | <code>import { canonicalJson, sha256CanonicalJson, sha256Text }</code> |
| [src/domain/code-review.js](code-review.js.md) | 3 | <code>import { canonicalJson }</code> |
| [src/domain/contracts.js](contracts.js.md) | 1 | <code>import { sha256CanonicalJson, sha256Text }</code> |
| [src/domain/plain-todo-ledger.js](plain-todo-ledger.js.md) | 2 | <code>import { canonicalJson, sha256CanonicalJson, sha256Text }</code> |
| [src/domain/protocol-repair-policy.js](protocol-repair-policy.js.md) | 3 | <code>import { sha256CanonicalJson }</code> |
| [src/domain/review-coordination.js](review-coordination.js.md) | 2 | <code>import { sha256CanonicalJson }</code> |
| [src/domain/run-policy.js](run-policy.js.md) | 1 | <code>import { sha256CanonicalJson }</code> |
| [src/evidence/private-response-store.js](../evidence/private-response-store.js.md) | 4 | <code>import { canonicalJson }</code> |
| [src/orchestration/audit-project-settings.js](../orchestration/audit-project-settings.js.md) | 5 | <code>import { sha256CanonicalJson }</code> |
| [src/orchestration/audit-round.js](../orchestration/audit-round.js.md) | 6 | <code>import { canonicalJson }</code> |
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 16 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/orchestration/controller-prompt.js](../orchestration/controller-prompt.js.md) | 1 | <code>import { canonicalJson, sha256Text }</code> |
| [src/orchestration/dashboard-controller.js](../orchestration/dashboard-controller.js.md) | 9 | <code>import { sha256CanonicalJson }</code> |
| [src/orchestration/discussion-controller.js](../orchestration/discussion-controller.js.md) | 7 | <code>import { sha256CanonicalJson }</code> |
| [src/orchestration/discussion-response-evidence.js](../orchestration/discussion-response-evidence.js.md) | 2 | <code>import { sha256CanonicalJson }</code> |
| [src/orchestration/discussion-runtime-evidence.js](../orchestration/discussion-runtime-evidence.js.md) | 2 | <code>import { canonicalJson }</code> |
| [src/orchestration/discussion-runtime-response.js](../orchestration/discussion-runtime-response.js.md) | 2 | <code>import { canonicalJson }</code> |
| [src/orchestration/discussion-turn-evidence.js](../orchestration/discussion-turn-evidence.js.md) | 1 | <code>import { sha256CanonicalJson, sha256Text }</code> |
| [src/orchestration/discussion-turns.js](../orchestration/discussion-turns.js.md) | 1 | <code>import { canonicalJson, sha256Text }</code> |
| [src/orchestration/invalid-preparation-abandonment.js](../orchestration/invalid-preparation-abandonment.js.md) | 2 | <code>import { canonicalJson }</code> |
| [src/orchestration/plain-role-loop.js](../orchestration/plain-role-loop.js.md) | 7 | <code>import { canonicalJson, sha256Text }</code> |
| [src/orchestration/plain-todo-execution.js](../orchestration/plain-todo-execution.js.md) | 1 | <code>import { sha256Text }</code> |
| [src/orchestration/preparation-service.js](../orchestration/preparation-service.js.md) | 9 | <code>import { canonicalJson }</code> |
| [src/orchestration/preparation-web-command.js](../orchestration/preparation-web-command.js.md) | 4 | <code>import { canonicalJson }</code> |
| [src/orchestration/relay-content.js](../orchestration/relay-content.js.md) | 1 | <code>import { sha256Text }</code> |
| [src/orchestration/review-response-recovery.js](../orchestration/review-response-recovery.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/orchestration/run-service.js](../orchestration/run-service.js.md) | 2 | <code>import { sha256Text }</code> |
| [src/orchestration/web-delivery-receipts.js](../orchestration/web-delivery-receipts.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/persistence/abandonment-safety.js](../persistence/abandonment-safety.js.md) | 2 | <code>import { sha256CanonicalJson }</code> |
| [src/persistence/agent-communications.js](../persistence/agent-communications.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/persistence/agent-packet-rejections.js](../persistence/agent-packet-rejections.js.md) | 6 | <code>import { canonicalJson, sha256CanonicalJson, sha256Text, }</code> |
| [src/persistence/canonical-record.js](../persistence/canonical-record.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/persistence/code-change-history.js](../persistence/code-change-history.js.md) | 1 | <code>import { sha256CanonicalJson, sha256Text }</code> |
| [src/persistence/code-change-store.js](../persistence/code-change-store.js.md) | 6 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/persistence/control-side-record-links.js](../persistence/control-side-record-links.js.md) | 3 | <code>import { canonicalJson }</code> |
| [src/persistence/discussion-response-links.js](../persistence/discussion-response-links.js.md) | 1 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/persistence/event-chain.js](../persistence/event-chain.js.md) | 1 | <code>import { canonicalJson, sha256Text }</code> |
| [src/persistence/plain-todo-ledger.js](../persistence/plain-todo-ledger.js.md) | 4 | <code>import { canonicalJson, sha256Text }</code> |
| [src/persistence/projection-rebuilder.js](../persistence/projection-rebuilder.js.md) | 1 | <code>import { canonicalJson, sha256Text }</code> |
| [src/persistence/proposal-artifacts.js](../persistence/proposal-artifacts.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/persistence/run-limits.js](../persistence/run-limits.js.md) | 1 | <code>import { canonicalJson }</code> |
| [src/persistence/run-outcomes.js](../persistence/run-outcomes.js.md) | 1 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/persistence/sqlite-entities.js](../persistence/sqlite-entities.js.md) | 2 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/persistence/sqlite-store.js](../persistence/sqlite-store.js.md) | 6 | <code>import { canonicalJson }</code> |
| [src/persistence/turn-queue-links.js](../persistence/turn-queue-links.js.md) | 5 | <code>import { canonicalJson, sha256CanonicalJson, sha256Text, }</code> |
| [src/persistence/turn-submission-links.js](../persistence/turn-submission-links.js.md) | 3 | <code>import { canonicalJson, sha256CanonicalJson }</code> |
| [src/plain-review-preflight.js](../plain-review-preflight.js.md) | 3 | <code>import { canonicalJson }</code> |
| [src/plain-routes.js](../plain-routes.js.md) | 4 | <code>import { canonicalJson }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [canonical-json.js:1](../../../../../src/domain/canonical-json.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [canonical-json.js:4](../../../../../src/domain/canonical-json.js#L4) · 열 14 <code>CanonicalJsonError.constructor(message, path = "$")</code> | <code>5 super(&#96;${message} at ${path}&#96;)</code> | — | <code>6 this.name = "CanonicalJsonError"</code><br><code>7 this.code = "INVALID_CANONICAL_JSON_VALUE"</code><br><code>8 this.path = path</code> | — |
| [canonical-json.js:12](../../../../../src/domain/canonical-json.js#L12) · 열 1 <code>serialize(value, path, ancestors)</code> | <code>18 JSON.stringify(value)</code><br><code>20 Number.isFinite(value)</code><br><code>21 new CanonicalJsonError("numbers must be finite", path)</code><br><code>23 JSON.stringify(value)</code><br><code>28 new CanonicalJsonError(&#96;${typeof value} is not a JSON value&#96;, path)</code><br><code>33 ancestors.has(value)</code><br><code>34 new CanonicalJsonError("cyclic values are not supported", path)</code><br><code>37 ancestors.add(value)</code><br><code>39 Array.isArray(value)</code><br><code>42 Object.hasOwn(value, index)</code><br><code>43 new CanonicalJsonError("sparse arrays are not supported", &#96;${path}&#91;${index}&#93;&#96;)</code><br><code>45 values.push(serialize(value&#91;index&#93;, &#96;${path}&#91;${index}&#93;&#96;, ancestors))</code><br><code>45 serialize(value&#91;index&#93;, &#96;${path}&#91;${index}&#93;&#96;, ancestors)</code><br><code>47 unexpectedKey ← Object.keys(value).find(L47 · 열 53)</code><br><code>55 new CanonicalJsonError(&#96;arrays must not contain named property ${JSON.stringify(unexpectedKey)}&#96;, path)</code><br><code>56 JSON.stringify(unexpectedKey)</code><br><code>60 values.join(",")</code><br><code>63 prototype ← Object.getPrototypeOf(value)</code><br><code>65 new CanonicalJsonError("only plain objects are supported", path)</code><br><code>68 symbolKeys ← Object.getOwnPropertySymbols(value)</code><br><code>70 new CanonicalJsonError("symbol keys are not supported", path)</code><br><code>73 entries ← Object.keys(value).sort().map(L75 · 열 12)</code><br><code>82 entries.join(",")</code><br><code>84 ancestors.delete(value)</code> | <code>13 "null"</code><br><code>18 JSON.stringify(value)</code><br><code>23 JSON.stringify(value)</code><br><code>60 &#96;&#91;${values.join(",")}&#93;&#96;</code><br><code>82 &#96;{${entries.join(",")}}&#96;</code><br><code>throw 21 new CanonicalJsonError("numbers must be finite", path)</code><br><code>throw 28 new CanonicalJsonError(&#96;${typeof value} is not a JSON value&#96;, path)</code><br><code>throw 34 new CanonicalJsonError("cyclic values are not supported", path)</code><br><code>throw 43 new CanonicalJsonError("sparse arrays are not supported", &#96;${path}&#91;${index}&#93;&#96;)</code><br><code>throw 55 new CanonicalJsonError(&#96;arrays must not contain named property ${JSON.stringify(unexpectedKey)}&#96;, path)</code><br><code>throw 65 new CanonicalJsonError("only plain objects are supported", path)</code><br><code>throw 70 new CanonicalJsonError("symbol keys are not supported", path)</code> | <code>40 values = &#91;&#93;</code><br><code>41 index = 0</code><br><code>41 index += 1</code> | <code>13 if (value === null) → Return</code><br><code>15 Switch typeof value</code><br><code>16 case "string"</code><br><code>17 case "boolean"</code><br><code>19 case "number"</code><br><code>20 if !Number.isFinite(value) → Throw</code><br><code>24 case "undefined"</code><br><code>25 case "bigint"</code><br><code>26 case "function"</code><br><code>27 case "symbol"</code><br><code>29 case </code><br><code>33 if ancestors.has(value) → Throw</code><br><code>39 if Array.isArray(value)</code><br><code>41 For (index &lt; value.length)</code><br><code>42 if !Object.hasOwn(value, index) → Throw</code><br><code>54 if (unexpectedKey !== undefined) → Throw</code><br><code>64 if ((prototype !== Object.prototype) &amp;&amp; (prototype !== null)) → Throw</code><br><code>69 if (symbolKeys.length &gt; 0) → Throw</code> |
| [canonical-json.js:47](../../../../../src/domain/canonical-json.js#L47) · 열 53 <code>Object.keys&#91;0&#93;(key)</code><br>↳ <code>serialize L12 · 열 1</code> | <code>48 index ← Number(key)</code><br><code>49 Number.isSafeInteger(index)</code><br><code>52 String(index)</code> | <code>49 (((!Number.isSafeInteger(index) &#124;&#124; (index &lt; 0)) &#124;&#124; (index &gt;= value.length)) &#124;&#124; (String(index) !== key))</code> | — | — |
| [canonical-json.js:75](../../../../../src/domain/canonical-json.js#L75) · 열 12 <code>Object.keys&#91;0&#93;(key)</code><br>↳ <code>serialize L12 · 열 1</code> | <code>76 descriptor ← Object.getOwnPropertyDescriptor(value, key)</code><br><code>78 new CanonicalJsonError("accessor properties are not supported", &#96;${path}.${key}&#96;)</code><br><code>80 JSON.stringify(key)</code><br><code>80 serialize(value&#91;key&#93;, &#96;${path}.${key}&#96;, ancestors)</code> | <code>80 &#96;${JSON.stringify(key)}:${serialize(value&#91;key&#93;, &#96;${path}.${key}&#96;, ancestors)}&#96;</code><br><code>throw 78 new CanonicalJsonError("accessor properties are not supported", &#96;${path}.${key}&#96;)</code> | — | <code>77 if (descriptor?.get &#124;&#124; descriptor?.set) → Throw</code> |
| [canonical-json.js:88](../../../../../src/domain/canonical-json.js#L88) · 열 8 <code>canonicalJson(value)</code> | <code>89 serialize(value, "$", new Set())</code><br><code>89 new Set()</code> | <code>89 serialize(value, "$", new Set())</code> | — | — |
| [canonical-json.js:92](../../../../../src/domain/canonical-json.js#L92) · 열 8 <code>sha256Text(value)</code> | <code>94 new TypeError("sha256Text value must be a string")</code><br><code>96 hex ← createHash("sha256").update(value, "utf8").digest("hex")</code> | <code>97 &#96;sha256:${hex}&#96;</code><br><code>throw 94 new TypeError("sha256Text value must be a string")</code> | — | <code>93 if (typeof value !== "string") → Throw</code> |
| [canonical-json.js:100](../../../../../src/domain/canonical-json.js#L100) · 열 8 <code>sha256CanonicalJson(value)</code> | <code>101 sha256Text(canonicalJson(value))</code><br><code>101 canonicalJson(value)</code> | <code>101 sha256Text(canonicalJson(value))</code> | — | — |
