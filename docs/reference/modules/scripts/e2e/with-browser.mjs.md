---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/with-browser.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/with-browser.mjs)


[구현](../../../../../scripts/e2e/with-browser.mjs) · <code>SHA-256 e5c6de66f3405251c708e1e8d7328fb9040a705b413fc72a14972fa3726c3f3f</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:child_process</code> | <code>import { spawn }</code> | <code>spawn → module L1 · 열 1</code> |
| 2 | <code>playwright-core</code> | <code>import { chromium }</code> | <code>chromium → module L1 · 열 1</code> |
| 3 | <code>node:fs</code> | <code>import fs</code> | <code>fs → module L1 · 열 1, child.once&#91;1&#93;@22.21</code> |
| 4 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1, child.once&#91;1&#93;@22.21</code> |
| 5 | [scripts/e2e/diagnostics.mjs](diagnostics.mjs.md) | <code>import { recordProcess, startResourceSamples, startWindowsMemorySamples }</code> | <code>recordProcess → module L1 · 열 1</code><br><code>startResourceSamples → module L1 · 열 1</code><br><code>startWindowsMemorySamples → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [with-browser.mjs:1](../../../../../scripts/e2e/with-browser.mjs#L1) · 열 1 <code>module</code><br><code>process.env.BRIDGE_E2E_DIAGNOSTICS_DIR</code><br><code>process.env.NODE_OPTIONS</code><br><code>process.env</code><br><code>process.env.UI_BROWSER_EXECUTABLE</code> | <code>7 directory ← path.resolve('.agent-controller/ui-qa/e2e-diagnostics')</code><br><code>8 fs.rmSync(directory, {recursive: true, force: true})</code><br><code>9 fs.mkdirSync(directory, {recursive: true})</code><br><code>11 stopSamples ← startResourceSamples(directory)</code><br><code>12 stopWindowsMemory ← startWindowsMemorySamples(directory)</code><br><code>13 recordProcess('wrapper', process.pid, process.ppid)</code><br><code>14 directory.replaceAll('\\', '/')</code><br><code>16 child ← spawn(process.execPath, process.argv.slice(2), {stdio: 'inherit', windowsHide: true, env: {...process.env, NODE_OPTIONS: nodeOptions, UI_BROWSER_EXECUTABLE: (process.env.UI_BROWSER_EXECUTABLE &#124;&#124; chromium.executablePath())}})</code><br><code>16 process.argv.slice(2)</code><br><code>18 chromium.executablePath()</code><br><code>20 recordProcess('suite', child.pid)</code><br><code>21 child.once('error', L21 · 열 21)</code><br><code>22 child.once('close', L22 · 열 21)</code> | — | <code>directory = path.resolve('.agent-controller/ui-qa/e2e-diagnostics')</code><br><code>10 process.env.BRIDGE_E2E_DIAGNOSTICS_DIR = directory</code><br><code>stopSamples = startResourceSamples(directory)</code><br><code>stopWindowsMemory = startWindowsMemorySamples(directory)</code><br><code>nodeOptions = &#96;${process.env.NODE_OPTIONS &#124;&#124; ''} --report-on-fatalerror --report-exclude-env --report-exclude-network --report-directory="${directory.replaceAll('\\','/')}"&#96;</code><br><code>child = spawn(process.execPath, process.argv.slice(2), {stdio: 'inherit', windowsHide: true, env: {...process.env, NODE_OPTIONS: nodeOptions, UI_BROWSER_EXECUTABLE: (process.env.UI_BROWSER_EXECUTABLE &#124;&#124; chromium.executablePath())}})</code> | — |
| [with-browser.mjs:21](../../../../../scripts/e2e/with-browser.mjs#L21) · 열 21 <code>child.once&#91;1&#93;(error)</code> | <code>21 console.error(error.message)</code> | — | <code>21 process.exitCode = 1</code> | — |
| [with-browser.mjs:22](../../../../../scripts/e2e/with-browser.mjs#L22) · 열 21 <code>child.once&#91;1&#93;(code, signal)</code> | <code>23 stopSamples()</code><br><code>23 stopWindowsMemory()</code><br><code>25 files ← fs.readdirSync(directory)</code><br><code>26 fs.writeFileSync(path.join(directory, 'capture-status.json'), JSON.stringify({suiteCode: code, suiteSignal: signal, processMap: files.includes('processes.jsonl'), resources: files.includes('resources.jsonl'), windowsMemory: ((process.platform !== 'win32') ? 'NOT_APPLICABLE' : (files.includes('windows-memory.jsonl') ? 'CAPTURED' : 'MISSING')), fatalReports: files.filter(L30 · 열 33).length}))</code><br><code>26 path.join(directory, 'capture-status.json')</code><br><code>26 JSON.stringify({suiteCode: code, suiteSignal: signal, processMap: files.includes('processes.jsonl'), resources: files.includes('resources.jsonl'), windowsMemory: ((process.platform !== 'win32') ? 'NOT_APPLICABLE' : (files.includes('windows-memory.jsonl') ? 'CAPTURED' : 'MISSING')), fatalReports: files.filter(L30 · 열 33).length})</code><br><code>28 files.includes('processes.jsonl')</code><br><code>28 files.includes('resources.jsonl')</code><br><code>29 files.includes('windows-memory.jsonl')</code><br><code>32 console.error('&#91;E2E diagnostics&#93; capture status unavailable:', error.code)</code> | — | <code>33 process.exitCode = (signal ? 1 : (code ?? 1))</code> | <code>32 Catch error</code> |
| [with-browser.mjs:30](../../../../../scripts/e2e/with-browser.mjs#L30) · 열 33 <code>files.filter&#91;0&#93;(name)</code><br>↳ <code>child.once&#91;1&#93;@22.21</code> | <code>30 /^report\..*\.json$/u.test(name)</code> | <code>/^report\..*\.json$/u.test(name)</code> | — | — |
