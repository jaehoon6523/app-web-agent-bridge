---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/parked-delivery-selection.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/parked-delivery-selection.js)


[구현](../../../../../extension/runtime/parked-delivery-selection.js) · <code>SHA-256 22316d4ceb395f08cad606b18fb9ed8936aebb790b55d9afcd90306bfadfe4ab</code>

**외부 공개 이름** <code>selectParkedDelivery</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/reload-preservation.js](reload-preservation.js.md) | <code>import { liveQueryProof }</code> | <code>liveQueryProof → restoreReceiver L4 · 열 1</code> |
| 2 | [extension/runtime/storage.js](storage.js.md) | <code>import { ExtensionStateError }</code> | <code>ExtensionStateError → selectParkedDelivery L13 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 35 | <code>import { selectParkedDelivery }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [parked-delivery-selection.js:1](../../../../../extension/runtime/parked-delivery-selection.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [parked-delivery-selection.js:4](../../../../../extension/runtime/parked-delivery-selection.js#L4) · 열 1 <code>async restoreReceiver(state, chrome, restore, url)</code> | <code>5 tab ← await chrome.tabs.get(state.tabId)</code><br><code>7 /^https:\/\/chatgpt\.com\/c\/&#91;a-f0-9-&#93;{36}$/u.test(url)</code><br><code>8 &#91;top&#93; ← await chrome.scripting.executeScript({target: {tabId: tab.id, frameIds: &#91;0&#93;}, func: L8 · 열 95})</code><br><code>10 liveQueryProof(state, chrome, {restore, chromeDocumentId: top.documentId})</code> | <code>7 null</code><br><code>9 null</code><br><code>10 liveQueryProof(state, chrome, {restore, chromeDocumentId: top.documentId})</code> | — | <code>6 if (((((tab.windowId !== state.windowId) &#124;&#124; (tab.url !== url)) &#124;&#124; tab.incognito) &#124;&#124; tab.pendingUrl) &#124;&#124; !/^https:\/\/chatgpt\.com\/c\/&#91;a-f0-9-&#93;{36}$/u.test(url)) → Return</code><br><code>9 if (((top?.result !== url) &#124;&#124; (top.frameId !== 0)) &#124;&#124; !top.documentId) → Return</code> |
| [parked-delivery-selection.js:8](../../../../../extension/runtime/parked-delivery-selection.js#L8) · 열 95 <code>func()</code><br>↳ <code>restoreReceiver L4 · 열 1</code> | — | <code>location.href</code> | — | — |
| [parked-delivery-selection.js:13](../../../../../extension/runtime/parked-delivery-selection.js#L13) · 열 8 <code>async selectParkedDelivery({ chrome, waitForContentScript, store, turnGate, message, send, broadcastPopupState })</code><br><code>message?.requestId</code><br><code>message.payload</code> | <code>17 new ExtensionStateError("INVALID_REQUEST", "A request ID is required.")</code><br><code>18 turnGate.reserve(requestId)</code><br><code>20 state ← await store.read()</code><br><code>22 activeScopes ← Object.entries((state.deliveryScopes ?? {})).filter(L22 · 열 76)</code><br><code>34 new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "The parked delivery and maintenance owner do not match the authenticated handoff request.")</code><br><code>36 selected ← await store.selectDeliveryScope({sessionId: expected.sessionId, deliveryId: expected.deliveryId, expectedParked: expected})</code><br><code>38 send({type: "extension.delivery.scope-selected", requestId, payload: {...(expected.handoff ? {restoredSha256: expected.handoff.originalSha256, proof: await restoreReceiver(selected, chrome, waitForContentScript, expected.handoff.observedUrl).catch(L40 · 열 110)} : {}), currentDeliveryId: selected.currentDeliveryId, sessionId: selected.lastBoundSessionId, runId: selected.lastBoundRunId, provider: selected.webProvider, conversationUrl: selected.conversationUrl, conversationId: selected.conversationId, tabId: selected.tabId, documentId: selected.documentId, frameId: selected.frameId, bindingStatus: selected.bindingStatus, maintenanceSessionId: expected.maintenanceSessionId}})</code><br><code>40 await restoreReceiver(selected, chrome, waitForContentScript, expected.handoff.observedUrl).catch(L40 · 열 110)</code><br><code>48 send({type: "extension.delivery.scope-selected", requestId, payload: {status: "REJECTED", code: (error?.code ?? "DELIVERY_SCOPE_OWNER_UNCONFIRMED")}})</code><br><code>52 turnGate.release(held)</code><br><code>53 broadcastPopupState?.()</code> | <code>throw 17 new ExtensionStateError("INVALID_REQUEST", "A request ID is required.")</code><br><code>throw 34 new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "The parked delivery and maintenance owner do not match the authenticated handoff request.")</code> | <code>14 requestId = message?.requestId</code><br><code>18 held = turnGate.reserve(requestId)</code><br><code>19 expected = (message.payload ?? {})</code><br><code>21 slot = state.deliveryScopes?.&#91;expected.sessionId&#93;</code> | <code>17 if ((typeof requestId !== "string") &#124;&#124; !requestId) → Throw</code><br><code>23 if ((((((((((((((((((((!slot &#124;&#124; (slot.currentDeliveryId !== expected.deliveryId)) &#124;&#124; (state.currentDeliveryId !== null)) &#124;&#124; (state.completedDelivery !== null)) &#124;&#124; (state.lastBoundSessionId !== expected.maintenanceSessionId)) &#124;&#124; (state.lastBoundRunId !== expected.maintenanceRunId)) &#124;&#124; (state.webProvider !== expected.provider)) &#124;&#124; (state.extensionIdentity !== expected.extensionIdentity)) &#124;&#124; (state.bindingStatus !== "ROOT_READY")) &#124;&#124; (state.conversationUrl !== expected.maintenanceRootUrl)) &#124;&#124; (state.conversationId !== null)) &#124;&#124; (!expected.handoff &amp;&amp; ((activeScopes.length !== 1) &#124;&#124; (activeScopes&#91;0&#93;&#91;0&#93; !== expected.sessionId)))) &#124;&#124; (slot.lastBoundRunId !== expected.runId)) &#124;&#124; (slot.webProvider !== expected.provider)) &#124;&#124; (slot.conversationUrl !== expected.conversationUrl)) &#124;&#124; (slot.conversationId !== expected.conversationId)) &#124;&#124; (slot.tabId !== expected.slot?.tabId)) &#124;&#124; (slot.windowId !== expected.slot?.windowId)) &#124;&#124; (slot.documentId !== expected.slot?.documentId)) &#124;&#124; (slot.frameId !== expected.slot?.frameId)) &#124;&#124; (slot.completedDelivery !== null)) → Throw</code><br><code>47 Catch error</code><br><code>52 if held</code> |
| [parked-delivery-selection.js:22](../../../../../extension/runtime/parked-delivery-selection.js#L22) · 열 76 <code>Object.entries&#91;0&#93;(&#91;, value&#93;)</code><br>↳ <code>selectParkedDelivery L13 · 열 8</code> | — | <code>value?.currentDeliveryId</code> | — | — |
| [parked-delivery-selection.js:40](../../../../../extension/runtime/parked-delivery-selection.js#L40) · 열 110 <code>restoreReceiver&#91;0&#93;()</code><br>↳ <code>selectParkedDelivery L13 · 열 8</code> | — | <code>null</code> | — | — |
