---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/orchestration/discussion-response-evidence.js

[모듈 색인](../../README.md) · [소스](../../../../../src/orchestration/discussion-response-evidence.js)


[구현](../../../../../src/orchestration/discussion-response-evidence.js) · <code>SHA-256 25bdca873c352d2da557ec70ecdd198c51a54f608405be9158ceadccd2fefe2c</code>

**외부 공개 이름** <code>markDiscussionSessionWaiting</code><br><code>discussionResponseEventDetails</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/agent-packets.js](../domain/agent-packets.js.md) | <code>import { agentPacketHash }</code> | <code>agentPacketHash → discussionResponseEventDetails L21 · 열 8</code> |
| 2 | [src/domain/canonical-json.js](../domain/canonical-json.js.md) | <code>import { sha256CanonicalJson }</code> | <code>sha256CanonicalJson → discussionResponseEventDetails L21 · 열 8</code> |
| 3 | [src/domain/vocabulary.js](../domain/vocabulary.js.md) | <code>import { AgentSessionStatus }</code> | <code>AgentSessionStatus → markDiscussionSessionWaiting L6 · 열 8</code> |
| 4 | [src/persistence/run-outcomes.js](../persistence/run-outcomes.js.md) | <code>import { runOutcomeHash }</code> | <code>runOutcomeHash → discussionResponseEventDetails L21 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-controller.js](discussion-controller.js.md) | 53 | <code>import { discussionResponseEventDetails, markDiscussionSessionWaiting, }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [discussion-response-evidence.js:1](../../../../../src/orchestration/discussion-response-evidence.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [discussion-response-evidence.js:6](../../../../../src/orchestration/discussion-response-evidence.js#L6) · 열 8 <code>markDiscussionSessionWaiting(store, session, turnId, updatedAt)</code> | <code>7 store.upsertAgentSession({session: {...session, status: AgentSessionStatus.WAITING, activeTurnId: null, lastCompletedTurnId: turnId, lastObservedAt: updatedAt, version: (session.version + 1)}, expectedVersion: session.version, updatedAt})</code> | <code>7 store.upsertAgentSession({session: {...session, status: AgentSessionStatus.WAITING, activeTurnId: null, lastCompletedTurnId: turnId, lastObservedAt: updatedAt, version: (session.version + 1)}, expectedVersion: session.version, updatedAt})</code> | — | — |
| [discussion-response-evidence.js:21](../../../../../src/orchestration/discussion-response-evidence.js#L21) · 열 8 <code>discussionResponseEventDetails({ delivery, turnInput, plan, packetId, nextDelivery, outcome, disposition = plan.disposition, })</code> | <code>36 Object.freeze({deliveryId: delivery.deliveryId, inputId: turnInput.inputId, messageId: plan.message.messageId, messageHash: sha256CanonicalJson(plan.message), messageContentHash: plan.message.contentHash, packetId, packetHash: agentPacketHash(plan.message.normalizedPacket), proposal, next: ((nextDelivery === null) ? null : {inputId: nextDelivery.turnInput.inputId, deliveryId: nextDelivery.deliveryId}), outcome: ((outcome === null) ? null : {type: outcome.type, hash: runOutcomeHash(outcome)}), disposition})</code><br><code>40 sha256CanonicalJson(plan.message)</code><br><code>43 agentPacketHash(plan.message.normalizedPacket)</code><br><code>51 runOutcomeHash(outcome)</code> | <code>36 Object.freeze({deliveryId: delivery.deliveryId, inputId: turnInput.inputId, messageId: plan.message.messageId, messageHash: sha256CanonicalJson(plan.message), messageContentHash: plan.message.contentHash, packetId, packetHash: agentPacketHash(plan.message.normalizedPacket), proposal, next: ((nextDelivery === null) ? null : {inputId: nextDelivery.turnInput.inputId, deliveryId: nextDelivery.deliveryId}), outcome: ((outcome === null) ? null : {type: outcome.type, hash: runOutcomeHash(outcome)}), disposition})</code> | <code>30 proposal = ((plan.proposalArtifact === null) ? null : {proposalId: plan.proposalArtifact.proposalId, proposalContentHash: plan.proposalArtifact.proposalContentHash, proposalRefHash: plan.proposalArtifact.proposalRefHash, reused: plan.proposalReused})</code> | — |
