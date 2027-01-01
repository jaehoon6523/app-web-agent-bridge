---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/auth-challenge.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/auth-challenge.js)


[구현](../../../../../extension/runtime/auth-challenge.js) · <code>SHA-256 0626c85f3d21c3d968cea1c5258435ff7e2f87abbf2e68add96d69eae2497930</code>

**외부 공개 이름** <code>validControllerChallenge</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 36 | <code>import { validControllerChallenge }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [auth-challenge.js:1](../../../../../extension/runtime/auth-challenge.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [auth-challenge.js:1](../../../../../extension/runtime/auth-challenge.js#L1) · 열 8 <code>validControllerChallenge(message, protocolVersion, handledChallengeIds, now = Date.now())</code><br><code>message.protocolVersion</code><br><code>message.challengeId</code><br><code>message.nonce</code><br><code>message.expiresAt</code> | <code>1 Date.now()</code><br><code>5 /^&#91;0-9a-f&#93;{64}$/.test(message.nonce)</code><br><code>6 handledChallengeIds.has(message.challengeId)</code><br><code>7 Date.parse(message.expiresAt)</code> | <code>2 ((((((message.protocolVersion === protocolVersion) &amp;&amp; (typeof message.challengeId === "string")) &amp;&amp; (typeof message.nonce === "string")) &amp;&amp; /^&#91;0-9a-f&#93;{64}$/.test(message.nonce)) &amp;&amp; !handledChallengeIds.has(message.challengeId)) &amp;&amp; ((typeof message.expiresAt !== "string") &#124;&#124; (Date.parse(message.expiresAt) &gt;= now)))</code> | — | — |
