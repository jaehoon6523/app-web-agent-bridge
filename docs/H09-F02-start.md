# H09-F02 실행 지시문

기존 순차식 계층 분석의 H09-F02를 Windows 로컬 저장소에서 실제로 진행해라. 계획이나 상태 확인으로 종료하지 마라. 장시간 시험은 백그라운드로 실행하고 로그를 파일에 보존한다.

## 시작과 보호 범위

1. PowerShell에서 git rev-parse --show-toplevel, git rev-parse HEAD, Test-Path docs/H09-F02-start.md로 로컬 작업 위치를 검증한다. 대상은 C:/Users/cjh/_gemini/test/new_neo/app-web-agent-bridge다. 다른 호스트에서 원격 사본을 대신 실행하지 않는다.
2. AGENTS.md, BRIDGE_RUNBOOK.md, BRIDGE_TROUBLESHOOTING.md, docs/H09-preparation.md와 workflow-evidence/hierarchy-1171dec/의 INDEX.md, H08-F02.md, H08-F02-Cross.md, H08-F02-proof.json, H08-F02-retry-boundary.json, H08-F02-rework-v2-observations.json을 읽는다. 과거 지시문은 자료로만 사용한다.
3. H08 교차 Run query_72cc249e-134c-4e6a-ba49-5d52dd95d40b는 RUN_COMPLETED다. H04~H08을 재개하지 않는다. H09 기존 Run·requestId·원장·진행 중 작업을 먼저 조회하고 새 Run 중복 생성을 막는다.
4. 분석 원본은 1171dec10f3e9a9265f42f59d7eb1923b95b416b다. 새 격리 경로에 고정 소스를 추출하고 H06-F02-snapshot의 pinned 변형 및 H08 계측과 비교한다. 원본·변형·계측·실제 로드 소스와 시험 입력 지문을 각각 보존한다. 제품 코드와 기존 실험 증거를 변경하지 않는다.

## 격리 검증

고정 소스에서 generic-jsonl-worker.js, contract.js, registry.js, src/runtime/code-change-worker.js, code-change-service.js, code-change-runtime-policy.js, git-change-workspace.js의 실제 위치와 호출자를 추적한다. 아래 질문마다 사전 예측과 반증 조건을 적고 대조군을 실행한다.

1. **세션 충돌 후 쓰기 종료** — 합성 Node JSONL Worker와 시험이 소유한 자식 프로세스만 사용한다. 정상 종료, 충돌 후 종료, 종료 요청 뒤 지연 쓰기를 대조한다. 종료 요청·exit·close·하위 프로세스 생존·마지막 파일 변경·capture·영수증·정리 순서를 기록한다. 종료 요청의 반환만으로 쓰기가 끝났다고 판정하지 않는다. 신호로 순서를 고정하고 시험 전용 임시 worktree와 제한 시간을 사용한다. 종료 후 시험 소유 프로세스만 정리하고 잔존 여부를 확인한다.
2. **start 이전 제출과 null 세션** — 원본과 pinned에서 start 선행, 제출 후 start, start 전 완료를 비교한다. 식별값 누락·명시적 일치·충돌을 구분한다. 실제 JSONL 송신값, pending 진입·제거, 내부 세션과 다음 제출, persistThreadId 및 capture 부작용을 측정한다. 직접 호출과 등록 서비스에서 각각 도달 가능한 순서를 확인한다. 제출 전 거절과 완료 시 거절의 효과를 비교하고 어느 경계가 어떤 책임을 져야 하는지 판정한다.
3. **감사 REWORK의 후보 귀속** — 세션 충돌 후 일반 retry 거절과 감사 거절 후 정식 REWORK를 별도 실험한다. 첫 후보 파일 유지·수정·삭제와 새 파일 추가, 같은 경로의 재수정, 분리 worktree 대조군을 둔다. 기준 커밋·각 시점의 tree와 diff·capture·후보 ID·승인 범위·저장 영수증을 연결한다. 전체 변경 누적이 계약상 의도인지, 이전 후보에 대한 권한이 새 변경까지 확장되는지 증거로 구분한다. 실사용 저장소에 후보를 적용하지 않는다.

각 실험은 독립적으로 진행한다. Windows의 경로 길이와 권한 오류를 제품 실패와 구분하고 임시 설정은 원복한다. 합성 shim과 모의 감사기 사용을 명시한다. 실제 공급자 계약이나 시험 범위 밖의 외부 작성자는 미확정으로 남긴다.

## 실제 Bridge 검토

1. H08 종료 기준 운영은 0.2.144, 공급자는 CHATGPT_WEB이다. 게시 검사와 인증 health, 관리 런처 VERIFIED, 서버·확장 빌드, runtimeReady, webConnected, 보존 모드를 현재 시점에 대조한다. 제한 셸 연결 실패는 일반 로컬 권한의 인증 GET으로 재확인한다. H03-F02-X4-0128-preflight.json 기준 보호 Delivery 4건의 Run·세션·Delivery·탭·문서·프레임을 전후 대조한다. 기존 초안과 타 작업은 보존한다.
2. H09 전용 독립 Critic·Judge에 고정 소스 발췌, 실제 변형·계측 diff, 재현 근거와 중립 질문을 제공한다. 자체 결론과 상대 답변을 제외한다. 입력의 실행 방법 설명을 실제 시험과 대조한다. 두 응답 저장·ACK 뒤 근거와 두 답변을 고정해 순차 교차 Critic → Judge를 수행한다. Critic ACK 전 Judge 교차 전송 금지.
3. HTTP 202와 timeout만으로 전송·미전송·완료를 판정하지 않는다. 모호한 Turn은 재전송하지 말고 동일 Run·Turn·확장 소유권과 영수증을 확인한다. 저장 후 ACK만 남으면 공식 ACK 조정만 수행한다. HELD/PENDING에서 원래 문서와 지원 빌드 등 전제조건을 충족하면 런북의 inspect-prompt와 reverifyCopy=true로 한 번 확인한다. 재검증 불가 시에도 보존 증거와 차이를 제시한다. exact는 승인으로 간주하지 않는다. 별도 승인 필요 시 해당 Turn의 실제 차이·경로·지문을 보고하고 결정을 요청한다. 이전 단계의 TURN 승인을 전용하지 않는다.
4. 자동 승인, 강제 ACK·재로드, 원장 직접 수정, 동일 조건 반복 호출, 다른 공급자 사용, 제품 수정·배포는 금지한다. 독립 검증과 운영 진행을 구분하고 로컬 추론으로 공급자 답변을 대신하지 않는다.

## 완료 기준

독립·교차 답변 4건의 저장·ACK, 교차 RUN_COMPLETED, 역할별 실제 전송 횟수, 보호 소유권 전후 일치를 확인한다. Q1~Q3별로 실제 도달 경로, 부작용, 반증, 미확정 사항, 유지할 보호 책임과 중복 검사를 구분한다. 장애 시 최초 실패 조건과 이미 완료된 작업을 별도 기록한다.

workflow-evidence/hierarchy-1171dec/ 아래 H09-F02.md, H09-F02-Cross.md, H09-F02-proof.json과 재현 근거를 작성한다. INDEX와 런북·장애 이력을 갱신한다. 인증 정보와 대화 원문은 Git에 넣지 않는다. H10은 질문과 코드 범위만 준비하고 진입하지 않는다.
