# H06-F02 실행 지시문

순차식 계층 구조 분석 H06-F02를 이 로컬 저장소에서 실제 진행하라. 계획이나 상태 확인으로 끝내지 마라. H05는 종료됐다. 과거 실행·재개 스크립트를 재실행하지 마라.

## 1. 기준과 보존

AGENTS.md, BRIDGE_RUNBOOK.md, BRIDGE_TROUBLESHOOTING.md와 이 폴더의 INDEX.md, H05-F02.md, H05-F02-Cross.md, H05-F02-proof.json, H05-F02-0138-completed.json, H05-F02-snapshot/manifest.json 및 observations.json을 읽어라. 독립·교차 답변 네 건의 지문과 완료 영수증을 대조한다.

- 분석 커밋은 1171dec10f3e9a9265f42f59d7eb1923b95b416b로 고정한다. 신규 격리 디렉터리에 git archive로 추출한다. 기존 H05-F02-replay.mjs는 로컬 H04-F02-source를 참조하고 H05 산출물을 쓰므로 계측 참고용으로만 읽는다.
- H05 교차 Run query_548d2668-f290-4afc-874c-ddd865de4b89와 H04 및 이전 Run의 승인·ACK·원장을 유지한다. 기존 완료 Run에 검사 POST, resume, 재전송, 재승인을 하지 마라.
- H06 기록이 있으면 Run·requestId·Turn·입력 지문과 최신 원장부터 대조한다. 이미 실행 중인 작업은 관측하고 끝난 단계는 반복하지 않는다.

## 2. 반증할 질문

Generic Worker가 제출 시점의 세션과 turnId를 pending에 함께 보존하고, 해당 완료의 식별값과 상태·본문을 모두 검증한 뒤 내부 상태를 변경하면 다른 대기 Turn과 다음 제출을 보호할 수 있는가? 어떤 입력에서 이 방법만으로 부족한가?

시작 → 제출 세션 저장 → pending 등록 → 완료 수신 → 정규화 → 내부 상태 변경 → 캡처 → 서비스 DB 저장 → 후보 확정 → 실패 정리를 한 흐름으로 추적한다. docs/WORKER_PROVIDERS.md, src/runtime/workers/generic-jsonl-worker.js:74–135, contract.js:18–33, registry.js:31–39, src/orchestration/code-change-service.js:365–497을 우선한다. Codex 비교군은 src/runtime/code-change-worker.js:49–65다. 필요한 직접 의존성은 중복 검토해도 된다.

## 3. 격리 실험

1. 원본, H05 조기 검사, 제출 시점 세션 고정 및 검증 후 갱신 변형을 별도 사본에서 같은 입력으로 비교한다. H05 후기 검사는 내부 상태 잔존 대조군이다. 세션 고정과 갱신 순서의 효과가 섞이면 한 요소만 바꾼 대조군을 추가한다. 운영 제품 코드는 변경하지 않는다.
2. 정상 S1, 명시적 S2, sessionId=S1과 threadId=S2 충돌 및 반대 방향, 세션·상태 누락, 실패 상태와 S2, 잘못된 본문과 S2, 중복 완료, 다른 turnId, 거부 후 다음 제출을 비교한다. 두 pending의 역순 완료와 한쪽 거부도 검사한다. 계약상 동시 제출이 불가능한 경로는 그 제한을 입증하고 직접 어댑터 실험과 구분한다.
3. 제출 원문 지문과 세션, pending 등록·해제, normalize 전후 상태, 처리 직후와 close 직전 세션, 다음 제출 세션, 캡처·persistCapture·persistThreadId 호출, DB 재조회(workerThread, workerTurns, capture, candidate), 오류와 타임아웃을 분리 계측한다. 동일 인스턴스 재사용과 서비스의 Worker 재생성을 구분한다.
4. 정상 완료는 한 번만 반영돼야 한다. 거절된 완료는 내부 세션 변경·캡처·저장 콜백·신규 후보가 없고 해당 pending만 정리돼야 한다. 모르는 turnId는 다른 pending을 소비하면 안 된다. 누락 필드의 기존 호환과 실제 명시값을 구분한다. 미계측·타임아웃을 성공으로 집계하지 않는다.
5. 실행 코드, 변형 전체 diff, 고정 소스·실제 로드 파일 해시, 재현 명령, 원시 관측과 결과표를 H06 전용 경로에 남긴다. 일반 공급자 계약 위반을 추정하지 않는다. start 제거, threadId 인수 제거, 저장소 개편은 실험에 섞지 않는다.

## 4. 실제 Bridge 검토

전송 전에 node scripts/sync-provider-catalog.mjs --check-published 및 공식 인증 health, 런처, 게시·디스크·인증 확장 빌드, 연결·보존 모드, 활성 작업과 보호 Delivery 4건의 run/session/delivery/tab/document/frame을 대조한다. H05 완료 시점은 0.2.138, build-55ada68eca45ae416939eda3fef4e45e41b7d4c4a07df80974cefbe13071a8b8이다. 현재 환경은 실측한다. 연결 장애는 런북에 따라 처리하고 가능한 격리 작업은 계속한다. 배포와 강제 재로드는 금지한다.

CHATGPT_WEB 공식 경로로 H06 전용 독립 Critic·Judge 검토를 수행한다. 고정 소스, 변형 diff, 계측 방법과 관측값, 중립 질문만 제공한다. 상대 답변·자체 결론·운영 DOM·사용자 대화·비밀값은 제외한다. 두 독립 답변 저장·ACK와 원문 지문 확인 후 불일치와 반증을 중심으로 순차 교차 Critic → Judge를 진행한다. 관리 대화에 조사 메시지를 추가하지 않는다.

HTTP 202 이후 실제 제출·귀속·저장·ACK와 교차 RUN_COMPLETED를 확인한다. 불확실한 전송은 반복하지 않는다. PENDING이면 같은 Turn의 expectedPath와 observedPath를 직접 대조해 지문·차이·HELD 여부를 기록하고 별도 승인을 기다린다. H05 승인 전용, 자동 승인, 임의 재결속, 강제 ACK, 원장 수정, 다른 공급자 사용을 금지한다.

## 5. 종료

네 답변과 실제 관측을 비교해 필요한 최소 검사 위치, 상태 갱신 순서, 반증된 가설과 미확정 계약을 구분한다. 보호 소유권을 사후 대조하고 H06-F02.md, H06-F02-Cross.md, H06-F02-proof.json, INDEX.md와 런북을 갱신한다. 장애 시 최초 실패 조건·호출 수·증거 위치를 남긴다. 실제 Bridge 완료 근거가 부족하면 미완료로 표시한다. H07-F02는 필요한 질문과 범위만 준비한다.
