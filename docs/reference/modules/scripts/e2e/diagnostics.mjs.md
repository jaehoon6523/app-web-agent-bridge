---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/diagnostics.mjs

[모듈 색인](../../README.md) · [소스](../../../../../scripts/e2e/diagnostics.mjs)


[구현](../../../../../scripts/e2e/diagnostics.mjs) · <code>SHA-256 a68f20dbe9152d81ab300a177dc3f17b40aecefe7b22b5cb71b5e31d7f1169b3</code>

**외부 공개 이름** <code>recordProcess</code><br><code>startResourceSamples</code><br><code>startWindowsMemorySamples</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → recordProcess L12 · 열 8, sample L23 · 열 18, child.stderr.on&#91;1&#93;@74.26, child.once&#91;1&#93;@78.22</code> |
| 2 | <code>node:os</code> | <code>import os</code> | <code>os → sample L23 · 열 18</code> |
| 3 | <code>node:path</code> | <code>import path</code> | <code>path → recordProcess L12 · 열 8, startResourceSamples L21 · 열 8, child.stderr.on&#91;1&#93;@74.26, child.once&#91;1&#93;@78.22</code> |
| 4 | <code>node:child_process</code> | <code>import { spawn }</code> | <code>spawn → startWindowsMemorySamples L67 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/process.mjs](helpers/process.mjs.md) | 11 | <code>import { recordProcess }</code> |
| [scripts/e2e/suite.mjs](suite.mjs.md) | 8 | <code>import { recordProcess }</code> |
| [scripts/e2e/wave-suite.mjs](wave-suite.mjs.md) | 3 | <code>import { recordProcess }</code> |
| [scripts/e2e/with-browser.mjs](with-browser.mjs.md) | 5 | <code>import { recordProcess, startResourceSamples, startWindowsMemorySamples }</code> |
| [scripts/verify-all.mjs](../verify-all.mjs.md) | 10 | <code>import {startResourceSamples,startWindowsMemorySamples}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [diagnostics.mjs:1](../../../../../scripts/e2e/diagnostics.mjs#L1) · 열 1 <code>module</code> | — | — | <code>warned = false</code><br><code>windowsMemoryCommand = TemplateLiteral@36()</code> | — |
| [diagnostics.mjs:7](../../../../../scripts/e2e/diagnostics.mjs#L7) · 열 1 <code>writeWarning(error)</code> | <code>8 process.stderr.write(&#96;&#91;E2E diagnostics&#93; ${error.message}\n&#96;)</code> | — | <code>9 warned = true</code> | <code>8 if !warned</code> |
| [diagnostics.mjs:12](../../../../../scripts/e2e/diagnostics.mjs#L12) · 열 8 <code>recordProcess(role, pid, parentPid = process.pid)</code><br><code>process.env.BRIDGE_E2E_DIAGNOSTICS_DIR</code> | <code>16 fs.appendFileSync(path.join(directory, 'processes.jsonl'), (JSON.stringify({at: new Date().toISOString(), role, pid, parentPid}) + '\n'))</code><br><code>16 path.join(directory, 'processes.jsonl')</code><br><code>17 JSON.stringify({at: new Date().toISOString(), role, pid, parentPid})</code><br><code>17 new Date().toISOString()</code><br><code>18 writeWarning(error)</code> | <code>14 undefined</code> | <code>13 directory = process.env.BRIDGE_E2E_DIAGNOSTICS_DIR</code> | <code>14 if !directory → Return</code><br><code>18 Catch error</code> |
| [diagnostics.mjs:21](../../../../../scripts/e2e/diagnostics.mjs#L21) · 열 8 <code>startResourceSamples(directory)</code> | <code>22 file ← path.join(directory, 'resources.jsonl')</code><br><code>30 sample()</code><br><code>31 timer ← setInterval(sample, 1000)</code><br><code>32 timer.unref()</code> | <code>33 L33 · 열 10</code> | — | — |
| [diagnostics.mjs:23](../../../../../scripts/e2e/diagnostics.mjs#L23) · 열 18 <code>sample()</code><br>↳ <code>startResourceSamples L21 · 열 8</code> | <code>25 disk ← fs.statfsSync(directory)</code><br><code>26 fs.appendFileSync(file, (JSON.stringify({at: new Date().toISOString(), availableMemoryBytes: os.freemem(), diskAvailableBytes: (disk.bavail * disk.bsize)}) + '\n'))</code><br><code>26 JSON.stringify({at: new Date().toISOString(), availableMemoryBytes: os.freemem(), diskAvailableBytes: (disk.bavail * disk.bsize)})</code><br><code>26 new Date().toISOString()</code><br><code>27 os.freemem()</code><br><code>28 writeWarning(error)</code> | — | — | <code>28 Catch error</code> |
| [diagnostics.mjs:33](../../../../../scripts/e2e/diagnostics.mjs#L33) · 열 10 <code>λ()</code><br>↳ <code>startResourceSamples L21 · 열 8</code> | <code>33 clearInterval(timer)</code> | <code>clearInterval(timer)</code> | — | — |
| [diagnostics.mjs:67](../../../../../scripts/e2e/diagnostics.mjs#L67) · 열 8 <code>startWindowsMemorySamples(directory)</code><br><code>process.env</code> | <code>70 child ← spawn('powershell.exe', &#91;'-NoProfile', '-NonInteractive', '-Command', windowsMemoryCommand&#93;, {windowsHide: true, stdio: &#91;'ignore', 'ignore', 'pipe'&#93;, env: {...process.env, BRIDGE_E2E_DIAGNOSTICS_DIR: directory, BRIDGE_E2E_OWNER_PID: String(process.pid)}})</code><br><code>72 String(process.pid)</code><br><code>73 child.once('error', writeWarning)</code><br><code>74 child.stderr.on('data', L74 · 열 26)</code><br><code>78 child.once('close', L78 · 열 22)</code> | <code>68 L68 · 열 44</code><br><code>85 L85 · 열 10</code> | <code>69 stopRequested = false</code> | <code>68 if (process.platform !== 'win32') → Return</code> |
| [diagnostics.mjs:68](../../../../../scripts/e2e/diagnostics.mjs#L68) · 열 44 <code>λ()</code><br>↳ <code>startWindowsMemorySamples L67 · 열 8</code> | — | — | — | — |
| [diagnostics.mjs:74](../../../../../scripts/e2e/diagnostics.mjs#L74) · 열 26 <code>child.stderr.on&#91;1&#93;(chunk)</code><br>↳ <code>startWindowsMemorySamples L67 · 열 8</code> | <code>75 fs.appendFileSync(path.join(directory, 'windows-memory-error.log'), chunk)</code><br><code>75 path.join(directory, 'windows-memory-error.log')</code><br><code>76 writeWarning(error)</code> | — | — | <code>76 Catch error</code> |
| [diagnostics.mjs:78](../../../../../scripts/e2e/diagnostics.mjs#L78) · 열 22 <code>child.once&#91;1&#93;(code, signal)</code><br>↳ <code>startWindowsMemorySamples L67 · 열 8</code> | <code>79 fs.writeFileSync(path.join(directory, 'windows-memory-status.json'), JSON.stringify({code, signal, stopRequested, samples: (fs.existsSync(path.join(directory, 'windows-memory.jsonl')) ? fs.readFileSync(path.join(directory, 'windows-memory.jsonl'), 'utf8').trim().split('\n').length : 0)}))</code><br><code>79 path.join(directory, 'windows-memory-status.json')</code><br><code>79 JSON.stringify({code, signal, stopRequested, samples: (fs.existsSync(path.join(directory, 'windows-memory.jsonl')) ? fs.readFileSync(path.join(directory, 'windows-memory.jsonl'), 'utf8').trim().split('\n').length : 0)})</code><br><code>81 fs.existsSync(path.join(directory, 'windows-memory.jsonl'))</code><br><code>81 path.join(directory, 'windows-memory.jsonl')</code><br><code>82 path.join(directory, 'windows-memory.jsonl')</code><br><code>83 writeWarning(error)</code> | — | — | <code>83 Catch error</code> |
| [diagnostics.mjs:85](../../../../../scripts/e2e/diagnostics.mjs#L85) · 열 10 <code>λ()</code><br>↳ <code>startWindowsMemorySamples L67 · 열 8</code> | <code>85 child.kill()</code> | — | <code>85 stopRequested = true</code> | — |
