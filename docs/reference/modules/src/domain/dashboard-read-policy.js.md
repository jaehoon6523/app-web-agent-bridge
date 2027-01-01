---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/dashboard-read-policy.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/dashboard-read-policy.js)


[구현](../../../../../src/domain/dashboard-read-policy.js) · <code>SHA-256 22613e2ac852b024b8519d8f7d5bb28e5b55cd5846d43ac6c13bdb8056c85f98</code>

**외부 공개 이름** <code>MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS</code><br><code>DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS</code><br><code>DASHBOARD_READ_RESPONSE_BUDGET_MS</code><br><code>DASHBOARD_READ_RESPONSE_RESERVE_MS</code><br><code>MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS</code><br><code>validateDashboardRuntimeReadTimeout</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/config.js](../config.js.md) | 1 | <code>import { DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS }</code> |
| [src/orchestration/dashboard-controller.js](../orchestration/dashboard-controller.js.md) | 1 | <code>import { DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, validateDashboardRuntimeReadTimeout }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [dashboard-read-policy.js:1](../../../../../src/domain/dashboard-read-policy.js#L1) · 열 1 <code>module</code> | — | — | <code>MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS = 100</code><br><code>DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS = 2000</code><br><code>DASHBOARD_READ_RESPONSE_BUDGET_MS = 5000</code><br><code>DASHBOARD_READ_RESPONSE_RESERVE_MS = 1000</code><br><code>MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS = (DASHBOARD_READ_RESPONSE_BUDGET_MS - DASHBOARD_READ_RESPONSE_RESERVE_MS)</code> | — |
| [dashboard-read-policy.js:10](../../../../../src/domain/dashboard-read-policy.js#L10) · 열 8 <code>validateDashboardRuntimeReadTimeout(value)</code> | <code>11 Number.isSafeInteger(value)</code><br><code>12 new RangeError(&#96;dashboard runtime read timeout must be an integer between 1 and ${MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS}.&#96;)</code> | <code>14 value</code><br><code>throw 12 new RangeError(&#96;dashboard runtime read timeout must be an integer between 1 and ${MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS}.&#96;)</code> | — | <code>11 if ((!Number.isSafeInteger(value) &#124;&#124; (value &lt; 1)) &#124;&#124; (value &gt; MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS)) → Throw</code> |
