---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/consensus.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/consensus.js)


[구현](../../../../../src/domain/consensus.js) · <code>SHA-256 ad018b8b9470bf27b295d69d5954d227ce53747d287e1e450bcece45a5c22624</code>

**외부 공개 이름** <code>evaluateConsensus</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/domain/contracts.js](contracts.js.md) | <code>import { SHA256_DIGEST_PATTERN, validateProposalArtifact, }</code> | <code>SHA256_DIGEST_PATTERN → requireHash L14 · 열 1</code><br><code>validateProposalArtifact → proposals.find&#91;0&#93;@70.25</code> |
| 5 | [src/domain/agent-messages.js](agent-messages.js.md) | <code>import { validateAgentMessage }</code> | <code>validateAgentMessage → validatedAcceptance L50 · 열 1</code> |
| 6 | [src/domain/vocabulary.js](vocabulary.js.md) | <code>import { AgentActor, AgentMessageKind, AgentPacketType, RunOutcomeType, }</code> | <code>AgentActor → latestEnvelopeByActor L25 · 열 1, evaluateConsensus L83 · 열 8</code><br><code>AgentMessageKind → validatedAcceptance L50 · 열 1</code><br><code>AgentPacketType → validatedAcceptance L50 · 열 1</code><br><code>RunOutcomeType → evaluateConsensus L83 · 열 8</code> |
| 12 | [src/domain/run-state-machine.js](run-state-machine.js.md) | <code>import { createRunOutcome }</code> | <code>createRunOutcome → evaluateConsensus L83 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/discussion-response.js](../orchestration/discussion-response.js.md) | 7 | <code>import { evaluateConsensus }</code> |
| [src/persistence/control-side-record-links.js](../persistence/control-side-record-links.js.md) | 4 | <code>import { evaluateConsensus }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [consensus.js:1](../../../../../src/domain/consensus.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [consensus.js:14](../../../../../src/domain/consensus.js#L14) · 열 1 <code>requireHash(value, name)</code> | <code>15 SHA256_DIGEST_PATTERN.test(value)</code><br><code>16 new TypeError(&#96;${name} must be a sha256:&lt;64 lowercase hex&gt; digest.&#96;)</code> | <code>18 value</code><br><code>throw 16 new TypeError(&#96;${name} must be a sha256:&lt;64 lowercase hex&gt; digest.&#96;)</code> | — | <code>15 if ((typeof value !== "string") &#124;&#124; !SHA256_DIGEST_PATTERN.test(value)) → Throw</code> |
| [consensus.js:21](../../../../../src/domain/consensus.js#L21) · 열 1 <code>isObject(value)</code> | <code>22 Array.isArray(value)</code> | <code>22 (((value !== null) &amp;&amp; (typeof value === "object")) &amp;&amp; !Array.isArray(value))</code> | — | — |
| [consensus.js:25](../../../../../src/domain/consensus.js#L25) · 열 1 <code>latestEnvelopeByActor(messages, runId)</code> | <code>26 latest ← new Map()</code><br><code>27 sequences ← new Set()</code><br><code>29 isObject(envelope)</code><br><code>37 Number.isSafeInteger(envelope.sequence)</code><br><code>38 sequences.has(envelope.sequence)</code><br><code>39 sequences.add(envelope.sequence)</code><br><code>40 previous ← latest.get(envelope.actor)</code><br><code>44 latest.set(envelope.actor, envelope)</code> | <code>37 null</code><br><code>38 null</code><br><code>47 latest</code> | — | <code>28 ForOf const envelope of messages</code><br><code>29 if !isObject(envelope) → Continue</code><br><code>30 if (envelope.runId !== runId) → Continue</code><br><code>31 if ((envelope.actor !== AgentActor.CODEX_AGENT) &amp;&amp; (envelope.actor !== AgentActor.CHATGPT_WEB_AGENT)) → Continue</code><br><code>37 if (!Number.isSafeInteger(envelope.sequence) &#124;&#124; (envelope.sequence &lt; 1)) → Return</code><br><code>38 if sequences.has(envelope.sequence) → Return</code><br><code>41 if (!previous &#124;&#124; (envelope.sequence &gt; previous.sequence))</code> |
| [consensus.js:50](../../../../../src/domain/consensus.js#L50) · 열 1 <code>validatedAcceptance(envelope)</code> | <code>52 validateAgentMessage(envelope)</code> | <code>54 null</code><br><code>56 null</code><br><code>58 null</code><br><code>59 null</code><br><code>60 packet</code> | <code>57 packet = envelope.normalizedPacket</code> | <code>53 Catch </code><br><code>56 if (envelope.kind !== AgentMessageKind.ACCEPTANCE) → Return</code><br><code>58 if (packet?.type !== AgentPacketType.ACCEPT) → Return</code><br><code>59 if (packet.blocking_findings.length !== 0) → Return</code> |
| [consensus.js:63](../../../../../src/domain/consensus.js#L63) · 열 1 <code>findPersistedProposal({ proposals, proposalRefHash, runId, objectiveHash, policyHash, })</code> | <code>70 proposals.find(L70 · 열 25)</code> | <code>70 proposals.find(L70 · 열 25)</code> | — | — |
| [consensus.js:70](../../../../../src/domain/consensus.js#L70) · 열 25 <code>proposals.find&#91;0&#93;(artifact)</code><br>↳ <code>findPersistedProposal L63 · 열 1</code> | <code>72 validateProposalArtifact(artifact)</code> | <code>74 false</code><br><code>76 ((((artifact.proposalRefHash === proposalRefHash) &amp;&amp; (artifact.runId === runId)) &amp;&amp; (artifact.objectiveHash === objectiveHash)) &amp;&amp; (artifact.policyHash === policyHash))</code> | — | <code>73 Catch </code> |
| [consensus.js:83](../../../../../src/domain/consensus.js#L83) · 열 8 <code>evaluateConsensus({ runId, messages, proposals, objectiveHash, policyHash, policyViolation, })</code> | <code>92 new TypeError("runId must be a non-empty string.")</code><br><code>94 Array.isArray(messages)</code><br><code>94 new TypeError("messages must be an AgentMessage array.")</code><br><code>95 Array.isArray(proposals)</code><br><code>95 new TypeError("proposals must be a ProposalArtifact array.")</code><br><code>96 requireHash(objectiveHash, "objectiveHash")</code><br><code>97 requireHash(policyHash, "policyHash")</code><br><code>99 new TypeError("policyViolation must be a boolean.")</code><br><code>103 latest ← latestEnvelopeByActor(messages, runId)</code><br><code>105 codexEnvelope ← latest.get(AgentActor.CODEX_AGENT)</code><br><code>106 webEnvelope ← latest.get(AgentActor.CHATGPT_WEB_AGENT)</code><br><code>117 codexAccept ← validatedAcceptance(codexEnvelope)</code><br><code>118 webAccept ← validatedAcceptance(webEnvelope)</code><br><code>124 proposal ← findPersistedProposal({proposals, proposalRefHash: acceptedProposalRefHash, runId, objectiveHash, policyHash})</code><br><code>133 createRunOutcome({type: RunOutcomeType.CONSENSUS, proposalHash: acceptedProposalRefHash})</code> | <code>101 null</code><br><code>104 null</code><br><code>107 null</code><br><code>114 null</code><br><code>119 null</code><br><code>120 null</code><br><code>123 null</code><br><code>131 null</code><br><code>133 createRunOutcome({type: RunOutcomeType.CONSENSUS, proposalHash: acceptedProposalRefHash})</code><br><code>throw 92 new TypeError("runId must be a non-empty string.")</code><br><code>throw 94 new TypeError("messages must be an AgentMessage array.")</code><br><code>throw 95 new TypeError("proposals must be a ProposalArtifact array.")</code><br><code>throw 99 new TypeError("policyViolation must be a boolean.")</code> | <code>122 acceptedProposalRefHash = codexAccept.accepted_proposal_sha256</code> | <code>91 if ((typeof runId !== "string") &#124;&#124; (runId.length === 0)) → Throw</code><br><code>94 if !Array.isArray(messages) → Throw</code><br><code>95 if !Array.isArray(proposals) → Throw</code><br><code>98 if (typeof policyViolation !== "boolean") → Throw</code><br><code>101 if policyViolation → Return</code><br><code>104 if (latest === null) → Return</code><br><code>107 if (!codexEnvelope &#124;&#124; !webEnvelope) → Return</code><br><code>108 if ((((codexEnvelope.objectiveHash !== objectiveHash) &#124;&#124; (codexEnvelope.policyHash !== policyHash)) &#124;&#124; (webEnvelope.objectiveHash !== objectiveHash)) &#124;&#124; (webEnvelope.policyHash !== policyHash)) → Return</code><br><code>119 if (!codexAccept &#124;&#124; !webAccept) → Return</code><br><code>120 if ((codexEnvelope.runId !== runId) &#124;&#124; (webEnvelope.runId !== runId)) → Return</code><br><code>123 if (acceptedProposalRefHash !== webAccept.accepted_proposal_sha256) → Return</code><br><code>131 if (!proposal &#124;&#124; (proposal.openDecisions.length !== 0)) → Return</code> |
