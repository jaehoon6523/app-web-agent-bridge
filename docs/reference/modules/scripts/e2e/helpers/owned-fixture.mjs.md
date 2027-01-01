---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/owned-fixture.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/owned-fixture.mjs)


[구현](../../../../../../scripts/e2e/helpers/owned-fixture.mjs) · <code>SHA-256 04b94007bf62b97788a5241a23fa31989c141fa0f7dfe51c2649dece200e6a09</code>

**외부 공개 이름** <code>removeOwnedFixture</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → removeOwnedFixture L9 · 열 8</code> |
| 2 | <code>node:fs</code> | <code>import fs</code> | <code>fs → λ@10.12, removeOwnedFixture L9 · 열 8</code> |
| 3 | <code>node:timers/promises</code> | <code>import {setTimeout as wait}</code> | <code>wait → removeOwnedFixture L9 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/process.mjs](process.mjs.md) | 10 | <code>import { removeOwnedFixture }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [owned-fixture.mjs:1](../../../../../../scripts/e2e/helpers/owned-fixture.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [owned-fixture.mjs:9](../../../../../../scripts/e2e/helpers/owned-fixture.mjs#L9) · 열 8 <code>async removeOwnedFixture(root, {timeoutMs = 2500, retryDelayMs = 75, remove = directory =&gt; fs.promises.rm(directory, {recursive:true, force:true, maxRetries:0})} = {})</code> | <code>11 assert.ok(((timeoutMs &gt; 0) &amp;&amp; (retryDelayMs &gt; 0)), 'fixture cleanup needs a positive time budget')</code><br><code>12 performance.now()</code><br><code>19 performance.now()</code><br><code>19 exhausted(lastLockError)</code><br><code>22 await remove(root)</code><br><code>23 assert.equal(fs.existsSync(root), false, 'owned fixture directory must be removed')</code><br><code>23 fs.existsSync(root)</code><br><code>26 performance.now()</code><br><code>26 exhausted(lastLockError, true)</code><br><code>30 &#91;'EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'&#93;.includes(error.code)</code><br><code>32 performance.now()</code><br><code>33 exhausted(error)</code><br><code>34 await wait(Math.min(retryDelayMs, remaining))</code><br><code>34 Math.min(retryDelayMs, remaining)</code> | <code>27 undefined</code><br><code>throw 19 exhausted(lastLockError)</code><br><code>throw 26 exhausted(lastLockError, true)</code><br><code>throw 29 error</code><br><code>throw 30 error</code><br><code>throw 33 exhausted(error)</code> | <code>12 deadline = (performance.now() + timeoutMs)</code><br><code>13 retries = 0</code><br><code>31 lastLockError = error</code><br><code>32 remaining = (deadline - performance.now())</code><br><code>35 retries++</code> | <code>17 For </code><br><code>19 if (performance.now() &gt;= deadline) → Throw</code><br><code>26 if (performance.now() &gt;= deadline) → Throw</code><br><code>28 Catch error</code><br><code>29 if (error.code === 'OWNED_FIXTURE_CLEANUP_DEADLINE') → Throw</code><br><code>30 if !&#91;'EBUSY','EPERM','EACCES','ENOTEMPTY'&#93;.includes(error.code) → Throw</code><br><code>33 if (remaining &lt;= 0) → Throw</code> |
| [owned-fixture.mjs:10](../../../../../../scripts/e2e/helpers/owned-fixture.mjs#L10) · 열 12 <code>λ(directory)</code><br>↳ <code>removeOwnedFixture L9 · 열 8</code> | <code>10 fs.promises.rm(directory, {recursive: true, force: true, maxRetries: 0})</code> | <code>fs.promises.rm(directory, {recursive: true, force: true, maxRetries: 0})</code> | — | — |
| [owned-fixture.mjs:14](../../../../../../scripts/e2e/helpers/owned-fixture.mjs#L14) · 열 21 <code>exhausted(cause, completedAfterDeadline = false)</code><br>↳ <code>removeOwnedFixture L9 · 열 8</code> | <code>14 Object.assign(new Error(&#96;Owned fixture cleanup retry budget ${timeoutMs}ms exceeded after ${retries} retries&#96;, {cause}), {code: 'OWNED_FIXTURE_CLEANUP_DEADLINE', retries, timeoutMs, completedAfterDeadline})</code><br><code>15 new Error(&#96;Owned fixture cleanup retry budget ${timeoutMs}ms exceeded after ${retries} retries&#96;, {cause})</code> | <code>Object.assign(new Error(&#96;Owned fixture cleanup retry budget ${timeoutMs}ms exceeded after ${retries} retries&#96;, {cause}), {code: 'OWNED_FIXTURE_CLEANUP_DEADLINE', retries, timeoutMs, completedAfterDeadline})</code> | — | — |
