---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/run-with-receipt.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/run-with-receipt.mjs)


[구현](../../../../scripts/run-with-receipt.mjs) · <code>SHA-256 405610e5da3486053ae56e9e4f97d7639d315a193099ac1720d2d6c6a5b1f964</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 2 | <code>node:fs</code> | <code>import fs</code> | <code>fs → module L1 · 열 1, save L12 · 열 12, output L19 · 열 60</code> |
| 3 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1, save L12 · 열 12, process.argv.slice&#91;0&#93;@18.62, output L19 · 열 60</code> |
| 4 | <code>node:crypto</code> | <code>import {randomUUID}</code> | <code>randomUUID → module L1 · 열 1</code> |
| 5 | <code>node:url</code> | <code>import {fileURLToPath}</code> | <code>fileURLToPath → module L1 · 열 1</code> |
| 6 | [scripts/run-tests.mjs](run-tests.mjs.md) | <code>import {discoverTests,runFiles}</code> | <code>discoverTests → module L1 · 열 1</code><br><code>runFiles → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [run-with-receipt.mjs:1](../../../../scripts/run-with-receipt.mjs#L1) · 열 1 <code>module</code> | <code>7 root ← fileURLToPath(new URL('../', import.meta.url))</code><br><code>7 new URL('../', import.meta.url)</code><br><code>8 id ← randomUUID()</code><br><code>9 directory ← path.join(root, '.agent-controller', 'receipts', id)</code><br><code>10 fs.mkdirSync(directory, {recursive: true})</code><br><code>11 new Date().toISOString()</code><br><code>13 save('START.json', start)</code><br><code>14 process.stdout.on('error', L14 · 열 27)</code><br><code>15 console.log(directory)</code><br><code>18 process.argv.slice(2).map(L18 · 열 62)</code><br><code>18 discoverTests(path.join(root, 'tests'))</code><br><code>18 path.join(root, 'tests')</code><br><code>19 r ← await runFiles(files, {verificationRunId: id, output: L19 · 열 60})</code><br><code>20 &#91;'PASS', 'FAIL'&#93;.includes(r.status)</code><br><code>20 Error('INVALID_TERMINAL_RECEIPT')</code><br><code>21 save('result.json', r)</code><br><code>24 new Date().toISOString()</code><br><code>26 save('done.tmp', terminal)</code><br><code>27 fs.renameSync(path.join(directory, 'done.tmp'), path.join(directory, 'TEST_DONE.txt'))</code><br><code>27 path.join(directory, 'done.tmp')</code><br><code>27 path.join(directory, 'TEST_DONE.txt')</code> | <code>throw 20 Error('INVALID_TERMINAL_RECEIPT')</code> | <code>root = fileURLToPath(new URL('../', import.meta.url))</code><br><code>id = randomUUID()</code><br><code>directory = path.join(root, '.agent-controller', 'receipts', id)</code><br><code>start = {verificationRunId: id, pid: process.pid, parentPid: process.ppid, startedAt: new Date().toISOString(), scope: ((process.argv.length &gt; 2) ? 'selected' : 'all')}</code><br><code>files = ((process.argv.length &gt; 2) ? process.argv.slice(2).map(L18 · 열 62) : discoverTests(path.join(root, 'tests')))</code><br><code>r = await runFiles(files, {verificationRunId: id, output: L19 · 열 60})</code><br><code>22 terminal = {...start, status: r.status, exitCode: r.exitCode, scheduled: r.scheduled.length, observed: r.results.length, passed: r.results.filter(L22 · 열 136).length, blockedAfter: (r.blockedAfter ?? null), finishedAt: r.finishedAt}</code><br><code>24 terminal = {...start, status: 'BLOCKED', exitCode: 1, code: (e.code &#124;&#124; e.name), message: e.message, finishedAt: new Date().toISOString()}</code><br><code>28 process.exitCode = terminal.exitCode</code> | <code>20 if (((r.verificationRunId !== id) &#124;&#124; !r.terminal) &#124;&#124; !&#91;'PASS','FAIL'&#93;.includes(r.status)) → Throw</code><br><code>23 Catch e</code> |
| [run-with-receipt.mjs:12](../../../../scripts/run-with-receipt.mjs#L12) · 열 12 <code>save(name, data)</code> | <code>12 fs.writeFileSync(path.join(directory, name), (JSON.stringify(data, null, 2) + '\n'), {flag: 'wx'})</code><br><code>12 path.join(directory, name)</code><br><code>12 JSON.stringify(data, null, 2)</code> | <code>fs.writeFileSync(path.join(directory, name), (JSON.stringify(data, null, 2) + '\n'), {flag: 'wx'})</code> | — | — |
| [run-with-receipt.mjs:14](../../../../scripts/run-with-receipt.mjs#L14) · 열 27 <code>process.stdout.on&#91;1&#93;()</code> | — | — | — | — |
| [run-with-receipt.mjs:18](../../../../scripts/run-with-receipt.mjs#L18) · 열 62 <code>process.argv.slice&#91;0&#93;(f)</code> | <code>18 path.resolve(f)</code> | <code>path.resolve(f)</code> | — | — |
| [run-with-receipt.mjs:19](../../../../scripts/run-with-receipt.mjs#L19) · 열 60 <code>output(chunk)</code> | <code>19 fs.appendFileSync(path.join(directory, 'runner.log'), chunk)</code><br><code>19 path.join(directory, 'runner.log')</code> | <code>fs.appendFileSync(path.join(directory, 'runner.log'), chunk)</code> | — | — |
| [run-with-receipt.mjs:22](../../../../scripts/run-with-receipt.mjs#L22) · 열 136 <code>r.results.filter&#91;0&#93;(x)</code> | — | <code>x.pass</code> | — | — |
