---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 기동과 진단

[명세 홈](../bridge-implementation/README.md)



## 화면과 API 연결

| 화면 책임 | 진입 및 처리 | 결과 |
|---|---|---|
| 최초 연결 및 상태 | [public/dashboard-bootstrap.js](modules/public/dashboard-bootstrap.js.md) → [public/dashboard-connection-state.js](modules/public/dashboard-connection-state.js.md), [public/dashboard-model.js](modules/public/dashboard-model.js.md) → [public/dashboard-render.js](modules/public/dashboard-render.js.md) | 세션 토큰, 상태 읽기, 연결 상태, 재조회, 화면 렌더링 |
| 프로젝트와 합의 | [public/project-overview-view.js](modules/public/project-overview-view.js.md), [public/preparation-view.js](modules/public/preparation-view.js.md), [public/preparation-tab-choice.js](modules/public/preparation-tab-choice.js.md) | 프로젝트 폴더·대화·탭·준비 버전에 연결한 요청 |
| Run 동작 | [public/dashboard-start-actions.js](modules/public/dashboard-start-actions.js.md), [public/dashboard-action-capabilities.js](modules/public/dashboard-action-capabilities.js.md), [public/run-action-layout.js](modules/public/run-action-layout.js.md) | 화면 투영과 선택된 Run으로부터 동작 가능 여부 및 요청 인수 계산 |
| 코드 변경 검토 | [public/dashboard-audit-presentation.js](modules/public/dashboard-audit-presentation.js.md), [public/run-context-view.js](modules/public/run-context-view.js.md) | 후보·증거·검토·승인 대상 연결 |
| Plain 화면 | [public/plain-workspace.js](modules/public/plain-workspace.js.md), [public/plain-start-tab-checks.js](modules/public/plain-start-tab-checks.js.md), [public/plain-review-tab-state.js](modules/public/plain-review-tab-state.js.md) | 작업 시작, 원문, 첨부, 역할 탭과 후속 처리 |
| 대화 | [public/conversation-library.js](modules/public/conversation-library.js.md), [public/conversation-view.js](modules/public/conversation-view.js.md), [public/conversation-export.js](modules/public/conversation-export.js.md) | 목록·검색·프로젝트 분류·Reader·내보내기 |
| 복구 및 진단 | [public/delivery-recovery.js](modules/public/delivery-recovery.js.md), [public/diagnostic-export.js](modules/public/diagnostic-export.js.md), [public/response-capture-status.js](modules/public/response-capture-status.js.md) | 전달 소유권, 증거, ACK, 진단 내보내기 |
| 확장 연결 | [public/extension-pairing.js](modules/public/extension-pairing.js.md), [extension/popup.js](modules/extension/popup.js.md) | 대시보드 후보 승인과 확장 측 상태·설정 |

## 기록·진단·도구

| 기능 | 입력 및 경계 | 반환 · 모듈 |
|---|---|---|
| 대화 검색 | `POST /api/conversations/search`, `query` 기본값 `""`, 문자열 길이 ≤500 | `conversationLibrary(root,await folders(root),readEntry,query)` |
| 프로젝트 연결 | `POST /api/conversations/project`, `{runId,project}` | 저장 후 `{runId,project:project.trim()}` |
| 대화 조회 | `GET /api/conversations`, `runId`, `view` | `view==="reader"`이며 `runId`가 결과에 있으면 `conversationView(result)` |
| 검토 평가 | `GET /api/review-assessments` | `runId`, `candidateId`, `reviewId`는 각 1–200자. 최신 검토와 대조 후 `{runId,candidateId,reviewId,auditManifestHash,...result}` |
| 메시지 검사 | `/api/message-dom-inspection` 및 하위 경로 | [src/orchestration/message-dom-inspection.js](modules/src/orchestration/message-dom-inspection.js.md) → [extension/runtime/message-dom-inspection.js](modules/extension/runtime/message-dom-inspection.js.md). 탭 열기, 복사, 첨부, Diff·지시 복원, 프롬프트 편집 검사 |
| 선택자 및 탭 | `tabId`, `documentId`, `protectedRead` 또는 작업별 탭 배열 | [src/orchestration/selector-diagnostics.js](modules/src/orchestration/selector-diagnostics.js.md), [src/orchestration/selector-repair.js](modules/src/orchestration/selector-repair.js.md), [extension/runtime/tab-diagnostics.js](modules/extension/runtime/tab-diagnostics.js.md). 수신기 복원·소유권 확인·정리 |
| 작성창 | `clearComposer(req,res,verified)` | 기본, 검증된 미전송, 검증된 리뷰 복사 경로 → `extension.composer.cleared`와 `requestId` 대조 |
| 진단 자료 | `/api/agent-diagnostics`, 요청 수명주기, 전달 관찰 | [src/diagnostics/agent-report.js](modules/src/diagnostics/agent-report.js.md), [src/diagnostics/report-store.js](modules/src/diagnostics/report-store.js.md), [src/diagnostics/delivery-recovery-audit.js](modules/src/diagnostics/delivery-recovery-audit.js.md) |
| 독립 실행 도구 | [npm 스크립트](../bridge-implementation/entrypoints.md) → [스크립트 계약](../bridge-implementation/contracts/scripts.md) | 배포, 확장 동기화, 대화 이관, 이벤트 투영, 감시, 역할 실행, 야간 중복 검사, E2E, 브라우저 및 출시 검증 |

## 6. 인증 및 권한 처리

## 코드 역참조

[오류·사유 코드별 선언 위치](../bridge-implementation/errors.md)의 함수 범위를 모듈 계약의 선언 위치와 결합한다.

## 경계별 오류

HTTP 명령 처리기에서 직접 작성하는 응답과 catch가 반환하는 명령 오류의 형식은 [3.2절](commands.md#command-responses)에 정의한다.


| 경계 | 조건 | 상태 · 식별자 |
|---|---|---|
| 대시보드 | Authorization 누락·형식·검증 오류 | 401 `DASHBOARD_AUTH_REQUIRED`, `DASHBOARD_AUTH_INVALID` |
| 대시보드 | Origin 미제공·불일치, 브라우저 주소·요청 출처 불일치 | 403 · `LOCAL_BROWSER_REQUIRED` 및 [src/security/local-auth.js](modules/src/security/local-auth.js.md)의 Origin 코드 |
| WebSocket | `/ws/dashboard` · `/ws/extension`의 쿼리 · Demo · 전송 계층 미설정 · 기타 경로 | 순서대로 503 · 400 · 409 · 503 · 404 |
| 페어링 | 구성 없음 · 다른 변경 진행 중 · 후보 또는 확인 변경 | 503 `PAIRING_UNAVAILABLE` · 409 `PAIRING_BUSY` · `PAIRING_CHANGED` |
| 명령 | 직접 `run.start` 요청 | 명령 catch에서 400. `POST /api/runs/start`는 별도 410 `PREPARATION_API_REQUIRED` |
| 준비 | 잘못된 입력이나 명령 · 상태 충돌 | `INVALID_INPUT`, `INVALID_COMMAND`는 400. 기타 준비 처리 예외 409 |
| 명령 | `RUN_VERSION_CONFLICT`, `RUN_BUSY` | 명령 catch에서 409. 다른 명령 예외 400 |
| 평가 및 상태 | 상태 스냅샷·전달 검사 실패 | 503. 전달 검사 실패 시 `DELIVERY_INSPECTION_UNAVAILABLE` |
| 전달 | 저장·ACK 확인 실패 | 409 `ACK_UNCONFIRMED` 또는 원래 오류 코드 |
| 승격 | 필수 필드 누락 · 처리 중 · 미구성 | 400 `PROMOTION_INPUT_INVALID` · 409 `PROMOTION_BUSY` · 503 `PROMOTION_UNAVAILABLE` |
| 질의 | `runId` 누락 · 파일 미발견 · 입력 형식 | 400 `QUERY_RUN_ID_REQUIRED` · 404 `QUERY_RUN_NOT_FOUND` · `INVALID_QUERY_INPUT` |
| TODO | 입력 · 버전 충돌 · 원장 불일치 · I/O | 400 `TODO_INPUT_INVALID` · 409 `TODO_REVISION_CONFLICT` · 409 `TODO_LEDGER_INVALID`와 `readOnly:true` · 500 `TODO_LEDGER_IO_FAILED` |
| 런타임 | 종료 중 초기화·다중 자원 해제 | `ResourceClosureError`, [src/diagnostics/shutdown.js](modules/src/diagnostics/shutdown.js.md)의 `closeSteps` |
| Express | 미등록 `/api` · `/runs` 및 `/approvals` · `/favicon.ico` | 404 · 503 · 204. 정적 경로 이후 GET·HEAD는 `index.html`, 다른 메서드는 404 |

## 예외 전파와 진단

- [src/security/redaction.js](modules/src/security/redaction.js.md)의 `redactForEvidence`가 명령 예외 메시지를 처리한다. [src/security/public-code-change.js](modules/src/security/public-code-change.js.md)는 공개 코드 변경 표현을 만들고, [src/evidence/private-response-store.js](modules/src/evidence/private-response-store.js.md)는 원문 보관을 담당한다.
- [src/diagnostics/server-observer.js](modules/src/diagnostics/server-observer.js.md)는 요청과 업그레이드, 단계별 소요 및 종료를 관측한다. [src/diagnostics/agent-report.js](modules/src/diagnostics/agent-report.js.md), [src/diagnostics/report-store.js](modules/src/diagnostics/report-store.js.md)가 사건 데이터와 보고서 저장을 연결한다.
- [src/persistence/transaction-cleanup.js](modules/src/persistence/transaction-cleanup.js.md)의 `rollbackAfterFailure`, [src/persistence/resource-closure.js](modules/src/persistence/resource-closure.js.md)의 종료 분류, [src/runtime/child-close.js](modules/src/runtime/child-close.js.md)의 프로세스 종료 판정은 최초 실패와 정리 단계 실패를 전달한다.
- [식별자 역참조](../bridge-implementation/errors.md)에서 위치를 찾고 [모듈 계약](../bridge-implementation/modules.md)의 동일 함수에서 조건식, throw 인수, catch 후 응답, 상태 갱신을 조회한다.
