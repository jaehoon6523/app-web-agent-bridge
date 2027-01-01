---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime/binding-recovery.js

[모듈 색인](../../README.md) · [소스](../../../../../extension/runtime/binding-recovery.js)


[구현](../../../../../extension/runtime/binding-recovery.js) · <code>SHA-256 33243459464e6c6e605b3ad56410b027c6b80b34d03d239162b3c983dc02f091</code>

**외부 공개 이름** <code>BindingRecoveryCode</code><br><code>bindingRecoveryMessage</code><br><code>classifyStoredAmbiguousRoot</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [extension/runtime/provider-target.js](provider-target.js.md) | <code>import { resolveStoredWebTargetProvider }</code> | <code>resolveStoredWebTargetProvider → classifyStoredAmbiguousRoot L19 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [extension/runtime/bootstrap-recovery.js](bootstrap-recovery.js.md) | 7 | <code>export { classifyStoredAmbiguousRoot }</code> |
| [extension/runtime/popup-state.js](popup-state.js.md) | 3 | <code>import { classifyStoredAmbiguousRoot }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [binding-recovery.js:1](../../../../../extension/runtime/binding-recovery.js#L1) · 열 1 <code>module</code> | <code>3 BindingRecoveryCode ← Object.freeze({ROOT_RECOVERED: "STORED_AMBIGUOUS_ROOT_RECOVERED", DELIVERY_REVIEW_REQUIRED: "STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED", REBIND_REQUIRED: "STORED_AMBIGUOUS_REBIND_REQUIRED"})</code><br><code>9 MESSAGES ← Object.freeze({&#91;BindingRecoveryCode.ROOT_RECOVERED&#93;: "동일한 서비스 시작 탭 하나를 확인해 새 대화 준비 상태로 복구했습니다.", &#91;BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED&#93;: "미확정 전송이 남아 있어 자동 복구하지 않았습니다. 전송 상태를 확인하거나 폐기하세요.", &#91;BindingRecoveryCode.REBIND_REQUIRED&#93;: "저장된 바인딩과 현재 서비스 탭이 정확히 일치하지 않습니다. 대상 탭을 다시 바인딩하세요."})</code> | — | <code>BindingRecoveryCode = Object.freeze({ROOT_RECOVERED: "STORED_AMBIGUOUS_ROOT_RECOVERED", DELIVERY_REVIEW_REQUIRED: "STORED_AMBIGUOUS_DELIVERY_REVIEW_REQUIRED", REBIND_REQUIRED: "STORED_AMBIGUOUS_REBIND_REQUIRED"})</code><br><code>MESSAGES = Object.freeze({&#91;BindingRecoveryCode.ROOT_RECOVERED&#93;: "동일한 서비스 시작 탭 하나를 확인해 새 대화 준비 상태로 복구했습니다.", &#91;BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED&#93;: "미확정 전송이 남아 있어 자동 복구하지 않았습니다. 전송 상태를 확인하거나 폐기하세요.", &#91;BindingRecoveryCode.REBIND_REQUIRED&#93;: "저장된 바인딩과 현재 서비스 탭이 정확히 일치하지 않습니다. 대상 탭을 다시 바인딩하세요."})</code> | — |
| [binding-recovery.js:15](../../../../../extension/runtime/binding-recovery.js#L15) · 열 8 <code>bindingRecoveryMessage(code)</code> | — | <code>16 (MESSAGES&#91;code&#93; ?? null)</code> | — | — |
| [binding-recovery.js:19](../../../../../extension/runtime/binding-recovery.js#L19) · 열 8 <code>classifyStoredAmbiguousRoot({ state, roots, rootPage, busy })</code> | <code>23 scopedDelivery ← Object.values((state.deliveryScopes ?? {})).some(L23 · 열 73)</code><br><code>27 Object.freeze({recovered: false, code, message: bindingRecoveryMessage(code)})</code><br><code>27 bindingRecoveryMessage(code)</code><br><code>30 Array.isArray(roots)</code><br><code>31 target ← resolveStoredWebTargetProvider(state)</code><br><code>51 Object.freeze({recovered: true, code, message: bindingRecoveryMessage(code), patch: Object.freeze({documentId: rootPage.documentId, frameId: rootPage.frameId, bindingStatus: "ROOT_READY", bindingError: null})})</code><br><code>54 bindingRecoveryMessage(code)</code><br><code>55 Object.freeze({documentId: rootPage.documentId, frameId: rootPage.frameId, bindingStatus: "ROOT_READY", bindingError: null})</code><br><code>65 Object.freeze({recovered: false, code, message: bindingRecoveryMessage(code)})</code><br><code>65 bindingRecoveryMessage(code)</code> | <code>20 null</code><br><code>27 Object.freeze({recovered: false, code, message: bindingRecoveryMessage(code)})</code><br><code>51 Object.freeze({recovered: true, code, message: bindingRecoveryMessage(code), patch: Object.freeze({documentId: rootPage.documentId, frameId: rootPage.frameId, bindingStatus: "ROOT_READY", bindingError: null})})</code><br><code>65 Object.freeze({recovered: false, code, message: bindingRecoveryMessage(code)})</code> | <code>22 activeDelivery = ((typeof state.currentDeliveryId === "string") &amp;&amp; (state.currentDeliveryId.length &gt; 0))</code><br><code>26 code = BindingRecoveryCode.DELIVERY_REVIEW_REQUIRED</code><br><code>30 root = ((Array.isArray(roots) &amp;&amp; (roots.length === 1)) ? roots&#91;0&#93; : null)</code><br><code>32 exactRoot = (((((((((((((((((target &amp;&amp; root) &amp;&amp; !root.pendingUrl) &amp;&amp; (root.url === target.rootUrl)) &amp;&amp; (root.id === state.tabId)) &amp;&amp; (root.windowId === state.windowId)) &amp;&amp; (state.conversationUrl === target.rootUrl)) &amp;&amp; (state.conversationId === null)) &amp;&amp; (rootPage?.ok === true)) &amp;&amp; ((rootPage.provider == null) &#124;&#124; (rootPage.provider === target.provider))) &amp;&amp; (rootPage.ready === true)) &amp;&amp; (rootPage.busy === false)) &amp;&amp; (rootPage.generating === false)) &amp;&amp; (rootPage.url === target.rootUrl)) &amp;&amp; (rootPage.conversationId === null)) &amp;&amp; (typeof rootPage.documentId === "string")) &amp;&amp; (rootPage.documentId.length &gt; 0)) &amp;&amp; (rootPage.frameId === 0))</code><br><code>50 code = BindingRecoveryCode.ROOT_RECOVERED</code><br><code>64 code = BindingRecoveryCode.REBIND_REQUIRED</code> | <code>20 if (state?.bindingStatus !== "AMBIGUOUS") → Return</code><br><code>25 if ((activeDelivery &#124;&#124; scopedDelivery) &#124;&#124; (busy === true))</code><br><code>49 if exactRoot</code> |
| [binding-recovery.js:23](../../../../../extension/runtime/binding-recovery.js#L23) · 열 73 <code>Object.values&#91;0&#93;(slot)</code><br>↳ <code>classifyStoredAmbiguousRoot L19 · 열 8</code> | — | <code>(slot?.currentDeliveryId &amp;&amp; ((slot.tabId == null) &#124;&#124; (slot.tabId === state.tabId)))</code> | — | — |
