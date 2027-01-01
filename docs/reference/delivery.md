---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 순차 질의의 저장과 ACK

[명세 홈](../bridge-implementation/README.md)



<a id="query-ack"></a>

## Q01~Q08 · 순차 질의의 응답 저장과 ACK

[createPlainSequentialQuery](../../src/orchestration/plain-sequential-query.js#L436)의 `resume(runId,rebindRequest)`가 활성 Run 중복 진입을 처리하고 `resumeLocked`로 위임한다. 역할 순서는 `["CRITIC","JUDGE"]`다. `PERSISTED`는 transcript 이벤트이고 `RESPONSE_SAVED`는 역할의 저장 상태다.

~~~mermaid
stateDiagram-v2
    [*] --> SUBMITTING
    SUBMITTING --> RECOVERY_REQUIRED : Q01 저장 응답 근거 부족
    SUBMITTING --> ACK_CONFIRMED : Q01 기존 ACK와 저장 응답 확인
    SUBMITTING --> RESPONSE_SAVED : saveRun 후 PERSISTED 이벤트
    RESPONSE_SAVED --> Lookup : Q02 inspectDelivery
    state Lookup <<choice>>
    Lookup --> ACK_CONFIRMED : Q03 기존 ACK 일치
    Lookup --> Ack : Q04 heldAck 또는 Q05 exactAck
    Lookup --> Rebind : Q06 그 외
    Rebind --> Ack : bindSavedRole
    state "acknowledgeDelivery 호출" as Ack
    Ack --> RECOVERY_REQUIRED : Q07 ACK_UNCONFIRMED
    Ack --> ACK_CONFIRMED : Q08 반환 대조 및 선택적 확인
    ACK_CONFIRMED --> [*] : 탭 정리 후 다음 역할
    RECOVERY_REQUIRED --> [*] : 저장 후 반환
~~~

| ID | 선행 상태 및 조건 | 실행 계약 |
|---|---|---|
| [Q01](../../src/orchestration/plain-sequential-query.js#L864) | `SUBMITTING`. `promptReview.status==="PENDING"`이며 승인 원장이 일치하지 않으면 먼저 중단한다. 이후 `inspected.lastAcknowledgedDelivery?.deliveryId===role.turnId`인 경우 | `role.stateBeforeAck!=="RESPONSE_SAVED" \\|\\| !role.response`이면 `run.status=run.state="RECOVERY_REQUIRED"`, `role.recovery="ACK_WITHOUT_DURABLE_RESPONSE"`를 저장하고 반환한다. 저장 근거가 있으면 확인 상태를 저장하고 `ACK_CONFIRMED_RECOVERED`를 기록한 뒤 탭을 정리하고 다음 역할로 이동한다. |
| [Q02](../../src/orchestration/plain-sequential-query.js#L1072) | `role.state==="RESPONSE_SAVED"` 진입 | 블록의 첫 호출은 `web.inspectDelivery()`. `delivery.lastAcknowledgedDelivery`를 `ackReceipt`로 읽는다. |
| [Q03](../../src/orchestration/plain-sequential-query.js#L1074) | `ackReceipt?.deliveryId===role.turnId`, `sessionId===role.sessionId`, `runId===runId`, `conversationUrl===role.binding?.conversationUrl` 모두 일치 | `role.state="ACK_CONFIRMED"` → `saveRun` → `record(ACK_CONFIRMED_RECOVERED)` → `cleanupAcknowledgedRoleTab` → `continue`. `acknowledgeDelivery`와 `submitTurn`은 호출하지 않는다. |
| [Q04](../../src/orchestration/plain-sequential-query.js#L1083) | `heldAck = role.queryObservation?.status==="HELD"` | 재결속 생략. `acknowledgeDelivery`의 `expected`는 `{...role.binding,promptApproval:{...role.appliedPromptApproval,captureId:role.browserReceipt.captureId}}` |
| [Q05](../../src/orchestration/plain-sequential-query.js#L1084) | `!heldAck`이며 7.4.2절의 `exactAck` 조건 전부 충족 | 재결속 생략. `acknowledgeDelivery({turnId:role.turnId,expected:role.binding})` |
| [Q06](../../src/orchestration/plain-sequential-query.js#L1097) | `!heldAck && !exactAck` | `await bindSavedRole(run,role)` → `web.acknowledgeDelivery({turnId:role.turnId})`. 요청에 `expected` 키를 추가하지 않는다. |
| [Q07](../../src/orchestration/plain-sequential-query.js#L1102) | `ack?.currentDeliveryId!==null` 또는 `ack.runId!==runId` 또는 `ack.sessionId!==role.sessionId` 또는 `ack.conversationUrl!==role.binding.conversationUrl` | `run.status=run.state="RECOVERY_REQUIRED"`, `role.recovery="ACK_UNCONFIRMED"` → `saveRun` → `return run`. 확인 메서드와 이후 역할은 실행하지 않는다. |
| [Q08](../../src/orchestration/plain-sequential-query.js#L1107) | Q07의 네 불일치 조건이 모두 거짓 | `await web.confirmDeliveryAcknowledgement?.({turnId:role.turnId,sessionId:role.sessionId,runId,conversationUrl:role.binding.conversationUrl})` → `role.state="ACK_CONFIRMED"` → `saveRun` → `record(ACK_CONFIRMED)` → 역할 탭 정리. 역할 반복 종료 후 `run.status=run.state="COMPLETED"`, `completedAt` 저장 → `RUN_COMPLETED` |

## Q05 · exactAck 대조식

`completed = delivery.completedDelivery`. `receipt`는 `completed.rawText`가 존재하고 `role.response`와 정확히 일치할 때 `responseReceipt(completed)`로 산출한다.

| 판정 대상 | 모두 충족해야 하는 조건 |
|---|---|
| 보류·증거 | `!heldAck`, `receipt` 존재, `receipt.captureId===role.browserReceipt?.captureId` |
| 매니페스트·본문 | `receipt.manifestSha256` 존재, 저장된 `browserReceipt.manifestSha256` 일치, `receipt.response.sha256===role.browserReceipt.response?.sha256` |
| 전달 슬롯 | `completed.turnId===role.turnId`, `delivery.currentDeliveryId===role.turnId`, `delivery.extensionBusy===false` |
| 세션 소유권 | `delivery.sessionId===role.sessionId`, `delivery.runId===runId`. `role.binding.bindingStatus==="BOUND"`이며 세션·Run 일치 |
| 문서 소유권 | `runId`, `sessionId`, `conversationUrl`, `conversationId`, `documentId`, `tabId`, `frameId`별로 `role.binding[key]!=null`이고 `delivery[key]`와 `completed.binding[key]`가 모두 그 값과 일치 |

`SUBMITTING`에서 먼저 발견한 기존 ACK의 대조식은 Q01이다. 저장 상태에서 읽은 기존 ACK는 Q03을 적용한다. Q04~Q06은 새 질의 제출 없이 저장 응답의 전달을 확인한다. 호출 중 예외는 `resumeLocked`의 catch에서 `run.error=error.code ?? "QUERY_FAILED"`를 저장하고 `RUN_RECOVERY_REQUIRED`를 기록하는 경로로 전달된다.
