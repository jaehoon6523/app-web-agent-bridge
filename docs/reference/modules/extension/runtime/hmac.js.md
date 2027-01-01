---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/hmac.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/hmac.js)


[구현](../../../../../extension/runtime/hmac.js) · <code>SHA-256 974cb5ab4cff7b91254dc75ebf7cfd5e500d05994c4733ae21f3308f1eb69049</code>

**외부 공개 이름** <code>MIN_EXTENSION_SHARED_SECRET_BYTES</code><br><code>computeChallengeHmac</code><br><code>assertStrongExtensionSharedSecret</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 22 | <code>import { computeChallengeHmac }</code> |
| [extension/controller-connection.js](../controller-connection.js.md) | 5 | <code>import { assertStrongExtensionSharedSecret }</code> |
| [extension/runtime/storage.js](storage.js.md) | 4 | <code>import { assertStrongExtensionSharedSecret }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [hmac.js:1](../../../../../extension/runtime/hmac.js#L1) · 열 1 <code>module</code> | <code>1 encoder ← new TextEncoder()</code> | — | <code>encoder = new TextEncoder()</code><br><code>MIN_EXTENSION_SHARED_SECRET_BYTES = 32</code> | — |
| [hmac.js:4](../../../../../extension/runtime/hmac.js#L4) · 열 1 <code>bytesToHex(bytes)</code> | <code>5 &#91;...bytes&#93;.map(L5 · 열 25).join("")</code> | <code>5 &#91;...bytes&#93;.map(L5 · 열 25).join("")</code> | — | — |
| [hmac.js:5](../../../../../extension/runtime/hmac.js#L5) · 열 25 <code>&#91;...bytes&#93;.map&#91;0&#93;(byte)</code><br>↳ <code>bytesToHex L4 · 열 1</code> | <code>5 byte.toString(16).padStart(2, "0")</code> | <code>byte.toString(16).padStart(2, "0")</code> | — | — |
| [hmac.js:8](../../../../../extension/runtime/hmac.js#L8) · 열 8 <code>async computeChallengeHmac(nonce, sharedSecret)</code> | <code>10 new TypeError("nonce must be a non-empty string")</code><br><code>13 new TypeError("sharedSecret must be a non-empty string")</code><br><code>15 key ← await crypto.subtle.importKey("raw", encoder.encode(sharedSecret), {name: "HMAC", hash: "SHA-256"}, false, &#91;"sign"&#93;)</code><br><code>17 encoder.encode(sharedSecret)</code><br><code>22 signature ← await crypto.subtle.sign("HMAC", key, encoder.encode(nonce))</code><br><code>22 encoder.encode(nonce)</code><br><code>23 bytesToHex(new Uint8Array(signature))</code><br><code>23 new Uint8Array(signature)</code> | <code>23 bytesToHex(new Uint8Array(signature))</code><br><code>throw 10 new TypeError("nonce must be a non-empty string")</code><br><code>throw 13 new TypeError("sharedSecret must be a non-empty string")</code> | — | <code>9 if ((typeof nonce !== "string") &#124;&#124; (nonce.length === 0)) → Throw</code><br><code>12 if ((typeof sharedSecret !== "string") &#124;&#124; (sharedSecret.length === 0)) → Throw</code> |
| [hmac.js:26](../../../../../extension/runtime/hmac.js#L26) · 열 8 <code>assertStrongExtensionSharedSecret(sharedSecret)</code> | <code>31 new TypeError(&#96;sharedSecret must contain at least ${MIN_EXTENSION_SHARED_SECRET_BYTES} UTF-8 bytes&#96;)</code> | <code>35 sharedSecret</code><br><code>throw 31 new TypeError(&#96;sharedSecret must contain at least ${MIN_EXTENSION_SHARED_SECRET_BYTES} UTF-8 bytes&#96;)</code> | — | <code>27 if ((typeof sharedSecret !== "string") &#124;&#124; (encoder.encode(sharedSecret).byteLength &lt; MIN_EXTENSION_SHARED_SECRET_BYTES)) → Throw</code> |
