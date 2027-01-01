---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/relay-content.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/relay-content.js)


[구현](../../../../../src/orchestration/relay-content.js) · <code>SHA-256 a177f81afba1249a1c6471fe125ba122bfc00fb5bb5330e6d7fb24ad815d4a65</code>

**외부 공개 이름** <code>DEFAULT_RELAY_CONTENT_LIMIT</code><br><code>DEFAULT_REPEAT_RUN_LIMIT</code><br><code>RelayContentError</code><br><code>sanitizeRelayContent</code><br><code>assertJsonDepth</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 6 | <code>RelayContentError</code> | <code>TypeError</code> | <code>constructor</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256Text }</code> | <code>sha256Text → sanitizeRelayContent L35 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/controller-prompt.js](controller-prompt.js.md) | 17 | <code>import { sanitizeRelayContent }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [relay-content.js:1](../../../../../src/orchestration/relay-content.js#L1) · 열 1 <code>module</code> | — | — | <code>DEFAULT_RELAY_CONTENT_LIMIT = 50_000</code><br><code>DEFAULT_REPEAT_RUN_LIMIT = 4_096</code> | — |
| [relay-content.js:7](../../../../../src/orchestration/relay-content.js#L7) · 열 14 <code>RelayContentError.constructor(message, code)</code> | <code>8 super(message)</code> | — | <code>9 this.name = "RelayContentError"</code><br><code>10 this.code = code</code> | — |
| [relay-content.js:14](../../../../../src/orchestration/relay-content.js#L14) · 열 1 <code>assertPositiveInteger(value, name)</code> | <code>15 Number.isSafeInteger(value)</code><br><code>16 new RelayContentError(&#96;${name} must be a positive safe integer.&#96;, "INVALID_RELAY_LIMIT")</code> | <code>throw 16 new RelayContentError(&#96;${name} must be a positive safe integer.&#96;, "INVALID_RELAY_LIMIT")</code> | — | <code>15 if (!Number.isSafeInteger(value) &#124;&#124; (value &lt; 1)) → Throw</code> |
| [relay-content.js:20](../../../../../src/orchestration/relay-content.js#L20) · 열 1 <code>hasExcessiveCharacterRun(value, limit)</code> | — | <code>30 true</code><br><code>32 false</code> | <code>21 previous = ""</code><br><code>22 run = 0</code><br><code>25 run += 1</code><br><code>27 previous = character</code><br><code>28 run = 1</code> | <code>23 ForOf const character of value</code><br><code>24 if (character === previous)</code><br><code>30 if (run &gt; limit) → Return</code> |
| [relay-content.js:35](../../../../../src/orchestration/relay-content.js#L35) · 열 8 <code>sanitizeRelayContent(rawContent, { maxCharacters = DEFAULT_RELAY_CONTENT_LIMIT, repeatRunLimit = DEFAULT_REPEAT_RUN_LIMIT, overflow = "truncate", } = {})</code> | <code>44 new RelayContentError("Relay content must be a string.", "INVALID_RELAY_CONTENT")</code><br><code>46 assertPositiveInteger(maxCharacters, "maxCharacters")</code><br><code>47 assertPositiveInteger(repeatRunLimit, "repeatRunLimit")</code><br><code>48 new Set(&#91;"truncate", "reject"&#93;).has(overflow)</code><br><code>49 new RelayContentError("overflow must be truncate or reject.", "INVALID_RELAY_LIMIT")</code><br><code>51 rawContent.includes("\0")</code><br><code>52 new RelayContentError("Relay content must not contain null bytes.", "BINARY_RELAY_CONTENT")</code><br><code>54 hasExcessiveCharacterRun(rawContent, repeatRunLimit)</code><br><code>55 new RelayContentError("Relay content contains an excessive repeated-character run.", "EXCESSIVE_RELAY_REPETITION")</code><br><code>61 originalHash ← sha256Text(rawContent)</code><br><code>62 withoutControls ← rawContent.replace(/&#91;\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F&#93;/gu, "")</code><br><code>65 new RelayContentError(&#96;Relay content exceeds the ${maxCharacters} character limit.&#96;, "RELAY_CONTENT_TOO_LARGE")</code><br><code>72 withoutControls.slice(0, maxCharacters)</code><br><code>73 Object.freeze({content, contentHash: sha256Text(content), originalHash, originalCharacters: rawContent.length, storedCharacters: content.length, truncated, wasSanitized})</code><br><code>75 sha256Text(content)</code> | <code>73 Object.freeze({content, contentHash: sha256Text(content), originalHash, originalCharacters: rawContent.length, storedCharacters: content.length, truncated, wasSanitized})</code><br><code>throw 44 new RelayContentError("Relay content must be a string.", "INVALID_RELAY_CONTENT")</code><br><code>throw 49 new RelayContentError("overflow must be truncate or reject.", "INVALID_RELAY_LIMIT")</code><br><code>throw 52 new RelayContentError("Relay content must not contain null bytes.", "BINARY_RELAY_CONTENT")</code><br><code>throw 55 new RelayContentError("Relay content contains an excessive repeated-character run.", "EXCESSIVE_RELAY_REPETITION")</code><br><code>throw 65 new RelayContentError(&#96;Relay content exceeds the ${maxCharacters} character limit.&#96;, "RELAY_CONTENT_TOO_LARGE")</code> | <code>63 wasSanitized = (withoutControls !== rawContent)</code><br><code>71 truncated = (withoutControls.length &gt; maxCharacters)</code><br><code>72 content = (truncated ? withoutControls.slice(0, maxCharacters) : withoutControls)</code> | <code>43 if (typeof rawContent !== "string") → Throw</code><br><code>48 if !new Set(&#91;"truncate", "reject"&#93;).has(overflow) → Throw</code><br><code>51 if rawContent.includes("\0") → Throw</code><br><code>54 if hasExcessiveCharacterRun(rawContent, repeatRunLimit) → Throw</code><br><code>64 if ((withoutControls.length &gt; maxCharacters) &amp;&amp; (overflow === "reject")) → Throw</code> |
| [relay-content.js:84](../../../../../src/orchestration/relay-content.js#L84) · 열 8 <code>assertJsonDepth(value, maxDepth = 20)</code> | <code>85 assertPositiveInteger(maxDepth, "maxDepth")</code><br><code>86 seen ← new Set()</code><br><code>109 visit(value, 1)</code> | <code>110 value</code> | — | — |
| [relay-content.js:88](../../../../../src/orchestration/relay-content.js#L88) · 열 3 <code>visit(current, depth)</code><br>↳ <code>assertJsonDepth L84 · 열 8</code> | <code>90 new RelayContentError(&#96;JSON value exceeds the maximum depth of ${maxDepth}.&#96;, "RELAY_JSON_TOO_DEEP")</code><br><code>96 seen.has(current)</code><br><code>97 new RelayContentError("JSON value must not be cyclic.", "INVALID_RELAY_JSON")</code><br><code>99 seen.add(current)</code><br><code>101 Array.isArray(current)</code><br><code>101 Object.values(current)</code><br><code>102 visit(item, (depth + 1))</code><br><code>105 seen.delete(current)</code> | <code>95 undefined</code><br><code>throw 90 new RelayContentError(&#96;JSON value exceeds the maximum depth of ${maxDepth}.&#96;, "RELAY_JSON_TOO_DEEP")</code><br><code>throw 97 new RelayContentError("JSON value must not be cyclic.", "INVALID_RELAY_JSON")</code> | — | <code>89 if (depth &gt; maxDepth) → Throw</code><br><code>95 if ((current === null) &#124;&#124; (typeof current !== "object")) → Return</code><br><code>96 if seen.has(current) → Throw</code><br><code>101 ForOf const item of (Array.isArray(current) ? current : Object.values(current))</code> |
