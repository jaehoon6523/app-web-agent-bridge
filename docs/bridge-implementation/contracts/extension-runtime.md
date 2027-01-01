---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# extension/runtime

[전체 모듈 색인](../../reference/modules/README.md)

| 모듈 | 함수 |
|---|---:|
| <a id="m8"></a>[extension/runtime/agent-diagnostic-schema.js](../../reference/modules/extension/runtime/agent-diagnostic-schema.js.md) | 21 |
| <a id="m9"></a>[extension/runtime/agent-diagnostics.js](../../reference/modules/extension/runtime/agent-diagnostics.js.md) | 32 |
| <a id="m10"></a>[extension/runtime/assistant-response.js](../../reference/modules/extension/runtime/assistant-response.js.md) | 34 |
| <a id="m11"></a>[extension/runtime/auth-challenge.js](../../reference/modules/extension/runtime/auth-challenge.js.md) | 1 |
| <a id="m12"></a>[extension/runtime/binding-recovery.js](../../reference/modules/extension/runtime/binding-recovery.js.md) | 3 |
| <a id="m13"></a>[extension/runtime/bootstrap-recovery.js](../../reference/modules/extension/runtime/bootstrap-recovery.js.md) | 53 |
| <a id="m14"></a>[extension/runtime/browser-runtime.js](../../reference/modules/extension/runtime/browser-runtime.js.md) | 34 |
| <a id="m15"></a>[extension/runtime/coalesced-task.js](../../reference/modules/extension/runtime/coalesced-task.js.md) | 4 |
| <a id="m16"></a>[extension/runtime/composer-edit-guard.js](../../reference/modules/extension/runtime/composer-edit-guard.js.md) | 8 |
| <a id="m17"></a>[extension/runtime/conversation-bootstrap.js](../../reference/modules/extension/runtime/conversation-bootstrap.js.md) | 29 |
| <a id="m18"></a>[extension/runtime/conversation.js](../../reference/modules/extension/runtime/conversation.js.md) | 5 |
| <a id="m19"></a>[extension/runtime/current-target.js](../../reference/modules/extension/runtime/current-target.js.md) | 32 |
| <a id="m20"></a>[extension/runtime/decision-evidence.js](../../reference/modules/extension/runtime/decision-evidence.js.md) | 38 |
| <a id="m21"></a>[extension/runtime/delivery-ack.js](../../reference/modules/extension/runtime/delivery-ack.js.md) | 1 |
| <a id="m22"></a>[extension/runtime/delivery-discard.js](../../reference/modules/extension/runtime/delivery-discard.js.md) | 5 |
| <a id="m23"></a>[extension/runtime/delivery-page.js](../../reference/modules/extension/runtime/delivery-page.js.md) | 18 |
| <a id="m24"></a>[extension/runtime/delivery-review.js](../../reference/modules/extension/runtime/delivery-review.js.md) | 36 |
| <a id="m25"></a>[extension/runtime/diagnostic-projection.js](../../reference/modules/extension/runtime/diagnostic-projection.js.md) | 9 |
| <a id="m26"></a>[extension/runtime/diagnostic-redaction.js](../../reference/modules/extension/runtime/diagnostic-redaction.js.md) | 10 |
| <a id="m27"></a>[extension/runtime/document-binding.js](../../reference/modules/extension/runtime/document-binding.js.md) | 6 |
| <a id="m28"></a>[extension/runtime/hmac.js](../../reference/modules/extension/runtime/hmac.js.md) | 4 |
| <a id="m29"></a>[extension/runtime/invalid-delivery-abandonment.js](../../reference/modules/extension/runtime/invalid-delivery-abandonment.js.md) | 8 |
| <a id="m30"></a>[extension/runtime/learned-composer.js](../../reference/modules/extension/runtime/learned-composer.js.md) | 28 |
| <a id="m31"></a>[extension/runtime/legacy-cleanup.js](../../reference/modules/extension/runtime/legacy-cleanup.js.md) | 1 |
| <a id="m32"></a>[extension/runtime/manual-followup.js](../../reference/modules/extension/runtime/manual-followup.js.md) | 5 |
| <a id="m33"></a>[extension/runtime/markers.js](../../reference/modules/extension/runtime/markers.js.md) | 1 |
| <a id="m34"></a>[extension/runtime/message-dom-inspection.js](../../reference/modules/extension/runtime/message-dom-inspection.js.md) | 123 |
| <a id="m35"></a>[extension/runtime/page-provider-registry.js](../../reference/modules/extension/runtime/page-provider-registry.js.md) | 7 |
| <a id="m36"></a>[extension/runtime/page-sdk.js](../../reference/modules/extension/runtime/page-sdk.js.md) | 5 |
| <a id="m37"></a>[extension/runtime/parked-delivery-selection.js](../../reference/modules/extension/runtime/parked-delivery-selection.js.md) | 5 |
| <a id="m38"></a>[extension/runtime/popup-state.js](../../reference/modules/extension/runtime/popup-state.js.md) | 3 |
| <a id="m39"></a>[extension/runtime/preparation-tab-ownership.js](../../reference/modules/extension/runtime/preparation-tab-ownership.js.md) | 57 |
| <a id="m40"></a>[extension/runtime/promotion-recheck.js](../../reference/modules/extension/runtime/promotion-recheck.js.md) | 6 |
| <a id="m41"></a>[extension/runtime/provider-catalog.js](../../reference/modules/extension/runtime/provider-catalog.js.md) | 18 |
| <a id="m42"></a>[extension/runtime/provider-definitions.js](../../reference/modules/extension/runtime/provider-definitions.js.md) | 15 |
| <a id="m43"></a>[extension/runtime/provider-target.js](../../reference/modules/extension/runtime/provider-target.js.md) | 14 |
| <a id="m44"></a>[extension/runtime/providers/chatgpt-page.js](../../reference/modules/extension/runtime/providers/chatgpt-page.js.md) | 118 |
| <a id="m45"></a>[extension/runtime/providers/claude-page.js](../../reference/modules/extension/runtime/providers/claude-page.js.md) | 61 |
| <a id="m46"></a>[extension/runtime/reconnect.js](../../reference/modules/extension/runtime/reconnect.js.md) | 8 |
| <a id="m47"></a>[extension/runtime/reload-preservation.js](../../reference/modules/extension/runtime/reload-preservation.js.md) | 21 |
| <a id="m48"></a>[extension/runtime/response-text.js](../../reference/modules/extension/runtime/response-text.js.md) | 84 |
| <a id="m49"></a>[extension/runtime/session-preparation.js](../../reference/modules/extension/runtime/session-preparation.js.md) | 2 |
| <a id="m50"></a>[extension/runtime/storage.js](../../reference/modules/extension/runtime/storage.js.md) | 54 |
| <a id="m51"></a>[extension/runtime/tab-diagnostics.js](../../reference/modules/extension/runtime/tab-diagnostics.js.md) | 30 |
| <a id="m52"></a>[extension/runtime/turn-guard.js](../../reference/modules/extension/runtime/turn-guard.js.md) | 17 |
| <a id="m53"></a>[extension/runtime/turn-timeline.js](../../reference/modules/extension/runtime/turn-timeline.js.md) | 15 |
