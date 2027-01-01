---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/summary.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/summary.mjs)


[구현](../../../../../scripts/e2e/summary.mjs) · <code>SHA-256 c9a0b66d452c1e4c1f1d1da3ce5917804a09cdff114542785ff48f306135156a</code>

**외부 공개 이름** <code>skippedTests</code><br><code>summarizeRun</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/suite.mjs](suite.mjs.md) | 6 | <code>import { skippedTests, summarizeRun }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [summary.mjs:1](../../../../../scripts/e2e/summary.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [summary.mjs:2](../../../../../scripts/e2e/summary.mjs#L2) · 열 8 <code>skippedTests(tap)</code> | <code>3 &#91;...tap.matchAll(/^\s*(?:not )?ok \d+ - (.*?) # SKIP(?: (.*))?$/gmu)&#93;.map(L4 · 열 10)</code><br><code>3 tap.matchAll(/^\s*(?:not )?ok \d+ - (.*?) # SKIP(?: (.*))?$/gmu)</code> | <code>3 &#91;...tap.matchAll(/^\s*(?:not )?ok \d+ - (.*?) # SKIP(?: (.*))?$/gmu)&#93;.map(L4 · 열 10)</code> | — | — |
| [summary.mjs:4](../../../../../scripts/e2e/summary.mjs#L4) · 열 10 <code>&#91;...tap.matchAll&#91;0&#93;(&#91;, name, reason&#93;)</code><br>↳ <code>skippedTests L2 · 열 8</code> | — | <code>{name, reason: (reason ?? '')}</code> | — | — |
| [summary.mjs:6](../../../../../scripts/e2e/summary.mjs#L6) · 열 8 <code>summarizeRun(flows, results, skips, gateFailed = false)</code> | <code>7 expected ← new Map(flows.filter(L7 · 열 41).map(L8 · 열 10))</code><br><code>7 flows.filter(L7 · 열 41).map(L8 · 열 10)</code><br><code>9 seen ← new Set()</code><br><code>12 expected.has(skip.name)</code><br><code>12 expected.get(skip.name)</code><br><code>12 seen.has(skip.name)</code><br><code>13 seen.add(skip.name)</code><br><code>18 result ← results.get(flow.id)</code><br><code>21 seen.has(&#96;${flow.id} full continuation&#96;)</code><br><code>22 failures.push(flow.id)</code><br><code>26 failures.push('GATE_PROCESS')</code><br><code>31 flows.some(L31 · 열 61)</code> | <code>27 {specComplete: flows.filter(L27 · 열 38).length, fullRunnablePassed, initialSpinePassed, continuationBlocked: flows.filter(L29 · 열 38).length, failed, unexpectedSkips, failures, verdict: ((failed &#124;&#124; unexpectedSkips) ? 'FAIL' : (flows.some(L31 · 열 61) ? 'SPINE_GATE_PASS_WITH_BLOCKED_CONTINUATIONS' : 'FULL_PROFILE_PASS_CONTROLLED_EXTERNAL_BOUNDARIES'))}</code> | <code>10 unexpectedSkips = 0</code><br><code>12 unexpectedSkips++</code><br><code>15 fullRunnablePassed = 0</code><br><code>15 initialSpinePassed = 0</code><br><code>15 failed = 0</code><br><code>16 failures = &#91;&#93;</code><br><code>19 passed = ((flow.execution === 'RUNNABLE') ? ((result?.outcome === 'PROFILE_PASS') &#124;&#124; ((flow.id === 'UF-01A') &amp;&amp; (result?.outcome === 'PASS'))) : ((result?.outcome === 'INITIAL_SPINE_PASS') &amp;&amp; seen.has(&#96;${flow.id} full continuation&#96;)))</code><br><code>22 failed++</code><br><code>23 fullRunnablePassed++</code><br><code>24 initialSpinePassed++</code><br><code>26 failed++</code> | <code>11 ForOf const skip of skips</code><br><code>12 if ((!expected.has(skip.name) &#124;&#124; (expected.get(skip.name) !== skip.reason)) &#124;&#124; seen.has(skip.name))</code><br><code>17 ForOf const flow of flows</code><br><code>22 if !passed</code><br><code>23 if (flow.execution === 'RUNNABLE')</code><br><code>26 if (gateFailed &amp;&amp; (failed === 0))</code> |
| [summary.mjs:7](../../../../../scripts/e2e/summary.mjs#L7) · 열 41 <code>flows.filter&#91;0&#93;(f)</code><br>↳ <code>summarizeRun L6 · 열 8</code> | — | <code>(f.execution === 'BLOCKED')</code> | — | — |
| [summary.mjs:8](../../../../../scripts/e2e/summary.mjs#L8) · 열 10 <code>flows.filter&#91;0&#93;(f)</code><br>↳ <code>summarizeRun L6 · 열 8</code> | — | <code>&#91;&#96;${f.id} full continuation&#96;, f.gap&#93;</code> | — | — |
| [summary.mjs:27](../../../../../scripts/e2e/summary.mjs#L27) · 열 38 <code>flows.filter&#91;0&#93;(f)</code><br>↳ <code>summarizeRun L6 · 열 8</code> | — | <code>(f.specWave === 'W1-4 COMPLETE')</code> | — | — |
| [summary.mjs:29](../../../../../scripts/e2e/summary.mjs#L29) · 열 38 <code>flows.filter&#91;0&#93;(f)</code><br>↳ <code>summarizeRun L6 · 열 8</code> | — | <code>(f.execution === 'BLOCKED')</code> | — | — |
| [summary.mjs:31](../../../../../scripts/e2e/summary.mjs#L31) · 열 61 <code>flows.some&#91;0&#93;(f)</code><br>↳ <code>summarizeRun L6 · 열 8</code> | — | <code>(f.execution === 'BLOCKED')</code> | — | — |
