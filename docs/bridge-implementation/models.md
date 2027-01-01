---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 4.1 도메인 및 영속 계약

[전체 명세](README.md)

## 4.1.1 열거형 · 전이표 · 스키마 버전

| 선언 | 이름 | 값 · 생성식 |
|---|---|---|
| [src/domain/run-state-machine.js](../reference/modules/src/domain/run-state-machine.js.md) | <code>SAFE_RESUME_PHASES</code> | <code>Object.freeze(&#91;RunPhase.STARTING_SESSIONS, RunPhase.CODEX_TURN_PENDING, RunPhase.CODEX_TO_WEB_PENDING, RunPhase.WEB_TO_CODEX_PENDING, RunPhase.CONSENSUS_CHECK&#93;)</code> |
| [src/domain/run-state-machine.js](../reference/modules/src/domain/run-state-machine.js.md) | <code>RUN_LIMIT_FIELDS</code> | <code>Object.freeze(&#91;"maxTurns", "maxProtocolRepairs", "maxDeliveryAttempts", "maxConsecutiveActorFailures"&#93;)</code> |
| [src/domain/run-state-machine.js](../reference/modules/src/domain/run-state-machine.js.md) | <code>TERMINAL_RUN_PHASES</code> | <code>Object.freeze(&#91;...TERMINAL_PHASE_SET&#93;)</code> |
| [src/domain/run-state-machine.js](../reference/modules/src/domain/run-state-machine.js.md) | <code>ALLOWED_RUN_TRANSITIONS</code> | <code>Object.freeze({&#91;RunPhase.CREATED&#93;: Object.freeze(&#91;RunPhase.STARTING_SESSIONS, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.STARTING_SESSIONS&#93;: Object.freeze(&#91;RunPhase.CODEX_TURN_PENDING, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.CODEX_TURN_PENDING&#93;: Object.freeze(&#91;RunPhase.CODEX_TURN_RUNNING, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.CODEX_TURN_RUNNING&#93;: Object.freeze(&#91;RunPhase.CODEX_RESPONSE_STORED, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.CODEX_RESPONSE_STORED&#93;: Object.freeze(&#91;RunPhase.CONSENSUS_CHECK, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.CODEX_TO_WEB_PENDING&#93;: Object.freeze(&#91;RunPhase.WEB_TURN_RUNNING, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.WEB_TURN_RUNNING&#93;: Object.freeze(&#91;RunPhase.WEB_RESPONSE_STORED, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.WEB_RESPONSE_STORED&#93;: Object.freeze(&#91;RunPhase.CONSENSUS_CHECK, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.WEB_TO_CODEX_PENDING&#93;: Object.freeze(&#91;RunPhase.CODEX_TURN_RUNNING, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.CONSENSUS_CHECK&#93;: Object.freeze(&#91;RunPhase.CODEX_TO_WEB_PENDING, RunPhase.WEB_TO_CODEX_PENDING, RunPhase.COMPLETE, RunPhase.HUMAN_GATE, RunPhase.RECOVERY_REQUIRED, RunPhase.FAILED, RunPhase.CANCELLED&#93;), &#91;RunPhase.RECOVERY_REQUIRED&#93;: Object.freeze(&#91;...SAFE_RESUME_PHASES, RunPhase.HUMAN_GATE, ...TERMINAL_EXITS&#93;), &#91;RunPhase.HUMAN_GATE&#93;: Object.freeze(&#91;...SAFE_RESUME_PHASES, ...TERMINAL_EXITS&#93;), &#91;RunPhase.COMPLETE&#93;: Object.freeze(&#91;&#93;), &#91;RunPhase.FAILED&#93;: Object.freeze(&#91;&#93;), &#91;RunPhase.CANCELLED&#93;: Object.freeze(&#91;&#93;)})</code> |
| [src/domain/run-state-machine.js](../reference/modules/src/domain/run-state-machine.js.md) | <code>BOUNDARY_PHASES</code> | <code>new Set(&#91;RunPhase.CODEX_TURN_RUNNING, RunPhase.CODEX_TO_WEB_PENDING, RunPhase.WEB_TURN_RUNNING, RunPhase.WEB_TO_CODEX_PENDING&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentActor</code> | <code>enumObject(&#91;"CODEX_AGENT", "CHATGPT_WEB_AGENT"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RunMode</code> | <code>enumObject(&#91;"DISCUSSION", "CODE_CHANGE"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RunPhase</code> | <code>enumObject(&#91;"CREATED", "STARTING_SESSIONS", "CODEX_TURN_PENDING", "CODEX_TURN_RUNNING", "CODEX_RESPONSE_STORED", "CODEX_TO_WEB_PENDING", "WEB_TURN_RUNNING", "WEB_RESPONSE_STORED", "WEB_TO_CODEX_PENDING", "CONSENSUS_CHECK", "HUMAN_GATE", "RECOVERY_REQUIRED", "COMPLETE", "FAILED", "CANCELLED"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentBlockedReason</code> | <code>enumObject(&#91;"PRODUCT_DECISION_REQUIRED", "CONSENSUS_NOT_REACHED", "INSUFFICIENT_INFORMATION", "AGENT_CAPABILITY_LIMIT"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>OperationalBlockerReason</code> | <code>enumObject(&#91;"RUNTIME_APPROVAL_REQUIRED", "SESSION_AUTH_REQUIRED", "RECOVERY_AMBIGUOUS", "MANUAL_INTERVENTION_DETECTED", "POLICY_VIOLATION_DETECTED"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>SessionProvider</code> | <code>enumObject(&#91;"CODEX_APP_SERVER", ...webProviderCatalog.map(spec =&gt; spec.provider)&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentSessionStatus</code> | <code>enumObject(&#91;"CREATING", "READY", "RUNNING", "WAITING", "DISCONNECTED", "AUTH_REQUIRED", "FAILED", "CLOSED"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentMessageKind</code> | <code>enumObject(&#91;"PROPOSAL", "CRITIQUE", "REVISION", "ACCEPTANCE", "BLOCKER"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentTurnInputKind</code> | <code>enumObject(&#91;"INITIAL_OBJECTIVE", "PEER_RELAY", "PROTOCOL_REPAIR", "USER_STEER"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AgentPacketType</code> | <code>enumObject(&#91;"PROPOSAL", "CRITIQUE", "ACCEPT", "BLOCKED"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RunBlockerType</code> | <code>enumObject(&#91;"RUNTIME_APPROVAL", "USER_DECISION", "SESSION_AUTH", "RECOVERY_CONFIRMATION"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RunOutcomeType</code> | <code>enumObject(&#91;"CONSENSUS", "INCONCLUSIVE", "BLOCKED", "CANCELLED", "FAILED"&#93;)</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_ACTORS</code> | <code>Object.freeze(Object.values(AgentActor))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RUN_MODES</code> | <code>Object.freeze(Object.values(RunMode))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RUN_PHASES</code> | <code>Object.freeze(Object.values(RunPhase))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_BLOCKED_REASONS</code> | <code>Object.freeze(Object.values(AgentBlockedReason))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>OPERATIONAL_BLOCKER_REASONS</code> | <code>Object.freeze(Object.values(OperationalBlockerReason))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>SESSION_PROVIDERS</code> | <code>Object.freeze(Object.values(SessionProvider))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_SESSION_STATUSES</code> | <code>Object.freeze(Object.values(AgentSessionStatus))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_MESSAGE_KINDS</code> | <code>Object.freeze(Object.values(AgentMessageKind))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_TURN_INPUT_KINDS</code> | <code>Object.freeze(Object.values(AgentTurnInputKind))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>AGENT_PACKET_TYPES</code> | <code>Object.freeze(Object.values(AgentPacketType))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RUN_BLOCKER_TYPES</code> | <code>Object.freeze(Object.values(RunBlockerType))</code> |
| [src/domain/vocabulary.js](../reference/modules/src/domain/vocabulary.js.md) | <code>RUN_OUTCOME_TYPES</code> | <code>Object.freeze(Object.values(RunOutcomeType))</code> |
| [src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md) | <code>SQLITE_SCHEMA_VERSION</code> | <code>7</code> |
| [src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md) | <code>REQUIRED_TABLES</code> | <code>Object.freeze(&#91;"runs", "run_limits", "agent_sessions", "agent_turn_inputs", "agent_messages", "delivery_attempts", "agent_packets", "proposal_artifacts", "run_outcomes", "domain_events", "approvals", "run_projections", "recovery_operations"&#93;)</code> |
| [src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md) | <code>DeliveryState</code> | <code>Object.freeze({PENDING: "PENDING", DISPATCHING: "DISPATCHING", SUBMITTED: "SUBMITTED", RESPONSE_STARTED: "RESPONSE_STARTED", RESPONSE_COMPLETED: "RESPONSE_COMPLETED", RELAYED: "RELAYED", FAILED: "FAILED", AMBIGUOUS: "AMBIGUOUS"})</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WEB_BRIDGE_PROTOCOL_VERSION</code> | <code>2</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WebAuthenticationState</code> | <code>enumObject(&#91;"DISCONNECTED", "CHALLENGE_SENT", "AUTHENTICATED", "REJECTED"&#93;)</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WebBindingStatus</code> | <code>enumObject(&#91;"ROOT_READY", "BOUND", "NEEDS_REBIND", "AUTH_REQUIRED", "AMBIGUOUS"&#93;)</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WebCompletionConfidence</code> | <code>enumObject(&#91;"CONFIRMED_BY_UI_STATE", "HEURISTIC", "AMBIGUOUS"&#93;)</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WebPageStatus</code> | <code>enumObject(&#91;"READY", "SESSION_AUTH_REQUIRED", "CAPTCHA_REQUIRED", "SECURITY_CHECK_REQUIRED", "RATE_LIMITED", "CHATGPT_ERROR_PAGE", "MESSAGE_SEND_FAILED", "UI_CONTRACT_CHANGED"&#93;)</code> |
| [src/runtime/web/protocol.js](../reference/modules/src/runtime/web/protocol.js.md) | <code>WebProtocolMessageType</code> | <code>enumObject(&#91;"controller.auth.challenge", "controller.auth.accepted", "controller.auth.rejected", "extension.auth.response", "extension.hello", "extension.delivery.reconcile-decision", "extension.delivery.evidence-changed", "controller.extension.reload", "extension.reload.result", "extension.state", "extension.heartbeat", "extension.diagnostic.report", "extension.agent-report.get", "controller.agent-report.result", "controller.diagnostics.inspect", "controller.tabs.cleanup-eligible", "controller.tabs.close-unowned-confirmed", "extension.tabs.cleanup-result", "extension.tabs.close-result", "controller.composer.clear", "controller.composer.clear-verified", "extension.composer.cleared", "controller.message-dom.inspect", "extension.message-dom.inspected", "extension.diagnostics.inspected", "extension.delivery.inspect", "extension.decision-evidence", "extension.decision-evidence.prepare", "controller.decision-evidence.receipt", "controller.delivery.inspected", "controller.delivery.select-scope", "extension.delivery.scope-selected", "controller.ping", "web.session.prepare", "web.session.rebind", "web.session.close-preparation", "web.session.preparation-closed", "web.session.focus", "web.tab.focus", "web.tab.focused", "web.session.ready", "web.session.error", "web.prompt", "web.prompt.plain", "web.prompt.progress", "web.prompt.result", "web.prompt.error", "web.prompt.cancelled", "web.cancel", "web.delivery.ack", "web.delivery.acknowledged", "web.delivery.promote-recheck", "web.delivery.promote-rechecked", "web.delivery.promote-record-completed", "web.delivery.promoted-recorded", "web.delivery.discard", "web.delivery.discarded", "web.delivery.abandon-invalid", "web.delivery.invalid-abandoned", "web.delivery.inspect", "web.delivery.inspect-pinned-root", "web.delivery.inspected", "web.delivery.focus", "web.delivery.focused", "web.delivery.stop", "web.delivery.stopped", "web.delivery.recover", "web.delivery.recovered", "web.manual-intervention"&#93;)</code> |

## 4.1.2 객체 키 집합과 필드 검증

[src/domain/contracts.js](../reference/modules/src/domain/contracts.js.md)

| 상수 · 검증 함수 | 입력 · 제약 |
|---|---|
| <code>requireBuilderKeys</code> | <code>requirePlainObject(value, path)</code> |
| <code>requireNullableString</code> | <code>requireNonEmptyString(value, path)</code> |
| <code>value.forEach&#91;0&#93;</code> | <code>requireNonEmptyString(item, &#96;${path}&#91;${index}&#93;&#96;)</code> |
| <code>AGENT_RUN_FIELDS</code> | <code>Object.freeze(&#91;"runId", "mode", "objective", "objectiveHash", "policyHash", "phase", "activeActor", "maxTurns", "currentTurn", "paused", "blocker", "version", "createdAt", "updatedAt"&#93;)</code> |
| <code>AGENT_SESSION_RECORD_FIELDS</code> | <code>Object.freeze(&#91;"sessionId", "runId", "actor", "provider", "externalSessionId", "externalLocator", "status", "activeTurnId", "lastCompletedTurnId", "lastObservedAt", "version"&#93;)</code> |
| <code>PROPOSAL_ARTIFACT_FIELDS</code> | <code>Object.freeze(&#91;"proposalId", "runId", "authorActor", "sourceMessageId", "sourceSessionId", "sourceTurnId", "summary", "body", "assumptions", "openDecisions", "objectiveHash", "policyHash", "proposalContentHash", "proposalRefHash", "createdAt"&#93;)</code> |
| <code>validateRunBlocker</code> | <code>requirePlainObject(value, path)</code> |
| <code>validateRunBlocker</code> | <code>requireNonEmptyString(blocker.type, &#96;${path}.type&#96;)</code> |
| <code>validateRunBlocker</code> | <code>requireExactKeys(blocker, &#91;"type", "approvalId"&#93;, path)</code> |
| <code>validateRunBlocker</code> | <code>requireNonEmptyString(blocker.approvalId, &#96;${path}.approvalId&#96;)</code> |
| <code>validateRunBlocker</code> | <code>requireExactKeys(blocker, &#91;"type", "decisionIds"&#93;, path)</code> |
| <code>validateRunBlocker</code> | <code>requireStringArray(blocker.decisionIds, &#96;${path}.decisionIds&#96;)</code> |
| <code>validateRunBlocker</code> | <code>requireExactKeys(blocker, &#91;"type", "actor"&#93;, path)</code> |
| <code>validateRunBlocker</code> | <code>requireEnum(blocker.actor, AgentActor, "AgentActor", &#96;${path}.actor&#96;)</code> |
| <code>validateRunBlocker</code> | <code>requireExactKeys(blocker, &#91;"type", "operationId"&#93;, path)</code> |
| <code>validateRunBlocker</code> | <code>requireNonEmptyString(blocker.operationId, &#96;${path}.operationId&#96;)</code> |
| <code>validateAgentRun</code> | <code>requirePlainObject(value, "AgentRun")</code> |
| <code>validateAgentRun</code> | <code>requireExactKeys(run, AGENT_RUN_FIELDS, "AgentRun")</code> |
| <code>validateAgentRun</code> | <code>requireNonEmptyString(run.runId, "AgentRun.runId")</code> |
| <code>validateAgentRun</code> | <code>requireEnum(run.mode, RunMode, "RunMode", "AgentRun.mode")</code> |
| <code>validateAgentRun</code> | <code>requireNonEmptyString(run.objective, "AgentRun.objective")</code> |
| <code>validateAgentRun</code> | <code>requireHash(run.objectiveHash, "AgentRun.objectiveHash")</code> |
| <code>validateAgentRun</code> | <code>requireHash(run.policyHash, "AgentRun.policyHash")</code> |
| <code>validateAgentRun</code> | <code>requireEnum(run.phase, RunPhase, "RunPhase", "AgentRun.phase")</code> |
| <code>validateAgentRun</code> | <code>requireEnum(run.activeActor, AgentActor, "AgentActor", "AgentRun.activeActor")</code> |
| <code>validateAgentRun</code> | <code>requireInteger(run.maxTurns, "AgentRun.maxTurns", 1)</code> |
| <code>validateAgentRun</code> | <code>requireInteger(run.currentTurn, "AgentRun.currentTurn", 0)</code> |
| <code>validateAgentRun</code> | <code>requireBoolean(run.paused, "AgentRun.paused")</code> |
| <code>validateAgentRun</code> | <code>validateRunBlocker(run.blocker, "AgentRun.blocker")</code> |
| <code>validateAgentRun</code> | <code>requireInteger(run.version, "AgentRun.version", 1)</code> |
| <code>validateAgentRun</code> | <code>requireNonEmptyString(run.createdAt, "AgentRun.createdAt")</code> |
| <code>validateAgentRun</code> | <code>requireNonEmptyString(run.updatedAt, "AgentRun.updatedAt")</code> |
| <code>validateAgentRun</code> | <code>validateAgentRunInvariants(run)</code> |
| <code>buildAgentRun</code> | <code>requireBuilderKeys(input, required, &#91;"objectiveHash"&#93;, "AgentRun input")</code> |
| <code>buildAgentRun</code> | <code>validateAgentRun(run)</code> |
| <code>validateAgentSessionRecord</code> | <code>requirePlainObject(value, "AgentSessionRecord")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireExactKeys(record, AGENT_SESSION_RECORD_FIELDS, "AgentSessionRecord")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNonEmptyString(record.sessionId, "AgentSessionRecord.sessionId")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNonEmptyString(record.runId, "AgentSessionRecord.runId")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireEnum(record.actor, AgentActor, "AgentActor", "AgentSessionRecord.actor")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireEnum(record.provider, SessionProvider, "SessionProvider", "AgentSessionRecord.provider")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNullableString(record.externalSessionId, "AgentSessionRecord.externalSessionId")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNullableString(record.externalLocator, "AgentSessionRecord.externalLocator")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireEnum(record.status, AgentSessionStatus, "AgentSessionStatus", "AgentSessionRecord.status")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNullableString(record.activeTurnId, "AgentSessionRecord.activeTurnId")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNullableString(record.lastCompletedTurnId, "AgentSessionRecord.lastCompletedTurnId")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireNullableString(record.lastObservedAt, "AgentSessionRecord.lastObservedAt")</code> |
| <code>validateAgentSessionRecord</code> | <code>requireInteger(record.version, "AgentSessionRecord.version", 1)</code> |
| <code>buildAgentSessionRecord</code> | <code>requirePlainObject(input, "AgentSessionRecord input")</code> |
| <code>buildAgentSessionRecord</code> | <code>requireExactKeys(input, AGENT_SESSION_RECORD_FIELDS, "AgentSessionRecord input")</code> |
| <code>buildAgentSessionRecord</code> | <code>validateAgentSessionRecord(input)</code> |
| <code>proposalContentHashInput</code> | <code>requirePlainObject(value, "ProposalContent")</code> |
| <code>proposalContentHashInput</code> | <code>requireNonEmptyString(content.summary, "ProposalContent.summary")</code> |
| <code>proposalContentHashInput</code> | <code>requireNonEmptyString(content.body, "ProposalContent.body")</code> |
| <code>proposalContentHashInput</code> | <code>requireStringArray(content.assumptions, "ProposalContent.assumptions")</code> |
| <code>proposalContentHashInput</code> | <code>requireCanonicalTextArray(content.openDecisions, "ProposalContent.openDecisions")</code> |
| <code>proposalRefHashInput</code> | <code>requirePlainObject(value, "ProposalReference")</code> |
| <code>proposalRefHashInput</code> | <code>requireNonEmptyString(reference.runId, "ProposalReference.runId")</code> |
| <code>proposalRefHashInput</code> | <code>requireHash(reference.objectiveHash, "ProposalReference.objectiveHash")</code> |
| <code>proposalRefHashInput</code> | <code>requireHash(reference.policyHash, "ProposalReference.policyHash")</code> |
| <code>proposalRefHashInput</code> | <code>requireHash(reference.proposalContentHash, "ProposalReference.proposalContentHash")</code> |
| <code>validateProposalArtifact</code> | <code>requirePlainObject(value, "ProposalArtifact")</code> |
| <code>validateProposalArtifact</code> | <code>requireExactKeys(artifact, PROPOSAL_ARTIFACT_FIELDS, "ProposalArtifact")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.proposalId, "ProposalArtifact.proposalId")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.runId, "ProposalArtifact.runId")</code> |
| <code>validateProposalArtifact</code> | <code>requireEnum(artifact.authorActor, AgentActor, "AgentActor", "ProposalArtifact.authorActor")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.sourceMessageId, "ProposalArtifact.sourceMessageId")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.sourceSessionId, "ProposalArtifact.sourceSessionId")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.sourceTurnId, "ProposalArtifact.sourceTurnId")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.summary, "ProposalArtifact.summary")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.body, "ProposalArtifact.body")</code> |
| <code>validateProposalArtifact</code> | <code>requireStringArray(artifact.assumptions, "ProposalArtifact.assumptions")</code> |
| <code>validateProposalArtifact</code> | <code>requireCanonicalTextArray(artifact.openDecisions, "ProposalArtifact.openDecisions")</code> |
| <code>validateProposalArtifact</code> | <code>requireHash(artifact.objectiveHash, "ProposalArtifact.objectiveHash")</code> |
| <code>validateProposalArtifact</code> | <code>requireHash(artifact.policyHash, "ProposalArtifact.policyHash")</code> |
| <code>validateProposalArtifact</code> | <code>requireHash(artifact.proposalContentHash, "ProposalArtifact.proposalContentHash")</code> |
| <code>validateProposalArtifact</code> | <code>requireHash(artifact.proposalRefHash, "ProposalArtifact.proposalRefHash")</code> |
| <code>validateProposalArtifact</code> | <code>requireNonEmptyString(artifact.createdAt, "ProposalArtifact.createdAt")</code> |
| <code>buildProposalArtifact</code> | <code>requireBuilderKeys(input, required, &#91;"proposalContentHash", "proposalRefHash"&#93;, "ProposalArtifact input")</code> |
| <code>buildProposalArtifact</code> | <code>validateProposalArtifact(artifact)</code> |

## 4.1.3 SQLite DDL

각 블록은 해당 선언 또는 마이그레이션의 SQL이다. 보간 변수는 해당 모듈의 선언을 참조한다.

[src/orchestration/preparation-service.js](../reference/modules/src/orchestration/preparation-service.js.md):48

~~~sql
PRAGMA busy_timeout=0; CREATE TABLE IF NOT EXISTS preparation_state (id INTEGER PRIMARY KEY, json TEXT NOT NULL) STRICT;
~~~

[src/persistence/code-change-store.js](../reference/modules/src/persistence/code-change-store.js.md):45

~~~sql
CREATE TABLE IF NOT EXISTS main.code_change_runs (
        run_id TEXT PRIMARY KEY, version INTEGER NOT NULL,
        record_json TEXT NOT NULL, record_hash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS main.code_change_history (
        run_id TEXT NOT NULL, version INTEGER NOT NULL, record_json TEXT NOT NULL, record_hash TEXT NOT NULL,
        previous_hash TEXT, entry_hash TEXT,
        PRIMARY KEY (run_id, version)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS main.audit_command_receipts (
        request_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT,
        run_id TEXT
      ) STRICT;
~~~

[src/persistence/run-deletion.js](../reference/modules/src/persistence/run-deletion.js.md):18

~~~sql
CREATE TRIGGER run_limits_cannot_be_deleted
    BEFORE DELETE ON run_limits
    BEGIN
      SELECT RAISE(ABORT, 'run limit configuration is immutable');
    END;
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):38

~~~sql
CREATE TABLE proposal_artifacts (
    proposal_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    source_message_id TEXT NOT NULL UNIQUE
      REFERENCES agent_messages(message_id) ON DELETE RESTRICT,
    author_actor TEXT NOT NULL,
    source_session_id TEXT NOT NULL
      REFERENCES agent_sessions(session_id) ON DELETE RESTRICT,
    source_turn_id TEXT NOT NULL,
    proposal_content_hash TEXT NOT NULL,
    proposal_ref_hash TEXT NOT NULL,
    artifact_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (run_id, proposal_ref_hash)
  ) STRICT;
  CREATE INDEX proposal_artifacts_run_idx
    ON proposal_artifacts(run_id, created_at, proposal_id);
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):58

~~~sql
CREATE TABLE run_outcomes (
    run_id TEXT PRIMARY KEY REFERENCES runs(run_id),
    outcome_type TEXT NOT NULL,
    outcome_hash TEXT NOT NULL,
    outcome_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):68

~~~sql
CREATE TRIGGER agent_messages_no_rejected_response
  BEFORE INSERT ON agent_messages
  WHEN EXISTS (
    SELECT 1 FROM delivery_attempts AS delivery
    JOIN domain_events AS event ON event.run_id = delivery.run_id
      AND event.event_type = 'AGENT_PACKET_REJECTED'
    WHERE delivery.input_id = NEW.input_id
      AND json_extract(event.payload_json, '$.details.deliveryId') = delivery.delivery_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'terminal response already rejected');
  END;

  CREATE TRIGGER agent_messages_no_rejected_response_update
  BEFORE UPDATE OF input_id, run_id ON agent_messages
  WHEN EXISTS (
    SELECT 1 FROM delivery_attempts AS delivery
    JOIN domain_events AS event ON event.run_id = delivery.run_id
      AND event.event_type = 'AGENT_PACKET_REJECTED'
    WHERE delivery.input_id = NEW.input_id
      AND json_extract(event.payload_json, '$.details.deliveryId') = delivery.delivery_id
  )
  BEGIN
    SELECT RAISE(ABORT, 'terminal response already rejected');
  END;

  CREATE TRIGGER agent_packet_rejection_no_message
  BEFORE INSERT ON domain_events
  WHEN NEW.event_type = 'AGENT_PACKET_REJECTED'
  BEGIN
    SELECT CASE WHEN json_valid(NEW.payload_json) != 1
      OR json_type(NEW.payload_json, '$.details.deliveryId') != 'text'
      THEN RAISE(ABORT, 'invalid rejected response payload') END;
    SELECT RAISE(ABORT, 'terminal response already recorded')
    WHERE EXISTS (
      SELECT 1 FROM delivery_attempts AS delivery
      JOIN agent_messages AS message ON message.input_id = delivery.input_id
      WHERE delivery.delivery_id = json_extract(NEW.payload_json, '$.details.deliveryId')
        AND delivery.run_id = NEW.run_id
    );
  END;

  CREATE TRIGGER agent_packet_rejection_no_message_update
  BEFORE UPDATE OF run_id, event_type, payload_json ON domain_events
  WHEN NEW.event_type = 'AGENT_PACKET_REJECTED'
    AND json_valid(NEW.payload_json) = 1
    AND EXISTS (
      SELECT 1 FROM delivery_attempts AS delivery
      JOIN agent_messages AS message ON message.input_id = delivery.input_id
      WHERE delivery.delivery_id = json_extract(NEW.payload_json, '$.details.deliveryId')
        AND delivery.run_id = NEW.run_id
    )
  BEGIN
    SELECT RAISE(ABORT, 'terminal response already recorded');
  END;
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):126

~~~sql
CREATE TABLE runs (
    run_id TEXT PRIMARY KEY,
    run_json TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    event_count INTEGER NOT NULL DEFAULT 0 CHECK (event_count >= 0),
    last_event_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
      (event_count = 0 AND last_event_hash IS NULL)
      OR (event_count > 0 AND last_event_hash IS NOT NULL)
    )
  ) STRICT;

  CREATE TABLE run_limits (
    run_id TEXT PRIMARY KEY REFERENCES runs(run_id) ON DELETE RESTRICT,
    policy_hash TEXT NOT NULL,
    limits_json TEXT NOT NULL,
    max_turns INTEGER NOT NULL CHECK (max_turns >= 1),
    max_protocol_repairs INTEGER NOT NULL CHECK (max_protocol_repairs >= 0),
    max_delivery_attempts INTEGER NOT NULL CHECK (max_delivery_attempts >= 1),
    max_consecutive_actor_failures INTEGER NOT NULL
      CHECK (max_consecutive_actor_failures >= 1),
    protocol_repairs_used INTEGER NOT NULL DEFAULT 0
      CHECK (protocol_repairs_used >= 0 AND protocol_repairs_used <= max_protocol_repairs),
    consecutive_actor_failures INTEGER NOT NULL DEFAULT 0
      CHECK (
        consecutive_actor_failures >= 0
        AND consecutive_actor_failures <= max_consecutive_actor_failures
      ),
    counter_version INTEGER NOT NULL DEFAULT 1 CHECK (counter_version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;

  CREATE TRIGGER run_limits_configuration_is_immutable
  BEFORE UPDATE OF
    run_id,
    policy_hash,
    limits_json,
    max_turns,
    max_protocol_repairs,
    max_delivery_attempts,
    max_consecutive_actor_failures,
    created_at
  ON run_limits
  BEGIN
    SELECT RAISE(ABORT, 'run limit configuration is immutable');
  END;

  CREATE TRIGGER run_limits_cannot_be_deleted
  BEFORE DELETE ON run_limits
  BEGIN
    SELECT RAISE(ABORT, 'run limit configuration is immutable');
  END;

  CREATE TABLE agent_sessions (
    session_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    actor TEXT NOT NULL,
    session_json TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX agent_sessions_run_idx ON agent_sessions(run_id, actor);

  CREATE TABLE agent_turn_inputs (
    input_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    target_actor TEXT NOT NULL,
    kind TEXT NOT NULL,
    source_message_id TEXT REFERENCES agent_messages(message_id) ON DELETE RESTRICT,
    payload_hash TEXT NOT NULL,
    prompt_hash TEXT NOT NULL,
    input_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX agent_turn_inputs_run_idx
    ON agent_turn_inputs(run_id, created_at, input_id);

  CREATE TABLE agent_messages (
    message_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    input_id TEXT NOT NULL UNIQUE
      REFERENCES agent_turn_inputs(input_id) ON DELETE RESTRICT,
    sequence INTEGER NOT NULL CHECK (sequence >= 1),
    actor TEXT NOT NULL,
    session_id TEXT NOT NULL REFERENCES agent_sessions(session_id) ON DELETE RESTRICT,
    turn_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    message_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (run_id, sequence),
    UNIQUE (session_id, turn_id)
  ) STRICT;
  CREATE INDEX agent_messages_run_idx ON agent_messages(run_id, sequence);

  CREATE TABLE delivery_attempts (
    delivery_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    input_id TEXT NOT NULL UNIQUE
      REFERENCES agent_turn_inputs(input_id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN (${DELIVERY_STATE_CHECK})),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    provider_receipt_json TEXT,
    error_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX delivery_attempts_dispatch_idx
    ON delivery_attempts(state, created_at, delivery_id);

  CREATE TABLE agent_packets (
    packet_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    message_id TEXT NOT NULL UNIQUE REFERENCES agent_messages(message_id) ON DELETE RESTRICT,
    packet_hash TEXT NOT NULL,
    packet_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX agent_packets_run_idx ON agent_packets(run_id, created_at);

  ${PROPOSAL_ARTIFACTS_SQL}

  ${RUN_OUTCOMES_SQL}

  CREATE TABLE domain_events (
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    sequence INTEGER NOT NULL CHECK (sequence >= 1),
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    previous_hash TEXT,
    event_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (run_id, sequence),
    UNIQUE (run_id, event_id)
  ) STRICT;
  CREATE INDEX domain_events_hash_idx ON domain_events(run_id, event_hash);

  CREATE TABLE approvals (
    approval_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    status TEXT NOT NULL,
    approval_json TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX approvals_run_idx ON approvals(run_id, status);

  CREATE TABLE run_projections (
    run_id TEXT PRIMARY KEY REFERENCES runs(run_id) ON DELETE RESTRICT,
    projection_json TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    last_event_sequence INTEGER NOT NULL CHECK (last_event_sequence >= 0),
    last_event_hash TEXT,
    updated_at TEXT NOT NULL,
    CHECK (
      (last_event_sequence = 0 AND last_event_hash IS NULL)
      OR (last_event_sequence > 0 AND last_event_hash IS NOT NULL)
    )
  ) STRICT;

  CREATE TABLE recovery_operations (
    operation_id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
    status TEXT NOT NULL,
    operation_json TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX recovery_operations_run_idx ON recovery_operations(run_id, status);
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):339

~~~sql
DROP TABLE agent_packets;
    DROP TABLE delivery_attempts;
    DROP TABLE relay_messages;

    CREATE TABLE agent_turn_inputs (
      input_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
      target_actor TEXT NOT NULL,
      kind TEXT NOT NULL,
      source_message_id TEXT REFERENCES agent_messages(message_id) ON DELETE RESTRICT,
      payload_hash TEXT NOT NULL,
      prompt_hash TEXT NOT NULL,
      input_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX agent_turn_inputs_run_idx
      ON agent_turn_inputs(run_id, created_at, input_id);

    CREATE TABLE agent_messages (
      message_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
      input_id TEXT NOT NULL UNIQUE
        REFERENCES agent_turn_inputs(input_id) ON DELETE RESTRICT,
      sequence INTEGER NOT NULL CHECK (sequence >= 1),
      actor TEXT NOT NULL,
      session_id TEXT NOT NULL REFERENCES agent_sessions(session_id) ON DELETE RESTRICT,
      turn_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      message_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (run_id, sequence),
      UNIQUE (session_id, turn_id)
    ) STRICT;
    CREATE INDEX agent_messages_run_idx ON agent_messages(run_id, sequence);

    CREATE TABLE delivery_attempts (
      delivery_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
      input_id TEXT NOT NULL UNIQUE
        REFERENCES agent_turn_inputs(input_id) ON DELETE RESTRICT,
      idempotency_key TEXT NOT NULL UNIQUE,
      state TEXT NOT NULL CHECK (state IN (${DELIVERY_STATE_CHECK})),
      attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
      provider_receipt_json TEXT,
      error_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX delivery_attempts_dispatch_idx
      ON delivery_attempts(state, created_at, delivery_id);

    CREATE TABLE agent_packets (
      packet_id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(run_id) ON DELETE RESTRICT,
      message_id TEXT NOT NULL UNIQUE REFERENCES agent_messages(message_id) ON DELETE RESTRICT,
      packet_hash TEXT NOT NULL,
      packet_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX agent_packets_run_idx ON agent_packets(run_id, created_at);
~~~

[src/persistence/schema.js](../reference/modules/src/persistence/schema.js.md):473

~~~sql
CREATE TRIGGER agent_packet_rejection_payload_${operation.toLowerCase()}
      BEFORE ${operation} ON domain_events
      WHEN NEW.event_type = 'AGENT_PACKET_REJECTED' AND (${invalidDeliveryId("NEW.payload_json")})
      BEGIN SELECT RAISE(ABORT, 'invalid rejected response payload'); END;
~~~

## 4.1.4 브라우저 공급자 타입

~~~typescript
/** SDK 0.2. Page-local objects only. Never serialize a Page or DOM element. */
export type Definition = {
  provider: string; rootUrl: string; conversationPrefix: string;
  idGrammar?: {alphabet:string; first?:string; minLength:number; maxLength:number};
  capabilities: {
    reviewAttachments: boolean;
    messageIdentity: 'document-scoped' | 'provider-stable' | 'fallback-allowed';
    assistantCompletion: 'required' | 'optional';
    responseAccess: 'dom-only' | 'custom-or-dom-fallback';
  };
};
export type Identity = {provider:string; conversationUrl:string|null; conversationId:string|null; title:string};
export type MessageId = {id:string; kind:'DOCUMENT_LOCAL'|'PROVIDER_STABLE'; source:string};
export type Message = {provider?:string; id:string; role:'user'|'assistant'; text:string; index:number; element:Element;
  container?:Element; identity?:MessageId};
export type SubmitContext = {attemptId?:string; attachment?:unknown;
  assertCanMutate:()=>void; observe?:(event:string,details?:Record<string,unknown>)=>void};
export type Inspection = {status:'READY'|'SESSION_AUTH_REQUIRED'|'UI_CONTRACT_CHANGED';
  composerPresent:boolean; composerEmpty?:boolean|null; generating?:boolean;
  /** Required for fresh sequential-query preflight. Unknown is not empty. */
  attachmentsPresent?:boolean|null; attachmentCount?:number|null};
export interface Page {
  provider:string;
  rootUrl:string;
  matches(url:unknown):boolean;
  canonicalizeUrl(url:unknown):string|null;
  conversationIdFromUrl(url:unknown):string|null;
  assertContract():true;
  identifyPage():Identity|null;
  readConversationIdentity():Identity;
  detectAuthentication():string|null;
  detectComposer():{present:boolean; empty:boolean|null; element:Element|null};
  findSendControl():{state:'ENABLED'|'DISABLED'|'CONFIRMED_EMPTY_COMPOSER'|'UNKNOWN'};
  /** Resolves on attempted submission; caller must verify acceptance. */
  submitPrompt(text:string, signal:AbortSignal|undefined, context:SubmitContext):Promise<void>;
  readMessages():readonly Message[];
  detectGeneration():boolean;
  cancelGeneration():boolean;
  extractAssistantResponse(element:Element):string;
  inspectPageState(options?:{includeDiagnostics?:boolean}):Inspection;
  evidence():Readonly<Record<string,unknown>>;
  resetEvidence():void;
  mutationRoot():Element|null;
  supportsReviewAttachments?:boolean;
  identifyMessage?(container:Element,selectedId?:string|null):MessageId|null;
  assistantCompletion?(element?:Element|null):string|null|undefined;
  readResponseAccess?(message:Message,context:{requestId:string;expected:unknown}):
    {text:string;accessMethod:string}|Promise<{text:string;accessMethod:string}>;
}
export type Fingerprint = {utf8Bytes:number;sha256:string};
export interface PlainUtilities {
  utf8Fingerprint(text:string):Promise<Fingerprint>;
  receivedDiff(text:string):Promise<Fingerprint|null>;
}
export type RegisteredPlainPage = Readonly<Page & PlainUtilities>;
export type Builder = (spec:Definition, doc:Document)=>Page;
~~~

## 4.1.5 환경 입력 및 반환 객체

| 지역 이름 | 산출식 |
|---|---|
| <code>outcomeMode</code> | <code>(env.BRIDGE_OUTCOME_MODE ?? "OFF")</code> |
| <code>host</code> | <code>(env.HOST &#124;&#124; "127.0.0.1").trim().toLowerCase().replace(/^\&#91;&#124;\&#93;$/gu, "")</code> |
| <code>port</code> | <code>integer(env, "PORT", 8787, {min: 1, max: 65535})</code> |
| <code>workspace</code> | <code>path.resolve(cwd, (env.WORKSPACE &#124;&#124; "."))</code> |
| <code>dataDirectory</code> | <code>path.resolve(workspace, (env.CONTROLLER_DATA_DIR &#124;&#124; ".agent-controller"))</code> |
| <code>demoMode</code> | <code>boolean(env, "DEMO_MODE", false)</code> |
| <code>configuredSharedSecret</code> | <code>(env.WEB_EXTENSION_SHARED_SECRET?.trim() &#124;&#124; null)</code> |
| <code>configuredExtensionIdentity</code> | <code>(env.WEB_EXTENSION_EXPECTED_IDENTITY?.trim() &#124;&#124; null)</code> |
| <code>extensionEnabled</code> | <code>((!demoMode &amp;&amp; (configuredSharedSecret !== null)) &amp;&amp; (configuredExtensionIdentity !== null))</code> |
| <code>sharedSecret</code> | <code>(extensionEnabled ? requireStrongSharedSecret(configuredSharedSecret, "WEB_EXTENSION_SHARED_SECRET") : (demoMode ? configuredSharedSecret : null))</code> |


~~~js
{
    outcomeMode,
    host,
    port,
    baseUrl: `http://${host.includes(":") ? `[${host}]` : host}:${port}`,
    workspace,
    auditProjectFile: env.AUDIT_PROJECT_FILE?.trim() ? path.resolve(cwd, env.AUDIT_PROJECT_FILE.trim()) : null,
    persistence: Object.freeze({
      databasePath: path.join(dataDirectory, "controller.sqlite"),
      artifactDirectory: path.join(dataDirectory, "artifacts"),
    }),
    codex: Object.freeze({
      executablePath: typeof env.CODEX_EXECUTABLE === "string" && env.CODEX_EXECUTABLE.trim() !== ""
        ? path.resolve(cwd, env.CODEX_EXECUTABLE.trim())
        : null,
      authPathKeys: env.CODEX_HOME?.trim() ? Object.freeze(["CODEX_HOME"]) : Object.freeze([]),
      approvalPolicy: "untrusted",
      discussionModel: env.CODEX_DISCUSSION_MODEL?.trim() || null,
    }),
    codeWorker: Object.freeze({
      provider: workerProvider(env),
      model: env.CODE_WORKER_MODEL?.trim() || null,
      executablePath: executableReference(cwd, env.CODE_WORKER_EXECUTABLE),
      args: jsonStringArray(env, "CODE_WORKER_ARGS"),
    }),
    dashboard: Object.freeze({
      token: optionalStrongToken(env, "DASHBOARD_TOKEN"),
      runtimeReadTimeoutMs: integer(env, "DASHBOARD_RUNTIME_READ_TIMEOUT_MS", DEFAULT_DASHBOARD_RUNTIME_READ_TIMEOUT_MS,
        { min:MIN_CONFIGURED_DASHBOARD_RUNTIME_READ_TIMEOUT_MS, max:MAX_DASHBOARD_RUNTIME_READ_TIMEOUT_MS }),
    }),
    demoMode,
    webExtension: Object.freeze({
      enabled: extensionEnabled,
      sharedSecret,
      expectedExtensionIdentity: demoMode
        ? configuredExtensionIdentity
        : (extensionEnabled ? configuredExtensionIdentity : null),
    }),
    relay: Object.freeze({
      webResponseTimeoutMs: integer(env, "WEB_RESPONSE_TIMEOUT_MS", 300_000, { min: 10_000 }),
    }),
  }
~~~
