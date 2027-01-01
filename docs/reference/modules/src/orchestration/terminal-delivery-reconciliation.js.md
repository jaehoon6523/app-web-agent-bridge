---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/terminal-delivery-reconciliation.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/terminal-delivery-reconciliation.js)


[구현](../../../../../src/orchestration/terminal-delivery-reconciliation.js) · <code>SHA-256 ec86c567df1929aec9f343e464caf79fb37445c0ba2aa906faab1bbe2c880f95</code>

**외부 공개 이름** <code>isTerminalDiscard</code><br><code>reconcileTerminalDiscard</code>


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/delivery-recovery-actions.js](delivery-recovery-actions.js.md) | 2 | <code>import { isTerminalDiscard, reconcileTerminalDiscard }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [terminal-delivery-reconciliation.js:1](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [terminal-delivery-reconciliation.js:1](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L1) · 열 19 <code>discarded(record)</code> | <code>1 &#91;"DISCARDED", "RECOVERY_DISCARDED"&#93;.includes(record.state)</code> | <code>((record?.active === false) &amp;&amp; &#91;"DISCARDED", "RECOVERY_DISCARDED"&#93;.includes(record.state))</code> | — | — |
| [terminal-delivery-reconciliation.js:2](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L2) · 열 8 <code>isTerminalDiscard(record)</code> | <code>2 discarded(record)</code> | <code>2 discarded(record)</code> | — | — |
| [terminal-delivery-reconciliation.js:3](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L3) · 열 1 <code>fail(code, message)</code> | <code>3 Object.assign(new Error(message), {code})</code><br><code>3 new Error(message)</code> | <code>throw 3 Object.assign(new Error(message), {code})</code> | — | — |
| [terminal-delivery-reconciliation.js:6](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L6) · 열 8 <code>async reconcileTerminalDiscard({ input, inspect, getServices, web, audit })</code><br><code>input.terminalDiscardConfirmed</code><br><code>input.currentDeliveryId</code> | <code>29 fail("DISCARD_CONFIRMATION_REQUIRED", "Confirm this exact server discard record and remaining extension ownership.")</code><br><code>30 seen ← await check()</code><br><code>31 await audit({phase: "STARTED", input})</code><br><code>33 latest ← await check()</code><br><code>34 await web.discardDelivery({...input, ownerSnapshot: {tabId: latest.extension.tabId, documentId: latest.extension.documentId, frameId: latest.extension.frameId}})</code><br><code>37 confirmed ← await check()</code><br><code>38 fail("DISCARD_UNCONFIRMED", "The extension's persisted discard receipt was not confirmed. Inspect and retry this same target.")</code><br><code>39 await audit({phase: "COMPLETED", input, idempotent: seen.extension.discardConfirmed})</code><br><code>44 await audit({phase: "FAILED", input, code: (error.code ?? "DISCARD_UNCONFIRMED"), started})</code> | <code>40 {discarded: true, deliveryId: input.currentDeliveryId, resultStatus: "COMPLETION_RESPONSE_UNCONFIRMED", disposalStatus: "BOTH_DISCARDED"}</code><br><code>throw 46 error</code> | <code>27 started = false</code><br><code>31 started = true</code> | <code>29 if (input.terminalDiscardConfirmed !== true)</code><br><code>34 if !latest.extension.discardConfirmed</code><br><code>38 if !confirmed.extension.discardConfirmed</code><br><code>42 Catch error</code><br><code>45 Catch </code> |
| [terminal-delivery-reconciliation.js:7](../../../../../src/orchestration/terminal-delivery-reconciliation.js#L7) · 열 17 <code>async check()</code><br>↳ <code>reconcileTerminalDiscard L6 · 열 8</code><br><code>input.pageStateUnconfirmedConfirmed</code> | <code>8 seen ← await inspect(input)</code><br><code>9 discarded(record)</code><br><code>10 &#91;"PREPARATION", "REVIEW"&#93;.includes(record.kind)</code><br><code>13 fail("DELIVERY_RECOVERY_MISMATCH", "The exact discarded server record and extension ownership must still match; response evidence requires separate review.")</code><br><code>15 fail("EXTENSION_UPDATE_REQUIRED", "Reload the updated extension before reconciling this terminal delivery.")</code><br><code>16 fail(((ext.hasCompletedDelivery === true) ? "DELIVERY_RESPONSE_REQUIRED" : "EXTENSION_UPDATE_REQUIRED"), "The extension must confirm that no completed response is held before disposal.")</code><br><code>18 { preparationService, codeChanges } ← await getServices()</code><br><code>20 codeChanges?.reviewerWebBusy()</code><br><code>21 fail("WEB_SESSION_BUSY", "Another delivery, operation or generation is active. Preserve its ownership.")</code><br><code>24 fail("PAGE_STATE_CONFIRMATION_REQUIRED", "Confirm that the original page and generation state cannot be verified.")</code> | <code>25 seen</code> | <code>8 record = seen.server.records&#91;0&#93;</code><br><code>8 ext = seen.extension</code> | <code>9 if ((((((((seen.server.status !== "MATCHED") &#124;&#124; !discarded(record)) &#124;&#124; record.responseStored) &#124;&#124; !&#91;"PREPARATION", "REVIEW"&#93;.includes(record.kind)) &#124;&#124; (record.processingState === "ACK_PENDING")) &#124;&#124; (record.processingState === "ACKNOWLEDGED")) &#124;&#124; ext.ackConfirmed) &#124;&#124; (!ext.exact &amp;&amp; !ext.discardConfirmed))</code><br><code>15 if (ext.terminalDiscardProtocol !== 1)</code><br><code>16 if (ext.hasCompletedDelivery !== false)</code><br><code>19 if ((((((((seen.server.otherActive &#124;&#124; ext.otherActive) &#124;&#124; ext.extensionBusy) &#124;&#124; ext.pageBusy) &#124;&#124; ext.generating) &#124;&#124; preparationService?.jobs.size) &#124;&#124; codeChanges?.jobs.size) &#124;&#124; codeChanges?.workers.size) &#124;&#124; codeChanges?.reviewerWebBusy())</code><br><code>23 if ((!ext.discardConfirmed &amp;&amp; (((!ext.pageReachable &#124;&#124; !ext.pageIdentityConfirmed) &#124;&#124; (ext.pageBusy !== false)) &#124;&#124; (ext.generating !== false))) &amp;&amp; (input.pageStateUnconfirmedConfirmed !== true))</code> |
