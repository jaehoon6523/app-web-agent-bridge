---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/response-capture-provenance.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/response-capture-provenance.js)


[구현](../../../../../src/orchestration/response-capture-provenance.js) · <code>SHA-256 ab58f2840dc56752479f76b061953cc19a619f2285bd4330eef4bf016381dd3a</code>

**외부 공개 이름** <code>responseCaptureProvenance</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → responseCaptureProvenance L3 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/plain-role-loop.js](plain-role-loop.js.md) | 10 | <code>import { responseCaptureProvenance }</code> |
| [src/orchestration/query-response-receipt.js](query-response-receipt.js.md) | 3 | <code>import { responseCaptureProvenance }</code> |
| [src/plain-run-history.js](../plain-run-history.js.md) | 8 | <code>import { responseCaptureProvenance }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [response-capture-provenance.js:1](../../../../../src/orchestration/response-capture-provenance.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [response-capture-provenance.js:3](../../../../../src/orchestration/response-capture-provenance.js#L3) · 열 8 <code>responseCaptureProvenance(rawText, evidence = {})</code> | <code>4 Array.isArray(evidence)</code><br><code>8 Buffer.byteLength(rawText)</code><br><code>9 createHash("sha256").update(rawText).digest("hex")</code><br><code>24 String(((evidence.responseTextUnavailable ?? evidence.fallbackReason) ?? "COPY_CAPTURE_UNAVAILABLE")).slice(0, 120)</code> | <code>16 {source, observed, ...(((typeof accessMethod === "string") &amp;&amp; accessMethod) ? {accessMethod} : {}), providerFingerprint: (((source === "PROVIDER_COPY_BUTTON") &amp;&amp; (fingerprintStatus === "MATCHED")) ? fingerprint : null), fingerprintStatus, fingerprintMatched: ((source === "PROVIDER_COPY_BUTTON") &amp;&amp; (fingerprintStatus === "MATCHED")), sourceAttribution: ((source === "PROVIDER_COPY_BUTTON") ? "BUTTON_CLICKED_SINGLE_CAPTURED_WRITE" : ((source === "DOM_TEXT_ONLY") ? (observedBody ? "OBSERVED_BODY" : "DOM_FALLBACK") : "UNKNOWN")), unrelatedClipboardWriteExcluded: ((source === "PROVIDER_COPY_BUTTON") ? false : null), fallbackReason: (((source === "DOM_TEXT_ONLY") &amp;&amp; !observedBody) ? String(((evidence.responseTextUnavailable ?? evidence.fallbackReason) ?? "COPY_CAPTURE_UNAVAILABLE")).slice(0, 120) : null)}</code> | <code>4 evidence = {}</code><br><code>5 declaredSource = (evidence.responseTextSource ?? evidence.source)</code><br><code>6 source = ((declaredSource === "PROVIDER_COPY_BUTTON") ? "PROVIDER_COPY_BUTTON" : ((declaredSource === "DOM_TEXT_ONLY") ? "DOM_TEXT_ONLY" : "UNKNOWN"))</code><br><code>8 observed = ((typeof rawText === "string") ? {utf8Bytes: Buffer.byteLength(rawText), sha256: createHash("sha256").update(rawText).digest("hex")} : null)</code><br><code>10 observedBody = ((source === "DOM_TEXT_ONLY") &amp;&amp; ((evidence.responseTextAccess === "OBSERVED_BODY") &#124;&#124; (evidence.sourceAttribution === "OBSERVED_BODY")))</code><br><code>12 fingerprint = (evidence.responseFingerprint ?? evidence.providerFingerprint)</code><br><code>13 fingerprintStatus = ((!observed &#124;&#124; !fingerprint) ? "UNAVAILABLE" : (((fingerprint.utf8Bytes === observed.utf8Bytes) &amp;&amp; (fingerprint.sha256 === observed.sha256)) ? "MATCHED" : "MISMATCHED"))</code><br><code>15 accessMethod = (evidence.responseTextAccess ?? evidence.accessMethod)</code> | <code>4 if ((!evidence &#124;&#124; (typeof evidence !== "object")) &#124;&#124; Array.isArray(evidence))</code> |
