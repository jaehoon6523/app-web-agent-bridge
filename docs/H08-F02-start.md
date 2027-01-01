# H08-F02 실행 지시문

기존 순차식 계층 분석의 H08-F02를 이 로컬 저장소에서 실제로 수행해라. 계획이나 상태 확인으로 끝내지 마라. 긴 시험은 백그라운드로 실행하고 로그를 보존해라. 진행 보고는 새 사실과 차단 지점 위주로 간결하게 한다.

## 시작 기준

1. git rev-parse --show-toplevel, git rev-parse HEAD, git status --short -uno로 로컬 환경을 확인한다. AGENTS.md, BRIDGE_RUNBOOK.md의 작업 기준과 운영 진단 순서, BRIDGE_TROUBLESHOOTING.md, workflow-evidence/hierarchy-1171dec/의 INDEX.md, H07-F02.md, H07-F02-Cross.md, H07-F02-proof.json, H07-F02-0144-completed.json, H08-preparation.md를 먼저 읽는다. H07의 과거 보류·재개 지시는 실행하지 않는다.
2. 분석 기준은 1171dec10f3e9a9265f42f59d7eb1923b95b416b이다. 새 격리 디렉터리에 고정 소스를 추출한다. H06-F02-snapshot/pinned-generic.js.txt와 pinned-registry.js.txt, manifest.json 및 H07 계측을 대조한다. 원본·변형·계측·실제 로드 파일의 SHA-256과 차이를 구분해 남긴다. 운영 제품 소스는 수정하지 않는다.
3. H07 교차 Run query_46469ff8-e991-4766-b6db-3bf80122aa9e는 양쪽 ACK와 RUN_COMPLETED로 종료됐다. H04~H07 재실행 금지. H08 전용 원장·requestId·준비 작업이 이미 있으면 먼저 대조하고 중복 생성하지 않는다.

## 검증 질문과 최소 대조군

고정 소스의 src/runtime/workers/generic-jsonl-worker.js, registry.js, contract.js, src/orchestration/code-change-service.js, src/repository/git-change-workspace.js와 실제 호출자·관련 테스트를 추적한다. 예상 결론을 정답으로 고정하지 않는다.

- Q1. 직접 어댑터에서 start 이전 T1 제출이 가능한가? 허용되면 T1 미정착 중 start로 S1을 만든 뒤 올바른 turnId·completed·문자열 text와 식별값 생략으로 완료시킨다. 제출 시점과 완료 후 내부 세션, 다음 T2의 실제 JSONL 세션이 null인지 S1인지 관측한다. start 선행, 명시 S1, 충돌 S2, 누락·빈 값·별칭 충돌 대조군을 둔다. 제출 자체가 불가능하면 실제 거절 지점과 부작용을 기록한다.
- Q2. registry와 서비스에서 같은 순서가 실제로 가능한가? start, persistThreadId, 제출, pending 정착·제거, 상태 변경, capture, persistCapture, 보고서 검증, 후보 확정과 종료를 순서대로 대조한다. T1·T2의 완료 순서를 신호로 제어하고 T3 제출을 T2 완료 전후로 나눠 전파 범위를 확인한다. 다른 pending과 지연 중복도 검사한다.
- Q3. 거절된 T1이 남긴 파일 변경이 T2의 capture에 포함되는가? 격리된 임시 Git 저장소에서 식별 가능한 파일 두 개와 같은 파일의 별도 변경을 사용한다. 공유 worktree와 분리 worktree, 순차와 실제 가능한 동시 경로를 대조한다. 변경 전후 Git 상태·diff 지문·capture 내용·저장 영수증·후보 귀속을 Turn별로 기록한다. 강제로 공유한 반례와 서비스에서 도달 가능한 경로를 구분한다.

각 실험에 입력·명령·기대 반증 조건·실제 관측·예외·종료 및 정리 결과를 남긴다. 계측이 실행 순서를 바꾸지 않았는지 대조한다. synthetic Node JSONL shim 사용을 검토 입력에 정확히 밝힌다. 실제 공급자 계약을 입증하지 못하면 그 항목만 미확정으로 두고 나머지를 진행한다.

## 실제 Bridge 검토

1. CHATGPT_WEB을 유지한다. H07 종료 기준 운영은 0.2.144, 빌드는 H07-F02-0144-completed.json과 대조한다. 게시 검사, 인증 health, 런처 VERIFIED, 서버·확장 빌드, runtimeReady, webConnected, 보존 모드를 현재 시점에 확인한다. H03-F02-X4-0128-preflight.json의 보호 4건을 run/session/delivery/tab/document/frame으로 전후 대조한다. 기존 사용자 초안과 진행 중 작업을 보존한다. 제한 셸 연결 실패는 일반 로컬 권한으로 인증 GET을 재확인한다. 원격 브랜치로 로컬 운영을 대체하지 않는다.
2. H08 전용 독립 Critic·Judge에게 고정 소스 발췌, 변형·계측 diff, 관측 자료와 중립 질문을 제공한다. 자체 결론과 상대 답변은 제외한다. 두 응답 저장·ACK 후 원문과 입력 지문을 고정하고 H08 전용 순차 교차 Critic → Judge를 진행한다. Critic ACK 이전에 Judge 교차 전송 금지.
3. HTTP 202나 timeout만으로 완료·미전송을 판정하지 않는다. 전송이 모호하면 재전송하지 말고 기존 Run·Turn·transcript·확장 소유자와 공식 영수증을 대조한다. 저장 후 ACK만 남으면 공식 ACK 조정만 사용한다. 기존 승인과 동일한 자료는 범위와 지문을 먼저 검증한다. H07 TURN 승인을 재사용하지 않는다.
4. 새 HELD/PENDING이면 원래 문서와 소유권, 인접 응답, captureId, reviewId, 지원 빌드를 확인한다. USER_MESSAGE_TEXT일 때만 런북의 inspect-prompt와 reverifyCopy=true를 동일 조건에서 한 번 사용한다. 기존 검증 영수증이 있으면 재사용한다. 재검증 불가 시에도 저장된 증거와 제한을 보고한다. wire·DOM·확보된 복사값의 길이와 지문, 실제 차이, 파일 위치를 제시하고 새 승인이 필요한 해당 Turn에서만 명시적 결정을 기다린다. 자동 승인, 임의 PAIR 확대, 강제 ACK·재로드, 원장 변경, 동일 조건 반복 호출, 제품 수정·배포 금지.

## 완료와 인계

독립 및 교차 답변 4건의 저장·ACK, 교차 RUN_COMPLETED, 각 역할별 실제 전송 수, 보호 소유권을 검증한다. 로컬 추론으로 Bridge 답변을 대체하지 않는다. Q1~Q3별로 실제 도달 경로, 반증된 가설, 남은 불확실성, 유지할 보호 책임을 구분한다. 중단 시 최초 실패 조건과 이미 완료된 작업을 따로 기록한다.

workflow-evidence/hierarchy-1171dec/에 H08-F02.md, H08-F02-Cross.md, H08-F02-proof.json 및 재현 자료를 작성하고 INDEX·런북·장애 이력을 갱신한다. 민감 원문과 인증 정보는 Git에 넣지 않는다. H09는 질문과 코드 범위만 준비하고 진입하지 않는다.
