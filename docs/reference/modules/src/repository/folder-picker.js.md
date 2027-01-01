---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/repository/folder-picker.js

[모듈 색인](../../README.md) · [소스](../../../../../src/repository/folder-picker.js)


[구현](../../../../../src/repository/folder-picker.js) · <code>SHA-256 33548df2bfe89a30a7ccb82456a1dd517bf663c8f033d0017987a43aef788812</code>

**외부 공개 이름** <code>chooseProjectFolder</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:child_process</code> | <code>import { execFile }</code> | <code>execFile → module L1 · 열 1</code> |
| 2 | <code>node:util</code> | <code>import { promisify }</code> | <code>promisify → module L1 · 열 1</code> |
| 3 | <code>node:fs</code> | <code>import { readFileSync }</code> | <code>readFileSync → openProjectFolder L14 · 열 1</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/dashboard-routes.js](../dashboard-routes.js.md) | 9 | <code>import { chooseProjectFolder }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [folder-picker.js:1](../../../../../src/repository/folder-picker.js#L1) · 열 1 <code>module</code> | <code>5 execute ← promisify(execFile)</code> | — | <code>execute = promisify(execFile)</code><br><code>selection = null</code> | — |
| [folder-picker.js:8](../../../../../src/repository/folder-picker.js#L8) · 열 8 <code>chooseProjectFolder()</code> | <code>10 openProjectFolder().finally(L10 · 열 43)</code> | <code>9 selection</code><br><code>11 selection</code> | <code>10 selection = openProjectFolder().finally(L10 · 열 43)</code> | <code>9 if selection → Return</code> |
| [folder-picker.js:10](../../../../../src/repository/folder-picker.js#L10) · 열 43 <code>openProjectFolder&#91;0&#93;()</code><br>↳ <code>chooseProjectFolder L8 · 열 8</code> | — | — | <code>10 selection = null</code> | — |
| [folder-picker.js:14](../../../../../src/repository/folder-picker.js#L14) · 열 1 <code>async openProjectFolder()</code> | <code>15 new Error("폴더 선택 창은 Windows에서 지원합니다. 폴더 경로를 직접 입력하세요.")</code><br><code>22 readFileSync(new URL("./folder-picker.cs", import.meta.url), "utf8")</code><br><code>22 new URL("./folder-picker.cs", import.meta.url)</code><br><code>42 { stdout } ← await execute("powershell.exe", &#91;"-NoProfile", "-STA", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")&#93;, {windowsHide: true, timeout: 300000, maxBuffer: 65536})</code><br><code>42 Buffer.from(script, "utf16le").toString("base64")</code><br><code>44 encoded ← stdout.trim()</code><br><code>45 Buffer.from(encoded, "base64").toString("utf8")</code><br><code>47 new Error("폴더 선택 대기 시간이 지났습니다. 다시 폴더를 선택하세요.")</code><br><code>48 new Error(&#96;폴더 선택 창을 열지 못했습니다 (${error.code &#124;&#124; "WINDOW_ERROR"}). 경로를 직접 입력하거나 다시 시도하세요.&#96;)</code> | <code>45 {targetRoot: (encoded ? Buffer.from(encoded, "base64").toString("utf8") : null)}</code><br><code>throw 15 new Error("폴더 선택 창은 Windows에서 지원합니다. 폴더 경로를 직접 입력하세요.")</code><br><code>throw 47 new Error("폴더 선택 대기 시간이 지났습니다. 다시 폴더를 선택하세요.")</code><br><code>throw 48 new Error(&#96;폴더 선택 창을 열지 못했습니다 (${error.code &#124;&#124; "WINDOW_ERROR"}). 경로를 직접 입력하거나 다시 시도하세요.&#96;)</code> | <code>18 script = TemplateLiteral@18(readFileSync(new URL("./folder-picker.cs", import.meta.url), "utf8"))</code> | <code>15 if (process.platform !== "win32") → Throw</code><br><code>46 Catch error</code><br><code>47 if error.killed → Throw</code> |
