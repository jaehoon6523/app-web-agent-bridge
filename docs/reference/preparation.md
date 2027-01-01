---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 준비와 Plain 워크플로

[명세 홈](../bridge-implementation/README.md)



## 준비 합의와 변경 작업 생성

| 요청 | 입력과 제약 | 호출 · 출력 |
|---|---|---|
| `POST /api/preparations` | `requestId:string`, `objective:string`, `conversationUrl:string`, `targetRoot:string`. `reviewers`, `followUpRunId`, `acceptPlainTextDiscussion`, `plainTextAdvisory`, `structuredCodeChange`, `reuseProjectConversation` 검증 | `preparation.start` → `assertStart` → `realpathSync` → `reserve` → 202 |
| `POST /api/preparations/:id/reply` | `req.params.id`가 본문의 `preparationId`에 우선. `expectedVersion`, `content:string`, `requestId` | `preparation.reply` → `checkVersion` → `reserve` → 202 |
| `POST /api/preparations/:id/approve` | 현재 준비 ID와 버전, 승인 가능 상태, 대상 프로젝트 | `preparation.approve` → `approveRun` → `{runId}`. 이미 `resultingRunId`가 있으면 기존 ID 반환 |
| `POST /api/preparations/:id/cancel` | `requestId`, 준비 ID, 현재 상태 | 활성 전달은 `cancelRequestedAt`에 취소 요청 시각을 기록한다. 종료 가능하면 `lifecycle="ABANDONED"` 및 탭 정리 |
| `POST /api/preparations/:id/discard` | `requestId`, `preparationId`, `deliveryId`, `expectedVersion`. 일반 분기는 `unresolvedResultConfirmed:true`, `noAutomaticResendConfirmed:true`, `reason.trim().length ≥ 3` | `preparation.discard` → 활성 전달과 실측 결과 대조. `abandonInvalidResponseConfirmed===true`에서 별도 폐기 검증 |
| `POST /api/preparations/web` | `command` ∈ `web.inspect`, `web.focus`, `web.stop`, `web.reconcile`, `web.rebind` | `PreparationService.execute(command,input)` → `webCommand` |
| `POST /api/preparations/tab-focus` | `req.body ?? {}` | `focusCandidateTab` → 결과. 실패 시 409, `TAB_FOCUS_STALE`에서 실행 완료와 현재 적용 가능 여부 구분 |
| `GET /api/project` | 없음 | `projectSettings.snapshot()` 및 기본 작업 루트·실행 설정 |
| `POST /api/project/folder` | 서버 로컬 폴더 선택 | [src/repository/folder-picker.js](modules/src/repository/folder-picker.js.md) → [src/repository/folder-picker.cs](../../src/repository/folder-picker.cs) |

`preparation.start`는 비어 있지 않은 목표와 `https://chatgpt.com/` 또는 `https://chatgpt.com/c/<id>`를 받는다. `plainTextAdvisory`는 시작 URL과 `reuseProjectConversation !== true` 조건을 적용한다. `targetRoot`는 절대 경로이며 실제 경로를 구한다. 승인 시 [src/server.js](modules/src/server.js.md)의 `approve` 콜백이 `GitChangeWorkspace.prepareTarget`을 호출하고 다음 설정을 `projectSettings.save`에 전달한다.

~~~text
projectId        = context.preparationId
requirementsId   = projectId + "-requirements"
revision         = String(context.version)
authority        = "REQUIREMENTS_JSON"
requirementId    = "R" + (index + 1)
item             = {requirementId, statement, acceptanceCriteria, required:true,
                    sourceRefs:[], verificationMethod:{kinds:["CODE_SNAPSHOT"], description}}
reviewers        = context.reviewers ?? auditSettings.project?.reviewers ?? defaultReviewerConfiguration()
verifications    = []
policy           = {maxIterations:3, maxEvidenceRounds:3, maxFormatRepairs:2,
                    totalTimeoutMs:1800000, turnTimeoutMs:600000}
~~~

## 준비 문맥과 요청 영수증

| 경계 | 쓰기 및 반환 계약 |
|---|---|
| 식별자 | `req.params.id`가 있으면 `req.body.preparationId`를 덮어쓴다. |
| 요청 접수 | `{hash,status:"PROCESSING",result:null,error:null}`를 기록한 뒤 `dispatch`를 호출한다. 이전 요청의 상태와 해시를 비교해 중복 실행을 판정한다. |
| 작업 저장 | `AuditProjectSettings`의 `audit-project.json`과 준비 상태의 `preparations.sqlite`. 설정은 `projectSettings.save(project,projectSettings.snapshot().version)`에서 저장한다. |
| HTTP 성공 | `preparation.start`와 `preparation.reply`는 202, 그 외 `preparationRoute` 명령은 200. `preparation.cancel` 결과가 `ACTIVE`면 응답 종료 후 `scheduleAutoAck`를 등록한다. |
| 이전 경로 | `/api/project/prepare`, `/api/project/proposal`, `/api/project/proposal/session`의 모든 메서드와 `PUT /api/project`는 인증 후 410 `PREPARATION_API_REQUIRED` |

<a id="approval-flow"></a>

## A04 · 승인 권한과 예약 Run의 귀속

| 순서 | 처리기 | 조건 → 갱신 |
|---|---|---|
| 1 | [PreparationService.dispatch](../../src/orchestration/preparation-service.js#L359) | 기존 `resultingRunId` 반환 분기 이후 새 승인은 `assertStart(context.conversationUrl,{targetRoot:context.targetRoot})` → `checkVersion(context,input.expectedVersion)` → `capabilities().includes("preparation.approve")` → `checkTarget?.(context.targetRoot)` 순서로 검사한다. |
| 2 | `PreparationService` | `context.state="APPROVING"`, `context.agreement.status="APPROVED"`, `context.reservedRunId ??= "code_"+randomUUID()` → `touch(context)` → `approveRun(structuredClone(context))` |
| 3 | [서버의 approve 콜백](../../src/server.js#L412) | `live.codeChanges`, `readyForDiscussion`, `dashboard.preparationBlocked(live,{targetRoot})` 검사 → `GitChangeWorkspace.prepareTarget` → `projectSettings.save(project,projectSettings.snapshot().version)` → `live.codeChanges.project=structuredClone(auditSettings.project)` |
| 4 | [CodeChangeService.startPrepared](../../src/orchestration/code-change-service.js#L290) | `preparation.agreement.status==="APPROVED"` 및 `preparation.reservedRunId` 확인 → `get(reservedRunId)`. 기존 Run의 `preparationId`가 일치하면 `{runId:existing.runId,status:"ACCEPTED"}`를 반환한다. 불일치하면 예외를 던진다. |
| 5 | `start(input,preparation)` | 종료·대상 작업·미해결 검토 전달을 검사한다. `validateAuditProject(this.project)`, 요구사항 식별자·revision·hash, 정확한 ChatGPT 대화 URL 및 ID를 대조한다. `GitChangeWorkspace.preflight(project.targetRoot)` 후 `preparation?.reservedRunId`를 사용해 `CREATED`를 저장한다. |
| 6 | `PreparationService` | 승인 성공 시 `repository`, `resultingRunId`, `stage="WORK"`, `lifecycle="COMPLETED"` 저장. 예외 후 `findRun(context.reservedRunId)`로 Run을 찾으면 ID를 연결하고 완료한다. 없으면 `state="FAILED"`, `error.code ?? "APPROVAL_FAILED"`를 저장한 뒤 원예외를 다시 던진다. |

## Plain 작업 계약

| 진입점 | 입력 | 반환 및 연결 |
|---|---|---|
| `POST /api/plain-sequential-query` | `requestId`는 `/^[a-f0-9-]{36}$/u`, `question:string` 1–12000자, `evidence:string` 1–512000자. 공백만 있는 입력 거부 | `createPlainSequentialQuery`의 `findByRequestId`, `create`, `resume`. 202 `{run,duplicate}` |
| `GET /api/plain-sequential-query` | `runId:string` | `reader.get` → 200 `{run}`, 누락 400, 미발견 404 |
| `inspect-prompt`, `approve-prompt` | `:runId`, 본문 검토 대상·확인값 | `queries.get("CHATGPT_WEB")`의 `inspectPrompt` 및 `approve` |
| `resume` | 저장된 `provider`, `runId`, `rebind?` | `resume(runId,rebindRequest)` → 202. 기존 Run의 역할별 상태에서 분기 |
| `POST /api/plain-worker-loop` | `provider`, `objective`, `blindAudit`, `targetRoot`, `reviewerOrder`, `expectedDiffBytes`, `expectedDiffSha256`, `coverageContract`, `diffMode`, `sourceRunId`, `sourceFiles`, `independentOnly`, `todoTasks`, `requestId`, `startTabs` | `validatePlainStartTabs`, 공급자·작업 상호 배제, 격리 입력 및 Diff 재사용 검사 → 202 `{run}` |
| `GET /api/plain-worker-loop` | 선택 `runId` | `listPlainRuns`, 선택 Run 이력, 가용 동작·증거 |
| `cross-review` | `runId`, `startTab` 및 원본 검토 자료 | `readPlainCrossReviewSource` → `runPlainCrossReview` |
| `critic-continuation` | `runId`, `judgeTurnId`, `independent=false`, `startTab` | 확인된 Judge 체크포인트 → `runPlainCriticContinuation` |
| `initial-judge-recovery` | `runId`, `failedJudgeTurnId`, `startTab`, `coverageContract` | 최초 Judge 전송 경계와 기존 Diff 검증 → `runInitialJudgeRecovery` |
| `judge-continuation` | `runId`, `turnId`, `startTab` | Critic 체크포인트 → `runPlainJudgeContinuation` |
| `retry-seed-only-todo` | `runId`, 목표, 시작 탭, 공급자 일치 조건 | 저장된 시드와 시도 이력 대조 후 재개 |
| `GET …/:runId/todos` | `isTodoRunId(runId)` | `inspectPlainTodoLedger` 결과 |
| `POST …/:runId/todos` | `{command:"SEED",candidate,todos}` 또는 `{command:"ASSIGN",todoId,expectedRevision,expectedHeadHash}`. 정확한 키만 허용 | `seedPlainTodoLedger` → 201 `{ledger}`, `assignPlainTodo` → 200 `{ledger}` |

`createPlainTodoExecution`은 새 표준 Worker 작업에서 호출된다. `todoTasks`와 `reusedDiff`, `independentOnly` 또는 `CRITIC_INDEPENDENT_FIRST`를 함께 전달하면 `TODO_LIVE_RUN_INVALID`가 발생한다. `blindInput`은 로컬 Worker, 독립 선검토 순서, `manifest.utf8Bytes`와 `manifest.sha256`의 일치를 요구한다. 저장 Worker, 커버리지 계약, TODO 실행과 동시 사용하면 `BLIND_INPUT_MISMATCH`가 발생한다.
