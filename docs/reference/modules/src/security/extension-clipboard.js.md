---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/security/extension-clipboard.js

[모듈 색인](../../README.md) · [소스](../../../../../src/security/extension-clipboard.js)


[구현](../../../../../src/security/extension-clipboard.js) · <code>SHA-256 d8d494107a593dd66bbb666ac500fc9f24c7c90686ceb423f7192a5ffb6db6ae</code>

**외부 공개 이름** <code>copyExtensionSecret</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:child_process</code> | <code>import { spawn }</code> | <code>spawn → λ@23.21</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → copyExtensionSecret L20 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/server.js](../server.js.md) | 41 | <code>import { copyExtensionSecret }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [extension-clipboard.js:1](../../../../../src/security/extension-clipboard.js#L1) · 열 1 <code>module</code> | — | — | <code>copy = TemplateLiteral@5()</code> | — |
| [extension-clipboard.js:20](../../../../../src/security/extension-clipboard.js#L20) · 열 8 <code>async copyExtensionSecret(secret)</code><br><code>process.env.SystemRoot</code> | <code>21 new Error("WINDOWS_REQUIRED")</code><br><code>22 exe ← path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")</code><br><code>23 await new Promise(L23 · 열 21)</code> | <code>throw 21 new Error("WINDOWS_REQUIRED")</code> | — | <code>21 if (process.platform !== "win32") → Throw</code> |
| [extension-clipboard.js:23](../../../../../src/security/extension-clipboard.js#L23) · 열 21 <code>λ(resolve, reject)</code><br>↳ <code>copyExtensionSecret L20 · 열 8</code><br><code>process.env.SystemRoot</code><br><code>process.env.TEMP</code><br><code>process.env.TMP</code> | <code>24 child ← spawn(exe, &#91;"-NoProfile", "-NonInteractive", "-STA", "-Command", copy&#93;, {windowsHide: true, stdio: &#91;"pipe", "ignore", "ignore"&#93;, timeout: 10000, env: {SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP}})</code><br><code>28 child.once("error", reject)</code><br><code>29 child.stdin.once("error", reject)</code><br><code>30 child.once("close", L30 · 열 25)</code><br><code>31 child.stdin.end(Buffer.from(secret, "utf8").toString("base64"))</code><br><code>31 Buffer.from(secret, "utf8").toString("base64")</code> | — | — | — |
| [extension-clipboard.js:30](../../../../../src/security/extension-clipboard.js#L30) · 열 25 <code>child.once&#91;1&#93;(code)</code><br>↳ <code>λ@23.21</code> | <code>30 resolve(undefined)</code><br><code>30 reject(new Error("CLIPBOARD_WRITE_FAILED"))</code><br><code>30 new Error("CLIPBOARD_WRITE_FAILED")</code> | <code>((code === 0) ? resolve(undefined) : reject(new Error("CLIPBOARD_WRITE_FAILED")))</code> | — | — |
