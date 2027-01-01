---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/security/shared-secret.js

[모듈 색인](../../README.md) · [소스](../../../../../src/security/shared-secret.js)


[구현](../../../../../src/security/shared-secret.js) · <code>SHA-256 d28f9c5d9897038182a117989a31538d601f13145d7f0586fc41b0c17c08ffbb</code>

**외부 공개 이름** <code>MIN_SHARED_SECRET_BYTES</code><br><code>requireStrongSharedSecret</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/config.js](../config.js.md) | 6 | <code>import { requireStrongSharedSecret }</code> |
| [src/runtime/web/auth.js](../runtime/web/auth.js.md) | 11 | <code>import { requireStrongSharedSecret }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [shared-secret.js:1](../../../../../src/security/shared-secret.js#L1) · 열 1 <code>module</code> | — | — | <code>MIN_SHARED_SECRET_BYTES = 32</code> | — |
| [shared-secret.js:3](../../../../../src/security/shared-secret.js#L3) · 열 8 <code>requireStrongSharedSecret(value, label = "sharedSecret")</code> | <code>6 Buffer.byteLength(value, "utf8")</code><br><code>8 new TypeError(&#96;${label} must contain at least ${MIN_SHARED_SECRET_BYTES} UTF-8 bytes.&#96;)</code> | <code>10 value</code><br><code>throw 8 new TypeError(&#96;${label} must contain at least ${MIN_SHARED_SECRET_BYTES} UTF-8 bytes.&#96;)</code> | — | <code>4 if ((typeof value !== "string") &#124;&#124; (Buffer.byteLength(value, "utf8") &lt; MIN_SHARED_SECRET_BYTES)) → Throw</code> |
