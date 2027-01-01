---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/security/redaction.js

[모듈 색인](../../README.md) · [소스](../../../../../src/security/redaction.js)


[구현](../../../../../src/security/redaction.js) · <code>SHA-256 b98220c61a1e2ef13bf55dc45c0e6cb446d43f56dc1cb89958635e9e37898d6b</code>

**외부 공개 이름** <code>RedactionError</code><br><code>redactForEvidence</code><br><code>export { REDACTED };</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 9 | <code>RedactionError</code> | <code>TypeError</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:path</code> | <code>import path</code> | <code>path → roots .filter&#91;0&#93;@21.10</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/dashboard-routes.js](../dashboard-routes.js.md) | 11 | <code>import { redactForEvidence }</code> |
| [src/evidence/candidate-evidence.js](../evidence/candidate-evidence.js.md) | 6 | <code>import { redactForEvidence }</code> |
| [src/orchestration/audit-round.js](../orchestration/audit-round.js.md) | 11 | <code>import { redactForEvidence }</code> |
| [src/orchestration/code-change-service.js](../orchestration/code-change-service.js.md) | 19 | <code>import { redactForEvidence }</code> |
| [src/orchestration/dashboard-controller.js](../orchestration/dashboard-controller.js.md) | 7 | <code>import { redactForEvidence }</code> |
| [src/orchestration/delivery-recovery-actions.js](../orchestration/delivery-recovery-actions.js.md) | 7 | <code>import { redactForEvidence }</code> |
| [src/orchestration/review-response-recovery.js](../orchestration/review-response-recovery.js.md) | 7 | <code>import { redactForEvidence }</code> |
| [src/orchestration/web-delivery-receipts.js](../orchestration/web-delivery-receipts.js.md) | 3 | <code>import { redactForEvidence }</code> |
| [src/security/public-code-change.js](public-code-change.js.md) | 1 | <code>import { redactForEvidence }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [redaction.js:1](../../../../../src/security/redaction.js#L1) · 열 1 <code>module</code> | — | — | <code>REDACTED = "&#91;REDACTED&#93;"</code><br><code>SENSITIVE_KEY = /(?:authorization&#124;proxy-authorization&#124;api&#91;_-&#93;?key&#124;access&#91;_-&#93;?token&#124;refresh&#91;_-&#93;?token&#124;id&#91;_-&#93;?token&#124;secret&#124;password&#124;passwd&#124;cookie&#124;credential&#124;private&#91;_-&#93;?key)/iu</code><br><code>AUTHORIZATION_VALUE = /\b((?:Bearer&#124;Basic)\s+)(&#91;A-Za-z0-9._~+\/-&#93;+=*)/giu</code><br><code>ASSIGNMENT_VALUE = /\b((?:api&#91;_-&#93;?key&#124;access&#91;_-&#93;?token&#124;refresh&#91;_-&#93;?token&#124;secret&#124;password)\s*&#91;=:&#93;\s*)(&#91;^\s,;&#93;+)/giu</code><br><code>QUOTED_PAIR = /("(?:\\&#91;\s\S&#93;&#124;&#91;^"\\&#93;)*")(\s*:\s*)("(?:\\&#91;\s\S&#93;&#124;&#91;^"\\&#93;)*")/gu</code> | — |
| [redaction.js:10](../../../../../src/security/redaction.js#L10) · 열 14 <code>RedactionError.constructor(message, code = "REDACTION_ERROR")</code> | <code>11 super(message)</code> | — | <code>12 this.name = "RedactionError"</code><br><code>13 this.code = code</code> | — |
| [redaction.js:17](../../../../../src/security/redaction.js#L17) · 열 1 <code>normalizeRoots(roots)</code> | <code>18 Array.isArray(roots)</code><br><code>18 new RedactionError("sensitiveRoots must be an array.")</code><br><code>19 roots.filter(L20 · 열 13).map(L21 · 열 10).sort(L22 · 열 11)</code> | <code>19 roots.filter(L20 · 열 13).map(L21 · 열 10).sort(L22 · 열 11)</code><br><code>throw 18 new RedactionError("sensitiveRoots must be an array.")</code> | — | <code>18 if !Array.isArray(roots) → Throw</code> |
| [redaction.js:20](../../../../../src/security/redaction.js#L20) · 열 13 <code>roots .filter&#91;0&#93;(entry)</code><br>↳ <code>normalizeRoots L17 · 열 1</code> | <code>20 entry.trim()</code> | <code>((typeof entry === "string") &amp;&amp; (entry.trim() !== ""))</code> | — | — |
| [redaction.js:21](../../../../../src/security/redaction.js#L21) · 열 10 <code>roots .filter&#91;0&#93;(entry)</code><br>↳ <code>normalizeRoots L17 · 열 1</code> | <code>21 path.resolve(entry)</code> | <code>path.resolve(entry)</code> | — | — |
| [redaction.js:22](../../../../../src/security/redaction.js#L22) · 열 11 <code>roots .filter&#91;0&#93;(left, right)</code><br>↳ <code>normalizeRoots L17 · 열 1</code> | — | <code>(right.length - left.length)</code> | — | — |
| [redaction.js:25](../../../../../src/security/redaction.js#L25) · 열 1 <code>redactString(value, roots)</code> | <code>36 redacted ← value.replace(QUOTED_PAIR, L37 · 열 27).replace(AUTHORIZATION_VALUE, replaceCredential).replace(ASSIGNMENT_VALUE, replaceCredential)</code><br><code>44 escaped ← root.replace(/&#91;.*+?^${}()&#124;&#91;\&#93;\\&#93;/gu, "\\$&amp;")</code><br><code>45 redacted.replace(new RegExp(escaped, "giu"), "&lt;REDACTED_PATH&gt;")</code><br><code>45 new RegExp(escaped, "giu")</code> | <code>47 redacted</code> | <code>45 redacted = redacted.replace(new RegExp(escaped, "giu"), "&lt;REDACTED_PATH&gt;")</code> | <code>43 ForOf const root of roots</code> |
| [redaction.js:26](../../../../../src/security/redaction.js#L26) · 열 29 <code>replaceCredential(match, prefix, token, offset, source)</code><br>↳ <code>redactString L25 · 열 1</code> | <code>27 /&#91;\r\n&#93;/u.test(prefix)</code><br><code>29 end ← source.indexOf("\n", start)</code><br><code>30 line ← source.slice((source.lastIndexOf("\n", (start - 1)) + 1), ((end &lt; 0) ? undefined : end)).trimEnd()</code><br><code>30 source.lastIndexOf("\n", (start - 1))</code><br><code>32 /^(?: {0,3}(?:&#96;{3,}&#124;~{3,})&#91;^\r\n&#93;*&#124;CONTROLLER_PACKET_(?:BEGIN&#124;END)&#124;&lt;\/?controller_packet&gt;)$/u.test(line)</code> | <code>32 match</code><br><code>34 &#96;${prefix}${REDACTED}&#96;</code> | <code>28 start = (offset + prefix.length)</code> | <code>27 if /&#91;\r\n&#93;/u.test(prefix)</code><br><code>32 if /^(?: {0,3}(?:&#96;{3,}&#124;~{3,})&#91;^\r\n&#93;*&#124;CONTROLLER_PACKET_(?:BEGIN&#124;END)&#124;&lt;\/?controller_packet&gt;)$/u.test(line) → Return</code> |
| [redaction.js:37](../../../../../src/security/redaction.js#L37) · 열 27 <code>value .replace&#91;1&#93;(match, key, separator)</code><br>↳ <code>redactString L25 · 열 1</code> | <code>38 SENSITIVE_KEY.test(JSON.parse(key))</code><br><code>38 JSON.parse(key)</code><br><code>38 JSON.stringify(REDACTED)</code> | <code>38 (SENSITIVE_KEY.test(JSON.parse(key)) ? &#96;${key}${separator}${JSON.stringify(REDACTED)}&#96; : match)</code><br><code>39 match</code> | — | <code>39 Catch </code> |
| [redaction.js:50](../../../../../src/security/redaction.js#L50) · 열 8 <code>redactForEvidence(value, { sensitiveRoots = &#91;&#93;, maxDepth = 30 } = {})</code> | <code>51 Number.isSafeInteger(maxDepth)</code><br><code>52 new RedactionError("maxDepth must be a positive safe integer.")</code><br><code>54 roots ← normalizeRoots(sensitiveRoots)</code><br><code>55 ancestors ← new Set()</code><br><code>87 visit(value, 1)</code> | <code>87 visit(value, 1)</code><br><code>throw 52 new RedactionError("maxDepth must be a positive safe integer.")</code> | — | <code>51 if (!Number.isSafeInteger(maxDepth) &#124;&#124; (maxDepth &lt; 1)) → Throw</code> |
| [redaction.js:57](../../../../../src/security/redaction.js#L57) · 열 3 <code>visit(current, depth, key = "")</code><br>↳ <code>redactForEvidence L50 · 열 8</code> | <code>58 SENSITIVE_KEY.test(key)</code><br><code>59 redactString(current, roots)</code><br><code>64 String(current)</code><br><code>66 new RedactionError("Evidence value exceeds redaction depth.", "REDACTION_DEPTH_EXCEEDED")</code><br><code>68 ancestors.has(current)</code><br><code>69 new RedactionError("Evidence value is cyclic.", "CYCLIC_EVIDENCE")</code><br><code>72 ancestors.add(current)</code><br><code>74 Array.isArray(current)</code><br><code>75 current.map(L75 · 열 28)</code><br><code>78 Object.entries(current)</code><br><code>79 visit(childValue, (depth + 1), childKey)</code><br><code>83 ancestors.delete(current)</code> | <code>58 REDACTED</code><br><code>59 redactString(current, roots)</code><br><code>61 current</code><br><code>63 null</code><br><code>64 String(current)</code><br><code>75 current.map(L75 · 열 28)</code><br><code>81 output</code><br><code>throw 66 new RedactionError("Evidence value exceeds redaction depth.", "REDACTION_DEPTH_EXCEEDED")</code><br><code>throw 69 new RedactionError("Evidence value is cyclic.", "CYCLIC_EVIDENCE")</code> | <code>77 output = {}</code><br><code>79 output&#91;childKey&#93; = visit(childValue, (depth + 1), childKey)</code> | <code>58 if SENSITIVE_KEY.test(key) → Return</code><br><code>59 if (typeof current === "string") → Return</code><br><code>60 if (((current === null) &#124;&#124; (typeof current === "boolean")) &#124;&#124; (typeof current === "number")) → Return</code><br><code>63 if (current === undefined) → Return</code><br><code>64 if (typeof current !== "object") → Return</code><br><code>65 if (depth &gt; maxDepth) → Throw</code><br><code>68 if ancestors.has(current) → Throw</code><br><code>74 if Array.isArray(current) → Return</code><br><code>78 ForOf const &#91;childKey, childValue&#93; of Object.entries(current)</code> |
| [redaction.js:75](../../../../../src/security/redaction.js#L75) · 열 28 <code>current.map&#91;0&#93;(item)</code><br>↳ <code>visit L57 · 열 3</code> | <code>75 visit(item, (depth + 1))</code> | <code>visit(item, (depth + 1))</code> | — | — |
