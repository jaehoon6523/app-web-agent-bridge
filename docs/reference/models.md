---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 데이터 모델

[명세 홈](../bridge-implementation/README.md)

[AgentRun JSON Schema](../contracts/schemas/agent-run.json)

## 타입과 스키마

[검증자, 열거형 및 SQLite 스키마](../bridge-implementation/models.md)에 선언된 정확한 키, 제약, 전이표와 DDL을 기재한다.

## Discussion 객체

[src/domain/contracts.js](modules/src/domain/contracts.js.md)의 `validateAgentRun`은 정확한 키 집합을 검사한다. `buildAgentRun`은 `objectiveHash`가 생략되면 `sha256Text(input.objective)`를 사용하고 검증 후 불변 복사본을 반환한다.

~~~json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["runId","mode","objective","objectiveHash","policyHash","phase","activeActor","maxTurns","currentTurn","paused","blocker","version","createdAt","updatedAt"],
  "properties": {
    "runId": {"type":"string","minLength":1},
    "mode": {"enum":["DISCUSSION","CODE_CHANGE"]},
    "objective": {"type":"string","minLength":1},
    "objectiveHash": {"type":"string","pattern":"^sha256:[0-9a-f]{64}$"},
    "policyHash": {"type":"string","pattern":"^sha256:[0-9a-f]{64}$"},
    "phase": {"enum":["CREATED","STARTING_SESSIONS","CODEX_TURN_PENDING","CODEX_TURN_RUNNING","CODEX_RESPONSE_STORED","CODEX_TO_WEB_PENDING","WEB_TURN_RUNNING","WEB_RESPONSE_STORED","WEB_TO_CODEX_PENDING","CONSENSUS_CHECK","HUMAN_GATE","RECOVERY_REQUIRED","COMPLETE","FAILED","CANCELLED"]},
    "activeActor": {"enum":[null,"CODEX_AGENT","CHATGPT_WEB_AGENT"]},
    "maxTurns": {"type":"integer","minimum":1},
    "currentTurn": {"type":"integer","minimum":0},
    "paused": {"type":"boolean"},
    "blocker": {"type":["null","object"]},
    "version": {"type":"integer","minimum":1},
    "createdAt": {"type":"string","minLength":1},
    "updatedAt": {"type":"string","minLength":1}
  }
}
~~~

| 계약 | 결속 필드와 검증 |
|---|---|
| `AgentRun` | `activeActor`는 두 실행 단계에서 대응 Actor, 그 외 `null`. 실행 중 `currentTurn < maxTurns`. 전체 단계에서 `currentTurn ≤ maxTurns`. 정수 필드는 `Number.isSafeInteger`로 검사한다. 모든 단계에서 `currentTurn ≤ maxTurns`. 정수 필드는 `Number.isSafeInteger`로 검사한다. 응답 저장, 릴레이 대기, 합의 검사에서는 `currentTurn > 0` |
| `RunBlocker` | `RUNTIME_APPROVAL → approvalId`, `USER_DECISION → decisionIds`, `SESSION_AUTH → actor`, `RECOVERY_CONFIRMATION → operationId` 등 분기별 정확한 키는 [검증식](../bridge-implementation/models.md)에 정의 |
| `AgentSessionRecord` | `sessionId`, `runId`, `actor`, `provider`, 외부 세션·대화 식별자, 상태, 현재·완료 Turn, 관측 시점, 버전. `CODEX_AGENT`와 `CODEX_APP_SERVER`는 상호 대응 |
| `ProposalArtifact` | `proposalId`, `runId`, `authorActor`, `sourceMessageId`, `sourceSessionId`, `sourceTurnId`, `summary`, `body`, `assumptions`, `openDecisions`, `objectiveHash`, `policyHash`, `proposalContentHash`, `proposalRefHash`, `createdAt` |
| 패킷 | [src/domain/packet-json-schemas.js](modules/src/domain/packet-json-schemas.js.md) → [src/domain/agent-packets.js](modules/src/domain/agent-packets.js.md) → [src/domain/consensus.js](modules/src/domain/consensus.js.md). 컨트롤러 포장 형식은 [src/domain/controller-packet-envelope.js](modules/src/domain/controller-packet-envelope.js.md) |
| Web 세션 | [src/runtime/web/binding.js](modules/src/runtime/web/binding.js.md)의 `WEB_SESSION_BINDING_FIELDS`, `validateWebSessionBinding`. `sessionId`와 `runId`, `tabId`, `windowId`, `documentId`, `frameId`, `conversationUrl`, `conversationId`, `title`, `lastObservedUserMessageId`, `lastObservedAssistantMessageId`, `bindingStatus` |

## 작업별 저장 단위

| 단위 | 식별자 · 상태 | 영속 경계 및 참조 |
|---|---|---|
| Discussion | `runId`, `version`, `phase` | [src/persistence/sqlite-store.js](modules/src/persistence/sqlite-store.js.md) → `controller.sqlite`. `SQLITE_SCHEMA_VERSION = 7` |
| 준비 | `preparationId`, `version`, `lifecycle`, `stage`, `state`, `agreement`, `reservedRunId`, `resultingRunId` | `preparations.sqlite`에 문맥과 `requestId`별 영수증 저장 |
| 코드 변경 | `schemaVersion:3`, `mode:"CODE_CHANGE"`, `runId`, `version`, `stage`, `baseCommit`, `candidate`, `capture`, `reviews`, `application` | [src/persistence/code-change-store.js](modules/src/persistence/code-change-store.js.md)의 현재 레코드·이력·명령 영수증. [src/evidence/artifact-store.js](modules/src/evidence/artifact-store.js.md)의 해시별 산출물 |
| Plain Worker | `runId`, `role`, `turnId`, `receipt`, `diffSha256` | `transcript.jsonl`에 Turn 기록을 flush하고 모호한 경계는 `turn-boundaries.jsonl`에 기록. [src/plain-run-history.js](modules/src/plain-run-history.js.md)가 체크포인트·응답·재사용 Diff 확인 |
| Plain Query | `query_${randomUUID()}`, `requestId`, `provider`, `workspace`, `status`, `state`, `startedAt`, `question`, `evidence`, `criticScopeCheck`, `inputSha256`, `roles` | `sha256(JSON.stringify([question.trim(), evidence]))`. `roles.CRITIC`, `roles.JUDGE`는 각각 `{state:"NOT_STARTED"}`로 시작 |
| TODO | `runId`, `todoId`, `expectedRevision`, `expectedHeadHash` | [src/domain/plain-todo-ledger.js](modules/src/domain/plain-todo-ledger.js.md) 및 [src/persistence/plain-todo-ledger.js](modules/src/persistence/plain-todo-ledger.js.md) |
| 증거 | 후보, 검토, 원본 응답, 결정 증거 | [src/evidence/candidate-evidence.js](modules/src/evidence/candidate-evidence.js.md), [src/evidence/private-response-store.js](modules/src/evidence/private-response-store.js.md), [src/evidence/decision-evidence-store.js](modules/src/evidence/decision-evidence-store.js.md) |

~~~text
controller.sqlite
+-- runs
|   +-- run_limits
|   +-- agent_sessions
|   +-- agent_turn_inputs
|   +-- agent_messages
|   +-- delivery_attempts
|   +-- agent_packets
|   +-- proposal_artifacts
|   +-- run_outcomes
|   +-- domain_events
|   +-- approvals
|   +-- run_projections
|   +-- recovery_operations
+-- code_change_runs
+-- CodeChangeStore DDL 및 인덱스
~~~

필수 테이블은 `REQUIRED_TABLES` 기준이다. 외래 키, 인덱스, 삭제 제한, 트리거와 이전 구조의 변경식은 [DDL](../bridge-implementation/models.md)에 대응한다. `calculateDomainEventHash(previousHash,event)`, `domainEventDigestInput(event)`, `verifyEventChainsEntity`는 [src/persistence/event-chain.js](modules/src/persistence/event-chain.js.md)에 정의된다.
