---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/child-close.js

[모듈 색인](../../README.md) · [소스](../../../../../src/runtime/child-close.js)


[구현](../../../../../src/runtime/child-close.js) · <code>SHA-256 be208e29ff9651a8322ac024ddf88cd8e6e0e4d197b093f4f7995bc5f307e716</code>

**외부 공개 이름** <code>observeChildClose</code><br><code>waitChildClose</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/diagnose-server.mjs](../../scripts/diagnose-server.mjs.md) | 8 | <code>import { observeChildClose }</code> |
| [scripts/e2e/helpers/process.mjs](../../scripts/e2e/helpers/process.mjs.md) | 1 | <code>import { observeChildClose, waitChildClose }</code> |
| [scripts/e2e/platform/process.mjs](../../scripts/e2e/platform/process.mjs.md) | 4 | <code>import { observeChildClose }</code> |
| [scripts/run-tests.mjs](../../scripts/run-tests.mjs.md) | 8 | <code>import {observeChildClose, waitChildClose}</code> |
| [src/evidence/candidate-evidence.js](../evidence/candidate-evidence.js.md) | 8 | <code>import { observeChildClose, waitChildClose }</code> |
| [src/runtime/codex/process-manager.js](codex/process-manager.js.md) | 11 | <code>import { observeChildClose, waitChildClose }</code> |
| [src/runtime/workers/generic-jsonl-worker.js](workers/generic-jsonl-worker.js.md) | 4 | <code>import { observeChildClose, waitChildClose }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [child-close.js:1](../../../../../src/runtime/child-close.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [child-close.js:4](../../../../../src/runtime/child-close.js#L4) · 열 8 <code>observeChildClose(child)</code> | <code>8 streams ← &#91;child.stdin, child.stdout, child.stderr&#93;.filter(Boolean)</code><br><code>10 promise ← new Promise(L10 · 열 31)</code> | <code>28 {promise, result: L28 · 열 29}</code> | <code>7 ipcClosed = !child.connected</code> | — |
| [child-close.js:10](../../../../../src/runtime/child-close.js#L10) · 열 31 <code>λ(resolve)</code><br>↳ <code>observeChildClose L4 · 열 8</code> | <code>25 child.once('close', closed)</code><br><code>25 child.once('exit', exit)</code><br><code>25 child.once('disconnect', disconnect)</code><br><code>26 stream.once('close', check)</code> | — | — | <code>26 ForOf const stream of streams</code> |
| [child-close.js:11](../../../../../src/runtime/child-close.js#L11) · 열 20 <code>finish(value)</code><br>↳ <code>λ@10.31</code> | <code>14 child.off('close', closed)</code><br><code>14 child.off('exit', exit)</code><br><code>14 child.off('disconnect', disconnect)</code><br><code>15 stream.off('close', check)</code><br><code>16 resolve(result)</code> | <code>12 undefined</code> | <code>13 result = value</code> | <code>12 if result → Return</code><br><code>15 ForOf const stream of streams</code> |
| [child-close.js:21](../../../../../src/runtime/child-close.js#L21) · 열 19 <code>check()</code><br>↳ <code>λ@10.31</code> | <code>21 streams.every(L21 · 열 68)</code><br><code>21 finish(exited)</code> | — | — | <code>21 if ((exited &amp;&amp; ipcClosed) &amp;&amp; streams.every(L21 · 열 68))</code> |
| [child-close.js:21](../../../../../src/runtime/child-close.js#L21) · 열 68 <code>streams.every&#91;0&#93;(stream)</code><br>↳ <code>check L21 · 열 19</code> | — | <code>stream.closed</code> | — | — |
| [child-close.js:22](../../../../../src/runtime/child-close.js#L22) · 열 20 <code>closed(code, signal)</code><br>↳ <code>λ@10.31</code> | <code>22 finish({code, signal})</code> | <code>finish({code, signal})</code> | — | — |
| [child-close.js:23](../../../../../src/runtime/child-close.js#L23) · 열 18 <code>exit(code, signal)</code><br>↳ <code>λ@10.31</code> | <code>23 check()</code> | — | <code>23 exited = {code, signal}</code> | — |
| [child-close.js:24](../../../../../src/runtime/child-close.js#L24) · 열 24 <code>disconnect()</code><br>↳ <code>λ@10.31</code> | <code>24 check()</code> | — | <code>24 ipcClosed = true</code> | — |
| [child-close.js:28](../../../../../src/runtime/child-close.js#L28) · 열 29 <code>result()</code><br>↳ <code>observeChildClose L4 · 열 8</code> | — | <code>28 result</code> | — | — |
| [child-close.js:37](../../../../../src/runtime/child-close.js#L37) · 열 8 <code>async waitChildClose(child, observation, {timeoutMs, request = () =&gt; {}, onDeadline = () =&gt; {}, forceClose = () =&gt; { if (child.exitCode === null &amp;&amp; child.signalCode === null) child.kill('SIGKILL'); }})</code> | <code>40 forcedCleanup ← Promise.resolve()</code><br><code>43 deadline ← new Promise(L43 · 열 34)</code><br><code>56 request()</code><br><code>57 await Promise.race(&#91;observation.promise, deadline&#93;)</code><br><code>62 await Promise.race(&#91;observation.promise, new Promise(L62 · 열 67)&#93;)</code><br><code>62 new Promise(L62 · 열 67)</code><br><code>63 clearTimeout(drain)</code><br><code>67 clearTimeout(timer)</code> | <code>39 observation.result</code><br><code>57 await Promise.race(&#91;observation.promise, deadline&#93;)</code><br><code>throw 65 error</code> | — | <code>39 if observation.result → Return</code><br><code>58 Catch error</code><br><code>59 if (error.code === 'CHILD_CLOSE_DEADLINE')</code> |
| [child-close.js:37](../../../../../src/runtime/child-close.js#L37) · 열 80 <code>λ()</code><br>↳ <code>waitChildClose L37 · 열 8</code> | — | — | — | — |
| [child-close.js:37](../../../../../src/runtime/child-close.js#L37) · 열 103 <code>λ()</code><br>↳ <code>waitChildClose L37 · 열 8</code> | — | — | — | — |
| [child-close.js:38](../../../../../src/runtime/child-close.js#L38) · 열 16 <code>λ()</code><br>↳ <code>waitChildClose L37 · 열 8</code> | <code>38 child.kill('SIGKILL')</code> | — | — | <code>38 if ((child.exitCode === null) &amp;&amp; (child.signalCode === null))</code> |
| [child-close.js:43](../../../../../src/runtime/child-close.js#L43) · 열 34 <code>λ(_, reject)</code><br>↳ <code>waitChildClose L37 · 열 8</code> | <code>44 setTimeout(L44 · 열 26, timeoutMs)</code> | — | <code>44 timer = setTimeout(L44 · 열 26, timeoutMs)</code> | — |
| [child-close.js:44](../../../../../src/runtime/child-close.js#L44) · 열 26 <code>setTimeout&#91;0&#93;()</code><br>↳ <code>λ@43.34</code> | <code>45 onDeadline()</code><br><code>46 error ← Object.assign(new Error('Child process resource closure deadline exceeded'), {code: 'CHILD_CLOSE_DEADLINE', pid: child.pid, cleanupError: null})</code><br><code>46 new Error('Child process resource closure deadline exceeded')</code><br><code>49 Promise.resolve().then(forceClose).catch(L49 · 열 66)</code><br><code>53 reject(error)</code> | — | <code>49 forcedCleanup = Promise.resolve().then(forceClose).catch(L49 · 열 66)</code> | <code>45 Catch </code> |
| [child-close.js:49](../../../../../src/runtime/child-close.js#L49) · 열 66 <code>Promise.resolve&#91;0&#93;(cause)</code><br>↳ <code>setTimeout&#91;0&#93;@44.26</code> | <code>51 child.kill('SIGKILL')</code> | — | <code>50 error.cleanupError = (cause?.code ?? 'FORCED_CLEANUP_FAILED')</code> | <code>51 Catch </code> |
| [child-close.js:62](../../../../../src/runtime/child-close.js#L62) · 열 67 <code>λ(resolve)</code><br>↳ <code>waitChildClose L37 · 열 8</code> | <code>62 setTimeout(resolve, 1000)</code> | — | <code>62 drain = setTimeout(resolve, 1000)</code> | — |
