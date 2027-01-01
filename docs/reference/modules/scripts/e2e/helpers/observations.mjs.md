---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/observations.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/observations.mjs)


[구현](../../../../../../scripts/e2e/helpers/observations.mjs) · <code>SHA-256 6c690a54c5c6d8b8e64e67f940985e445fc5c8fceaec9a8eb2d18a051cb67220</code>

**외부 공개 이름** <code>waitForState</code><br><code>canonicalText</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/initial-tab-selection.mjs](initial-tab-selection.mjs.md) | 5 | <code>import { waitForState }</code> |
| [scripts/e2e/helpers/lifecycle.mjs](lifecycle.mjs.md) | 9 | <code>import { waitForState, canonicalText }</code> |
| [scripts/e2e/helpers/preparation.mjs](preparation.mjs.md) | 1 | <code>import { waitForState }</code> |
| [scripts/e2e/helpers/review.mjs](review.mjs.md) | 1 | <code>import { waitForState }</code> |
| [scripts/e2e/helpers/worker.mjs](worker.mjs.md) | 9 | <code>import { waitForState, canonicalText }</code> |
| [scripts/e2e/worker-recovery-browser.mjs](../worker-recovery-browser.mjs.md) | 7 | <code>import { waitForState }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [observations.mjs:1](../../../../../../scripts/e2e/helpers/observations.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [observations.mjs:2](../../../../../../scripts/e2e/helpers/observations.mjs#L2) · 열 8 <code>waitForState(page, predicate, { timeout = 90000 } = {})</code> | <code>4 pending ← new Promise(L4 · 열 31)</code><br><code>30 pending.catch(L30 · 열 17)</code> | <code>31 pending</code> | <code>3 settled = false</code> | — |
| [observations.mjs:4](../../../../../../scripts/e2e/helpers/observations.mjs#L4) · 열 31 <code>λ(resolve, reject)</code><br>↳ <code>waitForState L2 · 열 8</code> | <code>25 page.on('response', observe)</code><br><code>25 page.once('close', closed)</code><br><code>26 setTimeout(L26 · 열 24, timeout)</code> | — | <code>26 timer = setTimeout(L26 · 열 24, timeout)</code> | — |
| [observations.mjs:5](../../../../../../scripts/e2e/helpers/observations.mjs#L5) · 열 20 <code>finish(error, body)</code><br>↳ <code>λ@4.31</code> | <code>7 clearTimeout(timer)</code><br><code>7 page.off('response', observe)</code><br><code>7 page.off('close', closed)</code><br><code>8 reject(error)</code><br><code>8 resolve(body)</code> | <code>6 undefined</code> | <code>7 settled = true</code> | <code>6 if settled → Return</code><br><code>8 if error</code> |
| [observations.mjs:10](../../../../../../scripts/e2e/helpers/observations.mjs#L10) · 열 20 <code>closed()</code><br>↳ <code>λ@4.31</code> | <code>10 finish(new Error('Dashboard closed while waiting for state'))</code><br><code>10 new Error('Dashboard closed while waiting for state')</code> | <code>finish(new Error('Dashboard closed while waiting for state'))</code> | — | — |
| [observations.mjs:11](../../../../../../scripts/e2e/helpers/observations.mjs#L11) · 열 21 <code>async observe(response)</code><br>↳ <code>λ@4.31</code> | <code>12 response.url()</code><br><code>12 response.status()</code><br><code>15 await response.json()</code><br><code>19 /No resource with given identifier&#124;No data found for resource&#124;Response body is not available&#124;navigated away/u.test(error.message)</code><br><code>20 finish(error)</code><br><code>22 await predicate(body)</code><br><code>22 finish(null, body)</code><br><code>23 finish(error)</code> | <code>12 undefined</code><br><code>19 undefined</code><br><code>20 undefined</code> | <code>15 body = await response.json()</code> | <code>12 if ((settled &#124;&#124; (new URL(response.url()).pathname !== '/api/state')) &#124;&#124; (response.status() !== 200)) → Return</code><br><code>16 Catch error</code><br><code>19 if /No resource with given identifier&#124;No data found for resource&#124;Response body is not available&#124;navigated away/u.test(error.message) → Return</code><br><code>22 if (!settled &amp;&amp; await predicate(body))</code><br><code>23 Catch error</code> |
| [observations.mjs:26](../../../../../../scripts/e2e/helpers/observations.mjs#L26) · 열 24 <code>setTimeout&#91;0&#93;()</code><br>↳ <code>λ@4.31</code> | <code>26 finish(new Error(&#96;Dashboard state predicate did not match within ${timeout}ms&#96;))</code><br><code>26 new Error(&#96;Dashboard state predicate did not match within ${timeout}ms&#96;)</code> | <code>finish(new Error(&#96;Dashboard state predicate did not match within ${timeout}ms&#96;))</code> | — | — |
| [observations.mjs:30](../../../../../../scripts/e2e/helpers/observations.mjs#L30) · 열 17 <code>pending.catch&#91;0&#93;()</code><br>↳ <code>waitForState L2 · 열 8</code> | — | — | — | — |
| [observations.mjs:34](../../../../../../scripts/e2e/helpers/observations.mjs#L34) · 열 30 <code>canonicalText(text)</code> | <code>34 text.replace(/\r\n/gu, '\n')</code> | <code>text.replace(/\r\n/gu, '\n')</code> | — | — |
