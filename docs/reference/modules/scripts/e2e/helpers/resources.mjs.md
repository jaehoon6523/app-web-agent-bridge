---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/resources.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/resources.mjs)


[구현](../../../../../../scripts/e2e/helpers/resources.mjs) · <code>SHA-256 dbf669b85ab4d189225180d1fd5d46cd762fb3b59e384b0bde9c36b30e5e11d4</code>

**외부 공개 이름** <code>createResourceOwner</code><br><code>resources</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [scripts/e2e/helpers/deadline.mjs](deadline.mjs.md) | <code>import { bounded }</code> | <code>bounded → async &#91;-1&#93;@16.18</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/browser-extension-suite.mjs](../../browser-extension-suite.mjs.md) | 160 | <code>import { resources }</code> |
| [scripts/e2e/flow-runner.mjs](../flow-runner.mjs.md) | 12 | <code>import { resources }</code> |
| [scripts/e2e/helpers/dashboard.mjs](dashboard.mjs.md) | 7 | <code>import { resources }</code> |
| [scripts/e2e/helpers/extension.mjs](extension.mjs.md) | 7 | <code>import { resources }</code> |
| [scripts/e2e/helpers/initial-tab-selection.mjs](initial-tab-selection.mjs.md) | 7 | <code>import { resources }</code> |
| [scripts/e2e/helpers/lifecycle.mjs](lifecycle.mjs.md) | 1 | <code>import { resources }</code> |
| [scripts/e2e/helpers/preparation.mjs](preparation.mjs.md) | 2 | <code>import { resources }</code> |
| [scripts/e2e/helpers/review.mjs](review.mjs.md) | 2 | <code>import { resources }</code> |
| [scripts/e2e/helpers/worker.mjs](worker.mjs.md) | 1 | <code>import { resources }</code> |
| [scripts/e2e/startup.mjs](../startup.mjs.md) | 9 | <code>import { createResourceOwner }</code> |
| [tests/helpers/dashboard-first-load-browser.mjs](../../../tests/helpers/dashboard-first-load-browser.mjs.md) | 6 | <code>import { resources }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [resources.mjs:1](../../../../../../scripts/e2e/helpers/resources.mjs#L1) · 열 1 <code>module</code> | <code>3 owners ← new WeakMap()</code> | — | <code>owners = new WeakMap()</code> | — |
| [resources.mjs:5](../../../../../../scripts/e2e/helpers/resources.mjs#L5) · 열 8 <code>createResourceOwner()</code> | — | <code>9 {add: L10 · 열 8, close: L14 · 열 10}</code> | <code>6 entries = &#91;&#93;</code><br><code>7 finalizing = false</code> | — |
| [resources.mjs:10](../../../../../../scripts/e2e/helpers/resources.mjs#L10) · 열 8 <code>add(name, dispose, phase = 20, timeout = 10000)</code><br>↳ <code>createResourceOwner L5 · 열 8</code> | <code>11 new Error('Resource registered during finalization')</code><br><code>12 entries.push({name, dispose, phase, timeout})</code> | <code>throw 11 new Error('Resource registered during finalization')</code> | — | <code>11 if finalizing → Throw</code> |
| [resources.mjs:14](../../../../../../scripts/e2e/helpers/resources.mjs#L14) · 열 10 <code>close()</code><br>↳ <code>createResourceOwner L5 · 열 8</code> | <code>16 L16 · 열 18()</code> | <code>15 closing</code><br><code>25 closing</code> | <code>16 closing = L16 · 열 18()</code> | <code>15 if closing → Return</code> |
| [resources.mjs:16](../../../../../../scripts/e2e/helpers/resources.mjs#L16) · 열 18 <code>async async &#91;-1&#93;()</code><br>↳ <code>close L14 · 열 10</code> | <code>19 entries.sort(L19 · 열 38)</code><br><code>20 await bounded(Promise.resolve().then(L20 · 열 50), entry.timeout)</code><br><code>20 Promise.resolve().then(L20 · 열 50)</code><br><code>21 errors.push(new Error(&#96;E2E cleanup failed: ${entry.name}&#96;, {cause}))</code><br><code>21 new Error(&#96;E2E cleanup failed: ${entry.name}&#96;, {cause})</code><br><code>23 new AggregateError(errors, errors.map(L23 · 열 68).join('\n'))</code><br><code>23 errors.map(L23 · 열 68).join('\n')</code> | <code>throw 23 new AggregateError(errors, errors.map(L23 · 열 68).join('\n'))</code> | <code>17 finalizing = true</code><br><code>18 errors = &#91;&#93;</code> | <code>19 ForOf const entry of entries.sort(L19 · 열 38)</code><br><code>21 Catch cause</code><br><code>23 if errors.length → Throw</code> |
| [resources.mjs:19](../../../../../../scripts/e2e/helpers/resources.mjs#L19) · 열 38 <code>entries.sort&#91;0&#93;(a, b)</code><br>↳ <code>async &#91;-1&#93;@16.18</code> | — | <code>(a.phase - b.phase)</code> | — | — |
| [resources.mjs:20](../../../../../../scripts/e2e/helpers/resources.mjs#L20) · 열 50 <code>Promise.resolve&#91;0&#93;()</code><br>↳ <code>async &#91;-1&#93;@16.18</code> | <code>20 entry.dispose(errors)</code> | <code>entry.dispose(errors)</code> | — | — |
| [resources.mjs:23](../../../../../../scripts/e2e/helpers/resources.mjs#L23) · 열 68 <code>errors.map&#91;0&#93;(e)</code><br>↳ <code>async &#91;-1&#93;@16.18</code> | — | <code>&#96;${e.message}: ${e.cause?.message}&#96;</code> | — | — |
| [resources.mjs:30](../../../../../../scripts/e2e/helpers/resources.mjs#L30) · 열 8 <code>resources(t)</code> | <code>31 owners.has(t)</code><br><code>31 owners.get(t)</code><br><code>32 owner ← createResourceOwner()</code><br><code>33 owners.set(t, owner)</code><br><code>34 t.after(L34 · 열 11)</code> | <code>31 owners.get(t)</code><br><code>35 owner</code> | — | <code>31 if owners.has(t) → Return</code> |
| [resources.mjs:34](../../../../../../scripts/e2e/helpers/resources.mjs#L34) · 열 11 <code>t.after&#91;0&#93;()</code><br>↳ <code>resources L30 · 열 8</code> | <code>34 owner.close()</code> | <code>owner.close()</code> | — | — |
