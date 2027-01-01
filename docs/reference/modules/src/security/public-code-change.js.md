---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/security/public-code-change.js

[모듈 색인](../../README.md) · [소스](../../../../../src/security/public-code-change.js)


[구현](../../../../../src/security/public-code-change.js) · <code>SHA-256 84d2007112b4589760e14ebca142ab2f521142f253380aaaa5182373b1a5dcee</code>

**외부 공개 이름** <code>publicCodeChange</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/security/redaction.js](redaction.js.md) | <code>import { redactForEvidence }</code> | <code>redactForEvidence → publicCodeChange L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 20 | <code>import { publicCodeChange }</code> |
| [src/orchestration/dashboard-controller.js](../orchestration/dashboard-controller.js.md) | 8 | <code>import { publicCodeChange }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [public-code-change.js:1](../../../../../src/security/public-code-change.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [public-code-change.js:3](../../../../../src/security/public-code-change.js#L3) · 열 8 <code>publicCodeChange(value)</code> | <code>11 redactForEvidence(project(value))</code><br><code>11 project(value)</code> | <code>11 redactForEvidence(project(value))</code> | — | — |
| [public-code-change.js:4](../../../../../src/security/public-code-change.js#L4) · 열 3 <code>project(current)</code><br>↳ <code>publicCodeChange L3 · 열 8</code> | <code>5 Array.isArray(current)</code><br><code>5 current.map(project)</code><br><code>7 Object.fromEntries(Object.entries(current).filter(L8 · 열 15).map(L9 · 열 12))</code><br><code>7 Object.entries(current).filter(L8 · 열 15).map(L9 · 열 12)</code> | <code>5 current.map(project)</code><br><code>6 current</code><br><code>7 Object.fromEntries(Object.entries(current).filter(L8 · 열 15).map(L9 · 열 12))</code> | — | <code>5 if Array.isArray(current) → Return</code><br><code>6 if (!current &#124;&#124; (typeof current !== "object")) → Return</code> |
| [public-code-change.js:8](../../../../../src/security/public-code-change.js#L8) · 열 15 <code>Object.entries&#91;0&#93;(&#91;key&#93;)</code><br>↳ <code>project L4 · 열 3</code> | — | <code>(key !== "privateResponseRef")</code> | — | — |
| [public-code-change.js:9](../../../../../src/security/public-code-change.js#L9) · 열 12 <code>Object.entries&#91;0&#93;(&#91;key, child&#93;)</code><br>↳ <code>project L4 · 열 3</code> | <code>9 project(child)</code> | <code>&#91;key, project(child)&#93;</code> | — | — |
