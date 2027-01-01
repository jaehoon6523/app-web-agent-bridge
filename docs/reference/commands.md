---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 명령과 Git 적용

[명세 홈](../bridge-implementation/README.md)

[명령 입력 JSON Schema](../contracts/schemas/dashboard-command.json) · [코드 적용 JSON Schema](../contracts/schemas/code-apply.json)

<a id="command-responses"></a>

## HTTP 및 명령

- `express.json({limit:"1mb"})`이 JSON 본문을 해석한다. `/api/commands`는 `type`과 `requestId`가 문자열인지 검사한다. `executeDurable`은 공백 제거 전 길이가 1–200인 `requestId`를 요구한다.
- `payload`의 기본값은 `{}`다. `DashboardController.execute`는 `null`, 배열, 객체 이외의 값을 거절한다. 아래는 명령 본문의 JSON Schema 표현이다.

~~~json
{
  "type": "object",
  "required": ["type", "requestId"],
  "properties": {
    "type": {"type": "string"},
    "requestId": {"type": "string", "minLength": 1, "maxLength": 200},
    "payload": {"type": "object", "default": {}}
  }
}
~~~

| 구간 | HTTP | 응답 객체 |
|---|---|---|
| 명령 결과 | 200 | `{type:"command.result", requestId, payload}` |
| 명령 catch · `RUN_VERSION_CONFLICT` 또는 `RUN_BUSY` | 409 | `{type:"command.error", requestId:req.body?.requestId, payload:{message:redactForEvidence(error.message),code:error.code &#124;&#124; "COMMAND_FAILED"}}` |
| 명령 catch · 그 밖의 예외 | 400 | `{type:"command.error", requestId:req.body?.requestId, payload:{message:redactForEvidence(error.message),code:error.code &#124;&#124; "COMMAND_FAILED"}}` |
| C01 메모리 ID 충돌 | 409 | `{error:"requestId was already used for a different command."}` |
| 명령 본문 type·requestId 검사 실패 또는 메모리 영수증 포화 | 400 · 429 | `{error:string}` |
| 상태 | 200 | `dashboard.snapshot(runId, …, targetRoot)` → `service.project(baseSnapshot,{runId,start})` → `snapshot` |
| 상태 영수증 | 200 | `requestId`가 문자열이면 `snapshot.requestResult`에 준비 영수증을 우선 투영한다. `NOT_FOUND`일 때 런타임과 명령 저장소에서 `UNAVAILABLE`, `FAILED`, `COMPLETED`, `PROCESSING`을 판정한다. |
| 상태 조회 실패 | 503 | `{error:redactForEvidence(error.message)}` |
| 경로별 직접 응답 | [HTTP 등록 계약](../bridge-implementation/http.md) | `res.json`, `res.status`, `res.send` 및 위임 처리기의 반환식을 적용한다. |

<a id="command-fields"></a>

## Code Change 명령과 저장 레코드 대응

[명령 접수](../../src/dashboard-routes.js#L477) → [executeDurable](../../src/orchestration/dashboard-controller.js#L374) → [CodeChangeService.command](../../src/orchestration/code-change-service.js#L623) → [승인 식별자 검사](../../src/orchestration/code-change-service.js#L1028).

| 입력 | 최초 `code.apply`의 검사 대상 | `APPLIED` Run과 `INTENT` 영수증이 남은 경우의 진단 |
|---|---|---|
| `command.requestId` | 1~200자 문자열. 메모리 `commandReceipts`의 `requestHash=canonicalJson(req.body)`, `store.receipt(requestId)`의 `request_hash=sha256CanonicalJson(command)` | 기존 요청 해시가 다르면 `RUN_VERSION_CONFLICT`. 진행 중 작업이 있으면 그 결과를 공유한다. |
| `payload.runId` | `live.codeChanges.get(payload.runId)`로 작업 선택. `beginCommand`에 Run ID를 저장한다. | 비어 있지 않은 문자열이며 `existing.run_id`, `run.runId`, `candidate.runId`, `observation.runId`와 일치 |
| `payload.expectedVersion` | `run.version`과 엄격 비교. Run 부재 또는 불일치 시 `RUN_VERSION_CONFLICT` | 원명령 해시에 포함된다. 미완료 영수증 분기는 최초 실행의 버전 검사를 다시 호출하지 않는다. |
| `payload.candidateId` | `run.candidate.candidateId` | `candidate.candidateId`, `application.candidateId` |
| `payload.reviewId` | `run.reviews.at(-1).reviewId` | 마지막 `review.reviewId`, `application.reviewId` |
| `payload.artifactHash` | `run.capture.artifact.sha256` | `capture.artifact.sha256`, `candidate.patchHash` |
| `payload.baseCommit` | `run.baseCommit` | `run.baseCommit`, `capture.baseCommit`, `candidate.baseCommit`, `application.baseCommit` |

진단의 `bound(value,...others)`는 마지막 네 입력이 각각 비어 있지 않은 문자열이고 해당 행의 비교값과 모두 같은지 검사한다. `run.stage`와 `application.status`가 모두 `APPLIED`여야 진단용 `reconcile(run)`을 호출한다.

## 5. 기능별 인터페이스 및 파라미터

| 계약 | 식별 키 |
|---|---|
| [5.1 HTTP 처리기](../bridge-implementation/http.md) | 메서드, 경로, 등록 순서 |
| [5.2 시작점](../bridge-implementation/entrypoints.md) | npm 명령, 확장 manifest, DOM ID |
| [5.3 명령](../bridge-implementation/commands.md) | type, payload, 브라우저 호출식 |
| [5.4 네이티브 경계](../bridge-implementation/native.md) | 시작 스크립트, 폴더 선택, 설치 및 검증 프로세스 |

## DashboardController · CodeChangeService

명령 처리기와 대조할 분기는 [C01~C06](#apply-trace)이다. Worker·리뷰어 선택 규칙은 [D04·D05](../explanation/architecture.md#runtime-dispatch)를 따른다.


`executeDurable(command)` → `execute({type,payload = {}})`. `state.get`는 `snapshot`을 호출한다. `live.codeChanges?.get(payload.runId)`가 있으면 코드 변경 명령으로 전달한다. 삭제에서는 버전별 산출물 참조를 수집하고 두 저장소의 잔존 참조와 비교한다. Discussion 명령은 `live.store.getRun(payload.runId)`와 `payload.expectedVersion`을 대조한다.

| 처리 범위 | type | 입력 · 조건 → 호출 |
|---|---|---|
| 공통 | `state.get` | `runId?` → `snapshot(payload.runId ?? null)` |
| 내부 시작 | `run.start` | `expectedVersion:0`. `CODE_CHANGE` 또는 mode 생략 시 `live.codeChanges.start`. `DISCUSSION`은 `objective`, 정확한 `conversationUrl`, 정책을 `provisionRun`에 전달 |
| Discussion | `run.pause`, `run.resume`, `run.stop` | `{runId,expectedVersion}` → `runService`. 재개 시 필요한 세션을 `restorePendingRun`으로 복원 |
| Discussion | `run.interrupt`, `run.steer` | `actor`, `turnId`가 활성 세션과 일치. `run.steer`는 `CODEX_AGENT`와 비어 있지 않은 `text` 필요 |
| Discussion | `web.session.focus`, `web.session.rebind` | `sessionId` 및 transport의 Run 결속 확인 → `webSession.resume({binding,focus})` |
| 공통 | `run.delete`, `evidence.export` | 삭제 가능 조건 및 참조 확인. 토론은 제안 산출물, 코드 변경은 `historyProof` 포함 |
| Code Change | `run.archive`, `run.unarchive`, `run.stop`, `run.retry`, `run.abandon`, `run.reconcile` | `runId`, `expectedVersion`, 단계별 작업·리뷰·중지 조건 → `CodeChangeService.command` |
| Code Change | `evidence.get` | `evidenceId`, 선택 `patchPath`, `startLine`, `endLine`. 기본 시작 1, 기본 끝 `start + 199`. 변경 파일 소속 검사 |
| Code Change | `run.note.add` | `kind ∈ {NOTE,DECISION}`, `text`는 trim 결과가 비어 있지 않고 원본 길이 ≤4000 |
| Code Change | `code.worker.intervene` | `kind ∈ {GUIDANCE,QUESTION}`, `text`. `REQUIREMENTS_CHANGE`는 `INTERVENTION_REQUIRES_NEW_PREPARATION` |
| Code Change | `code.review.rebind` | `role ∈ {JUDGE,CRITIC}`, `selectedTabId` 안전 정수, 역할별 후보 및 기존 대화 일치 |
| Code Change | `code.review.discuss`, `code.review.discuss.discard`, `code.review.retry` | 검토 대화 생성·폐기, 보류 검토 재개. `canResumeAcknowledgedReview` 및 `criticReviewContinuation`을 분리 판정 |
| Code Change | `code.decision.reply` | `HOLD` 및 `USER_DECISION_REQUIRED`. `responses:[{requestItemId,answer}]`는 미결 질문 1–20개에 각각 한 번 대응. 각 답은 비공백 문자열, 길이 ≤4000 |
| Code Change | `code.apply` | `runId`, `expectedVersion`, `candidateId`, `reviewId`, `artifactHash`, `baseCommit` → `assertApprovalCandidate` → `GitChangeWorkspace.apply` |

<a id="apply-trace"></a>

## C01~C06 · 코드 적용 처리 순서

~~~mermaid
sequenceDiagram
    participant H as HTTP 처리기
    participant D as DashboardController
    participant S as CodeChangeStore
    participant G as GitChangeWorkspace
    H->>D: executeDurable · code.apply
    D->>S: receipt(requestId)
    alt 신규 실행
        D->>S: beginCommand · INTENT
        D->>D: 버전과 승인 식별자 대조
        D->>S: APPLYING
        D->>G: apply
        D->>S: 적용 결과 또는 복구 상태
        D->>S: finishCommand · COMPLETED
    else 재접수된 미완료 영수증
        D-->>H: RECOVERY_REQUIRED
    end
    H-->>H: command.result / command.error
    H->>S: GET /api/state의 대체 영수증 조회
~~~

| ID | 호출자 → 처리기 | 순서 · 결과 |
|---|---|---|
| C01 | [registerDashboardRoutes](../../src/dashboard-routes.js#L477) | 검사 후 `canonicalJson(req.body)`를 비교한다. 기존 ID·다른 본문은 409. 동일 본문은 보관한 `receipt.result`를 기다린다. 신규 요청에서 256개 이상이면 첫 완료 항목을 제거하고, 완료 항목이 없으면 429. `finally`가 `receipt.completed=true`를 설정한다. |
| C02 | [DashboardController.executeDurable](../../src/orchestration/dashboard-controller.js#L374) | `requestId` → 런타임·저장소 → `sha256CanonicalJson` → 저장 해시 충돌 검사 → `#receipts` 진행 중 결과 → 기존 완료 결과·오류 복원 또는 미완료 거절 → 신규 `beginCommand`. `finally`에서 진행 중 항목 제거 |
| C03 | [CodeChangeService.command](../../src/orchestration/code-change-service.js#L623) | `this.get(payload.runId)` → `run.version===payload.expectedVersion` → `AWAITING_APPLY` 및 `!this.jobs.has(run.runId) && !run.stopRequested` → `assertApprovalCandidate(run)` → 4.4절의 후보·검토·해시·커밋 순 대조 |
| C03 | [assertApprovalCandidate](../../src/orchestration/code-change-service.js#L536) | 매니페스트를 읽어 `schemaVersion===3`, 최종 검토·감사 `PASS`, 후보·캡처·요구사항·감사 매니페스트 일치, 두 역할 `JUDGE`·`CRITIC`과 독립 검토 권한을 검증한다. 해당 후보의 증거를 검증하고 `evaluateCodeReview(...).decision==="PASS"`를 요구한다. |
| C04 | [GitChangeWorkspace.apply](../../src/repository/git-change-workspace.js#L273) | 대상 HEAD와 `baseCommit` 일치, clean, 저장 패치와 Git 후보 트리의 binary diff 일치 검사. 동일 트리·빈 패치·`capture.unchanged`면 `unchanged:true` 반환. 변경이 있으면 `git apply --check --index --binary -` → HEAD·clean 재검사 → `git apply --index --binary -` → `git write-tree`와 `candidateTree` 대조 |
| C05 | [Run 갱신](../../src/orchestration/code-change-service.js#L1035) · [영수증 갱신](../../src/persistence/code-change-store.js#L319) | `store.save`로 이력을 저장하고 `finishCommand`가 별도로 `INTENT → COMPLETED`를 기록한다. `workspace.apply` 및 `APPLIED` 저장은 같은 try 범위다. 영수증 쓰기는 그 바깥에서 실행된다. |
| C06 | [상태 투영](../../src/dashboard-routes.js#L581) | `service.receipt(requestId)`가 `NOT_FOUND`이면 `runtimeAvailability.ready===false`에서 `UNAVAILABLE`, 그 외 명령 영수증 조회. 존재하면 각각 `PROCESSING`, `COMPLETED`, `FAILED`로 투영한다. 두 영수증 모두 없으면 `NOT_FOUND`를 유지한다. |

<a id="apply-recovery"></a>

## C04·C05 · 중단 지점별 저장값과 후속 처리

[Run 단계 저장](../../src/orchestration/code-change-service.js#L1035), [대상 Git 반영](../../src/repository/git-change-workspace.js#L273), [명령 영수증 저장](../../src/orchestration/dashboard-controller.js#L415)은 순차 호출이다. 아래 표의 상태는 각 저장이 성공한 직후의 값이다. 프로세스 중단 시 응답은 미확정이다. HTTP 열은 살아 있는 처리기가 결과를 반환하는 경우에 적용한다.

| 중단 지점 | `run.stage` | `application.status` | 명령 영수증 | HTTP · 후속 판정 |
|---|---|---|---|---|
| ① `beginCommand` 직후 | 기존 단계 | 기존 값 | `INTENT` | 처리 중 동일 명령은 진행 중 결과를 공유한다. 프로세스 재시작 후 미완료 영수증을 다시 읽으면 400 `RECOVERY_REQUIRED` |
| ② `workspace.apply` 직전 | `APPLYING` | `APPLYING` | `INTENT` | 승인 대상 식별자와 `applicationId`가 저장된 시점이다. `run.reconcile`에서 실제 대상 상태를 조회한다. |
| ③ `apply` 또는 성공 상태 저장의 예외 | catch의 `update` 성공 시 `RECOVERY_REQUIRED` | `UNCERTAIN` | 오류 기록 전 `INTENT` → 오류 기록 성공 시 `COMPLETED` | 예외를 다시 던진다. 일반 오류는 400, `RUN_VERSION_CONFLICT`·`RUN_BUSY`는 409. 복구 상태 쓰기도 실패할 경우 마지막 저장 버전을 조회한다. |
| ④ Run 저장 성공 후 `finishCommand` 실패 | `APPLIED` | `APPLIED` | `INTENT` | 최초 실패는 쓰기 예외를 전달한다. HTTP 메모리 결과가 사라진 뒤 같은 원명령을 재접수하면 400 `RECOVERY_REQUIRED`로 거절한다. `workspace.apply` 재호출 0회. V03 |
| ⑤ `finishCommand` 성공 | 성공 시 `APPLIED`. 거절·예외는 해당 분기의 마지막 단계 | 성공 시 `APPLIED`. 적용 전 거절은 기존 값 | `COMPLETED` + `result_json` | 저장한 `payload`는 200. 저장한 `error`는 원래 오류 코드로 다시 거절한다. 상태 조회는 `FAILED`로 투영한다. |

**④의 진단 분기** — [executeDurable](../../src/orchestration/dashboard-controller.js#L387)이 4.4절의 식별자를 대조한 뒤 `reconcile(run)`의 읽기 전용 관측값을 검사한다. 진단은 다음 조건을 모두 만족할 때만 오류 메시지에 대상 상태를 포함한다.

| 관측 대상 | 조건 |
|---|---|
| `observation` | `runId===payload.runId`, `readOnly===true` |
| `source==="target"` | 정확히 1건, `head`는 소문자 16진수 40자리 또는 64자리, `typeof clean==="boolean"`, `state!=="UNAVAILABLE"` |
| `source==="application"` | 정확히 1건, `state`가 `APPLIED`, `NOT_APPLIED`, `AMBIGUOUS` 중 하나 |
| 관측 불가·식별자 불일치·조회 예외 | 대상 상태를 생략한 공통 `RECOVERY_REQUIRED` 오류 |

`run.reconcile`은 별도의 명령 유형이고 내부 진단은 `CodeChangeService.reconcile(run)`을 직접 호출한다. `targetState==="NOT_APPLIED"`도 원명령의 자동 재실행으로 이어지지 않는다.

## 영수증과 동시성

동일 명령의 검사 순서는 [C01·C02](#command-replay), 적용 후 상태 조회는 [C06](#apply-trace), 직접 검증값은 [V03·V04](verification.md#verification-ledger)에 대응한다.


| 경계 | 충돌·복구 조건 | 결과 |
|---|---|---|
| HTTP `commandReceipts` | 같은 `requestId`의 `canonicalJson(req.body)` 비교 | 다른 내용 409. 진행 중 동일 요청은 Promise 공유. 256개에서 첫 완료 항목 제거, 제거할 항목이 없으면 429 |
| `DashboardController.executeDurable` | `sha256CanonicalJson(command)`와 `request_hash` 대조 → `beginCommand` → `execute` → `finishCommand` | `COMPLETED`면 저장된 결과·오류를 복원. 미완료는 `RECOVERY_REQUIRED` |
| 준비 | `PreparationService.execute`에서 ID 및 이전 영수증 확인 | `saveReceipt`로 처리 상태 기록. 완료 결과 복사 또는 `FAILED` 저장 |
| 버전 | `payload.expectedVersion`과 Run의 `version` 비교, 준비는 `checkVersion` | 오래된 변경 요청은 거절 |
| 세션 | `webOperationBusy`, `requireDashboardMutation`, `requireCriticContinuationMutation` | 갱신, 준비, 자동 ACK, Plain 작업, 복구, 페어링, 미완료 요청 및 리뷰 세션 경합 조건을 각 경로에서 검사 |
| 삭제 | `run.delete`, `listArtifactHashes`, `store.history`, `removeIfUnreferenced`, `removePrivateResponseIfUnreferenced` | 삭제 후보와 남은 Run·버전의 참조 해시를 대조 |
| 이력 | `CodeChangeStore`, `verification:"background"`, `busyTimeoutMs:0` | 초기화 중 이력 검증을 별도 Worker로 실행. 자원 종료 실패의 소유자와 단계는 [src/persistence/resource-closure.js](modules/src/persistence/resource-closure.js.md)에 연결 |

<a id="command-replay"></a>

## C01·C02 · 같은 requestId의 분기 우선순위

| 순번 | 검사 위치 | 조건 | 호출자에게 전달되는 결과 |
|---|---|---|---|
| 1 | HTTP `commandReceipts` | 같은 키, `canonicalJson(req.body)` 다름 | 409 `{error:"requestId was already used for a different command."}`. `executeDurable` 진입 전 종료 |
| 2 | HTTP `commandReceipts` | 같은 키, 같은 본문 | `receipt.result`를 기다린다. 완료된 거절 Promise도 메모리에서 재사용한다. |
| 3 | `executeDurable` | 저장된 `request_hash`와 새 `sha256CanonicalJson(command)` 불일치 | `RUN_VERSION_CONFLICT` → HTTP 409 `command.error` |
| 4 | `#receipts` | 동일 ID의 처리 Promise 존재 | 기존 처리 결과를 기다린다. V04에서 `execute` 1회, `finishCommand` 1회를 대조한다. |
| 5 | 저장 영수증 | `COMPLETED` | `JSON.parse(String(existing.result_json))` → 저장 오류 거절 또는 `publicCodeChange(result.payload)` |
| 6 | 저장 영수증 | `status!=="COMPLETED"` | 7.2.1절의 진단 후 같은 요청의 재실행을 거절한다. |
| 7 | 신규 | 기존 처리 없음 | `beginCommand → execute → finishCommand → #receipts.delete` |

서버의 `commandReceipts`와 컨트롤러의 `#receipts`는 서로 다른 Map이다. 프로세스가 재시작되면 `store.receipt`가 명령 실행 여부를 판정하는 근거가 된다.

## 8. 오류 코드 및 예외 처리
