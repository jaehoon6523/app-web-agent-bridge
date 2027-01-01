---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: explanation
---

# 아키텍처

[명세 홈](../bridge-implementation/README.md)

| arc42 관점 | 구현 문서 |
|---|---|
| 목표·제약 | 로컬 Bridge · Node.js ≥22.5 · Chrome ≥116 · MV3 |
| 컨텍스트·전략 | 아래 연결도와 HTTP·WebSocket·JSONL의 역할 |
| 빌딩 블록·런타임 | 아래 조립 표 및 [런타임 흐름](runtime.md) |
| 배포·공통 정책 | [기동과 도구](../reference/operations.md) · [인증](../reference/security.md) |
| 결정·품질·용어 | [ADR](../adr/README.md) · [검증 원장](../reference/verification.md) · [용어집](../reference/glossary.md) |

컨테이너의 시스템 경계와 연결 관계는 [Structurizr DSL](workspace.dsl)에도 제공한다.

## 진입점과 조립 구조

~~~mermaid
flowchart LR
    U["로컬 사용자"] --> UI["대시보드"]
    UI -->|HTTP| B["Bridge · Node.js"]
    B -->|WebSocket v2| E["Chrome MV3 확장"]
    E --> P["공급자 탭 · DOM"]
    B -->|JSONL| C["Codex app-server / Worker CLI"]
    B --> S[("SQLite")]
    B --> A[("ArtifactStore")]
    B --> G["Git worktree · 적용 대상"]
~~~

## 모듈 및 함수 참조

[의존·역참조 모듈](../bridge-implementation/modules.md)과 [호출 함수별 모듈 경계](../bridge-implementation/calls.md)를 등록·주입·전송 관계와 함께 읽는다.

<a id="feature-map"></a>

## 기능군별 호출 경계

각 행을 진입점, 입력, 호출, 상태·저장, 종료·복구, 검증 순으로 읽는다. 검증 열의 V 번호는 [분기별 검증 원장](../reference/verification.md#verification-ledger)에 대응한다. **정적**은 구현식에서 대조한 조건이다.

| ID · 기능 | 진입점 | 입력 | 호출 | 상태·저장 | 종료·복구 | 검증 |
|---|---|---|---|---|---|---|
| [F01 서버·화면](../flows/F01.md) | `main`, `dashboard-bootstrap.js` | `loadConfig`, Origin, Bearer | `createBridgeServer → listen → /api/dashboard/session → /api/state` | `browserSession`, `dashboard.snapshot → service.project` | `res.json(snapshot)`, `close` | V01 · 인증·명령 차단 |
| [F02 준비·합의](../flows/F02.md) | `POST /api/preparations`, `:id/approve` | `objective`, `conversationUrl`, `targetRoot`, `expectedVersion` | `PreparationService.execute → dispatch → approveRun → startPrepared` | `reservedRunId`, 프로젝트 버전, `resultingRunId` | `{runId}`, 승인 실패 시 예약 ID 조회 | A04 · 정적 · 기존 Run 귀속 |
| [F03 Discussion](../flows/F03.md) | 내부 `run.start` · `run.resume` | `objective`, 정책, 대화 URL, `runId` | `provisionRun / restorePendingRun → dispatchUntilSettled → submitTurn` | Actor 세션, Turn 입력, 전달 시도, 응답·이벤트 | 합의, 사용자 개입, 복구 대기, 종결 | D02 · 정적 · 외부 세션 일치 |
| [F04 Code Change](../flows/F04.md) | `startPrepared` · `POST /api/commands` | 목표·요구사항, `expectedVersion`, 후보 승인값 | Worker → `capture` → 검증 → `auditCandidate` → `code.apply` | `run.stage`, `application.status`, 명령 영수증 | `APPLIED`, `run.reconcile`, `RECOVERY_REQUIRED` | V02~V04 |
| [F05 Plain Worker·TODO](../flows/F05.md) | `POST /api/plain-worker-loop`, `:runId/todos` | `objective`, `reviewerOrder`, `todoTasks`, 시작 탭 | `runPlainWorkerLoop → runPlainRoleLoop`, TODO 판정·배정 | Diff, `transcript.jsonl`, TODO revision·head 해시 | 후속 Worker, 독립 검토 반환, 체크포인트 재개 | 정적 · [역할별 분기](../bridge-implementation/contracts/src-orchestration.md) |
| [F06 순차 질의](../flows/F06.md) | `POST /api/plain-sequential-query`, `:runId/resume` | `requestId`, `question`, `evidence`, 선택적 `rebind` | `create → resume → resumeLocked`, CRITIC → JUDGE | `run.json`, `transcript.jsonl`, 역할별 응답·영수증 | `COMPLETED` 또는 `RECOVERY_REQUIRED` | V05~V07 · Q01~Q08 |
| [F07 확장 전송](../flows/F07.md) | `/ws/extension` | challenge, identity, 공급자, 탭·문서 결속 | `attach → verifyResponse → submitTurn` → 확장 → 콘텐츠 스크립트 | 탭·대화 결속, 전달 슬롯, 응답 영수증 | 결과·오류·취소·재연결 검사 | D06 · [메시지 참조](../bridge-implementation/wire.md) |
| [F08 전달 복구](../flows/F08.md) | `GET /api/delivery-review`, `ack`, `discard`, `promote-unconfirmed` | 전달·Run·세션·대화 식별자 | `inspectDeliveryOwnership` → 확장 관측 → 종류별 처리 | 소유권, 응답 증거, ACK·폐기 기록 | 확인·폐기·승격 결과 또는 충돌 | 정적 · 7.5절의 소유자 수와 결속 검사 |
| [F09 탭·화면 진단](../flows/F09.md) | `/api/selector-diagnostics`, `/api/message-dom-inspection`, `/api/composer/*` | `tabId`, `documentId`, 검증된 작성 내용 | 진단 요청 → 확장 수신기 → 대상 문서 검사 | 문서 관측, 소유권, 작성창 상태 | 검사값 반환, 수신기 복원·탭 정리·초기화 분기 | 정적 · [경로별 처리기](../bridge-implementation/http.md) |
| [F10 대화·증거](../flows/F10.md) | `/api/conversations`, `/api/review-assessments`, `evidence.get` | 검색어, Run·후보·검토·증거 ID | `conversationLibrary`, `readSettledRoleAssessments`, `artifactStore.read` | 프로젝트 분류, 이력, 산출물 참조 | 목록·본문·평가·발췌·내보내기 | 정적 · 후보와 최종 검토의 대응 |
| [F11 저장·복구](../flows/F11.md) | `createLiveDiscussionRuntime`, `projection:rebuild` | DB 경로, 버전, 이벤트 체인 | SQLite 초기화 → Store → 이력 검증·복구 | Run·이벤트·투영·명령 영수증 | 재조회, 불일치 진단, 저장소 해제 | V03 · 코드 적용 영수증 재개 범위 |
| [F12 운영 도구·공급자 SDK](../flows/F12.md) | [npm scripts](../bridge-implementation/entrypoints.md), [공급자 빌드](../bridge-implementation/contracts/provider-sdk.md) | argv, 환경, 공급자 선언 | 기동·동기화·이관·검증 처리기 → 하위 프로세스 | 생성 파일, 검증 결과, 종료 코드 | 명령별 반환·중단·정리 | 정적 · [진입점](../bridge-implementation/entrypoints.md)과 [운영체제 연동](../bridge-implementation/native.md) |

## 실행 경계와 의존성 주입

| 조립 위치 | 생성·등록 대상 | 호출 측과 전달값 | 결과·공유 범위 |
|---|---|---|---|
| [src/server.js](../reference/modules/src/server.js.md) | `main` → `createBridgeServer` → `listen` | `runtimeConfig`, 진단 콜백, HTTP 서버 | `getLiveRuntime`으로 라이브 런타임 초기화. `close`에서 신규 작업을 차단하고 소유 자원을 종료 |
| [src/runtime/live-discussion-runtime.js](../reference/modules/src/runtime/live-discussion-runtime.js.md) | `createLiveDiscussionRuntime` | `runtimeConfig`, `webSession`, `reviewerWebSessions`, 스토어 및 증거 디렉터리 | `SqliteStore`, `CodeChangeStore`, `ArtifactStore`, `LiveDiscussionComposition`, `CodeChangeService` |
| [src/orchestration/live-discussion-composition.js](../reference/modules/src/orchestration/live-discussion-composition.js.md) | `provisionRun`, `restorePendingRun` | `runId`별 세션 팩터리, 저장된 세션 식별자, `persistThreadBinding` | `getRuntimeSessions(runId)` 및 `getDispatcher(runId)`가 같은 Run의 핸들을 조회 |
| [src/orchestration/discussion-dispatcher.js](../reference/modules/src/orchestration/discussion-dispatcher.js.md) | `DiscussionOutboxDispatcher` | `claimNext` → 세션의 `submitTurn` → `recordValidResponse` 또는 `recordInvalidResponse` | 전달 시도와 응답을 Run·세션·Turn에 연결 |
| [src/runtime/workers/registry.js](../reference/modules/src/runtime/workers/registry.js.md) | `createRegisteredCodeWorker` | `workerConfig`, `workspace`, `codex`, `persistThreadId`, `persistCapture` | `codex`는 `createCodeChangeWorker`, 나머지 등록값은 `createGenericJsonlWorker` |
| [src/orchestration/reviewer-provider-router.js](../reference/modules/src/orchestration/reviewer-provider-router.js.md) | 리뷰 역할별 공급자 선택 | 역할 설정, Web 세션, 기존 대화 결속 | [src/runtime/web/provider-sessions.js](../reference/modules/src/runtime/web/provider-sessions.js.md) 및 [src/orchestration/reviewer-web-runtime.js](../reference/modules/src/orchestration/reviewer-web-runtime.js.md) |
| [src/orchestration/delivery-recovery-actions.js](../reference/modules/src/orchestration/delivery-recovery-actions.js.md) | `createDeliveryRecoveryActions` | 소유권 조회기, 서비스 조회기, Web 어댑터, 종류별 기록 콜백 | `inspect`, `discard`, `acknowledge` |
| [src/diagnostics/outcome/bridge-adapter.js](../reference/modules/src/diagnostics/outcome/bridge-adapter.js.md) | `createBridgeObserver` | `mode`, `output`, `journal`, `lookupAck`, `onReport` | 작업 관측·단계·이벤트와 미확인 ACK 대조. [src/diagnostics/outcome/file-journal.js](../reference/modules/src/diagnostics/outcome/file-journal.js.md) |
| [src/persistence/code-change-history-job.js](../reference/modules/src/persistence/code-change-history-job.js.md) | 별도 Worker | `code-change-history-worker.js`로 이력 작업 전달 | [src/persistence/code-change-history-worker.js](../reference/modules/src/persistence/code-change-history-worker.js.md)가 처리. Worker 종료 증거와 이력 결과를 구분 |
| [extension/manifest.json](../../extension/manifest.json) | 서비스 워커와 콘텐츠 스크립트 | `background.service_worker`, `content_scripts[].matches` 및 `js` 순서 | ES 모듈 참조와 별개로 Manifest가 페이지 스크립트를 적재 |
| [src/domain/approved-web-providers.js](../reference/modules/src/domain/approved-web-providers.js.md) | `approved` → `webProviderCatalog` | `scripts/sync-provider-catalog.mjs` → 확장 내 생성 파일 | URL 라우팅, 워크플로 허용 목록, 공급자별 기능 및 스크립트 |

<a id="runtime-dispatch"></a>

## 주입 객체 → 실제 호출 수신자

| ID | 생성·선택 위치 | 조건 및 결합 | 호출·결과 |
|---|---|---|---|
| D01 | [createBridgeServer](../../src/server.js) · [createLiveDiscussionRuntime](../../src/runtime/live-discussion-runtime.js) | [`getLiveRuntime`](../../src/server.js#L221)은 종료 중, demo, Web 미구성 상태를 거절한다. 초기화 중에는 같은 초기화 작업을 공유한다. 이미 게시된 런타임은 `liveRuntime.codeChanges?.store?.prepareForRead?.({signal:runtimeInitialization.signal})`를 거친다. | `createLiveRuntime` 기본 팩터리에 설정·Web 세션·리뷰 세션·초기화 신호를 전달한다. `DashboardController`가 `#getRuntime()`으로 `store`, `composition`, `codeChanges`를 조회한다. |
| D02 | [LiveDiscussionComposition](../../src/orchestration/live-discussion-composition.js) → [DiscussionOutboxDispatcher](../../src/orchestration/discussion-dispatcher.js) | `turnInput.targetActor → sessions[turnInput.targetActor] → binding.session`. 저장 세션 ID와 Actor를 대조한다. | `binding.session.submitTurn(...)` → 완료 처리 → `recordValidResponse` 또는 `recordInvalidResponse` |
| D03 | [CodexSessionAdapter](../../src/runtime/codex/session-adapter.js) · [WebSessionAdapter](../../src/runtime/web/session-adapter.js) | `CODEX_AGENT → codex`, `CHATGPT_WEB_AGENT → web`. 세션 객체는 `#runtimeSessions`, 전달기는 `#dispatchers`에 Run별 등록 | Web의 `acknowledgeDelivery`가 함수이면 `afterDurableResponse({turnId})`에서 `web.acknowledgeDelivery({turnId})` 호출 |
| D04 | [Worker 등록](../../src/runtime/workers/registry.js) · [Plain 작업](../../src/orchestration/plain-worker-loop.js) | Code Change의 기본 `createWorker=createRegisteredCodeWorker`. `workerConfig?.provider \\|\\| "codex"`가 `codex`면 `createCodexWorker`, 그 외는 `createGenericJsonlWorker` | Plain 로컬 작업은 `createCodeChangeWorker`를 직접 호출한다. 저장 Diff 및 후속 작업은 각 진입점의 인수를 따른다. |
| D05 | [createReviewerProviderRouter](../../src/orchestration/reviewer-provider-router.js) · [CodeChangeService](../../src/orchestration/code-change-service.js) | `resolve(role,provider)` → 공급자·역할 확인 → `adapterForProvider(provider,role)`. 어댑터 부재와 공급자 미지원은 각각 예외로 종료한다. | `reviewerWebForTurn(run.reviewTurnId)`이 활성 Turn의 수신자를 선택한다. `code.review.rebind`는 역할과 `selectedTabId`를 검사한다. |
| D06 | [WebSessionAdapter](../../src/runtime/web/session-adapter.js) → [WebExtensionTransport](../../src/runtime/web/extension-transport.js) → [background.js](../../extension/background.js) | `web.prompt` 또는 `web.prompt.plain`, `requestId`, `turnId` → 진행 이벤트와 최종 메시지 구분 | `web.prompt.progress`는 진행 통지. `web.prompt.result`, `web.prompt.error`, `web.prompt.cancelled`는 요청 종료 분기. [송수신 지점](../bridge-implementation/wire.md) |

## D02 · 신규 세션과 복원 세션

~~~mermaid
flowchart LR
    A["turnInput.targetActor"] --> B["sessions[actor]"]
    B -->|CODEX_AGENT| C["CodexSessionAdapter"]
    B -->|CHATGPT_WEB_AGENT| W["WebSessionAdapter"]
    C --> D["binding.session.submitTurn"]
    W --> D
~~~

| 경계 | 신규 `provisionRun` | 복원 `restorePendingRun` |
|---|---|---|
| Run 선택 | `runService.prepareRun(runInput)`. `{objective,policy}`에 전달된 `runId`만 추가한다. | 등록된 세션이면 반환. 같은 ID의 복원 작업이 있으면 공유한다. |
| 전달 조건 | 새 Actor별 세션 ID와 `createInitialWebSessionBinding` 생성 | Run 존재, `blocker` 없음, `PENDING` 1개 이상. 모든 전달이 `PENDING`, `RELAYED`, `RESPONSE_COMPLETED` 중 하나여야 한다. |
| Web | `webBinding?.tabId===null`이면 `web.resume`, 그 외 `web.start`. `beginWebSession.call(web,{binding:webBinding})` 결과의 소유권·대화 ID·URL을 검사한 뒤 Run·세션과 Web 준비 상태를 트랜잭션에 기록한다. | 저장된 `externalLocator`로 `createInitialWebSessionBinding` → `web.resume({binding:expected})`. 공급자·대화 ID·URL·`externalSessionId`를 대조한다. |
| Codex | Web 결속 성공 후 `#createCodexSession` → `codex.start()` → `runtimeActor(codex,AgentActor.CODEX_AGENT)` → `#markReady`. 실패 시 세션 종료와 저장 상태 정리를 거친다. | `codex.resume({threadId:codexRecord.externalSessionId})` 후 `!codex.activeTurnId`와 외부 세션 ID 일치를 검사하고 두 Actor의 준비 상태를 갱신한다. |
| 등록 | `#controller.start({runId:run.runId,expectedVersion:run.version})` 성공 후 Dispatcher와 두 세션 등록 | 종료 세대, 저장 세션, 복원된 결속 검사 후 Dispatcher와 두 세션 등록 |

## D03·D06 · Turn 입력과 완료 처리

[dispatchNext](../../src/orchestration/discussion-dispatcher.js#L323)가 전달하는 공통 인수는 `{turnId:claimed.deliveryId,controllerMessageId:turnInput.inputId,runId,text:prompt,outputSchema}`다. `tracker.confirmTurn(turnHandle?.turnId)`, 저장된 작업의 쓰기 문맥 대조, `markSubmitted`를 거쳐 `tracker.awaitCompletion(turnHandle.completion)`으로 응답을 받는다.

| Actor | 생성·재사용 | 입력 선택 | 응답 경계 |
|---|---|---|---|
| `CODEX_AGENT` | `createCodexSession` → 지연 생성한 `CodexProcessManager` → `createCodexAgentSessionAdapter`. `persistThreadBinding` 콜백으로 Thread 귀속을 저장한다. | `CodexDiscussionPacketEnvelopeSchema`. `submitTurn({text,input=null,outputSchema})`에서 스키마 검증기를 준비한다. | `turn/start` → 정규화된 런타임 이벤트 → `turnHandle.completion`. 조향·중지는 활성 Turn ID를 사용한다. |
| `CHATGPT_WEB_AGENT` | `webSession.runtimeIdentity?.provider===provider`이면 기본 세션. 그 외 `reviewerWebProviders?.[provider]`를 우선하고 기본 세션에 런타임 식별자가 없을 때만 기본 세션으로 대체한다. | `DiscussionPacketSchema`. `controllerMessageId`와 `turnId`를 Web 요청에 결속한다. | `web.prompt.result`, `web.prompt.error`, `web.prompt.cancelled`를 분기한다. 등록된 `afterDurableResponse`는 `runPostCommitEffect`에서 호출한다. Web 측 ACK와 서버 응답 저장은 별도 호출이다. |

## 결합 방식

| 방식 | 참조 키 | 연결 규칙 |
|---|---|---|
| ESM | 경로 · import 이름 · 별칭 | [모듈 표](../bridge-implementation/modules.md)의 대상 모듈에서 공개 이름과 역참조를 조회한다. [호출 표](../bridge-implementation/calls.md)는 식별자 형태가 일치한 지점이다. |
| 생성자 · 팩터리 | 속성명 · 인수 객체 | 서버가 함수, 저장소, 세션을 주입한다. `this.#getRuntime()`, `live.composition`, `live.codeChanges`는 조립 결과를 통해 해석한다. |
| Express | HTTP 메서드 · 경로 · 등록 순서 | `registerDashboardRoutes`가 Plain, 대화 검색 및 프로젝트 연결 등록을 위임한다. 같은 경로의 선행 제한 처리기가 응답하면 후속 처리기는 호출되지 않는다. |
| WebSocket | `protocolVersion` · `type` · 요청 식별자 | `WebExtensionTransport`가 인증과 소켓 상태를 소유한다. `WebSessionAdapter`가 요청 유형, 기대 응답, 기한, 세션 결속을 관리한다. |
| 브라우저 | URL · 탭 · 문서 · 프레임 · 대화 | `extension/background.js`와 `content.js` 사이에서 탭 대상과 문서 식별자를 검증한다. DOM 접근은 페이지 공급자와 선택자 모듈을 거친다. |
| 저장 참조 | `runId` · `sessionId` · `turnId` · `deliveryId` · 해시 | Discussion 관계형 레코드, Code Change 버전 이력, Preparation 문맥, Plain 대화 디렉터리를 종류별 조회기로 결합한다. |

## 3. 공통 인터페이스 및 응답 형식
