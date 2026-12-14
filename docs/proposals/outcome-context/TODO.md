# Bridge에 Outcome Context v0.2 적용하기

기준은 bef58bc 위의 2026-12-12 작업 트리다. 미커밋 Plain 경로를 포함하므로 아래 함수명과 테스트를 기준으로 재확인한다. 이 계획은 서버에서 실행 결과를 관찰하는 범위다. 별도 npm 패키지 발행, 결제 데모, 확장 프로그램의 ALS, 자동 재시도 및 복구 정책 변경은 제외한다.

**첫 구현 단위는 P02다.** Worker가 195바이트를 남긴 뒤 Judge 제출 여부를 확인하지 못한 경우에 운영자는 앞선 Diff 크기, 미확정 단계와 남은 의무를 볼 수 있어야 한다. 기존 Plain 상태 FAILED를 유지한다. 첨부의 PLAIN_PROMPT_MISMATCH는 테스트 주입값이다. 현재 코드에 같은 상수가 있다고 가정하지 않는다.

## 실행 순서와 완료 조건

|순서|수정 지점과 구현 작업|완료 증거|
|---|---|---|
|[ ] 01 기준선|tests/plain-role-loop.test.js의 가짜 web 및 tests/audit-ack-recovery.test.js의 복원 픽스처를 활용한다. submit, record, acknowledgeDelivery, workerTurn, workspace.apply를 spy로 감싸고 OFF 실행의 호출 인자·순서·결과·예외를 캡처한다.|P01·P02·A01·R01에서 실제 외부 호출 0. 변동 ID는 동일성 관계를 보존해 치환한다.|
|[ ] 02 계측 경계|src/config.js와 src/server.js에 BRIDGE_OUTCOME_MODE=OFF/DEBUG/RELEASE 제안. 기본 OFF, 잘못된 값은 기동 시 거부한다. src/diagnostics/outcome/ 아래 서버 전용 모듈을 만들고 생성자 또는 선택 인자로 주입한다. 전역 현재 Run을 두지 않는다.|OFF에서 새 출력·파일·DB 쓰기 0. 기존 onDiagnostic 및 observeSynchronousStage 동작 유지.|
|[ ] 03 코어|context.js에 인스턴스별 AsyncLocalStorage, process/step UUID, 부모 경로, seq, 종료 가드, markPending/resolvePending/deferReconcile/markMismatch를 둔다. state.js는 아래 순서로 집계한다. 실행 중 자식 합류 후 한 번 종료한다.|C02~C09·C13 및 T01~T08·T14·T15. 기존 서비스의 반환값과 throw 객체 동일성 보존.|
|[ ] 04 출력 및 보호|src/diagnostics/diagnostic-schema.js의 안전한 필드 검증을 재사용한다. output.js에 정제→동기 journal 복사본→모드별 콘솔 경로를 둔다. Bridge의 sink는 선택 사항으로 둔다. 기존 stderr 원문은 별도 점검한다.|C10~C12·C14, T09~T13·T19·T20. journal 장애가 submit이나 ACK를 차단하지 않는다.|
|[ ] 05 Plain 루트|src/server.js의 runPlainWorkerLoop 백그라운드 작업을 감싼다. HTTP 202, 초기 savePlainRun, 작업 완료, 최종 상태 저장을 구분한다. src/orchestration/plain-worker-loop.js에서 persistCapture, patch 검증 후 바이트 수, transcript append 완료, 후속 Worker와 close를 기록한다.|P01·P02. 202 시점에 SUCCESS 출력 금지. 초기 빈 Diff를 성공으로 기록하지 않는다.|
|[ ] 06 Plain turn|src/orchestration/plain-role-loop.js의 send/review에서 resume→submit→completion 귀속→record 완료→ack 결과 검증→ACK_CONFIRMED 기록 순으로 관찰한다. 기존 workerTurn 조건 유지. browserPersistenceReceipt=null은 별도 경고로 제안한다.|P03~P08. 브라우저 영수증 부재로 기존 ACK 정책을 바꾸지 않는다. 교정은 새 turn이고 LOAD 재개는 재전송이 아니다.|
|[ ] 07 감사 루트|src/orchestration/code-change-service.js의 execute/executeIterations와 command의 직접 재진입 지점에 루트를 한 번만 배정한다. iteration별 자식에 candidateId, patchHash를 둔다. assertCandidate, validateWorkerReport, VERIFYING 저장, performVerification을 분리한다.|A01·A02. REWORK 재진입은 같은 작업의 새 후보, 명시적 retry는 새 process. AWAITING_APPLY에서 적용 호출 0.|
|[ ] 08 감사 turn|src/orchestration/audit-round.js의 auditCandidate/reviewRole/submitRoleTurn에 phase·role·requestId를 붙인다. web-delivery-receipts.js의 persistWebDeliveryReceipt 완료, 원격 ACK, markWebDeliveryAcknowledged 결과가 service.update에 반영된 시점을 분리한다.|A03~A06·D01~D03. validation과 receipt.state를 각각 검증한다. ACK 호출이나 map 반환만으로 확정 금지.|
|[ ] 09 복원|review-response-recovery.js의 recoverAcknowledgedReviews와 delivery-recovery-actions.js, terminal-delivery-reconciliation.js에서 복원·거부·폐기를 분리한다. 기존 audit 기록을 보존한다. 동기 recover()를 async로 바꾸지 않는다.|R01~R03. READY는 복원 준비, REFUSED는 거부, terminal discard는 폐기다. 어느 것도 새 감사 PASS가 아니다.|
|[ ] 10 검증 및 도입|tests/outcome-context/에 코어·Plain·감사·복원·출력 테스트 및 관측값 변환기를 만든다. CHECKLIST.md 순서로 실행하고 OFF→테스트 DEBUG→제한된 RELEASE 순으로 전환한다.|34건 실제 관측 비교와 기존 회귀 통과. 누출·동작 차이·중복 종료 발생 시 OFF로 복귀하고 해당 ID를 회귀 테스트로 고정한다.|

## 상태와 소유권

- traceId는 안전하게 투영한 runId를 기준으로 삼고 새 실행마다 processId를 발급한다. role/session/turn/delivery/conversation, 후보/manifest/phase는 해당 단계에만 붙인다. 같은 diffSha256로 소유자를 추론하지 않는다. 이전 참조가 실제로 남아 있을 때만 related에 넣는다. 없는 ID를 생성해 과거 기록에 연결하지 않는다.
- 자기 FAIL → 자기 PENDING → 자식 PENDING → 필수 자식 FAIL → 선택 자식 FAIL 또는 자식 PARTIAL → SUCCESS 순이다. FAIL이어도 열린 의무는 보존한다. 파생 ERROR는 집계에 기여한 직접 자식 cause_step_id에 연결한다. 자기 DOMAIN 실패와 과거의 독립 ERROR를 합치지 않는다.
- 정상 REWORK는 INFO다. 외부 입력 거부·환경 장애는 WARN이다. 전송 전 거절은 FAIL, 전송 또는 ACK 효과 불명은 PENDING이다. 잘못된 귀속이 실제 반영되었거나 내부 계약 위반이 입증되면 ERROR다. 미분류 throw는 WARN/PENDING으로 남기고 원래 객체를 다시 던진다. 서비스 예외와 관찰 모듈 자체 장애를 구별한다.
- result는 업무 표시값, executionStatus는 RETURNED/THREW/CONTRACT_ERROR다. 원장 status/stage는 기존 코드가 소유한다. Plain 완료를 독립 감사 통과로 표시하지 않는다. 첨부의 TODO=0은 Plain에 추가하지 않는다. 감사에서는 findings·assessment·최종 decision을 관찰하고 수치가 없으면 생략한다.
- 신규 진단에는 원문 prompt, received, answer, diff, privateResponseRef, URL, 경로, message/stack을 전달하지 않는다. 승인된 코드·개수·길이·비식별 참조만 전달한다. 로그에서 의무를 해결하거나 재전송·Apply를 실행하지 않는다.
