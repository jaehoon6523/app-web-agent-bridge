# H06-F02 recovery path and blocking states

## Scope

Read-only source trace for the existing H06-F02 cross Critic. No API that can resume, capture, approve, ACK, or alter a delivery was called. The current local source checkout is the H06 handoff workspace (`86a0af0`); source paths and line references below describe the checked implementation. The evidence record itself is the earlier WAL at `001253.log` sequence `205059`.

## Existing failure path

1. **Extension capture and evidence upload.** `extension/content.js` creates a completed decision record from the selected response node; `extension/runtime/decision-evidence.js` relays capture chunks/metadata. `src/evidence/decision-evidence-store.js` parses and validates the assembled record (lines 192–212). The WAL says this capture ended `FAILED / EVIDENCE_INVALID_RECORD`; no receipt was emitted.
2. **Delivery observation.** `extension/background.js` routes delivery inspection. `extension/runtime/bootstrap-recovery.js` returns the existing `completedDelivery` as part of delivery details. `src/runtime/web/delivery-inspection.js` returns that delivery after extension protocol checks.
3. **Cached classification.** `src/orchestration/plain-sequential-query.js` (around 859–886) sets `cached = response?.turnId === role.turnId`. For this response, true. A non-held ordinary same-Turn cached response does not call `inspectQueryRecovery` for recapture.
4. **Receipt gate.** `src/orchestration/query-response-receipt.js` `responseReceipt()` returns null unless the receipt is PERSISTED, COMPLETED, bound to the response Turn, conversation, capture UUID and exact response byte count/hash. `validResponse()` also requires correct Turn/run/session, BOUND status, `CONFIRMED_BY_UI_STATE`, `DIRECT_DOM_ORDER`, nonempty rawText and that receipt. The failed receipt therefore makes this cached response invalid.
5. **Run stops.** `plain-sequential-query.js` records `RECOVERY_REQUIRED` and `SAME_TURN_RESPONSE_INVALID` and returns. It does not resend the Critic.

## Why flipping only `cached` does not work

The alternative branch is not “capture again without checks.” It reads transcript `UI_SEND_ATTEMPT_CONFIRMED` events for exact Run/role/Turn, requires exactly one, then derives `queryRecoveryIdentity`. Existing evidence has zero server events. `queryRecoveryIdentity` therefore returns no user identity. `inspectQueryRecovery` cannot compute the expected provider-wire body hash without that identity and rejects/does not establish the recovery request. Further gates in `src/runtime/web/delivery-inspection.js` require a valid stable/document-local identity, same runtime provider and document instance, positive body hash/byte length, no competing operation, and a binding/restart owner matching run/session/turn. `selectTarget()` further requires a unique canonical conversation, no ownership collision, the expected conversation route, ready idle document, empty composer, no attachment and no scoped delivery collision. A synthetic send event would be a protection bypass.

The extension `recoverSubmittedQueryResponse` path then validates the saved query owner and exact pair/document and runs a fresh response capture; it does not submit a prompt. Any fresh capture still has to pass evidence schema and durable receipt checks. Merely fixing the UI event gate would leave the original receipt/cache failure. Merely fixing the evidence record would not make the server re-enter capture for the cached Turn.

## Known eight conditions rechecked

| Condition | Static result | Effect for this Turn |
|---|---|---|
| 1. completedDelivery same Turn => cached | Confirmed (`plain-sequential-query.js` cached calculation) | True; existing response remains the cached object |
| 2. cached skips fresh query-capture branch | Confirmed (branch around cached/held/recovered logic) | No new capture occurs |
| 3. failed receipt is revalidated | Confirmed by `responseReceipt()` and `validResponse()` | Null receipt makes response invalid |
| 4. `SAME_TURN_RESPONSE_INVALID` | Confirmed (`plain-sequential-query.js`) | Run remains RECOVERY_REQUIRED |
| 5. changing cached alone still requires `sent.length===1` | Confirmed (exact Run/role/Turn transcript filter and `queryRecoveryIdentity`) | Existing zero send events leaves no identity |
| 6. submitted user identity cannot be built | Confirmed from current evidence and helper precondition | Provider-wire fingerprint cannot be derived safely |
| 7. `refreshCompleted` branch | Confirmed in `inspect-query-recovery.js` fallback and extension `refreshCompletedDelivery` | Not a valid query-Turn response proof: extension restricts this route to preparation/plain identities; query Run returns `RESPONSE_RECHECK_UNAVAILABLE` |
| 8. query Run receives `RESPONSE_RECHECK_UNAVAILABLE` on refresh path | Confirmed in extension refresh gate (`bootstrap-recovery.js`, around 333–357) | It is a distinct refresh path and does not recover this existing query response |

Additional conditions include owner/session/run/current-delivery equality, no competing active/pending extension operation, scoped-delivery noncollision/truncation false, unique matching tab, immutable conversation URL and ID, current document/frame, page ready/not busy/not generating, empty composer/no attachments, exact message pair, response association, exact prompt fingerprint, and persisted receipt re-read. These remain meaningful protection checks.

## State-to-path matrix

| State | Selected path | Expected stop/success boundary |
|---|---|---|
| No completed record | Non-cached query recovery branch only if one independent send event and identity exist | Otherwise no safe response recapture; no resend |
| Completed record + valid PERSISTED receipt | Cached `validResponse` | May advance to response saved/ACK path after all owner checks |
| Completed response + FAILED/missing receipt | Cached same-Turn path | `SAME_TURN_RESPONSE_INVALID`; no capture |
| Prompt held for review | Held branch; requires matching existing approved Turn evidence and prompt anchor | Unapproved/mismatched prompt remains held; do not reuse Critic/Judge approval |
| Response saved, ACK pending | Saved response/ACK recovery branch, receipt and owner must match | ACK only through official reconciliation; no forced ACK |
| Existing ACK complete | Same delivery already acknowledged branch | Preserve ACK and skip duplicate ACK/send |
| Ownership collision | `selectTarget`, restart-owner or extension owner predicates | Recovery mismatch/ambiguous; stop |
| Document replaced | Current document ID and route checks | Changed document blocks recovery unless an explicit safe detached-root route meets its strict conditions |
| Existing response differs from current capture | `DELIVERY_RECOVERY_MISMATCH` in bootstrap recovery | Preserve original and stop; no substitution |

## Submission evidence: independent vs derived

Independent records: `TURN_CALL_STARTED`, `BROWSER_PROMPT_REQUEST_ACCEPTED`, recorded submitted-body snapshot/hash and run/session/Turn binding. They establish a requested operation and the expected body; they do not independently establish that the provider UI accepted a send. Missing independent event: `UI_SEND_ATTEMPT_CONFIRMED`.

Response-side evidence: stable user message ID, assistant ID, conversation/document, adjacency, response text and `DIRECT_DOM_ORDER`. This supports that the pair was present in the inspected DOM and is consistent with the intended prompt/response. It does not prove the UI send action independently when the same observed response/pair supplied the ID later used as the purported send proof. Existing exact prompt digest plus stable ID are strong corroboration but still not an independent send event.

## Read-only outcome

Current run recovery feasibility is **not demonstrated**. The existing response is preserved in the WAL, but the missing persisted receipt blocks normal validity, and the current safe query recapture proof lacks the required independent UI-send event. This report does not call the recovery API or claim operational recovery.
