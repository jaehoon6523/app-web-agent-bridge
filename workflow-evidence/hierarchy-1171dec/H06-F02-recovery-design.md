# H06-F02 minimum recovery design (not implemented)

## Three independent tracks

| Track | First observed failure | Effect | Existing protection worth retaining | Smallest design area | Depends on |
|---|---|---|---|---|---|
| A — failed completed-cache entry | `plain-sequential-query.js` recognizes same-Turn completedDelivery as cached, then skips fresh capture; `validResponse` rejects its null/FAILED receipt | Same-Turn response cannot re-enter capture and ends `SAME_TURN_RESPONSE_INVALID` | Exact Turn/run/session, owner, prompt, document and response identity checks; never resend | Add an explicit recovery state for `response observed + evidence persistence failed`, distinct from normal valid cached response; allow evidence-only recapture without invoking the provider send path | B and a non-circular proof that the observed pair belongs to this same Turn |
| B — EVIDENCE_INVALID_RECORD | Decision evidence store schema validation rejects an upload; exact first predicate missing because original record absent | No durable receipt; response is unusable to server | Receipt must attest exact response bytes, capture, delivery and phase | Preserve raw failure input securely or emit a structured non-content validation report naming the first rejected predicate; measure/avoid duplicate body nodes; stage receipt before owner replacement | A must route into recapture; C needed to preserve safe ownership |
| C — missing server UI send event | Transcript has no `UI_SEND_ATTEMPT_CONFIRMED`; pair evidence is extension/DOM-side and can be response-derived | Safe query recovery identity and expected prompt fingerprint cannot be recreated through current path | Do not synthesize submission proof from assistant response or reuse unstable IDs | Persist a narrowly scoped send attempt receipt/event at the earliest independently observed UI transition, bound to run/role/Turn/session/document and provider stable user identity; distinguish request accepted, UI attempt, and confirmed pair | Can be repaired without B, but A recapture needs it or an equivalent independent proof |

### If only A changes

The path still stops at the missing exact-one server send event / `queryRecoveryIdentity` and then at extension owner, document, conversation, prompt fingerprint, pair and receipt checks. Removing the cache shortcut alone does not create identity proof.

### If only B changes

The response can be persisted on a future capture, but normal resume still classifies the existing completed delivery as cached and may not invoke capture. The existing receipt remains null, and the missing UI event blocks the current recovery identity path.

### If only C changes

An independent submission proof would permit the recovery proof to be formed, but the cached failed response still fails `responseReceipt()`. The recapture route must be explicitly entered and its new evidence must satisfy B.

## Evidence capture and 128 alternatives

All options must preserve the same reviewability, exact response identity, manifest integrity, ownership and recovery behavior. No option has been implemented or validated against this target DOM.

| Option | Benefit | Cost/risk | Current decision |
|---|---|---|---|
| A. Keep 128; reduce generated scope | Preserves simple bound and narrows HTML collection to evidence needed for the case | Could remove a forensic clue if role is not understood; needs consumer/incident review | Good candidate only after consumer inventory and real-DOM measurement |
| B. Deduplicate identical DOM nodes | Fixes overlap from several selectors without discarding unique nodes | Must preserve selector provenance; plain Set can hide that a node matched multiple semantic selectors | Measure first; if selected, dedupe by node identity while retaining matched-selector metadata |
| C. Separate essential response proof from supplemental evidence | Prevents optional DOM volume from invalidating otherwise valid exact response evidence; lets receipt state required vs supplemental capture | Must not mark receipt PERSISTED if mandatory evidence is absent; schema/versioning and manifest semantics required | Strongest structural direction if body HTML is supplemental; confirm required evidence contract and consumers first |
| D. Raise the cap | Small code change and may admit current valid evidence volume | Unbounded storage/DoS growth, hides duplicate collection and does not establish this incident's actual cause | Not justified absent measured unique-node count, sizes and operational budget |

Storage facts: the store writes the full page, selected assistant/user/turn/control HTML, each body subtree, response raw text and extracted response with a SHA-256 manifest. The current search identified `response-extracted.txt` as a duplicate-capture integrity read and promotion-history input. It did not identify an application runtime reader for `body-N.html`; those files remain forensic evidence and cannot be called unnecessary solely from that search. `assistant-raw.html` scopes the response element; `page-raw.html` captures full context; `response-extracted.txt` is the canonical response text checked against the persisted receipt. Their sizes and this Turn's body-file count are not available because the original uploaded record was not retained.

## Receipt and replacement ordering

`bootstrap-recovery.js` currently validates the recapture against exact prior rawText and IDs, then writes an unreceipted `completedDelivery` owner record, then calls durable evidence persistence, then writes the receipt into the owner record and reads it back. A failure between these writes leaves an owner record without the receipt and replaces the old record's `decisionEvidence` content. The response text remains same because equality is required, but old failure metadata can disappear from that owner record.

Minimum safer ordering: persist into a new capture ID/staging location; validate receipt and manifest; atomically compare-and-swap the same owner and pair; then attach the confirmed receipt. On any failure, retain the pre-recapture completedDelivery and its prior failure metadata. Recovery must be idempotent and must not ACK until the receipt is attached and reread against the owner.

## Proposed validation sequence for a later authorized implementation

1. Preserve evidence and all delivery ownership as-is; no replay or resubmission.
2. Add structured first-failure diagnostics that omit user text and include only predicate name, types/lengths, capture/Turn identifiers and hashes.
3. Independently instrument actual `decisionNodes()` selector matches, root-match flags, cross-selector node identity and body serialization byte counts on the target provider DOM.
4. Correct evidence production/schema using measured facts; retain exact extraction, direct-pair proof, manifest verification and durable receipt requirements.
5. Add same-Turn evidence-only recovery that requires existing independent submission evidence and exact response/prompt/pair anchors; never infer the send event from the assistant response.
6. Change owner-record replacement to persist-first atomic attach; retain original failed artifact and idempotency behavior.
7. Validate failure points with isolated tests and current DOM read-only diagnostics, then separately authorize any operational resume. This investigation did not perform these actions.

## Current-run disposition

The existing response is preserved and its digest is known. The old operation cannot be declared recoverable now: exact original invalid field, target live DOM selector count/current response digest, and an independent UI-send proof are unavailable. The correct conclusion is “response observed, durable evidence invalid, recovery blocked by explicit integrity gates,” not “not sent” and not “recovered.”
