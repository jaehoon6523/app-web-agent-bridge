---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/verification-identity.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/verification-identity.mjs)


[구현](../../../../scripts/verification-identity.mjs) · <code>SHA-256 7685c3a136b71f2e5ffc158af97bf1754b1675105d5f1c4ff8a9b817b05126ee</code>

**외부 공개 이름** <code>beginVerificationIdentity</code><br><code>finishVerificationIdentity</code><br><code>identityMatches</code><br><code>sameUniqueMembers</code><br><code>resourceClosureUnconfirmed</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import {randomUUID}</code> | <code>randomUUID → beginVerificationIdentity L4 · 열 8</code> |
| 2 | [scripts/verification-source.mjs](verification-source.mjs.md) | <code>import {verificationSource}</code> | <code>verificationSource → beginVerificationIdentity L4 · 열 8, finishVerificationIdentity L7 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/suite.mjs](e2e/suite.mjs.md) | 1 | <code>import {beginVerificationIdentity,finishVerificationIdentity}</code> |
| [scripts/native-extension-suite.mjs](native-extension-suite.mjs.md) | 1 | <code>import {beginVerificationIdentity,finishVerificationIdentity}</code> |
| [scripts/preparation-tab-ux-browser.mjs](preparation-tab-ux-browser.mjs.md) | 2 | <code>import {beginVerificationIdentity,finishVerificationIdentity}</code> |
| [scripts/run-tests.mjs](run-tests.mjs.md) | 10 | <code>import {resourceClosureUnconfirmed}</code> |
| [scripts/spec-validation.mjs](spec-validation.mjs.md) | 5 | <code>import {identityMatches, sameUniqueMembers}</code> |
| [scripts/verification-browser.mjs](verification-browser.mjs.md) | 1 | <code>import {beginVerificationIdentity,finishVerificationIdentity}</code> |
| [scripts/verification-engine.mjs](verification-engine.mjs.md) | 4 | <code>import {identityMatches,sameUniqueMembers,resourceClosureUnconfirmed}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [verification-identity.mjs:1](../../../../scripts/verification-identity.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [verification-identity.mjs:3](../../../../scripts/verification-identity.mjs#L3) · 열 15 <code>compact(source)</code> | — | <code>{head: source.head, sourceSha256: source.sourceSha256}</code> | — | — |
| [verification-identity.mjs:4](../../../../scripts/verification-identity.mjs#L4) · 열 8 <code>beginVerificationIdentity(root)</code><br><code>process.env.BRIDGE_VERIFICATION_RUN_ID</code> | <code>5 randomUUID()</code><br><code>5 compact(verificationSource(root))</code><br><code>5 verificationSource(root)</code> | <code>5 {verificationRunId: (process.env.BRIDGE_VERIFICATION_RUN_ID &#124;&#124; randomUUID()), source: compact(verificationSource(root))}</code> | — | — |
| [verification-identity.mjs:7](../../../../scripts/verification-identity.mjs#L7) · 열 8 <code>finishVerificationIdentity(root, identity)</code> | <code>8 sourceAfter ← compact(verificationSource(root))</code><br><code>8 verificationSource(root)</code> | <code>9 {...identity, sourceAfter, candidateUnchanged: ((sourceAfter.head === identity.source.head) &amp;&amp; (sourceAfter.sourceSha256 === identity.source.sourceSha256))}</code> | — | — |
| [verification-identity.mjs:12](../../../../scripts/verification-identity.mjs#L12) · 열 8 <code>identityMatches(receipt, {runId,source})</code> | — | <code>13 ((((((receipt?.verificationRunId === runId) &amp;&amp; (receipt?.source?.head === source.head)) &amp;&amp; (receipt?.source?.sourceSha256 === source.sourceSha256)) &amp;&amp; (receipt?.candidateUnchanged === true)) &amp;&amp; (receipt?.sourceAfter?.head === source.head)) &amp;&amp; (receipt?.sourceAfter?.sourceSha256 === source.sourceSha256))</code> | — | — |
| [verification-identity.mjs:17](../../../../scripts/verification-identity.mjs#L17) · 열 8 <code>sameUniqueMembers(actual, expected)</code> | <code>18 Array.isArray(actual)</code><br><code>18 Array.isArray(expected)</code><br><code>19 actual.every(L19 · 열 21)</code><br><code>19 expected.every(L19 · 열 69)</code><br><code>21 expected.every(L21 · 열 58)</code> | <code>18 ((((((((Array.isArray(actual) &amp;&amp; Array.isArray(expected)) &amp;&amp; (expected.length &gt; 0)) &amp;&amp; actual.every(L19 · 열 21)) &amp;&amp; expected.every(L19 · 열 69)) &amp;&amp; (new Set(actual).size === actual.length)) &amp;&amp; (new Set(expected).size === expected.length)) &amp;&amp; (actual.length === expected.length)) &amp;&amp; expected.every(L21 · 열 58))</code> | — | — |
| [verification-identity.mjs:19](../../../../scripts/verification-identity.mjs#L19) · 열 21 <code>actual.every&#91;0&#93;(item)</code><br>↳ <code>sameUniqueMembers L17 · 열 8</code> | — | <code>(typeof item === 'string')</code> | — | — |
| [verification-identity.mjs:19](../../../../scripts/verification-identity.mjs#L19) · 열 69 <code>expected.every&#91;0&#93;(item)</code><br>↳ <code>sameUniqueMembers L17 · 열 8</code> | — | <code>(typeof item === 'string')</code> | — | — |
| [verification-identity.mjs:21](../../../../scripts/verification-identity.mjs#L21) · 열 58 <code>expected.every&#91;0&#93;(item)</code><br>↳ <code>sameUniqueMembers L17 · 열 8</code> | <code>21 actual.includes(item)</code> | <code>actual.includes(item)</code> | — | — |
| [verification-identity.mjs:23](../../../../scripts/verification-identity.mjs#L23) · 열 8 <code>resourceClosureUnconfirmed(receipt)</code> | <code>27 Object.entries(receipt).some(L27 · 열 39)</code> | <code>24 false</code><br><code>26 true</code><br><code>27 Object.entries(receipt).some(L27 · 열 39)</code> | — | <code>24 if (!receipt &#124;&#124; (typeof receipt !== 'object')) → Return</code><br><code>25 if ((((((receipt.cleanupError &#124;&#124; receipt.cleanupFailure) &#124;&#124; receipt.receiptCleanupError) &#124;&#124; receipt.cleanupErrors?.length) &#124;&#124; (receipt.closureConfirmed === false)) &#124;&#124; (receipt.forced === true)) &#124;&#124; ((receipt.deadline === true) &amp;&amp; !receipt.closure)) → Return</code> |
| [verification-identity.mjs:27](../../../../scripts/verification-identity.mjs#L27) · 열 39 <code>Object.entries&#91;0&#93;(&#91;key,value&#93;)</code><br>↳ <code>resourceClosureUnconfirmed L23 · 열 8</code> | <code>27 &#91;'source', 'sourceAfter', 'manifest'&#93;.includes(key)</code><br><code>28 resourceClosureUnconfirmed(value)</code> | <code>(((!&#91;'source','sourceAfter','manifest'&#93;.includes(key) &amp;&amp; value) &amp;&amp; (typeof value === 'object')) &amp;&amp; resourceClosureUnconfirmed(value))</code> | — | — |
