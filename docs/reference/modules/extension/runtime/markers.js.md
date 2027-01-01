---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/markers.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/markers.js)


[구현](../../../../../extension/runtime/markers.js) · <code>SHA-256 81ad502de428952ea6abfb687e2ddd9e50bedcf576071ba7923e66fc872c39ce</code>

**외부 공개 이름** <code>createControlledPrompt</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 23 | <code>import { createControlledPrompt }</code> |
| [scripts/content-lifecycle-browser-suite.mjs](../../scripts/content-lifecycle-browser-suite.mjs.md) | 7 | <code>import { createControlledPrompt }</code> |
| [scripts/native-extension-suite.mjs](../../scripts/native-extension-suite.mjs.md) | 9 | <code>import { createControlledPrompt }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [markers.js:1](../../../../../extension/runtime/markers.js#L1) · 열 1 <code>module</code> | — | — | <code>ID_PATTERN = /^&#91;A-Za-z0-9&#93;&#91;A-Za-z0-9._:-&#93;{0,255}$/</code> | — |
| [markers.js:3](../../../../../extension/runtime/markers.js#L3) · 열 8 <code>createControlledPrompt({ controllerMessageId, runId, text })</code> | <code>4 ID_PATTERN.test(controllerMessageId)</code><br><code>4 ID_PATTERN.test(runId)</code><br><code>5 new TypeError("Controller message and run IDs must use the marker-safe ID format")</code><br><code>8 new TypeError("Prompt text must be non-empty")</code><br><code>10 text.includes("&#91;controller_message_id:")</code><br><code>10 text.includes("&#91;run_id:")</code><br><code>11 new TypeError("Prompt text contains a reserved marker")</code> | <code>13 &#96;&#91;controller_message_id:${controllerMessageId}&#93;\n&#91;run_id:${runId}&#93;\n\n${text}&#96;</code><br><code>throw 5 new TypeError("Controller message and run IDs must use the marker-safe ID format")</code><br><code>throw 8 new TypeError("Prompt text must be non-empty")</code><br><code>throw 11 new TypeError("Prompt text contains a reserved marker")</code> | — | <code>4 if (!ID_PATTERN.test(controllerMessageId) &#124;&#124; !ID_PATTERN.test(runId)) → Throw</code><br><code>7 if ((typeof text !== "string") &#124;&#124; (text.trim().length === 0)) → Throw</code><br><code>10 if (text.includes("&#91;controller_message_id:") &#124;&#124; text.includes("&#91;run_id:")) → Throw</code> |
