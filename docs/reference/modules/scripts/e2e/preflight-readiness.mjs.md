---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/preflight-readiness.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/preflight-readiness.mjs)


[구현](../../../../../scripts/e2e/preflight-readiness.mjs) · <code>SHA-256 cf5ee7b7bcfa5a088157efaddaa6dfc00df3a56ea32c275b378f22347b5bed05</code>

**외부 공개 이름** <code>waitForPreflight</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/process.mjs](helpers/process.mjs.md) | 9 | <code>import { waitForPreflight }</code> |
| [scripts/e2e/startup.mjs](startup.mjs.md) | 8 | <code>import { waitForPreflight }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [preflight-readiness.mjs:1](../../../../../scripts/e2e/preflight-readiness.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [preflight-readiness.mjs:1](../../../../../scripts/e2e/preflight-readiness.mjs#L1) · 열 8 <code>async waitForPreflight(url, { timeoutMs = 15000, checkAlive = () =&gt; {}, fetchResponse = fetch } = {})</code> | <code>2 Date.now()</code><br><code>4 Date.now()</code><br><code>5 await checkAlive()</code><br><code>7 response ← await fetchResponse(url, {signal: AbortSignal.timeout(Math.max(1, Math.min(1000, (deadline - Date.now()))))})</code><br><code>7 AbortSignal.timeout(Math.max(1, Math.min(1000, (deadline - Date.now()))))</code><br><code>7 Math.max(1, Math.min(1000, (deadline - Date.now())))</code><br><code>7 Math.min(1000, (deadline - Date.now()))</code><br><code>7 Date.now()</code><br><code>8 body ← await response.json()</code><br><code>11 Boolean(((body?.checks &amp;&amp; (typeof body.checks === 'object')) &amp;&amp; !Array.isArray(body.checks)))</code><br><code>11 Array.isArray(body.checks)</code><br><code>17 &#91;'connect', 'read', 'write', 'getaddrinfo'&#93;.includes(cause?.syscall)</code><br><code>18 Array.isArray(cause?.errors)</code><br><code>18 cause.errors.slice(0, 4).map(L18 · 열 85)</code><br><code>20 Date.now()</code><br><code>21 await new Promise(L21 · 열 42)</code><br><code>23 Object.assign(new Error(&#96;Preflight readiness failed: ${JSON.stringify(lastObservation)}&#96;), {lastObservation})</code><br><code>23 new Error(&#96;Preflight readiness failed: ${JSON.stringify(lastObservation)}&#96;)</code><br><code>23 JSON.stringify(lastObservation)</code> | <code>12 {preflight: body, lastObservation}</code><br><code>throw 23 Object.assign(new Error(&#96;Preflight readiness failed: ${JSON.stringify(lastObservation)}&#96;), {lastObservation})</code> | <code>2 deadline = (Date.now() + timeoutMs)</code><br><code>3 lastObservation = {kind: 'NO_RESPONSE'}</code><br><code>10 lastObservation = {kind: 'HTTP_RESPONSE', status: response.status, checksPresent: Boolean(((body?.checks &amp;&amp; (typeof body.checks === 'object')) &amp;&amp; !Array.isArray(body.checks)))}</code><br><code>14 cause = error.cause</code><br><code>15 lastObservation = {kind: 'READ_FAILURE', errorName: error.name, errorCode: (error.code ?? null), causeCode: (cause?.code ?? null), causeSyscall: (&#91;'connect', 'read', 'write', 'getaddrinfo'&#93;.includes(cause?.syscall) ? cause.syscall : null), nestedCauseCodes: (Array.isArray(cause?.errors) ? cause.errors.slice(0, 4).map(L18 · 열 85) : &#91;&#93;)}</code><br><code>20 remaining = (deadline - Date.now())</code> | <code>4 While (Date.now() &lt; deadline)</code><br><code>12 if ((response.status === 200) &amp;&amp; lastObservation.checksPresent) → Return</code><br><code>13 Catch error</code><br><code>21 if (remaining &gt; 0)</code> |
| [preflight-readiness.mjs:1](../../../../../scripts/e2e/preflight-readiness.mjs#L1) · 열 79 <code>λ()</code><br>↳ <code>waitForPreflight L1 · 열 8</code> | — | — | — | — |
| [preflight-readiness.mjs:18](../../../../../scripts/e2e/preflight-readiness.mjs#L18) · 열 85 <code>cause.errors.slice&#91;0&#93;(item)</code><br>↳ <code>waitForPreflight L1 · 열 8</code> | — | <code>(item?.code ?? null)</code> | — | — |
| [preflight-readiness.mjs:21](../../../../../scripts/e2e/preflight-readiness.mjs#L21) · 열 42 <code>λ(resolve)</code><br>↳ <code>waitForPreflight L1 · 열 8</code> | <code>21 setTimeout(resolve, Math.min(50, remaining))</code><br><code>21 Math.min(50, remaining)</code> | <code>setTimeout(resolve, Math.min(50, remaining))</code> | — | — |
