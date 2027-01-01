---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/sabotage-critical-preparation.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/sabotage-critical-preparation.mjs)


[구현](../../../../scripts/sabotage-critical-preparation.mjs) · <code>SHA-256 cb4809d701f674398095da5bddefd1cc15977fbee0f71a396298f90f0c43efe4</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → copyRepository L32 · 열 1, module L1 · 열 1</code> |
| 2 | <code>node:fs</code> | <code>import fs</code> | <code>fs → copyRepository L32 · 열 1, module L1 · 열 1</code> |
| 3 | <code>node:os</code> | <code>import os</code> | <code>os → module L1 · 열 1</code> |
| 4 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1, filter L35 · 열 13, copyRepository L32 · 열 1</code> |
| 5 | <code>node:process</code> | <code>import process</code> | <code>process → copyRepository L32 · 열 1, runCritical L42 · 열 1, module L1 · 열 1</code> |
| 6 | <code>node:child_process</code> | <code>import { spawnSync }</code> | <code>spawnSync → runCritical L42 · 열 1</code> |
| 7 | <code>node:url</code> | <code>import { fileURLToPath }</code> | <code>fileURLToPath → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [sabotage-critical-preparation.mjs:1](../../../../scripts/sabotage-critical-preparation.mjs#L1) · 열 1 <code>module</code> | <code>9 root ← path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")</code><br><code>9 path.dirname(fileURLToPath(import.meta.url))</code><br><code>9 fileURLToPath(import.meta.url)</code><br><code>51 baseline ← runCritical(root)</code><br><code>52 assert.equal(baseline.status, 0, &#96;Sabotage baseline must be GREEN before mutations run.\n${baseline.stdout}\n${baseline.stderr}&#96;)</code><br><code>59 parent ← fs.mkdtempSync(path.join(os.tmpdir(), "bridge-sabotage-"))</code><br><code>59 path.join(os.tmpdir(), "bridge-sabotage-")</code><br><code>59 os.tmpdir()</code><br><code>60 copy ← path.join(parent, "repo")</code><br><code>62 copyRepository(copy)</code><br><code>63 filename ← path.join(copy, sabotage.file)</code><br><code>64 source ← fs.readFileSync(filename, "utf8")</code><br><code>66 assert.ok((occurrences &gt; 0), &#96;Sabotage anchor not found: ${sabotage.file}&#96;)</code><br><code>68 source.replaceAll(sabotage.find, sabotage.replace)</code><br><code>69 source.replace(sabotage.find, sabotage.replace)</code><br><code>70 fs.writeFileSync(filename, changed)</code><br><code>72 result ← runCritical(copy)</code><br><code>73 assert.notEqual(result.status, 0, &#96;Critical test stayed GREEN after sabotage: ${sabotage.name}&#96;)</code><br><code>74 process.stdout.write(&#96;Sabotage detected: ${sabotage.name}\n&#96;)</code><br><code>76 fs.rmSync(parent, {recursive: true, force: true})</code> | — | <code>root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")</code><br><code>sabotages = &#91;{name: "content extraction returns an empty response", file: "extension/runtime/response-text.js", find: "function elementText(element, selectors, selectorTelemetry) {", replace: "function elementText(element, selectors, selectorTelemetry) {\n    return \"\";"}, {name: "preparation bypasses the parsed controller packet", file: "src/orchestration/preparation-service.js", find: "parsed = envelope.parsed;", replace: "parsed = null;", all: true}, {name: "dashboard omits the agreed requirements", file: "public/app.js", find: "for (const item of agreement?.requirements ?? &#91;&#93;)", replace: "for (const item of &#91;&#93;)"}&#93;</code><br><code>baseline = runCritical(root)</code><br><code>parent = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-sabotage-"))</code><br><code>copy = path.join(parent, "repo")</code><br><code>filename = path.join(copy, sabotage.file)</code><br><code>source = fs.readFileSync(filename, "utf8")</code><br><code>occurrences = (source.split(sabotage.find).length - 1)</code><br><code>changed = (sabotage.all ? source.replaceAll(sabotage.find, sabotage.replace) : source.replace(sabotage.find, sabotage.replace))</code><br><code>result = runCritical(copy)</code> | <code>58 ForOf const sabotage of sabotages</code> |
| [sabotage-critical-preparation.mjs:32](../../../../scripts/sabotage-critical-preparation.mjs#L32) · 열 1 <code>copyRepository(target)</code> | <code>33 fs.cpSync(root, target, {recursive: true, filter: L35 · 열 13})</code><br><code>37 modules ← path.join(root, "node_modules")</code><br><code>38 assert.ok(fs.existsSync(modules), "node_modules is required to run the browser sabotage gate.")</code><br><code>38 fs.existsSync(modules)</code><br><code>39 fs.symlinkSync(modules, path.join(target, "node_modules"), ((process.platform === "win32") ? "junction" : "dir"))</code><br><code>39 path.join(target, "node_modules")</code> | — | — | — |
| [sabotage-critical-preparation.mjs:35](../../../../scripts/sabotage-critical-preparation.mjs#L35) · 열 13 <code>filter(source)</code><br>↳ <code>copyRepository L32 · 열 1</code> | <code>35 &#91;".git", "node_modules", ".agent-controller"&#93;.includes(path.basename(source))</code><br><code>35 path.basename(source)</code> | <code>!&#91;".git", "node_modules", ".agent-controller"&#93;.includes(path.basename(source))</code> | — | — |
| [sabotage-critical-preparation.mjs:42](../../../../scripts/sabotage-critical-preparation.mjs#L42) · 열 1 <code>runCritical(cwd)</code><br><code>process.env</code> | <code>43 spawnSync(process.execPath, &#91;"scripts/preparation-critical-suite.mjs"&#93;, {cwd, encoding: "utf8", env: {...process.env, CRITICAL_GOLDEN_ONLY: "1"}, timeout: 60_000})</code> | <code>43 spawnSync(process.execPath, &#91;"scripts/preparation-critical-suite.mjs"&#93;, {cwd, encoding: "utf8", env: {...process.env, CRITICAL_GOLDEN_ONLY: "1"}, timeout: 60_000})</code> | — | — |
