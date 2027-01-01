# H07-F02 실행 지시문

기존 순차식 계층 분석의 H07-F02를 이 로컬 저장소에서 실제로 수행해라. 계획이나 상태 확인만으로 종료하지 마라. 긴 시험은 백그라운드로 돌리고 로그는 파일에 남겨라. 진행 보고는 새 사실과 차단 지점만 간결하게 쓴다.

## 1. 기준과 보호 범위

AGENTS.md, BRIDGE_RUNBOOK.md 작업 기준과 운영 진단 도구 순서, BRIDGE_TROUBLESHOOTING.md의 H06 이력, workflow-evidence/hierarchy-1171dec/의 INDEX.md, H06-F02.md, H06-F02-Cross.md, H06-F02-proof.json, H06-F02-0142-completed.json, H06-F02-input-correction.md, H06-F02-replay.mjs와 H06-F02-snapshot의 manifest·관측·pinned diff를 먼저 읽어라. 과거 상태와 최종 영수증이 다르면 완료 시각과 원장을 대조한다. H06 스크립트는 재실행하지 않는다.

- 분석 원본은 1171dec10f3e9a9265f42f59d7eb1923b95b416b이다. 고정 소스를 새 격리 디렉터리에 추출하고 H06 pinned 변형은 별도로 복원해 원본과 실제 로드 파일의 해시를 확인한다. 현재 운영 코드와 섞지 않는다.
- H06 교차 Run query_69967ed8-0c21-42f6-95a4-db35c8b5fd51은 양쪽 ACK와 RUN_COMPLETED로 종료됐다. 재개·재실행하지 않는다. 보호 Delivery 4건과 기존 사용자 탭·초안·원장을 보존한다. H07 기존 작업이 있으면 먼저 확인해 중복 생성하지 않는다.
- H06의 “No provider shim was used”는 오류다. synthetic Node JSONL shim을 썼으며 실제 vendor CLI 계약은 미확정이다. 기존 입력을 복제하지 말고 이번에 실제 사용한 도구와 범위를 독립·교차 입력 모두에서 명시한다.

## 2. 단일 실행 흐름과 질문

src/runtime/workers/generic-jsonl-worker.js의 submit → pending 등록 → 완료 수신 → 검증 → 상태 갱신과 waiter 처리 → 후속 submit을 한 묶음으로 추적한다. contract.js, registry.js, 서비스의 capture 및 persistCapture 콜백, docs/WORKER_PROVIDERS.md를 필요한 만큼 함께 읽는다. 파일 중복 검토는 허용한다.

1. T1의 완료가 제출 세션과 충돌해 거절됐을 때 T2의 pending과 콜백이 살아 있는가?
2. T2가 정상 완료된 뒤 T3가 실제 JSONL에 어떤 세션을 쓰는가? T1의 오류가 내부 세션, capture, 저장, 다음 요청으로 전파되는가?
3. 어느 검사가 실제 부작용을 막는가? 중복 검사, 이미 늦은 검사, 단순 위임, 별도 보호 책임을 호출 순서와 반례로 구분한다.

## 3. 격리 실험

원본과 pinned에 동일한 입력 순서를 적용한다. 직접 어댑터에서 T1·T2가 모두 pending임을 확인한 뒤 T1에 sessionId=S1, threadId=S2 충돌을 주고 거절 직후 T2 상태를 관측한다. T2 정상 완료 후 T3의 실제 전송 JSONL을 확인한다. 정상 대조군, 반대 완료 순서, sessionId 단독 불일치, threadId 단독 불일치, 동일 Turn 중복·지연 완료를 분리한다. 누락 필드의 fallback은 명시 충돌과 구분한다.

각 단계에서 실제 제출값, 완료 원문 식별값, resolve/reject 횟수·순서, pending의 키와 수, 내부 세션 전후, capture·저장 콜백의 호출 횟수와 인수를 기록한다. 종료 시 pending=0만으로 중간 생존을 판정하지 않는다. 시간 지연 대신 명시적 동기화와 제한 시간을 쓴다. 직접 어댑터에 없는 서비스 콜백은 해당 없음으로 기록하고 실제 서비스 순차 경로의 별도 대조로 확인한다. 관측용 계측이 분기나 상태 갱신을 바꾸지 않았는지 검증한다. 실행 코드, diff, 환경, 명령, 해시, 원시 관측, 실패 사례를 H07 전용 경로에 보존한다.

## 4. 실제 Bridge 검토

H06 종료 시 운영은 0.2.142였다. 현재 상태는 node scripts/sync-provider-catalog.mjs --check-published, 인증 health, 런처 VERIFIED, 서버·게시·디스크·인증 확장 빌드, 연결·보존 모드, 활성 작업, 보호 4건의 run/session/delivery/tab/document/frame을 실측한다. 런북에 있는 도구를 사용하고 반복 탐색하지 않는다. 기동 장애는 허용된 공식 보존 절차로 처리하고 독립 작업은 계속한다.

CHATGPT_WEB 공식 Bridge에서 H07 전용 독립 Critic·Judge를 수행한다. 고정 소스, 변형과 계측 diff, 실제 실행 근거와 중립 질문을 제공한다. 독립 단계에는 상대 답변과 자체 결론을 넣지 않는다. 입력의 shim·서비스·병렬 실행 설명을 실행 코드와 대조한 후 전송한다. 양쪽 응답 저장·ACK 확인 후 독립 답변과 근거를 교차 입력으로 고정하고 순차 Critic → Judge를 진행한다. 먼저 받은 답변에서 발견한 반례와 불일치를 다음 질문에 반영한다.

HTTP 202나 시간 초과를 제출·완료·미전송 증거로 쓰지 않는다. 늦은 응답은 동일 Run·Turn과 확장 원장을 재대조한다. 응답 보존 및 제출 증거가 확인되면 공식 복구 전용 경로만 사용한다. RESPONSE_SAVED에서는 동일 소유자 영수증을 확인해 ACK만 조정한다. 동일 조건의 반복 resume, 모호한 Turn 재전송, 자동 승인, 강제 ACK·재로드, 원장 직접 변경, 공급자 변경, 제품 수정·배포는 금지한다. 새 승인이 필요하면 근거 파일과 차이를 보고하고 해당 단계만 보류한다.

## 5. 판정과 인계

독립·교차 답변 4건의 원문 저장과 ACK, 교차 RUN_COMPLETED, 역할별 호출 수, 보호 소유권 전후 일치를 확인한다. 고정 소스·실험·답변을 비교해 확정, 반증, 미확정, 유지할 책임을 구분한다. 직접 어댑터 병렬 결과를 서비스 동시성이나 공급자 계약으로 확대하지 않는다. 로컬 추론으로 Bridge 답변을 대체하지 않는다.

H07-F02.md, H07-F02-Cross.md, H07-F02-proof.json, INDEX.md와 런북·장애 이력에 결과를 반영한다. 사용자 대화·비밀값은 기록하지 않는다. 실패 시 최초 실패 계층, 실제 호출 수, 보존 상태, 안전하게 이어갈 조건을 명시한다. H08은 다음 질문과 코드 범위만 준비하고 진입하지 않는다.
