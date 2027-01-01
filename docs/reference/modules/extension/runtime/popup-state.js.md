---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/popup-state.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/popup-state.js)


[구현](../../../../../extension/runtime/popup-state.js) · <code>SHA-256 b8089504d2e846368093be4ef76edea254f3cbc4821d0e4716d288fb405969bf</code>

**외부 공개 이름** <code>projectPopupConnectionState</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/provider-target.js](provider-target.js.md) | <code>import { resolveStoredWebTargetProvider }</code> | <code>resolveStoredWebTargetProvider → projectPopupConnectionState L6 · 열 8</code> |
| 2 | [extension/runtime/delivery-page.js](delivery-page.js.md) | <code>import { readDeliveryPage }</code> | <code>readDeliveryPage → projectPopupConnectionState L6 · 열 8</code> |
| 3 | [extension/runtime/binding-recovery.js](binding-recovery.js.md) | <code>import { classifyStoredAmbiguousRoot }</code> | <code>classifyStoredAmbiguousRoot → projectPopupConnectionState L6 · 열 8</code> |
| 4 | [extension/runtime/storage.js](storage.js.md) | <code>import { isLegacyBridgeTestDelivery }</code> | <code>isLegacyBridgeTestDelivery → projectPopupConnectionState L6 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/background.js](../background.js.md) | 17 | <code>import { projectPopupConnectionState }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [popup-state.js:1](../../../../../extension/runtime/popup-state.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [popup-state.js:6](../../../../../extension/runtime/popup-state.js#L6) · 열 8 <code>async projectPopupConnectionState({ store, chromeApi, turnGate, socket, authenticated, lastError })</code> | <code>7 state ← await store.read()</code><br><code>8 target ← resolveStoredWebTargetProvider(state)</code><br><code>9 (await chromeApi.tabs.query({url: target.urlPatterns})).filter(L10 · 열 13)</code><br><code>9 await chromeApi.tabs.query({url: target.urlPatterns})</code><br><code>11 await readDeliveryPage(chromeApi.tabs, roots&#91;0&#93;.id)</code><br><code>12 bindingRecovery ← classifyStoredAmbiguousRoot({state, roots, rootPage, busy: turnGate.active})</code><br><code>15 await store.updateIf({bindingStatus: state.bindingStatus, currentDeliveryId: state.currentDeliveryId, webProvider: state.webProvider, conversationUrl: state.conversationUrl, conversationId: state.conversationId, windowId: state.windowId, deliveryScopes: state.deliveryScopes, documentId: state.documentId, tabId: state.tabId, lastBoundSessionId: state.lastBoundSessionId, lastBoundRunId: state.lastBoundRunId}, bindingRecovery.patch)</code><br><code>21 await store.read()</code><br><code>23 classifyStoredAmbiguousRoot({state, roots: &#91;&#93;, rootPage, busy: turnGate.active})</code><br><code>29 await store.updateIf({bindingStatus: "AMBIGUOUS", bindingError: null}, {bindingError: &#96;${code}: ${message}&#96;})</code><br><code>30 await store.read()</code><br><code>32 scopedDeliveries ← Object.entries((state.deliveryScopes ?? {})).map(L32 · 열 75)</code><br><code>34 await readDeliveryPage(chromeApi.tabs, state.tabId)</code><br><code>49 isLegacyBridgeTestDelivery(state)</code> | <code>35 {startTab: ((((((rootPage?.ready &amp;&amp; !rootPage.busy) &amp;&amp; !rootPage.generating) &amp;&amp; !roots&#91;0&#93;.pendingUrl) &amp;&amp; (rootPage.url === target?.rootUrl)) &amp;&amp; ((rootPage.provider == null) &#124;&#124; (rootPage.provider === target?.provider))) ? {tabId: roots&#91;0&#93;.id, ready: true} : null), connected: (authenticated &amp;&amp; (socket?.readyState === 1)), transportConnected: (socket?.readyState === 1), connecting: (socket?.readyState === 0), authenticated, busy: turnGate.active, tabId: state.tabId, conversationUrl: state.conversationUrl, bindingStatus: state.bindingStatus, deliveryOwner: {currentDeliveryId: state.currentDeliveryId, sessionId: state.lastBoundSessionId, runId: state.lastBoundRunId, conversationUrl: state.conversationUrl, documentId: state.documentId, frameId: state.frameId, tabId: state.tabId}, bindingError: state.bindingError, currentDeliveryId: state.currentDeliveryId, deliveryPhase: (state.currentDeliveryId ? ((state.completedDelivery?.turnId === state.currentDeliveryId) ? "RESPONSE_OBSERVED" : ((turnGate.active &#124;&#124; ((boundPage?.activeRequestId === state.currentDeliveryId) &amp;&amp; (boundPage.documentId === state.documentId))) ? "IN_FLIGHT" : "UNRESOLVED")) : "IDLE"), scopedDeliveries, pendingDeliveryCount: (scopedDeliveries.length + (state.currentDeliveryId ? 1 : 0)), legacyTestDelivery: isLegacyBridgeTestDelivery(state), extensionIdentity: (state.extensionIdentity &#124;&#124; null), bindingRecovery: (bindingRecovery ? {code: bindingRecovery.code, message: bindingRecovery.message, recovered: bindingRecovery.recovered} : null), extensionVersion: (chromeApi.runtime?.getManifest?.().version ?? null), contentVersion: (boundPage?.runtimeVersion ?? null), lastError}</code> | <code>9 roots = (target ? (await chromeApi.tabs.query({url: target.urlPatterns})).filter(L10 · 열 13) : &#91;&#93;)</code><br><code>11 rootPage = ((roots.length === 1) ? await readDeliveryPage(chromeApi.tabs, roots&#91;0&#93;.id) : null)</code><br><code>15 state = await store.updateIf({bindingStatus: state.bindingStatus, currentDeliveryId: state.currentDeliveryId, webProvider: state.webProvider, conversationUrl: state.conversationUrl, conversationId: state.conversationId, windowId: state.windowId, deliveryScopes: state.deliveryScopes, documentId: state.documentId, tabId: state.tabId, lastBoundSessionId: state.lastBoundSessionId, lastBoundRunId: state.lastBoundRunId}, bindingRecovery.patch)</code><br><code>21 state = await store.read()</code><br><code>22 rootPage = null</code><br><code>23 bindingRecovery = classifyStoredAmbiguousRoot({state, roots: &#91;&#93;, rootPage, busy: turnGate.active})</code><br><code>27 code = (bindingRecovery?.code ?? "STORED_AMBIGUOUS_REBIND_REQUIRED")</code><br><code>28 message = (bindingRecovery?.message ?? "저장된 모호한 바인딩을 자동 복구할 수 없습니다.")</code><br><code>29 state = await store.updateIf({bindingStatus: "AMBIGUOUS", bindingError: null}, {bindingError: &#96;${code}: ${message}&#96;})</code><br><code>30 state = await store.read()</code><br><code>34 boundPage = (((rootPage &amp;&amp; (roots.length === 1)) &amp;&amp; (state.tabId === roots&#91;0&#93;?.id)) ? rootPage : await readDeliveryPage(chromeApi.tabs, state.tabId))</code> | <code>13 if bindingRecovery?.recovered</code><br><code>20 Catch </code><br><code>26 if ((state.bindingStatus === "AMBIGUOUS") &amp;&amp; !state.bindingError)</code><br><code>30 Catch </code> |
| [popup-state.js:10](../../../../../extension/runtime/popup-state.js#L10) · 열 13 <code>&#91;0&#93;(tab)</code><br>↳ <code>projectPopupConnectionState L6 · 열 8</code> | — | <code>(tab.url === target.rootUrl)</code> | — | — |
| [popup-state.js:32](../../../../../extension/runtime/popup-state.js#L32) · 열 75 <code>Object.entries&#91;0&#93;(&#91;sessionId, slot&#93;)</code><br>↳ <code>projectPopupConnectionState L6 · 열 8</code> | — | <code>{sessionId, deliveryId: slot.currentDeliveryId}</code> | — | — |
