**완료됨. 아래는 당시 절차 기록이며 재실행 금지.** H07-F02 양쪽 ACK와 RUN_COMPLETED, 운영 0.2.144 VERIFIED 확인.

# H07-F02 교차 검토 재개 지시문

현재 로컬 Bridge 저장소에서만 실행한다. 독립 검토와 H04~H06은 완료 상태로 보존한다. AGENTS.md, BRIDGE_RUNBOOK.md의 작업 기준·운영 진단 순서·H07 항목, BRIDGE_TROUBLESHOOTING.md, 이 폴더의 INDEX.md, H07-F02-start.md의 분석 질문, H07-F02.md, H07-F02-Cross.md, H07-F02-proof.json, H07-F02-prompt-investigation.md와 H07-F02-prompt-position-audit.json을 읽어라. 과거 실행 스크립트와 신규 Run 생성 절차는 실행하지 마라.

## 대상

- 분석 기준 1171dec10f3e9a9265f42f59d7eb1923b95b416b, 공급자 CHATGPT_WEB, 게시 목표 0.2.143, 기존 보류 응답의 처리 가능 버전 0.2.142
- Run query_46469ff8-e991-4766-b6db-3bf80122aa9e
- requestId b6cb4db4-436f-4dae-8436-077bae887595
- Critic plain_turn_7208cc2a-4912-4a7b-9376-0df53c86f9c8
- reviewId b6bc1b3e4a09004255f206130fdf38862c43df5eec03664e673bd446fb8bd5f3
- wire 116182B SHA-256 f6cf5a4c0f9f59458e5731d35f563d088ca60fac02d29938a5ce9be86fccb7b8
- USER_MESSAGE_TEXT 116104B SHA-256 74180600a13a7589fc1658f680112e23fd83cb6b3cba405972e1486d2f4a7a4d

## 배포 보류 시 판정

게시 빌드 build-cfabd09eb71f2ea41ed6f790cc977de8874c624d0fc10df2d64a736ea6a48af1이다. 운영 서버와 인증 확장이 모두 0.2.142이고 기존 확장 빌드 build-c1dcd7028174731e8ca7d1bd25e7a71bf1ea93b1dee37e2850f4c22b2e05b879이며 런처가 PARKED_DELIVERIES_UNVERIFIED로 보류 중이면, 보류 응답의 승인과 복구는 기존 0.2.142의 공식 경로에서 진행 가능하다. 기존 소스는 git show 22cb474:<경로>로 확인한다. 버전이 섞였거나 전환 중이라면 안정될 때까지 읽기만 한다. 기존 Run의 Critic binding은 root로 남아 있다. /api/delivery-review 조회에서 같은 Run·Turn·Session·탭·문서·프레임을 먼저 대조하고, 확장이 보고한 실제 conversationUrl의 SHA-256이 d3e977841047ec9ad14a24c826bb77222f6f30b315b793d6a737f6fdc6f07252인지 확인한다. 검증된 URL로 다시 조회해 exact=true, hasCompletedDelivery=true, extensionBusy=false, 소유권 충돌 없음을 확인한다. 이 검사는 기존 HELD 단계에만 적용한다. 주소나 원장을 덮어쓰지 마라.

Critic ACK 후 관리 런처가 자동 전환할 수 있다. Judge 전송 여부와 실행 중인 작업을 먼저 관측하고 전환만을 이유로 재호출하지 않는다. 양쪽 ACK 후 0.2.143 운영 적용과 보호 소유권을 다시 확인한다. 강제 재로드나 탭 닫기는 하지 않는다.

## 순서

1. git rev-parse --show-toplevel, node scripts/sync-provider-catalog.mjs --check-published와 인증 health를 대조한다. 게시·서버·인증 확장 빌드, runtimeReady, webConnected, 보존 모드와 기존 보호 Delivery 4건의 run/session/delivery/tab/document/frame을 확인한다. 제한 셸 timeout은 일반 로컬 권한으로 읽기만 재확인한다. 기존 교차 Run·transcript·영수증과 두 독립 응답 지문을 먼저 읽는다. 진행 중이면 관측하고 완료면 재호출하지 않는다. 저장이 끝났다면 해당 역할의 공식 ACK 조정만 한다.

2. Critic UI 제출 1회, 동일 Turn과 HELD captureId·보존 응답·사용자 및 인접 응답 귀속을 대조한다. PENDING이면 review.expectedPath, observedPath를 읽어 위 지문과 실제 차이(백틱 70개, json 표식 두 번 삭제)를 다시 검증한다. 앞부분 일치와 수동 복사 결과로 승인을 대체하지 마라. 차이·경로·지문을 보고하고 별도 명시적 Critic TURN 승인이 없으면 여기서만 멈춰라. 이 문서 자체는 승인 지시가 아니다.

3. 사용자가 이번 DOM 차이에 대해 명시적으로 TURN 승인을 허용했고 아직 PENDING인 경우에만 POST /api/plain-sequential-query/{runId}/approve-prompt 에 기존 requestId, role=CRITIC, turnId, reviewId, scope=TURN을 JSON으로 한 번 보낸다. 승인 대상은 116104B DOM 관측값이다. 검토 근거·시각·reviewId를 기록하되 사용자 대화·토큰은 기록하지 않는다. APPROVED와 동일 영수증이 이미 있으면 승인 호출을 생략한다.

4. 기존 응답 보존 및 승인 일치, 동일 Turn의 SUBMITTING 복구 전용 분기를 확인한 뒤 POST /api/plain-sequential-query/{runId}/resume 에 {"provider":"CHATGPT_WEB"}만 한 번 보낸다. Critic 재전송·재결속·재입력 금지. 기존 응답의 저장 및 ACK 이후에만 동일 Run Judge의 최초 전송을 허용한다. 이미 Judge 시도 기록이 있으면 새 전송을 막고 상태부터 확인한다. Judge의 새 차이에 Critic 승인을 전용하지 않는다. 모호한 전송, 새 승인 필요, 소유권 충돌 시 원본과 호출 수를 남기고 중단한다.

5. HTTP 202를 완료로 세지 않는다. 두 역할의 실제 응답 귀속·영수증·PERSISTED·ACK_CONFIRMED, 각 누적 제출 1회, RUN_COMPLETED와 보호 소유권을 대조한다. 기존 독립·교차 응답 4건과 고정 소스·격리 실험을 비교해 H07 질문별 확정·반증·미확정·유지할 책임을 구분한다. synthetic shim을 실제 공급자 계약으로 확대하지 않는다. 보고서·교차 기록·proof·INDEX·런북과 장애 이력에 결과를 병합한다. H08은 질문과 파일 범위만 준비한다. 제품 수정·배포·강제 ACK·원장 직접 변경·동일 조건 반복 호출은 금지한다.
