---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/security/local-auth.js

[모듈 색인](../../README.md) · [소스](../../../../../src/security/local-auth.js)


[구현](../../../../../src/security/local-auth.js) · <code>SHA-256 6d394176e44ddb368367ba687be891fdf1940c4855cafe02c869b5171990b0eb</code>

**외부 공개 이름** <code>LocalAuthError</code><br><code>isLoopbackHost</code><br><code>LocalSessionAuthenticator</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 15 | <code>LocalAuthError</code> | <code>Error</code> | <code>constructor</code> |
| 32 | <code>LocalSessionAuthenticator</code> | <code>—</code> | <code>#tokenDigest</code><br><code>#allowedOrigins</code><br><code>constructor</code><br><code>issue</code><br><code>verifyToken</code><br><code>verifyAuthorizationHeader</code><br><code>verifyOrigin</code><br><code>verifyMutation</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHash, randomBytes, timingSafeEqual }</code> | <code>createHash → digest L5 · 열 1</code><br><code>randomBytes → LocalSessionAuthenticator.issue L47 · 열 15</code><br><code>timingSafeEqual → constantTimeDigestEqual L9 · 열 1, LocalSessionAuthenticator.verifyToken L55 · 열 14</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/config.js](../config.js.md) | 5 | <code>import { isLoopbackHost }</code> |
| [src/server.js](../server.js.md) | 40 | <code>import { LocalAuthError, LocalSessionAuthenticator }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [local-auth.js:1](../../../../../src/security/local-auth.js#L1) · 열 1 <code>module</code> | — | — | <code>TOKEN_BYTES = 32</code> | — |
| [local-auth.js:5](../../../../../src/security/local-auth.js#L5) · 열 1 <code>digest(value)</code> | <code>6 createHash("sha256").update(value, "utf8").digest()</code> | <code>6 createHash("sha256").update(value, "utf8").digest()</code> | — | — |
| [local-auth.js:9](../../../../../src/security/local-auth.js#L9) · 열 1 <code>constantTimeDigestEqual(left, right)</code> | <code>10 leftDigest ← digest(left)</code><br><code>11 rightDigest ← digest(right)</code><br><code>12 timingSafeEqual(leftDigest, rightDigest)</code> | <code>12 timingSafeEqual(leftDigest, rightDigest)</code> | — | — |
| [local-auth.js:16](../../../../../src/security/local-auth.js#L16) · 열 14 <code>LocalAuthError.constructor(message, code, statusCode = 401)</code> | <code>17 super(message)</code> | — | <code>18 this.name = "LocalAuthError"</code><br><code>19 this.code = code</code><br><code>20 this.statusCode = statusCode</code> | — |
| [local-auth.js:24](../../../../../src/security/local-auth.js#L24) · 열 8 <code>isLoopbackHost(host)</code> | <code>26 normalized ← host.trim().toLowerCase().replace(/^\&#91;&#124;\&#93;$/gu, "")</code> | <code>25 false</code><br><code>27 (((normalized === "localhost") &#124;&#124; (normalized === "127.0.0.1")) &#124;&#124; (normalized === "::1"))</code> | — | <code>25 if (typeof host !== "string") → Return</code> |
| [local-auth.js:36](../../../../../src/security/local-auth.js#L36) · 열 14 <code>LocalSessionAuthenticator.constructor({ token, allowedOrigins })</code> | <code>38 new TypeError("Dashboard token must contain at least 32 characters.")</code><br><code>40 Array.isArray(allowedOrigins)</code><br><code>41 new TypeError("allowedOrigins must be a non-empty array.")</code><br><code>43 digest(token)</code><br><code>44 new Set(allowedOrigins.map(L44 · 열 55))</code><br><code>44 allowedOrigins.map(L44 · 열 55)</code> | <code>throw 38 new TypeError("Dashboard token must contain at least 32 characters.")</code><br><code>throw 41 new TypeError("allowedOrigins must be a non-empty array.")</code> | <code>43 this.#tokenDigest = digest(token)</code><br><code>44 this.#allowedOrigins = new Set(allowedOrigins.map(L44 · 열 55))</code> | <code>37 if ((typeof token !== "string") &#124;&#124; (token.length &lt; 32)) → Throw</code><br><code>40 if (!Array.isArray(allowedOrigins) &#124;&#124; (allowedOrigins.length === 0)) → Throw</code> |
| [local-auth.js:44](../../../../../src/security/local-auth.js#L44) · 열 55 <code>allowedOrigins.map&#91;0&#93;(origin)</code><br>↳ <code>LocalSessionAuthenticator.constructor L36 · 열 14</code> | — | <code>new URL(origin).origin</code> | — | — |
| [local-auth.js:47](../../../../../src/security/local-auth.js#L47) · 열 15 <code>LocalSessionAuthenticator.issue({ allowedOrigins })</code> | <code>48 token ← randomBytes(TOKEN_BYTES).toString("base64url")</code><br><code>49 Object.freeze({token, authenticator: new LocalSessionAuthenticator({token, allowedOrigins})})</code><br><code>51 new LocalSessionAuthenticator({token, allowedOrigins})</code> | <code>49 Object.freeze({token, authenticator: new LocalSessionAuthenticator({token, allowedOrigins})})</code> | — | — |
| [local-auth.js:55](../../../../../src/security/local-auth.js#L55) · 열 14 <code>LocalSessionAuthenticator.verifyToken(token)</code> | <code>57 new LocalAuthError("Dashboard authentication is required.", "DASHBOARD_AUTH_REQUIRED")</code><br><code>59 candidate ← digest(token)</code><br><code>60 timingSafeEqual(candidate, this.#tokenDigest)</code><br><code>61 new LocalAuthError("Dashboard authentication failed.", "DASHBOARD_AUTH_INVALID")</code> | <code>63 true</code><br><code>throw 57 new LocalAuthError("Dashboard authentication is required.", "DASHBOARD_AUTH_REQUIRED")</code><br><code>throw 61 new LocalAuthError("Dashboard authentication failed.", "DASHBOARD_AUTH_INVALID")</code> | — | <code>56 if ((typeof token !== "string") &#124;&#124; (token === "")) → Throw</code><br><code>60 if !timingSafeEqual(candidate, this.#tokenDigest) → Throw</code> |
| [local-auth.js:66](../../../../../src/security/local-auth.js#L66) · 열 28 <code>LocalSessionAuthenticator.verifyAuthorizationHeader(header)</code> | <code>68 new LocalAuthError("Bearer authentication is required.", "DASHBOARD_AUTH_REQUIRED")</code><br><code>70 match ← /^Bearer (&#91;A-Za-z0-9_-&#93;+)$/u.exec(header.trim())</code><br><code>70 header.trim()</code><br><code>72 new LocalAuthError("Authorization header is invalid.", "DASHBOARD_AUTH_INVALID")</code><br><code>74 this.verifyToken(match&#91;1&#93;)</code> | <code>74 this.verifyToken(match&#91;1&#93;)</code><br><code>throw 68 new LocalAuthError("Bearer authentication is required.", "DASHBOARD_AUTH_REQUIRED")</code><br><code>throw 72 new LocalAuthError("Authorization header is invalid.", "DASHBOARD_AUTH_INVALID")</code> | — | <code>67 if (typeof header !== "string") → Throw</code><br><code>71 if !match → Throw</code> |
| [local-auth.js:77](../../../../../src/security/local-auth.js#L77) · 열 15 <code>LocalSessionAuthenticator.verifyOrigin(origin)</code> | <code>78 origin.trim()</code><br><code>79 new LocalAuthError("An Origin header is required.", "DASHBOARD_ORIGIN_REQUIRED", 403)</code><br><code>85 new LocalAuthError("Origin header is invalid.", "DASHBOARD_ORIGIN_INVALID", 403)</code><br><code>89 constantTimeDigestEqual(normalized, allowed)</code><br><code>95 new LocalAuthError("Origin is not allowed.", "DASHBOARD_ORIGIN_REJECTED", 403)</code> | <code>97 true</code><br><code>throw 79 new LocalAuthError("An Origin header is required.", "DASHBOARD_ORIGIN_REQUIRED", 403)</code><br><code>throw 85 new LocalAuthError("Origin header is invalid.", "DASHBOARD_ORIGIN_INVALID", 403)</code><br><code>throw 95 new LocalAuthError("Origin is not allowed.", "DASHBOARD_ORIGIN_REJECTED", 403)</code> | <code>83 normalized = new URL(origin).origin</code><br><code>87 accepted = false</code><br><code>90 accepted = true</code> | <code>78 if ((typeof origin !== "string") &#124;&#124; (origin.trim() === "")) → Throw</code><br><code>84 Catch </code><br><code>88 ForOf const allowed of this.#allowedOrigins</code><br><code>89 if constantTimeDigestEqual(normalized, allowed)</code><br><code>94 if !accepted → Throw</code> |
| [local-auth.js:100](../../../../../src/security/local-auth.js#L100) · 열 17 <code>LocalSessionAuthenticator.verifyMutation({ authorization, origin })</code> | <code>101 this.verifyOrigin(origin)</code><br><code>102 this.verifyAuthorizationHeader(authorization)</code> | <code>103 true</code> | — | — |
