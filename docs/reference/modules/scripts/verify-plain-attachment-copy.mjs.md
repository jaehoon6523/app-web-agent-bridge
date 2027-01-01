---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/verify-plain-attachment-copy.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/verify-plain-attachment-copy.mjs)


[구현](../../../../scripts/verify-plain-attachment-copy.mjs) · <code>SHA-256 36302e1be8da64483055510a3566ab7e72bfc532145f9b339229ce8ce2876e2f</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1</code> |
| 2 | <code>node:fs/promises</code> | <code>import { lstat }</code> | <code>lstat → exists L14 · 열 22</code> |
| 3 | <code>node:timers/promises</code> | <code>import { setTimeout as delay }</code> | <code>delay → module L1 · 열 1</code> |
| 4 | [src/plain-run-history.js](../src/plain-run-history.js.md) | <code>import { recordPlainAttachmentCopy }</code> | <code>recordPlainAttachmentCopy → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [verify-plain-attachment-copy.mjs:1](../../../../scripts/verify-plain-attachment-copy.mjs#L1) · 열 1 <code>module</code> | <code>6 &#91;root, runId, role, turnId, downloadedFile, option, ...extra&#93; ← process.argv.slice(2)</code><br><code>8 path.isAbsolute((root ?? ""))</code><br><code>8 path.isAbsolute((downloadedFile ?? ""))</code><br><code>9 console.error("Usage: node scripts/verify-plain-attachment-copy.mjs &lt;absolute-run-root&gt; &lt;run-id&gt; &lt;JUDGE&#124;CRITIC&gt; &lt;turn-id&gt; &lt;absolute-download-path&gt; &#91;--wait&#93;")</code><br><code>18 await exists()</code><br><code>18 new Error("A file already exists at the expected download path.")</code><br><code>19 Date.now()</code><br><code>20 await exists()</code><br><code>21 Date.now()</code><br><code>21 new Error("Timed out waiting for the exact turn's download.")</code><br><code>22 await delay(500)</code><br><code>25 console.log(JSON.stringify(await recordPlainAttachmentCopy(root, {runId, turnId, role, downloadedFile}), null, 2))</code><br><code>25 JSON.stringify(await recordPlainAttachmentCopy(root, {runId, turnId, role, downloadedFile}), null, 2)</code><br><code>25 await recordPlainAttachmentCopy(root, {runId, turnId, role, downloadedFile})</code><br><code>27 console.error(error.message)</code> | <code>throw 18 new Error("A file already exists at the expected download path.")</code><br><code>throw 21 new Error("Timed out waiting for the exact turn's download.")</code> | <code>&#91;root, runId, role, turnId, downloadedFile, option, ...extra&#93; = process.argv.slice(2)</code><br><code>10 process.exitCode = 2</code><br><code>deadline = (Date.now() + 180_000)</code><br><code>28 process.exitCode = 1</code> | <code>7 if (((extra.length &#124;&#124; ((option !== undefined) &amp;&amp; (option !== "--wait"))) &#124;&#124; !path.isAbsolute(root ?? "")) &#124;&#124; !path.isAbsolute(downloadedFile ?? ""))</code><br><code>13 if (option === "--wait")</code><br><code>18 if await exists() → Throw</code><br><code>20 While !(await exists())</code><br><code>21 if (Date.now() &gt;= deadline) → Throw</code><br><code>26 Catch error</code> |
| [verify-plain-attachment-copy.mjs:14](../../../../scripts/verify-plain-attachment-copy.mjs#L14) · 열 22 <code>async exists()</code> | <code>14 Boolean(await lstat(downloadedFile).catch(L14 · 열 76))</code><br><code>14 await lstat(downloadedFile).catch(L14 · 열 76)</code> | <code>Boolean(await lstat(downloadedFile).catch(L14 · 열 76))</code> | — | — |
| [verify-plain-attachment-copy.mjs:14](../../../../scripts/verify-plain-attachment-copy.mjs#L14) · 열 76 <code>lstat&#91;0&#93;(error)</code><br>↳ <code>exists L14 · 열 22</code> | — | <code>15 null</code><br><code>throw 16 error</code> | — | <code>15 if (error.code === "ENOENT") → Return</code> |
