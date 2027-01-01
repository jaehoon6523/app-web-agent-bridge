---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: explanation
---

# 런타임 실행 흐름

[명세 홈](../bridge-implementation/README.md)



## 초기화와 상태 조회

~~~mermaid
sequenceDiagram
    participant U as Dashboard
    participant B as Bridge
    participant P as PreparationService
    participant S as CodeChangeStore
    U->>B: GET /api/state
    B->>P: project(snapshot)
    opt requestId가 문자열
        B->>P: receipt(requestId)
        opt NOT_FOUND와 런타임 사용 가능
            B->>S: receipt(requestId)
        end
    end
    B-->>U: snapshot
~~~

`GET /api/health`는 `livePreflight()`, `webSession.inspect()`, CLI 관리자 상태, 바인딩을 읽는다. `discussionRuntimeReady`는 Codex `READY` 및 Web의 인증·세션 준비·`BOUND`를 요구한다. `GET /api/state`는 `runId`, `view=start`, `requestId`를 읽는다. 활성 준비의 `targetRoot`가 스냅샷 호출에 전달된다.

## 준비와 코드 변경

승인 경계 [A04](../reference/preparation.md#approval-flow) → Worker·리뷰어 [D04·D05](architecture.md#runtime-dispatch) → 적용 [C03~C05](../reference/commands.md#apply-trace) → [저장 중단 처리](../reference/commands.md#apply-recovery)


~~~mermaid
flowchart TD
    S["preparation.start"] --> R["reserve → generate → complete"]
    R -->|reply| R
    R -->|cancel / discard| C["취소·폐기 처리"]
    R -->|approve| A["사전 조건·버전 검사 → reservedRunId 저장"]
    A --> T["approveRun → prepareTarget → startPrepared"]
    T --> W["CREATED → PROVISIONING → WORKER_RUNNING"]
    W --> V["VERIFYING · 검토"]
    V -->|REWORK| W
    V -->|HOLD| H["재검토 · 결정 응답"]
    V -->|AWAITING_APPLY| AP["code.apply → APPLYING"]
    AP --> OK["APPLIED"]
    AP --> ERR["RECOVERY_REQUIRED"]
~~~

1. `PreparationService.execute`는 `requestId`와 이전 영수증을 조회하고 `dispatch` 결과 또는 오류를 저장한다. 승인 전에 `reservedRunId`를 영속화한다. 승인 도중 예외가 발생하면 `findRun(reservedRunId)`의 결과에 따라 문맥을 갱신한다.
2. 서버는 `readyForDiscussion`, `preparationBlocked`를 검사한다. `projectSettings.save` 결과로 `live.codeChanges.project`를 갱신하고 `startPrepared({objective,conversationUrl},context)`를 호출한다.
3. `GitChangeWorkspace.create`로 대상과 작업 경로를 연결한다. Worker가 제출한 결과와 `capture`를 후보에 귀속한다. 검증 목록과 검토 문맥은 [src/orchestration/audit-round.js](../reference/modules/src/orchestration/audit-round.js.md)가 사용한다.
4. `code.apply`는 `AWAITING_APPLY`, 실행 작업 부재, 중지 요청 부재, `assertApprovalCandidate`와 마지막 검토의 식별자 대조를 요구한다. `application`과 `APPLYING`을 먼저 저장하고 `workspace.apply({capture,targetRoot})` 결과를 기록한다.
5. `run.reconcile`은 `GitChangeWorkspace.targetApplicationState`를 포함한 읽기 전용 대조 결과를 반환한다. `APPLIED`와 `INTENT`가 남아 있고 저장소에서 같은 명령을 다시 읽으면 `executeDurable`은 `RECOVERY_REQUIRED`로 재접수를 거절한다. 자동 재적용은 수행하지 않는다.

## Discussion

~~~mermaid
sequenceDiagram
    participant D as DiscussionOutboxDispatcher
    participant C as DiscussionController
    participant A as binding.session
    D->>C: claimNext
    D->>A: submitTurn
    A-->>D: turnHandle
    D->>C: markSubmitted
    A-->>D: completion
    alt 유효 응답
        D->>C: recordValidResponse
    else 기록 가능한 거절
        D->>C: recordInvalidResponse
    end
    opt Web 저장 후 확인 콜백
        D->>A: acknowledgeDelivery
    end
~~~

- `DashboardController.execute`의 내부 `run.start`는 `expectedVersion:0`, 시작 중인 작업, 미종료 Run, 사전검사, `objective`와 정확한 대화 URL을 검사한다. 공개 HTTP 시작 조건은 5.7절에 정의한다.
- `transitionRunState(state,input)`의 허용 간선은 `ALLOWED_RUN_TRANSITIONS`에 있다. `CODEX_RESPONSE_STORED`와 `WEB_RESPONSE_STORED`는 `CONSENSUS_CHECK`로 진입할 수 있다. 검사 결과가 다음 전달 방향 또는 종결·차단 상태를 결정한다.
- `HUMAN_GATE`는 `blocker`를 요구한다. `RECOVERY_REQUIRED`의 차단 유형은 `RECOVERY_CONFIRMATION`이다. `COMPLETE`, `FAILED`, `CANCELLED`는 `blocker:null`이며 후속 간선이 없다.
- `SAFE_RESUME_PHASES`는 `STARTING_SESSIONS`, `CODEX_TURN_PENDING`, `CODEX_TO_WEB_PENDING`, `WEB_TO_CODEX_PENDING`, `CONSENSUS_CHECK`다. 한도 필드는 `maxTurns`, `maxProtocolRepairs`, `maxDeliveryAttempts`, `maxConsecutiveActorFailures`다.
- `DeliveryState`의 값은 `PENDING`, `DISPATCHING`, `SUBMITTED`, `RESPONSE_STARTED`, `RESPONSE_COMPLETED`, `RELAYED`, `FAILED`, `AMBIGUOUS`다. 전이 입력은 [src/persistence/delivery-transition-input.js](../reference/modules/src/persistence/delivery-transition-input.js.md), 허용 조건은 [src/persistence/delivery-state.js](../reference/modules/src/persistence/delivery-state.js.md)에 있다.

## Plain 작업

~~~mermaid
flowchart TB
    R["registerPlainRoutes"] --> Q["createPlainSequentialQuery"]
    Q --> C["CRITIC"] -->|ACK_CONFIRMED| J["JUDGE"] -->|ACK_CONFIRMED| D["COMPLETED · RUN_COMPLETED"]
    C --> H["RECOVERY_REQUIRED"]
    J --> H
    R --> W["runPlainWorkerLoop → runPlainRoleLoop"]
    W -->|JUDGE_THEN_CRITIC| S["WORKER → JUDGE → CRITIC → WORKER"]
    W -->|CRITIC_INDEPENDENT_FIRST| I["WORKER → 독립 CRITIC → 독립 JUDGE"]
    I -->|선택적 교차 검토| X["CRITIC 교차 검토"]
    W --> T["TODO 결정 · 후속 처리"]
~~~

| 경계 | 처리 |
|---|---|
| 순차 질의 | [src/orchestration/plain-sequential-query.js](../reference/modules/src/orchestration/plain-sequential-query.js.md)에서 역할별 `turnId`, `sessionId`, 탭, 문서 및 결속을 관리한다. `JUDGE`에는 공통 근거·질문과 `run.roles.CRITIC.response`를 전달한다. |
| 프롬프트 | [src/orchestration/query-prompt-review.js](../reference/modules/src/orchestration/query-prompt-review.js.md)가 입력 검토와 확인 대상을 연결한다. [src/domain/query-recovery-proof.js](../reference/modules/src/domain/query-recovery-proof.js.md)가 전송 결과 및 재결속 근거를 검증한다. |
| 전송 복구 | `SUBMITTING`의 응답 복구, 발송 전 실패, UI 전송 시도, 결과 불명확 상태를 구분한다. `ACK_WITHOUT_DURABLE_RESPONSE` 및 `ACK_UNCONFIRMED`는 `RECOVERY_REQUIRED`에 기록한다. |
| 저장과 ACK | 저장된 응답은 기존 확인 기록과 먼저 대조한다. 새 ACK의 expected 구성은 heldAck, exactAck, 재결속 분기마다 다르다. [Q01~Q08 처리표](../reference/delivery.md#query-ack) |
| Worker | [src/orchestration/plain-worker-loop.js](../reference/modules/src/orchestration/plain-worker-loop.js.md)의 기본 구현 경로는 `GitChangeWorkspace.create`와 `createCodeChangeWorker`를 쓴다. `reusedDiff`는 보관 Diff와 Worker의 Turn을 이용한다. |
| 역할 루프 | [src/orchestration/plain-role-loop.js](../reference/modules/src/orchestration/plain-role-loop.js.md)는 `options.savedWorker`가 없을 때 `workerTurn`을 통해 로컬 Worker를 호출하거나 `send("WORKER",…)`로 전달한다. `CRITIC_INDEPENDENT_FIRST`에서는 독립 답변 두 건과 선택적 교차 검토를 기록하고 반환한다. 기본 순서에서는 Judge와 Critic 결과를 Worker 후속 입력으로 전달한다. |
| TODO | [src/orchestration/plain-todo-execution.js](../reference/modules/src/orchestration/plain-todo-execution.js.md)가 현재 라운드에 대한 작업·판정·근거를 대조한다. `ROUND_LIMIT_REACHED`, `REVIEW_EVIDENCE_INSUFFICIENT`, `NO_DIFF_PROGRESS` 종료 분기를 갖는다. |

## 전달 복구

1. `GET /api/delivery-review` → `deliveryRecovery.inspect(req.query)` → `inspectDeliveryOwnership`. `currentDeliveryId`, `sessionId`, `runId`와 `conversationUrl`을 준비 문맥, 변경 Run, Discussion 저장소 및 Plain 기록과 대조한다. 미발송 과거 범위는 [src/orchestration/delivery-ownership.js](../reference/modules/src/orchestration/delivery-ownership.js.md)의 별도 조건을 적용한다.
2. `server`와 `extension`을 따로 관측한다. 관련 소유자, 다른 활성 전달, 겹치는 슬롯, 저장 증거와 ACK를 검사해 `canAcknowledge`, `canRecoverPlainEvidence`, `canRestoreParkedResponse`를 산출한다.
3. `acknowledge`는 변이 잠금을 잡고 다시 조회한다. 이미 `ACKNOWLEDGED`이고 확장 확인도 일치하는 경우 기존 성공을 반환한다. 수동 복구에서 보관 응답 복원이 가능하면 `recoverDelivery` 후 재조회한다.
4. Plain 기록의 저장 응답과 독립 소유권을 확인해 증거를 보완한다. `acknowledgeDelivery`, `confirmDeliveryAcknowledgement` 및 저장 콜백은 종류별로 적용한다. `discard`는 `QUERY`, `PLAIN`, `PREPARATION`, `REVIEW`별 처리기를 사용한다.
5. `POST /api/delivery/promote-unconfirmed`는 비어 있지 않은 문자열 `deliveryId`, `runId`, `sessionId`, `conversationUrl`, `conversationId`, `documentId`, `userMessageId`, `assistantMessageId`, `role`, `operator`, `reason`을 요구한다. `plainPromotion.promote(input)`가 직렬화된 처리 결과를 반환한다.

## 전달 확인 필드

| 검사 위치 | 판정 |
|---|---|
| `inspectDeliveryOwnership` | `exact.length===1 && related.length===1`일 때 해당 소유자 분기에서 `MATCHED`. 다른 전달 기록과의 충돌은 `otherActive`로 별도 확인한다. |
| `confirmDeliveryAcknowledgement` | `currentDeliveryId===null`이어야 한다. 확인 기록의 `sessionId`, `runId`, `conversationUrl`, 제공된 `conversationId`를 대조한다. |
| `recoverStoredAck` | `preservePendingDeliveries`가 참이면 즉시 반환한다. |
| `BRIDGE_ISOLATED_PLAIN_WORKER=1` | `POST /api/commands`, `/api/preparations`, `/api/preparations/web`, `/api/preparations/:id/:action`의 선행 처리기가 409 `ISOLATED_PLAIN_WORKER_ONLY`를 반환한다. |
