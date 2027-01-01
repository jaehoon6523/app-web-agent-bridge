# H06-F02 evidence-storage root-cause investigation

## Scope and evidence boundary

This is a read-only investigation. It did not call resume, inspect-prompt, send, approval, ACK, or delivery mutation APIs; did not reload Chrome; and did not change product code or operation ledgers. The fixed H06 cross Critic is Run `query_69967ed8-0c21-42f6-95a4-db35c8b5fd51`, request `83ced268-179b-43f4-951d-bd5d82e9ef9`, Turn `plain_turn_6e9667d0-b3bb-4a85-9e53-4eec4c6d0553`.

Prior WAL evidence was accepted as the starting point and checked against the prior evidence files. It records the submitted prompt fingerprint as matching (151,530 UTF-8 bytes), the same run/turn/session, a stable user message identity and assistant identity, `DIRECT_DOM_ORDER`, `CONFIRMED_BY_UI_STATE`, and a real 21,019-byte response with SHA-256 `93b7095c7bfa784920a949ddc7279a972ba2df7d966dd0752c2999e684a1f48f`. The extension WAL records decision capture `phase=COMPLETED`, `status=FAILED`, `code=EVIDENCE_INVALID_RECORD`; no durable receipt and `validResponse=false`. The server has no `UI_SEND_ATTEMPT_CONFIRMED` event for this Turn. That absence is not evidence that the prompt was not sent.

The current CUA/native-app inventory request timed out in `list_apps`, and a separate local process census returned zero Chrome processes. Therefore the existing production conversation DOM was not available for a fresh read. No synthetic DOM, other Turn, copied response, or stale outer-selector count was substituted. This limits sections 3 and 4 below; it does not invalidate the prior WAL facts.

## 1. Confirmed root cause and limit of attribution

The confirmed causal chain is:

1. A completed provider response was observed and recorded in the extension WAL, with stable pair IDs and a matching submitted body fingerprint.
2. Decision-evidence persistence did not produce a `PERSISTED` receipt. The captured terminal status was `EVIDENCE_INVALID_RECORD`.
3. The server-side `responseReceipt()` gate requires a completed persisted receipt bound to the same Turn and extracted response. With `responseReceipt=null`, `validResponse` rejects the existing response.
4. The sequential resume path sees the same-Turn `completedDelivery` as cached and does not enter a fresh-capture path. It terminates with `SAME_TURN_RESPONSE_INVALID`.

The exact invalid field is **not established**. The original uploaded decision record (`pageHtml`, `bodyHtml`, and its other raw fields) is not present in the supplied WAL/check artifacts. `EVIDENCE_INVALID_RECORD` is returned from multiple schema checks, including the 128-entry `bodyHtml` bound. Thus the 128 limit is a candidate, not a proven first failure. The latest prior `H06-F02-evidence-readonly.md` correctly marked this unresolved; this report preserves that uncertainty.

## 2. Current production DOM and response identity

The current live DOM check could not be performed: CUA timed out while listing native apps and the local process census found no Chrome process. No production DOM content node, `bodyHtml` selector counts, duplicate-node count, current response extraction, or current-response hash is claimed. The precise unavailability and per-field unknowns are in `H06-F02-bodyhtml-measurement.json` and `H06-F02-response-identity.json`.

The prior saved response is confirmed by its WAL metadata: 21,019 UTF-8 bytes, SHA-256 `93b7095c7bfa784920a949ddc7279a972ba2df7d966dd0752c2999e684a1f48f`; user and assistant IDs are present and match the earlier recorded live IDs. This proves what was retained in the WAL. It does not prove that a new current-DOM extraction is byte-identical because no such extraction was made.

Static extraction behavior: `extension/runtime/providers/chatgpt-page.js` `extractAssistantResponse()` returns the identified content element's `innerText` (falling back to the provider response-text reader when necessary); `readMessages()` associates the assistant element with the response and retains its message identity. `extension/content.js` passes the observed response to `captureDecision()`. The prior WAL labels this content `DOM_TEXT_ONLY` / `OBSERVED_BODY`; no normalization or clipboard transformation is indicated. A current live node path and its tag/class/attributes cannot be honestly stated without the DOM.

## 3. Evidence validation result

The exact validation matrix is `H06-F02-evidence-validation-matrix.json`. `decision-evidence-store.js` first checks record identity (`captureId===requestId`, string `deliveryId` and `documentId`, safe nonnegative `capturedAt`) and optional `receivedDiff` shape. For `phase=COMPLETED`, the timeline branch is not selected. It then checks a supported non-timeline phase, no timeline, string `extracted`, mode-specific page/body constraints, completed-response identity strings in `RESPONSE_ONLY`, otherwise string `pageHtml`, `bodyHtml` array type, and `bodyHtml.length <= 128`.

The WAL establishes `phase=COMPLETED` and the final rejection code, but does not retain enough raw submitted record fields to identify which predicate returned first. The code has at least three `EVIDENCE_INVALID_RECORD` return sites (base fields/receivedDiff; timeline shape; non-timeline shape including body count). We cannot use absence from a later server receipt as proof that a field was absent in the original upload.

## 4. 128-entry limit and evidence roles

`decision-evidence-store.js` writes each string in `bodyHtml` to a distinct `body-N.html`, alongside `page-raw.html`, `assistant-raw.html`, `user-raw.html`, `turn-raw.html`, UI-control HTML, response raw text, and `response-extracted.txt`. The `bodyHtml` inputs are generated in `extension/content.js` from provider `decisionNodes()` results using `bodies.map(html)`. The prior code note shows `decisionNodes()` applies selector results by `root.matches(selector) ? [root] : root.querySelectorAll(selector)` and concatenates selector results without a cross-selector Set dedupe. Nested/overlapping selectors can therefore count a DOM node more than once.

The supplied count `194` came from an outer-response selector and is not the `bodyHtml` array length. The prior 40→40 and 29→29 measurements came from different Turns and are not evidence for this Critic. The current four-selector measurements are unavailable, so it is unknown whether the target array exceeded 128 or whether dedupe would have brought it under the limit.

The file consumer search found response manifest/extracted-text validation in `decision-evidence-store.js` and later response lookup in `plain-run-promotion-history.js`; `body-N.html`, `assistant-raw.html`, and `page-raw.html` are written and hashed into the evidence manifest. The provided source search did not establish a runtime consumer that reads `body-N.html` after persistence. That makes the relative necessity of each raw artifact a design question, not authorization to remove checks. `assistant-raw.html` represents the selected assistant element's HTML, `page-raw.html` the full page, `body-N.html` selected evidence subtrees, and `response-extracted.txt` the exact extracted response used for receipt and promotion. Their roles overlap in forensic coverage but are not byte-equivalent.

The four options are compared in `H06-F02-recovery-design.md`. Current evidence supports measuring actual duplication and consumption before choosing. Raising the cap alone is not justified; removing the receipt gate is not acceptable.

## 5. Recovery tracks A/B/C

### A — Failed completed-cache recovery entry

`plain-sequential-query.js` obtains `inspected.completedDelivery`; `cached` is true when its `turnId` equals the role Turn. The cached same-Turn record bypasses `inspectQueryRecovery`, then `validResponse()` requires the receipt and returns false. This produces `SAME_TURN_RESPONSE_INVALID`. If the cache predicate alone were relaxed, the recovery proof path still requires exactly one matching `UI_SEND_ATTEMPT_CONFIRMED` transcript event and a usable `queryRecoveryIdentity`; the supplied server transcript has zero such events. `inspectQueryRecovery` also checks live delivery ownership, tabs, document, conversation, idle/empty composer, and stable user-body fingerprint before it can request the extension recovery path. The recovery route requires a query-owned Turn and exact pair/document binding. A-only change therefore encounters the missing independent send event / recovery identity gate (and then extension ownership/preflight gates).

### B — Invalid decision evidence

The extension sends the decision record through `decision-evidence.js` to the server store. Schema rejection yields `EVIDENCE_INVALID_RECORD`, so there is no receipt. The response is not accepted as durable by `query-response-receipt.js`. Even if track A allowed a recapture, capture schema and persistence checks still apply; B alone does not make the resume flow re-enter capture, and does not supply the independent server submission identity needed by the recheck route.

### C — Missing server submission event

Server-side `recordUiSendAttempt` can emit `UI_SEND_ATTEMPT_CONFIRMED` when the content/web-session outcome includes the relevant send/user identity, but this Turn has zero such event. Existing `TURN_CALL_STARTED` / browser prompt request acceptance prove orchestration intent/request progression, not successful UI submission. The extension's stable user/assistant IDs, same run/session, `DIRECT_DOM_ORDER`, exact observed submitted body, and response are strong evidence that the pair was observed in the intended conversation. However, because those values are observed with or after the response, they are not independent proof of the send action. Using the response-derived user ID as the only input to prove that same response's submission would be circular. The current data does not restore independent send proof.

Changing A alone reaches C. Changing B alone leaves A and C. Changing C alone still leaves the failed receipt and cached invalid response. A recoverable design needs all three tracks addressed without weakening receipt, ownership, pair, or prompt-integrity protections.

## 6. Recapture safety

`bootstrap-recovery.js` validates a fresh capture against the same response bytes, user ID, assistant ID, conversation/document and direct DOM order (lines 647–671 in the inspected workspace source), then checks tab/document readiness and uniqueness. It creates a new `captureId` and an evidence object with `decisionEvidence:null`. It writes that new completed delivery to the extension owner via `store.updateIf` before calling `persistRecovered` (lines 678–696), then attaches and re-reads the receipt (697–725).

If persistence fails after the owner update, the old completed delivery has already been replaced by the recaptured same response without a receipt. Exact rawText and pair checks prevent substituting a different response, and the response text remains available. However, previous decision-evidence details are not preserved in the replacement object, and there is a crash/failure window before receipt attachment. The prior record's evidence of the failed attempt can be lost from the owner ledger; the original WAL remains separate. This is a real ordering risk to address in a later design. No recapture was attempted here.

## 7. Final assessment

### Confirmed

- A real existing Critic response is present in the extension WAL and matches the stated 21,019-byte digest.
- Evidence persistence did not yield a valid durable receipt; the server's receipt gate rejected the cached response.
- Same-Turn caching skips capture and resume terminates `SAME_TURN_RESPONSE_INVALID`.
- The server transcript lacks the UI send-confirmation event; this is not proof of non-send.
- The 128 cap is a possible schema rejection condition, not a confirmed root field.
- The current extension recovery path replaces the completed owner record before the new persisted receipt is confirmed.

### Not confirmed

- Which exact field first triggered `EVIDENCE_INVALID_RECORD`.
- Actual target-turn `bodyHtml` raw count, duplicate count, and whether 128 was exceeded.
- Current live DOM response hash versus saved WAL response.
- Whether the server event was omitted due to a specific transport/identity branch or never generated; source and event sequence narrow the issue but do not recover the missing event.
- Existing Run recovery without new authorization or weakening required guards.

### Minimal design order (not implemented)

1. Preserve the failed original record and its error receipt as immutable diagnostic evidence.
2. Separate independent submission proof from response-pair observation; do not synthesize a send event from response-derived IDs.
3. Add a narrowly scoped same-Turn “response observed, receipt failed” recovery entry that retains existing run/session/document/prompt/pair ownership checks and can recapture only the same pair.
4. Make recapture persistence transactional from the owner's perspective: stage and validate the durable receipt first, then atomically replace/attach the completed record, or retain the old record until the receipt is confirmed.
5. On a real target DOM, capture the selector-by-selector `bodyHtml` counts and all schema fields. Only then choose among range reduction, node dedupe, evidence-role separation, or a justified cap change.

The investigation is complete within the available read-only evidence. Operational recovery was not performed and is not claimed.
