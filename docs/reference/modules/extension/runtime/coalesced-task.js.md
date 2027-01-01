---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/coalesced-task.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/coalesced-task.js)


[구현](../../../../../extension/runtime/coalesced-task.js) · <code>SHA-256 fc2863a9cc29733fb0e620b0688ff430f0421ea64ba44367952f1bf4e47b164d</code>

**외부 공개 이름** <code>createCoalescedTask</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 16 | <code>import { createCoalescedTask }</code> |
| [extension/controller-connection.js](../controller-connection.js.md) | 4 | <code>import { createCoalescedTask }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [coalesced-task.js:1](../../../../../extension/runtime/coalesced-task.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [coalesced-task.js:2](../../../../../extension/runtime/coalesced-task.js#L2) · 열 8 <code>createCoalescedTask(operation)</code> | — | <code>4 L4 · 열 10</code> | <code>3 running = null</code><br><code>3 pending = false</code> | — |
| [coalesced-task.js:4](../../../../../extension/runtime/coalesced-task.js#L4) · 열 10 <code>λ(value)</code><br>↳ <code>createCoalescedTask L2 · 열 8</code> | <code>6 Promise.resolve().then(L6 · 열 52).finally(L8 · 열 16)</code> | <code>9 running</code> | <code>5 latest = value</code><br><code>5 pending = true</code><br><code>6 running = Promise.resolve().then(L6 · 열 52).finally(L8 · 열 16)</code> | <code>6 if !running</code> |
| [coalesced-task.js:6](../../../../../extension/runtime/coalesced-task.js#L6) · 열 52 <code>async Promise.resolve&#91;0&#93;()</code><br>↳ <code>λ@4.10</code> | <code>7 await operation(latest)</code> | — | <code>7 pending = false</code> | <code>7 While pending</code> |
| [coalesced-task.js:8](../../../../../extension/runtime/coalesced-task.js#L8) · 열 16 <code>Promise.resolve&#91;0&#93;()</code><br>↳ <code>λ@4.10</code> | — | — | <code>8 running = null</code> | — |
