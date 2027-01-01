---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/markers.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/markers.js)


[구현](../../../../../../src/runtime/web/markers.js) · <code>SHA-256 b36ff2edada91222bece0f60c8cb6ffc8ab4281d4bdd86d4f8a446072140221c</code>

**외부 공개 이름** <code>createPromptMarkers</code><br><code>createMarkedPrompt</code><br><code>parsePromptMarkers</code><br><code>hasExactPromptMarkers</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/protocol.js](protocol.js.md) | <code>import { WebProtocolError }</code> | <code>WebProtocolError → requireMarkerId L7 · 열 1, createMarkedPrompt L24 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/web/index.js](index.js.md) | 4 | <code>export *</code> |
| [src/runtime/web/observation.js](observation.js.md) | 2 | <code>import { hasExactPromptMarkers }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [markers.js:1](../../../../../../src/runtime/web/markers.js#L1) · 열 1 <code>module</code> | — | — | <code>MARKER_ID_PATTERN = /^&#91;A-Za-z0-9&#93;&#91;A-Za-z0-9._:-&#93;{0,255}$/</code><br><code>CONTROLLER_MARKER_PATTERN = /^\&#91;controller_message_id:(&#91;^\&#93;\r\n&#93;+)\&#93;$/gm</code><br><code>RUN_MARKER_PATTERN = /^\&#91;run_id:(&#91;^\&#93;\r\n&#93;+)\&#93;$/gm</code> | — |
| [markers.js:7](../../../../../../src/runtime/web/markers.js#L7) · 열 1 <code>requireMarkerId(value, label)</code> | <code>8 MARKER_ID_PATTERN.test(value)</code><br><code>9 new WebProtocolError(&#96;${label} contains unsupported characters&#96;, "INVALID_PROMPT_MARKER")</code> | <code>11 value</code><br><code>throw 9 new WebProtocolError(&#96;${label} contains unsupported characters&#96;, "INVALID_PROMPT_MARKER")</code> | — | <code>8 if ((typeof value !== "string") &#124;&#124; !MARKER_ID_PATTERN.test(value)) → Throw</code> |
| [markers.js:14](../../../../../../src/runtime/web/markers.js#L14) · 열 8 <code>createPromptMarkers({ controllerMessageId, runId })</code> | <code>15 requireMarkerId(controllerMessageId, "controllerMessageId")</code><br><code>16 requireMarkerId(runId, "runId")</code><br><code>17 Object.freeze({controllerMessageId, runId, text: &#96;&#91;controller_message_id:${controllerMessageId}&#93;\n&#91;run_id:${runId}&#93;&#96;})</code> | <code>17 Object.freeze({controllerMessageId, runId, text: &#96;&#91;controller_message_id:${controllerMessageId}&#93;\n&#91;run_id:${runId}&#93;&#96;})</code> | — | — |
| [markers.js:24](../../../../../../src/runtime/web/markers.js#L24) · 열 8 <code>createMarkedPrompt({ controllerMessageId, runId, content })</code> | <code>26 new WebProtocolError("Prompt content must be non-empty", "INVALID_PROMPT_CONTENT")</code><br><code>28 content.includes("&#91;controller_message_id:")</code><br><code>28 content.includes("&#91;run_id:")</code><br><code>29 new WebProtocolError("Prompt content contains reserved controller markers", "RESERVED_PROMPT_MARKER")</code><br><code>31 markers ← createPromptMarkers({controllerMessageId, runId})</code> | <code>32 &#96;${markers.text}\n\n${content}&#96;</code><br><code>throw 26 new WebProtocolError("Prompt content must be non-empty", "INVALID_PROMPT_CONTENT")</code><br><code>throw 29 new WebProtocolError("Prompt content contains reserved controller markers", "RESERVED_PROMPT_MARKER")</code> | — | <code>25 if ((typeof content !== "string") &#124;&#124; (content.trim().length === 0)) → Throw</code><br><code>28 if (content.includes("&#91;controller_message_id:") &#124;&#124; content.includes("&#91;run_id:")) → Throw</code> |
| [markers.js:35](../../../../../../src/runtime/web/markers.js#L35) · 열 8 <code>parsePromptMarkers(text)</code> | <code>37 text.matchAll(CONTROLLER_MARKER_PATTERN)</code><br><code>38 text.matchAll(RUN_MARKER_PATTERN)</code><br><code>40 MARKER_ID_PATTERN.test(controllerMatches&#91;0&#93;&#91;1&#93;)</code><br><code>40 MARKER_ID_PATTERN.test(runMatches&#91;0&#93;&#91;1&#93;)</code><br><code>41 Object.freeze({controllerMessageId: controllerMatches&#91;0&#93;&#91;1&#93;, runId: runMatches&#91;0&#93;&#91;1&#93;})</code> | <code>36 null</code><br><code>39 null</code><br><code>40 null</code><br><code>41 Object.freeze({controllerMessageId: controllerMatches&#91;0&#93;&#91;1&#93;, runId: runMatches&#91;0&#93;&#91;1&#93;})</code> | <code>37 controllerMatches = &#91;...text.matchAll(CONTROLLER_MARKER_PATTERN)&#93;</code><br><code>38 runMatches = &#91;...text.matchAll(RUN_MARKER_PATTERN)&#93;</code> | <code>36 if (typeof text !== "string") → Return</code><br><code>39 if ((controllerMatches.length !== 1) &#124;&#124; (runMatches.length !== 1)) → Return</code><br><code>40 if (!MARKER_ID_PATTERN.test(controllerMatches&#91;0&#93;&#91;1&#93;) &#124;&#124; !MARKER_ID_PATTERN.test(runMatches&#91;0&#93;&#91;1&#93;)) → Return</code> |
| [markers.js:47](../../../../../../src/runtime/web/markers.js#L47) · 열 8 <code>hasExactPromptMarkers(text, expected)</code> | <code>48 observed ← parsePromptMarkers(text)</code><br><code>49 Boolean(((observed &amp;&amp; (observed.controllerMessageId === expected.controllerMessageId)) &amp;&amp; (observed.runId === expected.runId)))</code> | <code>49 Boolean(((observed &amp;&amp; (observed.controllerMessageId === expected.controllerMessageId)) &amp;&amp; (observed.runId === expected.runId)))</code> | — | — |
