---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/persistence/delivery-transition-input.js

[모듈 색인](../../README.md) · [소스](../../../../../src/persistence/delivery-transition-input.js)


[구현](../../../../../src/persistence/delivery-transition-input.js) · <code>SHA-256 0bb59eea66907e8654fb74e45754a94a7902c8b1de6699c7130e1a39e2686a1a</code>

**외부 공개 이름** <code>validateSubmittedProviderReceipt</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-session-binding.js](../orchestration/discussion-session-binding.js.md) | 4 | <code>import { validateSubmittedProviderReceipt }</code> |
| [src/persistence/sqlite-store.js](sqlite-store.js.md) | 82 | <code>import { validateSubmittedProviderReceipt }</code> |
| [src/persistence/turn-submission-links.js](turn-submission-links.js.md) | 19 | <code>import { validateSubmittedProviderReceipt }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [delivery-transition-input.js:1](../../../../../src/persistence/delivery-transition-input.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [delivery-transition-input.js:1](../../../../../src/persistence/delivery-transition-input.js#L1) · 열 8 <code>validateSubmittedProviderReceipt(input)</code><br><code>input.providerReceipt</code> | <code>2 Object.hasOwn(input, "providerReceipt")</code><br><code>3 new TypeError("providerReceipt is required for a SUBMITTED delivery")</code><br><code>9 Array.isArray(receipt)</code><br><code>11 new TypeError("providerReceipt must be a plain object")</code><br><code>17 new TypeError("providerReceipt.externalTurnId must be a non-empty string")</code><br><code>23 Array.isArray(binding)</code><br><code>24 Object.getPrototypeOf(binding)</code><br><code>26 Object.hasOwn(binding, "sessionId")</code><br><code>27 Object.hasOwn(binding, "version")</code><br><code>28 Object.hasOwn(binding, "externalSessionId")</code><br><code>29 Object.hasOwn(binding, "externalLocator")</code><br><code>31 new TypeError("providerReceipt.sessionBinding must be an exact plain object")</code><br><code>34 new TypeError("providerReceipt.sessionBinding.sessionId must be a non-empty string")</code><br><code>36 Number.isSafeInteger(binding.version)</code><br><code>37 new TypeError("providerReceipt.sessionBinding.version must be a positive safe integer")</code><br><code>43 new TypeError("providerReceipt.sessionBinding.externalSessionId must be a non-empty string")</code><br><code>51 new TypeError("providerReceipt.sessionBinding.externalLocator must be null or a non-empty string")</code> | <code>55 receipt</code><br><code>throw 3 new TypeError("providerReceipt is required for a SUBMITTED delivery")</code><br><code>throw 11 new TypeError("providerReceipt must be a plain object")</code><br><code>throw 17 new TypeError("providerReceipt.externalTurnId must be a non-empty string")</code><br><code>throw 31 new TypeError("providerReceipt.sessionBinding must be an exact plain object")</code><br><code>throw 34 new TypeError("providerReceipt.sessionBinding.sessionId must be a non-empty string")</code><br><code>throw 37 new TypeError("providerReceipt.sessionBinding.version must be a positive safe integer")</code><br><code>throw 43 new TypeError("providerReceipt.sessionBinding.externalSessionId must be a non-empty string")</code><br><code>throw 51 new TypeError("providerReceipt.sessionBinding.externalLocator must be null or a non-empty string")</code> | <code>5 receipt = input.providerReceipt</code><br><code>19 binding = receipt.sessionBinding</code> | <code>2 if !Object.hasOwn(input, "providerReceipt") → Throw</code><br><code>6 if (((receipt === null) &#124;&#124; (typeof receipt !== "object")) &#124;&#124; Array.isArray(receipt)) → Throw</code><br><code>13 if ((typeof receipt.externalTurnId !== "string") &#124;&#124; (receipt.externalTurnId.length === 0)) → Throw</code><br><code>20 if (((((((((binding === null) &#124;&#124; (typeof binding !== "object")) &#124;&#124; Array.isArray(binding)) &#124;&#124; (Object.getPrototypeOf(binding) !== Object.prototype)) &#124;&#124; (Object.keys(binding).length !== 4)) &#124;&#124; !Object.hasOwn(binding, "sessionId")) &#124;&#124; !Object.hasOwn(binding, "version")) &#124;&#124; !Object.hasOwn(binding, "externalSessionId")) &#124;&#124; !Object.hasOwn(binding, "externalLocator")) → Throw</code><br><code>33 if ((typeof binding.sessionId !== "string") &#124;&#124; (binding.sessionId.length === 0)) → Throw</code><br><code>36 if (!Number.isSafeInteger(binding.version) &#124;&#124; (binding.version &lt; 1)) → Throw</code><br><code>39 if ((typeof binding.externalSessionId !== "string") &#124;&#124; (binding.externalSessionId.length === 0)) → Throw</code><br><code>47 if ((binding.externalLocator !== null) &amp;&amp; ((typeof binding.externalLocator !== "string") &#124;&#124; (binding.externalLocator.length === 0))) → Throw</code> |
