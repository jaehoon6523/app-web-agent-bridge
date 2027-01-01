---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/diagnostics/repair-summary.js

[모듈 색인](../../README.md) · [소스](../../../../../src/diagnostics/repair-summary.js)


[구현](../../../../../src/diagnostics/repair-summary.js) · <code>SHA-256 c89ae5b92653befcac843830b007b8a14cc62cf8f605d48ce43d5b4eb2ee5c12</code>

**외부 공개 이름** <code>repairDiagnosticSummary</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → repairDiagnosticSummary L6 · 열 8</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → repairDiagnosticSummary L6 · 열 8</code> |
| 3 | [src/diagnostics/diagnostic-schema.js](diagnostic-schema.js.md) | <code>import { diagnosticId, diagnosticToken, diagnosticFlag }</code> | <code>diagnosticId → repairDiagnosticSummary L6 · 열 8</code><br><code>diagnosticToken → repairDiagnosticSummary L6 · 열 8</code><br><code>diagnosticFlag → events.filter&#91;0&#93;@24.23</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/repair-selectors.mjs](../../scripts/repair-selectors.mjs.md) | 2 | <code>import { repairDiagnosticSummary }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [repair-summary.js:1](../../../../../src/diagnostics/repair-summary.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [repair-summary.js:4](../../../../../src/diagnostics/repair-summary.js#L4) · 열 14 <code>hash(value)</code> | <code>4 /^sha256:&#91;a-f0-9&#93;{64}$/u.test(value)</code> | <code>(((typeof value === 'string') &amp;&amp; /^sha256:&#91;a-f0-9&#93;{64}$/u.test(value)) ? value : null)</code> | — | — |
| [repair-summary.js:5](../../../../../src/diagnostics/repair-summary.js#L5) · 열 16 <code>commit(value)</code> | <code>5 /^&#91;a-f0-9&#93;{40}$/u.test(value)</code> | <code>(((typeof value === 'string') &amp;&amp; /^&#91;a-f0-9&#93;{40}$/u.test(value)) ? value : null)</code> | — | — |
| [repair-summary.js:6](../../../../../src/diagnostics/repair-summary.js#L6) · 열 8 <code>repairDiagnosticSummary(root, jobId)</code> | <code>7 diagnosticId(jobId)</code><br><code>7 jobId.includes('_')</code><br><code>8 directory ← path.join(root, '.agent-controller', 'selector-repair', jobId)</code><br><code>10 statePath ← path.join(directory, 'state.json')</code><br><code>11 new Error('State size limit.')</code><br><code>12 state ← JSON.parse(fs.readFileSync(statePath, 'utf8'))</code><br><code>12 fs.readFileSync(statePath, 'utf8')</code><br><code>13 new Error('Job changed.')</code><br><code>14 patchHash ← hash(state.capture?.artifact?.sha256)</code><br><code>15 filename ← path.join(directory, 'events.jsonl')</code><br><code>16 fd ← fs.openSync(filename, 'r')</code><br><code>18 start ← Math.max(0, (size - 65536))</code><br><code>18 buffer ← Buffer.alloc((size - start))</code><br><code>19 fs.readSync(fd, buffer, 0, buffer.length, start)</code><br><code>19 buffer.toString('utf8')</code><br><code>20 text.slice((text.indexOf('\n') + 1))</code><br><code>20 text.indexOf('\n')</code><br><code>21 fs.closeSync(fd)</code><br><code>22 events ← text.trim().split('\n').slice(-128).filter(Boolean).map(L22 · 열 76)</code><br><code>23 verification ← events.filter(L23 · 열 40).slice(-16).map(L24 · 열 23)</code><br><code>28 diagnosticToken(state.stage)</code><br><code>28 commit(state.baseCommit)</code><br><code>29 hash(state.diagnosticHash)</code><br><code>30 verification.map(L30 · 열 80)</code><br><code>31 verification.every(L31 · 열 31)</code><br><code>32 verification.some(L32 · 열 133)</code><br><code>34 events.some(L34 · 열 79)</code> | <code>7 {status: 'NOT_CHECKED', reason: 'REPAIR_JOB_UNAVAILABLE'}</code><br><code>28 {status: 'OBSERVED', jobId, jobStage: diagnosticToken(state.stage), baseCommit: commit(state.baseCommit), diagnosticHash: hash(state.diagnosticHash), patchHash, verification, verificationStatus: ((((verification.length === 4) &amp;&amp; (new Set(verification.map(L30 · 열 80)).size === 4)) &amp;&amp; verification.every(L31 · 열 31)) ? 'PASSED' : (verification.some(L32 · 열 133) ? 'FAILED' : 'UNVERIFIED')), approval: ((state.stage === 'AWAITING_APPROVAL') ? 'REQUIRED' : (events.some(L34 · 열 79) ? 'HASH_APPROVAL_RECORDED' : 'NOT_OBSERVED')), application: ((state.stage === 'APPLIED') ? 'RECORDED_APPLIED' : ((state.stage === 'APPLY_FAILED') ? 'UNCONFIRMED' : 'NOT_APPLIED')), liveValidation: 'NOT_CHECKED'}</code><br><code>37 {status: 'UNAVAILABLE', jobId, reason: 'REPAIR_JOURNAL_UNAVAILABLE'}</code><br><code>throw 11 new Error('State size limit.')</code><br><code>throw 13 new Error('Job changed.')</code> | <code>18 size = fs.fstatSync(fd).size</code><br><code>19 text = buffer.toString('utf8')</code><br><code>20 text = text.slice((text.indexOf('\n') + 1))</code> | <code>7 if (!diagnosticId(jobId) &#124;&#124; jobId.includes('_')) → Return</code><br><code>11 if (fs.statSync(statePath).size &gt; 262144) → Throw</code><br><code>13 if (state.jobId !== jobId) → Throw</code><br><code>20 if start</code><br><code>37 Catch </code> |
| [repair-summary.js:22](../../../../../src/diagnostics/repair-summary.js#L22) · 열 76 <code>text.trim&#91;0&#93;(line)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | <code>22 JSON.parse(line)</code> | <code>JSON.parse(line)</code> | — | — |
| [repair-summary.js:23](../../../../../src/diagnostics/repair-summary.js#L23) · 열 40 <code>events.filter&#91;0&#93;(e)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | — | <code>(((e.phase === 'VERIFICATION_RESULT') &amp;&amp; (e.jobId === jobId)) &amp;&amp; (e.patchHash === patchHash))</code> | — | — |
| [repair-summary.js:24](../../../../../src/diagnostics/repair-summary.js#L24) · 열 23 <code>events.filter&#91;0&#93;(e)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | <code>24 &#91;'lint', 'architecture', 'typecheck', 'regression'&#93;.includes(e.verificationId)</code><br><code>25 Number.isSafeInteger(e.exitCode)</code><br><code>25 diagnosticFlag(e.timedOut)</code><br><code>26 diagnosticFlag(e.aborted)</code><br><code>26 diagnosticFlag(e.terminationConfirmed)</code><br><code>27 diagnosticFlag(e.candidateUnchanged)</code><br><code>27 diagnosticFlag(e.failed)</code> | <code>{verificationId: (&#91;'lint', 'architecture', 'typecheck', 'regression'&#93;.includes(e.verificationId) ? e.verificationId : null), exitCode: (Number.isSafeInteger(e.exitCode) ? e.exitCode : null), timedOut: diagnosticFlag(e.timedOut), aborted: diagnosticFlag(e.aborted), terminationConfirmed: diagnosticFlag(e.terminationConfirmed), candidateUnchanged: diagnosticFlag(e.candidateUnchanged), failed: diagnosticFlag(e.failed)}</code> | — | — |
| [repair-summary.js:30](../../../../../src/diagnostics/repair-summary.js#L30) · 열 80 <code>verification.map&#91;0&#93;(v)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | — | <code>v.verificationId</code> | — | — |
| [repair-summary.js:31](../../../../../src/diagnostics/repair-summary.js#L31) · 열 31 <code>verification.every&#91;0&#93;(v)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | — | <code>((((((v.exitCode === 0) &amp;&amp; (v.timedOut === false)) &amp;&amp; (v.aborted === false)) &amp;&amp; (v.terminationConfirmed === true)) &amp;&amp; (v.candidateUnchanged === true)) &amp;&amp; (v.failed === false))</code> | — | — |
| [repair-summary.js:32](../../../../../src/diagnostics/repair-summary.js#L32) · 열 133 <code>verification.some&#91;0&#93;(v)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | — | <code>(((((((v.exitCode !== null) &amp;&amp; (v.exitCode !== 0)) &#124;&#124; (v.timedOut === true)) &#124;&#124; (v.aborted === true)) &#124;&#124; (v.failed === true)) &#124;&#124; (v.terminationConfirmed === false)) &#124;&#124; (v.candidateUnchanged === false))</code> | — | — |
| [repair-summary.js:34](../../../../../src/diagnostics/repair-summary.js#L34) · 열 79 <code>events.some&#91;0&#93;(e)</code><br>↳ <code>repairDiagnosticSummary L6 · 열 8</code> | — | <code>((e.phase === 'APPLY_STARTED') &amp;&amp; (e.patchHash === patchHash))</code> | — | — |
