---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/progress.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/progress.mjs)


[구현](../../../../../scripts/e2e/progress.mjs) · <code>SHA-256 0307985ba8d8b99200924bd4d623eaa79a9a1b7001cbc15798d34cf78acb8fad</code>

**외부 공개 이름** <code>createProgress</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/suite.mjs](suite.mjs.md) | 7 | <code>import { createProgress }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [progress.mjs:1](../../../../../scripts/e2e/progress.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [progress.mjs:2](../../../../../scripts/e2e/progress.mjs#L2) · 열 8 <code>createProgress(ids, write)</code> | <code>3 allowed ← new Set(ids)</code><br><code>3 done ← new Set()</code><br><code>18 print('starting')</code> | <code>19 {complete, finished: L21 · 열 17, status: L22 · 열 13, consume: L23 · 열 12, flush: L29 · 열 10}</code> | <code>4 pending = ''</code><br><code>4 current = 'starting'</code> | — |
| [progress.mjs:5](../../../../../scripts/e2e/progress.mjs#L5) · 열 17 <code>print(message)</code><br>↳ <code>createProgress L2 · 열 8</code> | <code>5 write(&#96;&#91;E2E ${Math.floor(done.size / ids.length * 100)}%&#93; ${done.size}/${ids.length} ${message}\n&#96;)</code><br><code>5 Math.floor(((done.size / ids.length) * 100))</code> | <code>write(&#96;&#91;E2E ${Math.floor(done.size / ids.length * 100)}%&#93; ${done.size}/${ids.length} ${message}\n&#96;)</code> | — | — |
| [progress.mjs:6](../../../../../scripts/e2e/progress.mjs#L6) · 열 3 <code>complete(id, status)</code><br>↳ <code>createProgress L2 · 열 8</code> | <code>7 allowed.has(id)</code><br><code>7 done.has(id)</code><br><code>8 done.add(id)</code><br><code>10 print(&#96;${id} ${status}${done.size === ids.length ? ' &#124; final summary / process exit pending' : ''}&#96;)</code> | <code>7 undefined</code> | <code>9 current = ((done.size === ids.length) ? 'profiles complete; waiting for summary/process exit' : &#96;${id} finished; waiting for next profile&#96;)</code> | <code>7 if (!allowed.has(id) &#124;&#124; done.has(id)) → Return</code> |
| [progress.mjs:12](../../../../../scripts/e2e/progress.mjs#L12) · 열 3 <code>line(value)</code><br>↳ <code>createProgress L2 · 열 8</code> | <code>13 started ← /^# Subtest: (UF-\d+(?:&#91;ABC&#93;)?)\b/u.exec(value)</code><br><code>14 allowed.has(started&#91;1&#93;)</code><br><code>14 print(current)</code><br><code>15 ended ← /^(not ok&#124;ok) \d+ - (UF-\d+(?:&#91;ABC&#93;)?)\b/u.exec(value)</code><br><code>16 complete(ended&#91;2&#93;, ((ended&#91;1&#93; === 'ok') ? 'PASS' : 'FAIL'))</code> | — | <code>14 current = &#96;${started&#91;1&#93;} running&#96;</code> | <code>14 if (started &amp;&amp; allowed.has(started&#91;1&#93;))</code><br><code>16 if ended</code> |
| [progress.mjs:21](../../../../../scripts/e2e/progress.mjs#L21) · 열 17 <code>finished()</code><br>↳ <code>createProgress L2 · 열 8</code> | — | <code>21 (done.size === ids.length)</code> | — | — |
| [progress.mjs:22](../../../../../scripts/e2e/progress.mjs#L22) · 열 13 <code>status()</code><br>↳ <code>createProgress L2 · 열 8</code> | — | <code>current</code> | — | — |
| [progress.mjs:23](../../../../../scripts/e2e/progress.mjs#L23) · 열 12 <code>consume(chunk)</code><br>↳ <code>createProgress L2 · 열 8</code> | <code>24 String(chunk)</code><br><code>25 lines ← pending.split(/\r?\n/u)</code><br><code>26 lines.pop()</code><br><code>27 line(value)</code> | — | <code>24 pending += String(chunk)</code><br><code>26 pending = lines.pop()</code> | <code>27 ForOf const value of lines</code> |
| [progress.mjs:29](../../../../../scripts/e2e/progress.mjs#L29) · 열 10 <code>flush()</code><br>↳ <code>createProgress L2 · 열 8</code> | <code>29 line(pending)</code> | — | <code>29 pending = ''</code> | <code>29 if pending</code> |
