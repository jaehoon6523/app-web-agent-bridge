---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: plan
---

# Bridge 구현 기술 명세서 보완 TODO

## 1. 개요

| 항목 | 기준 |
|---|---|
| 대상 | [종합 명세서](README.md) 및 연결된 상세 계약 |
| 소스 기준 | HEAD `6091a40f78d739f07f35afb1952b21bdd92a9d1c`의 로컬 작업 트리 · [파일별 SHA-256](sources.md) |
| 작업 단위 | 기능 × 진입점 × 실행 분기 |
| 추적 방향 | 호출자 → 입력 → 실제 처리기 → 상태·저장 → 반환·복구 |
| 완료 단위 | 명세 위치, 구현 위치, 검증 조건, 판정 근거가 연결된 분기 |

[기능군 F01~F12](../explanation/architecture.md#feature-map) · [동적 호출 D01~D06](../explanation/architecture.md#runtime-dispatch) · [접근 조건 A01~A03](../reference/security.md#route-gates) · [준비 승인 A04](../reference/preparation.md#approval-flow) · [적용 계약 C01~C06](../reference/commands.md#apply-trace) · [저장 중단](../reference/commands.md#apply-recovery) · [응답 확인 Q01~Q08](../reference/delivery.md#query-ack) · [검증 원장 V01~V07](../reference/verification.md#verification-ledger)

검증 원장의 체크는 표에 기재한 fixture와 assertion의 판정이다. 기능군 전체의 검수 여부는 8.2절에서 별도로 관리한다. [실행 환경·판정·제한 범위](../reference/verification.md#verification-ledger)

**실제 구현과 문서의 정보 범위를 일치시키고, 정보의 손실이나 확장 없이 표현만 구조화하라.**

### 1.1 작업 순서

| ID | 작업 | 산출 위치 | 완료 조건 |
|---|---|---|---|
| [ ] T01 | 소스 기준과 등록 범위를 고정해야 한다. | [소스](sources.md) · [모듈](modules.md) | [대응 위치](../reference/verification.md#scope-check) · 파일 집합, 해시, 경로 전개 결과 일치 |
| [ ] T02 | 기능별 호출 흐름을 본문에 작성해야 한다. | [본문](README.md) · [HTTP](http.md) · [명령](commands.md) | [대응 위치](../explanation/architecture.md#feature-map) · 요청부터 저장·응답까지 정방향 및 역방향 추적 가능 |
| [ ] T03 | 동적 호출의 수신자를 명시해야 한다. | [호출 관계](calls.md) · [메시지](wire.md) | [대응 위치](../explanation/architecture.md#runtime-dispatch) · 생성자, 주입 인수, 선택 조건, 실제 구현체 대응 |
| [ ] T04 | 중단 지점별 복구 계약을 작성해야 한다. | [상태 모델](models.md) · [오류](errors.md) | [대응 위치](../reference/commands.md#apply-recovery) · 마지막 저장값, 재개 시 첫 조회, 허용 호출, 종료 조건 대응 |
| [ ] T05 | 구현·시험·관측 결과를 대조해야 한다. | [검증 원장](#71-분기별-검증-원장) | [대응 위치](../reference/verification.md#verification-ledger) · 각 판정의 근거와 미확인 범위 식별 |
| [ ] T06 | 명칭, 링크, 누락, 과잉 기술을 검수해야 한다. | 본문 및 상세 계약 | [대응 위치](../reference/verification.md#scope-check) · 8절의 완료 조건 충족 |

## 2. 전체 구조 및 계층 트리

### 2.1 기능별 명세 구조

각 기능을 아래 순서로 작성해야 한다. 해당 기능에 구현된 단계만 포함한다.

~~~text
기능
+-- 진입점
|   +-- 화면 동작 / HTTP / WebSocket / CLI / 내부 호출
|   +-- 등록 순서 / 접근 조건 / 실행 모드
+-- 입력 계약
|   +-- 필드 / 타입 / 기본값 / 검증식
|   +-- 식별자 / 버전 / 소유권
+-- 호출 관계
|   +-- 호출자 -> 전달 인수 -> 수신 함수
|   +-- 팩터리 -> 선택 조건 -> 구현체
|   +-- 이벤트 등록 -> 발신 -> 응답 처리
+-- 상태 및 저장
|   +-- 이전 상태 -> 검사 -> 변경 뒤 상태
|   +-- 저장소 / 키 / 기록 순서 / 외부 효과
+-- 종료
|   +-- 반환값 / HTTP 상태 / 오류 코드
|   +-- 중단 지점 -> 재개 조건 -> 다음 호출
+-- 검증
    +-- 소스 위치 / 시험명 / assertion
    +-- 실행 환경 / 관측값 / 영수증
~~~

### 2.2 적용 범위

| ID | 기능군 | 연결해야 할 경계 |
|---|---|---|
| [ ] [F01](../flows/F01.md) | 서버·대시보드 | 설정 → 기동 → 세션 발급 → 인증 → 상태 투영 → 종료 |
| [ ] [F02](../flows/F02.md) | 준비·합의 | 목표·대화·대상 폴더 → 준비 문맥 → 응답 → 승인·취소·폐기 → Run 귀속 |
| [ ] [F03](../flows/F03.md) | Discussion | Run → Actor별 세션 → Outbox → Turn → 응답 저장 → 합의·차단·재개 |
| [ ] [F04](../flows/F04.md) | Code Change | 작업 공간 → Worker → 변경 캡처 → 검증 → 역할별 검토 → 사용자 결정 → 적용·대조 |
| [ ] [F05](../flows/F05.md) | Plain Worker·TODO | 시작 탭 → Worker → Diff → 독립·순차·교차 검토 → 후속 처리·원장 |
| [ ] [F06](../flows/F06.md) | 순차 질의 | 요청 중복 확인 → CRITIC → JUDGE → 역할별 저장·ACK → 완료·복구 |
| [ ] [F07](../flows/F07.md) | Web 확장 | 페어링 → 인증 → 공급자 선택 → 탭·문서 결속 → 전송 → DOM 응답 수집 |
| [ ] [F08](../flows/F08.md) | 전달 복구 | 서버 소유권 → 확장 관측 → 저장 증거 → 확인·폐기·승격 |
| [ ] [F09](../flows/F09.md) | 화면·진단 | 탭 준비·정리, 작성창, 메시지 DOM, 선택자, 상태 표시, 진단 내보내기 |
| [ ] [F10](../flows/F10.md) | 이력·증거 | 대화 검색·분류·조회·내보내기, 리뷰 평가, 산출물 조회·참조 해제 |
| [ ] [F11](../flows/F11.md) | 영속화·복구 | 초기화 → 스키마 → 저장·이력 → 이벤트 검증 → 투영 재구축 → 자원 해제 |
| [ ] [F12](../flows/F12.md) | 운영 도구·SDK | 실행 명령 → 인수·환경 → 자식 프로세스 → 결과 파일·종료 코드, 공급자 생성·적합성 검사 |

## 3. 공통 인터페이스 및 응답 형식

### 3.1 호출 관계 표준

- [ ] 호출 관계 한 행에는 한 호출 지점과 그 분기의 직접 효과를 기재해야 한다.
- [ ] 선언 위치와 호출 위치를 구분하고, 같은 이름의 메서드는 수신 객체와 클래스까지 표시해야 한다.
- [ ] 직접 호출, 인수 주입, 콜백, 이벤트, 메시지, 저장소를 통한 재조회 관계를 구분해야 한다.

| 필드 | 기재값 |
|---|---|
| 진입점 | HTTP 메서드·경로, 명령 `type`, 메시지 유형, CLI 명령 또는 내부 함수 |
| 호출자 | 저장소 상대 경로, 함수명, 호출 행 |
| 호출 대상 | 수신 객체, 메서드, 구현체 생성 위치 |
| 입력 | 실제 인수명, 구조 분해, 타입 검사, 기본값, 필수 조건 |
| 출력 | 반환식, Promise 이행값, 응답 본문, HTTP 상태, 이벤트 |
| 상태 변경 | 변경 전후 필드, 저장 함수, 저장 키, 외부 작업 순서 |
| 실패·복구 | 조건식, 오류 식별자, 남는 데이터, 재개 시 첫 호출 |

### 3.2 명령 응답

[registerDashboardRoutes](../../src/dashboard-routes.js)의 직접 응답과 명령 예외 처리기를 구분해 기록해야 한다.

| 경계 | HTTP | 반환 계약 |
|---|---|---|
| 명령 성공 | 200 | `{type:"command.result",requestId,payload}` |
| 명령 예외 | 400 | `{type:"command.error",requestId,payload:{message,code}}` |
| 명령 예외 중 `RUN_VERSION_CONFLICT` 또는 `RUN_BUSY` | 409 | 같은 `command.error` 형식 |
| 필수 문자열 누락 | 400 | `{error:string}` |
| 메모리 영수증의 동일 ID·다른 본문 | 409 | `{error:string}` |
| 메모리 영수증 256개 중 제거할 완료 항목 없음 | 429 | `{error:string}` |

## 4. 주요 데이터 모델

### 4.1 적용 요청

- [ ] 아래 필드를 [DashboardController.executeDurable](../../src/orchestration/dashboard-controller.js)과 [CodeChangeService.command](../../src/orchestration/code-change-service.js)의 검사식에 연결해야 한다.
- [ ] 타입 검사, 저장값과의 동등성 검사, 실행 단계 검사를 구분해야 한다.

~~~json
{
  "type": "object",
  "required": ["type", "requestId", "payload"],
  "properties": {
    "type": {"const": "code.apply"},
    "requestId": {"type": "string", "minLength": 1, "maxLength": 200},
    "payload": {
      "type": "object",
      "required": ["runId", "expectedVersion", "candidateId", "reviewId", "artifactHash", "baseCommit"],
      "properties": {
        "runId": {"type": "string"},
        "expectedVersion": {"type": "integer"},
        "candidateId": {"type": "string"},
        "reviewId": {"type": "string"},
        "artifactHash": {"type": "string"},
        "baseCommit": {"type": "string"}
      }
    }
  }
}
~~~

### 4.2 명령과 저장 레코드 대응

| 요청 필드 | 최초 적용 시 대조값 | `APPLIED` · `INTENT` 진단에서 추가 대조할 값 |
|---|---|---|
| `requestId` | `commandReceipts`, `store.receipt(requestId)` | `existing.status`, `existing.request_hash` |
| `runId` | `run.runId` | `existing.run_id`, `candidate.runId`, `observation.runId` |
| `expectedVersion` | `run.version` | 원명령의 해시와 저장 영수증을 대조하는 분기 |
| `candidateId` | `run.candidate.candidateId` | `application.candidateId` |
| `reviewId` | `run.reviews.at(-1).reviewId` | `application.reviewId` |
| `artifactHash` | `run.capture.artifact.sha256` | `candidate.patchHash` |
| `baseCommit` | `run.baseCommit` | `capture.baseCommit`, `candidate.baseCommit`, `application.baseCommit` |

## 5. 기능별 호출 의존 및 참조

### 5.1 코드 적용

- [ ] 아래 경로에 각 함수의 입력·출력, 조건 분기, 상태 저장 시점과 처리 실패 범위를 붙여야 한다.

~~~text
POST /api/commands
+-- requireDashboardMutation
+-- registerDashboardRoutes
    +-- canonicalJson(req.body) -> commandReceipts
    +-- DashboardController.executeDurable(command)
        +-- sha256CanonicalJson(command) -> store.receipt(requestId)
        +-- 기존 영수증 / 진행 중 Promise 분기
        +-- store.beginCommand -> INTENT
        +-- DashboardController.execute
        |   +-- live.codeChanges.get(payload.runId)
        |   +-- CodeChangeService.command(type, payload)
        |       +-- expectedVersion -> AWAITING_APPLY -> assertApprovalCandidate
        |       +-- 후보 / 검토 / 해시 / 기준 커밋 대조
        |       +-- update -> APPLYING
        |       +-- GitChangeWorkspace.apply({capture,targetRoot})
        |       +-- update -> APPLIED 또는 RECOVERY_REQUIRED
        +-- store.finishCommand -> COMPLETED
        +-- finally -> 진행 중 Promise 제거
~~~

| ID | 구현 경계 | 작성 조건 |
|---|---|---|
| [ ] [C01](../reference/commands.md#apply-trace) | [HTTP 접수](../../src/dashboard-routes.js) | `commandReceipts`의 `requestHash`, 진행 중 결과 공유, 완료 항목 제거와 429 분기를 명시해야 한다. |
| [ ] [C02](../reference/commands.md#apply-trace) | [영속 명령](../../src/orchestration/dashboard-controller.js) | `request_hash` 불일치, `#receipts` 재사용, 완료 결과·오류 복원, 미완료 영수증을 구분해야 한다. |
| [ ] [C03](../reference/commands.md#apply-trace) | [적용 승인](../../src/orchestration/code-change-service.js) | 버전, 단계, 활성 작업, 중지 요청, 승인 권한 및 4.2절 대조값을 검사 순서대로 기록해야 한다. |
| [ ] [C04](../reference/commands.md#apply-trace) | [Git 반영](../../src/repository/git-change-workspace.js) | `workspace.apply`의 사전 조건, Git 변경 범위, 적용 후 판정, 실패 시 남을 수 있는 상태를 구분해야 한다. |
| [ ] [C05](../reference/commands.md#apply-trace) | [저장소](../../src/persistence/code-change-store.js) | Run 이력 저장과 `audit_command_receipts` 갱신의 독립적인 실패 지점을 명시해야 한다. |
| [ ] [C06](../reference/commands.md#apply-trace) | [상태 조회](../../src/dashboard-routes.js) | `GET /api/state?runId=…&requestId=…`의 준비 영수증 우선 조회와 명령 영수증 대체 조회를 대조해야 한다. |

### 5.2 런타임 주입과 역할 선택

| ID | 조립 위치 | 호출 대상 및 확인 항목 |
|---|---|---|
| [ ] [D01](../explanation/architecture.md#runtime-dispatch) | [createBridgeServer](../../src/server.js) → [createLiveDiscussionRuntime](../../src/runtime/live-discussion-runtime.js) | `getLiveRuntime`, 주입된 `createLiveRuntime`, 초기화 공유, 종료 중 거절 조건 |
| [ ] [D02](../explanation/architecture.md#runtime-dispatch) | [LiveDiscussionComposition](../../src/orchestration/live-discussion-composition.js) → [DiscussionOutboxDispatcher](../../src/orchestration/discussion-dispatcher.js) | `turnInput.targetActor` → `sessions[turnInput.targetActor]` → `binding.session.submitTurn`. 신규 세션과 복원 세션의 등록 조건 |
| [ ] [D03](../explanation/architecture.md#runtime-dispatch) | [Codex](../../src/runtime/codex/session-adapter.js) · [Web](../../src/runtime/web/session-adapter.js) | `CODEX_AGENT`와 `CHATGPT_WEB_AGENT`별 요청 인수, 완료 이벤트, 중단 처리, 저장 콜백 |
| [ ] [D04](../explanation/architecture.md#runtime-dispatch) | [Worker 레지스트리](../../src/runtime/workers/registry.js) · [Plain Worker](../../src/orchestration/plain-worker-loop.js) | `createRegisteredCodeWorker`의 Codex·일반 JSONL 분기와 Plain의 `createCodeChangeWorker` 직접 호출 위치 |
| [ ] [D05](../explanation/architecture.md#runtime-dispatch) | [createReviewerProviderRouter](../../src/orchestration/reviewer-provider-router.js) | 역할별 공급자 설정, 세션 인스턴스, 대화 결속, 재결속 조건 |
| [ ] [D06](../explanation/architecture.md#runtime-dispatch) | [메시지 계약](wire.md) | 송신 함수 → 메시지 유형 → 수신 처리기 → 응답 상관키 → 완료·시간 초과·연결 종료 |

## 6. 인증 및 권한 처리

- [ ] **[A01](../reference/security.md#route-gates)** 등록 순서대로 읽기·변경·이어가기 미들웨어의 Origin, Authorization, 동시 실행 조건과 거절 응답을 대응해야 한다.
- [ ] **[A02](../reference/security.md#route-gates)** `BRIDGE_ISOLATED_PLAIN_WORKER=1`에서 먼저 등록되는 차단 경로와 정상 등록 경로를 각각 전개해야 한다.
- [ ] **[A03](../reference/security.md#route-gates)** `POST /api/commands`의 `run.start` 거절, `POST /api/runs/start`의 410, 내부 `DashboardController.execute`의 시작 분기를 구분해야 한다.
- [ ] **[A04](../reference/preparation.md#approval-flow)** [준비 승인](../../src/orchestration/preparation-service.js) → [서버의 approve 콜백](../../src/server.js) → `live.codeChanges.startPrepared`의 버전, 권한, 대상 폴더, 예약 Run ID를 연결해야 한다.

## 7. 상태 관리 및 동작 흐름

### 7.1 분기별 검증 원장

[시험명·assertion·환경·실행 판정](../reference/verification.md#verification-ledger) · [격리 시험](verification.test.mjs)

완료 표시는 해당 행에서 검증한 분기에 한정한다.

| ID | 검증 대상 | 확인할 결과 | 정적 근거 | 실행 판정 |
|---|---|---|---|---|
| [x] V01 | 직접 시작 요청 | HTTP 인증 및 `run.start` 차단 | [dashboard-controller.test.js](../../tests/dashboard-controller.test.js) | [통과 · E01](../reference/verification.md#verification-ledger) |
| [x] V02 | 후보 적용 | 승인 식별자 일치·불일치와 적용 호출 횟수 | [V02 시험](verification.test.mjs#L11) | [통과 · E02](../reference/verification.md#verification-ledger) |
| [x] V03 | `APPLIED` + `INTENT` | 대상 관측, 일반 복구 오류, 적용 재호출 횟수, 인덱스 보존 | [f04-apply-receipt.test.js](../../tests/f04-apply-receipt.test.js) | [통과 · E01](../reference/verification.md#verification-ledger) |
| [x] V04 | 같은 requestId와 서로 다른 본문 | 메모리 409 직접 응답과 영속 해시 충돌 및 완료 결과 재사용 | [등록 처리기](verification.test.mjs#L32) · [컨트롤러](../../tests/f04-apply-receipt.test.js#L69) | [통과 · E01·E02](../reference/verification.md#verification-ledger) |
| [x] V05 | 저장 응답 복구 | `RESPONSE_RECOVERED` → `PERSISTED` → `ACK_CONFIRMED` 순서 | [응답 복구 시험](../../tests/plain-sequential-query-response-recovery.test.js) | [통과 · E01](../reference/verification.md#verification-ledger) |
| [x] V06 | 저장 응답과 기존 ACK 일치 | 전달 조회 1회, 새 전송·ACK 0회, `ACK_CONFIRMED_RECOVERED → RUN_COMPLETED` | [격리 응답 재개](verification.test.mjs#L53) | [통과 · E02](../reference/verification.md#verification-ledger) |
| [x] V07 | 저장 응답의 ACK Run ID 불일치 | `RECOVERY_REQUIRED` · `ACK_UNCONFIRMED` 기록, confirm 및 RUN_COMPLETED 부재 | [격리 응답 재개](verification.test.mjs#L53) | [통과 · E02](../reference/verification.md#verification-ledger) |

### 7.2 코드 적용과 명령 영수증

- [ ] Run 단계, `application.status`, 영수증 상태, HTTP 결과를 독립 열로 기록해야 한다.

| 중단 지점 | 확인할 저장값 | 후속 처리 |
|---|---|---|
| `beginCommand` 이후 | `INTENT`, `request_hash`, `run_id` | 동일 프로세스의 진행 중 Promise와 재시작 후 기존 영수증을 분리한다. |
| 적용 직전 | `stage=APPLYING`, `application.status=APPLYING` | Git 대상과 저장 후보의 상태를 대조한다. |
| 적용 또는 결과 저장 예외 | 오류 처리 저장이 성공하면 `stage=RECOVERY_REQUIRED`, `application.status=UNCERTAIN` | 원래 예외와 복구 상태 저장 실패를 구분한다. |
| 적용 저장 성공·영수증 미완료 | `stage=APPLIED`, `application.status=APPLIED`, `receipt.status=INTENT` | 4.2절 일치 시 `live.codeChanges.reconcile(run)` 관측값을 검사한다. 영속 명령 처리기에서 동일 명령 재접수는 `RECOVERY_REQUIRED`로 거절한다. |
| 명령 완료 | `receipt.status=COMPLETED`, `result_json` | `payload` 또는 저장 오류를 복원한다. 오류를 포함한 완료 영수증은 상태 조회에서 `FAILED`로 투영한다. |

### 7.3 순차 질의의 응답 저장과 ACK

- [ ] [createPlainSequentialQuery](../../src/orchestration/plain-sequential-query.js)의 `resume → resumeLocked`에서 역할별 시작 상태와 실제 호출 순서를 대조해야 한다.

~~~text
resumeLocked
+-- SUBMITTING
|   +-- 승인 대기 검사 -> inspectDelivery
|   +-- 기존 ACK 확인 -> 저장 응답 존재 검사 -> 복구 또는 중단
|   +-- 응답 복원 경로 -> RESPONSE_RECOVERED -> PERSISTED
+-- RESPONSE_SAVED
|   +-- inspectDelivery -> lastAcknowledgedDelivery
|   +-- 기존 ACK 일치 -> ACK_CONFIRMED_RECOVERED -> 탭 정리
|   +-- 그 외 -> heldAck / exactAck / bindSavedRole
|       +-- acknowledgeDelivery -> 반환값 대조
|           +-- 불일치 -> RECOVERY_REQUIRED / ACK_UNCONFIRMED
|           +-- 일치 -> confirmDeliveryAcknowledgement?.(...)
|                     -> ACK_CONFIRMED 저장 및 기록
+-- 역할 정리 -> 다음 역할 또는 COMPLETED 저장 -> RUN_COMPLETED 기록
~~~

| ID | 조건 | 호출 · 기록 |
|---|---|---|
| [ ] [Q01](../reference/delivery.md#query-ack) | `SUBMITTING`에서 기존 ACK의 `deliveryId===role.turnId` | `stateBeforeAck!=="RESPONSE_SAVED"` 또는 저장 응답 누락 시 `ACK_WITHOUT_DURABLE_RESPONSE`로 중단한다. |
| [ ] [Q02](../reference/delivery.md#query-ack) | `RESPONSE_SAVED` 분기 진입 | 첫 호출은 `web.inspectDelivery()`다. 새 응답과 복구 응답의 `saveRun`, `PERSISTED` 순서를 대조한다. |
| [ ] [Q03](../reference/delivery.md#query-ack) | 기존 ACK의 `deliveryId`, `sessionId`, `runId`, `conversationUrl` 일치 | `ACK_CONFIRMED` 저장 → `ACK_CONFIRMED_RECOVERED` 기록 → 역할 탭 정리 → 다음 반복 |
| [ ] [Q04](../reference/delivery.md#query-ack) | `heldAck` | `expected`에 `role.binding`과 `promptApproval`을 결합한다. `captureId`는 `role.browserReceipt.captureId`를 사용한다. |
| [ ] [Q05](../reference/delivery.md#query-ack) | `exactAck` | 원문·응답 영수증·해시·Turn·확장 유휴 상태와 결속 필드를 검증한다. `expected:role.binding`을 전달한다. |
| [ ] [Q06](../reference/delivery.md#query-ack) | `!heldAck && !exactAck` | `bindSavedRole(run,role)` 후 `acknowledgeDelivery({turnId:role.turnId})`를 호출한다. |
| [ ] [Q07](../reference/delivery.md#query-ack) | ACK 반환값 불일치 | `currentDeliveryId!==null`이거나 Run·세션·대화 URL이 다르면 `run.status`, `run.state`를 `RECOVERY_REQUIRED`로, `role.recovery`를 `ACK_UNCONFIRMED`로 저장하고 반환한다. |
| [ ] [Q08](../reference/delivery.md#query-ack) | ACK 반환값 일치 | 선택적 확인 메서드 → 역할 상태 저장 → `ACK_CONFIRMED` 이벤트 → 탭 정리. 두 역할 확인 뒤 Run을 `COMPLETED`로 저장하고 `RUN_COMPLETED`를 기록한다. |

## 8. 오류 코드 및 완료 검증

### 8.1 예외 대조표

| 발생 경계 | 오류 코드 또는 응답 | 확인해야 할 차이 |
|---|---|---|
| HTTP 명령 캐시 | 409 `{error}` | 같은 ID와 다른 본문이 영속 처리기 전에 차단되는지 확인한다. |
| 영속 명령 저장소 | `RUN_VERSION_CONFLICT` | 같은 ID에 다른 해시가 입력되는 경우와 Run 버전 충돌을 구분한다. |
| 명령 실행 | `RECOVERY_REQUIRED` | 명령 오류 코드, Run의 `stage`, 영수증의 `status`를 각각 기록한다. |
| 승인 대상 불일치 | `Approval does not identify the reviewed candidate.` | 후보 대조 실패 후 `workspace.apply` 호출 횟수를 확인한다. |
| 응답 저장 누락 | `ACK_WITHOUT_DURABLE_RESPONSE` | `SUBMITTING` 복구 경로의 `stateBeforeAck`와 저장 응답을 대조한다. |
| ACK 불일치 | `ACK_UNCONFIRMED` | ACK 반환값 불일치와 호출 자체의 예외를 분리한다. |

### 8.2 완료 판정

- [ ] F01~F12의 각 진입점에 정상·거절·중단·복구 중 구현된 분기를 연결해야 한다.
- [ ] 모듈 집합과 직접·역방향 참조를 독립 검색 결과와 대조해야 한다. 같은 모듈을 여러 번 참조하는 경우 관계별 횟수까지 일치해야 한다.
- [ ] 구조 분해 입력, 기본값, 역할명, 버전, 상태, 오류 코드, 반환 객체의 필드를 원본 선언과 대조해야 한다.
- [ ] 검증 원장에는 시험명·assertion·실행 환경·결과·근거 위치를 기록해야 한다. 정적 대조, 격리 시험, 실제 Bridge 관측을 구분해야 한다.
- [ ] 실제 Run 근거는 동일 `runId`, 역할, Turn, 전달 식별자와 저장·ACK 영수증을 연결해야 한다. 비밀값과 대화 원문은 제외한다.
- [ ] 본문에서 호출표, 함수 계약, 데이터 모델, 오류 분기로 이동하는 링크와 앵커를 검사해야 한다.
