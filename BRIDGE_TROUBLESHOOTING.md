# Bridge 장애 및 복구 이력

## F04 0.2.144 로컬 Bridge 복구

제한 셸에서 관리 런처는 `SERVER_STARTING`과 `HTTP server listening`을 남겼지만 localhost health 요청은 timeout됐다. 일반 Windows 로컬 권한의 netstat에서 PID 10764가 LISTENING으로 보였고 같은 권한의 인증 GET도 timeout됐다. 따라서 이 경우는 셸만의 관측 차이가 아니었다. 내가 시작한 런처를 Ctrl+C로 정상 종료하고, 검증된 게시 커밋 7173879를 기존 DB와 `BRIDGE_PRESERVE_PENDING_DELIVERIES=1`로 일반 로컬 권한에서 다시 기동했다. health 200, 서버·확장 0.2.144, 게시 빌드 일치, `release.runtimeReady=true`, `webConnected=true`와 보호 Delivery 4/4를 확인했다. top-level `webRuntimeReady=false`와 `release.runtimeReady=true`는 별도 응답 필드로 기록한다. [F04 검증 기록](docs/F04-apply-receipt-progress.md).

재현 시 listener 한 줄만으로 복구 성공을 선언하지 않는다. `/api/health`의 인증 응답, PID, 게시 버전·전체 빌드 ID, 확장 연결과 `release.runtimeReady`, 로컬 dashboard 응답 및 보호 소유권을 함께 확인한다. timeout이나 첫 `SERVER_STARTING` 로그만으로 기존 프로세스를 종료하지 말고 런북의 권한·대상·DB 대조 절차를 따른다.

## H03-F13 감사 재개 중단

[격리 관측](workflow-evidence/hierarchy-1171dec/H03-F13-restart.json)은 REVIEW_RUNNING 저장 직후 시험 자식 종료를 재현했다. 재기동 시 RECOVERY_REQUIRED가 남고 작업·워커는 없었다. 실제 공급자 전송 중단 결과는 미확정이다. 운영 Run 재전송 없이 기존 영수증과 상태를 확인한다.

## H03-F04 교차 Critic 본문 대조 · 0.2.144

독립 검토는 저장·ACK 완료, 교차 Critic은 개별 승인 후 저장·ACK됐다. 공식 `reverifyCopy`에서 Critic wire와 공급자 복사값은 31,073B, SHA-256 `90f2a9bd73cf8fbc9a3ebf2657697de60077a620a2f2e77e3b1c5d630c5e0263`으로 일치했다. DOM은 31,059B, SHA-256 `8a81c11dd1c2b59ccabe10bf668eae6e98061c6dcf8f6dcdd4c7b333fcc27f57`이며 백틱 14개가 빠졌다. 백틱 제거 후 두 문자열은 같았다. Judge는 38,164B wire·복사값과 38,148B DOM 사이 백틱 16개 차이로 개별 승인 대기다.

복사값 일치는 개별 TURN 승인을 대신하지 않는다. 해당 승인 후 기존 Run의 공식 복구 경로만 사용한다. 미확정 전송을 다시 보내거나 강제 ACK하지 않는다. 보호 Delivery 4건 소유권은 일반 로컬 권한의 인증 조회에서 일치했다. [증명](workflow-evidence/hierarchy-1171dec/H03-F04-proof.json) · [판정](workflow-evidence/hierarchy-1171dec/H03-F04-Cross.md)

F01 준비 테스트의 제한 셸에서는 junction 권한과 HTTP 기동 제한이 실패했다. 일반 로컬 권한의 초기 시험은 81/83이었다. 준비 API의 409를 계측하니 `ISOLATED_PLAIN_WORKER_ONLY`였고 dotenv가 운영 모드를 상속한 상태였다. 공식 `scripts/run-tests.mjs`처럼 시험 프로세스의 `BRIDGE_ISOLATED_PLAIN_WORKER`와 `BRIDGE_PRESERVE_PENDING_DELIVERIES`를 0으로 지정해 선택한 84건 모두 통과했다. 초기 시간 초과의 원인을 전부 확정한 것은 아니다. 운영 서버 장애로 판정하지 않는다.

## H09-F02 Windows 시험 권한과 전송 승인

고정 소스 제한 셸에서 workspace 테스트의 symlink EPERM 4건과 Git MSYS 권한 오류 1건이 발생했다. 일반 로컬 권한에서 같은 workspace 파일은 11/11 통과했다. 운영 장애로 분류하지 않는다. [시험 범위](workflow-evidence/hierarchy-1171dec/H09-F02.md)

H09 내부 소스 전송은 자동 검토에서 차단됐다. H08의 자료 승인을 전용하지 않고 H09 별도 자료 승인을 받은 뒤 진행했다. 로컬 재현 디렉터리 표기 하나가 블라인드 검사에 걸려 해당 표기만 제거하고 지문을 새로 기록했다. [자료 지문](workflow-evidence/hierarchy-1171dec/H09-F02-packet-revision.json)

첫 Run은 Critic BINDING에서 hasFocus 검사로 실패했다. 발신 시작 기록이 없고 Worker diff가 일치해 공식 sourceRunId 전체 재사용 경로로 연결했다. 기존 탭의 tab-preflight 후 진행했으며 Worker는 재실행하지 않았다. 교차 두 Turn은 DOM에서 백틱 42개가 빠져 PENDING이었다. 공식 reverifyCopy는 wire와 일치했다. 각 Turn의 사용자 승인 후 같은 Run을 재개했다. 양쪽 저장·ACK와 완료를 확인했다. [차이](workflow-evidence/hierarchy-1171dec/H09-F02-held-diagnostic.json) · [Judge 차이](workflow-evidence/hierarchy-1171dec/H09-F02-judge-held-diagnostic.json)

Windows 긴 경로의 임시 설정과 원복은 [H08 복구 이력](#h08-git-capture)을 따른다. H09에서도 캡처·transcript 저장 뒤 원래 미설정 상태로 원복했다.

<a id="h08-git-capture"></a>
## H08-F02 Windows Git checkout과 capture · 0.2.144

첫 독립 Run은 Worker thread·transcript·역할 Turn 생성 전 실패했다. 두 번째는 WORKER_GIT_CAPTURE에서 실패했고 역할 Turn과 transcript 및 diff는 없었다. 원래 운영 stderr는 확보하지 못했다. [격리 checkout](workflow-evidence/hierarchy-1171dec/H08-F02-checkout-probe.json)과 [격리 capture](workflow-evidence/hierarchy-1171dec/H08-F02-capture-probe.json)에서 긴 경로 오류를 재현했고 longpaths=true에서 성공했다.

같은 Windows 호스트의 격리 복제본에서 `node workflow-evidence/hierarchy-1171dec/H08-F02-checkout-probe.mjs`와 `node workflow-evidence/hierarchy-1171dec/H08-F02-capture-probe.mjs`로 확인한다. 기존 증거 파일을 보존한 새 사본에서 실행한다. 제한 셸의 권한 오류는 일반 로컬 권한에서 구분한다.

이전 Run에 역할 Turn·전송이 없음을 대조한 뒤에만 새 실행의 필요성을 판단한다. H08에서는 로컬 core.longpaths 미설정 상태를 확인해 임시 적용했다. checkout 뒤 바로 원복한 두 번째 시도는 capture까지 보호하지 못했다. 마지막 시도는 Worker diff와 transcript 저장을 확인한 뒤 원래 미설정 상태로 원복했다. 독립·교차 완료와 보호 4/4는 [증명](workflow-evidence/hierarchy-1171dec/H08-F02-proof.json)에 있다. 운영 실패의 정확한 stderr와 실제 공급자 계약은 미확정이다.

## H07-F02 교차 Critic 본문 불일치 조사 · 0.2.142

<a id="h07-prefix"></a>
후속 [대화 페이지 식별 구현](BRIDGE_RUNBOOK.md#conversation-prefix)은 발신 메시지별 앞부분을 사용한다. H07의 저장된 user-raw.html을 격리 Chrome에서 확인했다. 공급자 CSS 없이 innerText가 113,577B로 바뀌고 offset 3부터 달랐다. whitespace-pre-wrap 클래스에 white-space:pre-wrap을 적용하면 관측 본문 116,104B와 일치했다. 텍스트 노드와 br을 읽는 matchSentMessages는 두 경우 모두 116,182B wire의 앞부분과 일치했다. 사용자 노드만 재검증한 결과이며 운영 응답 복구나 기존 보류 승인 근거로 집계하지 않는다.

작성창 지문은 wire와 일치했다. 저장된 `USER_MESSAGE_TEXT`에는 백틱 70개와 JSON 펜스 레이블 두 개가 빠져 Generic 발췌 구문 검사가 실패했다. 같은 사용자 메시지의 수동 복사값은 메모장 CRLF 저장 효과를 구분한 비교에서 wire와 일치했다. 원시 클립보드 바이트와 공급자 내부 모델 입력은 미확인이다. 현재 PENDING 지문은 승인하지 않았다. [상세 조사](workflow-evidence/hierarchy-1171dec/H07-F02-prompt-investigation.md) · [위치별 차이](workflow-evidence/hierarchy-1171dec/H07-F02-prompt-position-audit.json). 공식 경로가 동일 Turn의 복사 증거를 검증하기 전에는 기존 요청을 재전송하거나 승인하지 않는다.

## H06-F02 교차 Critic 증거 저장 실패 · 0.2.138

[완료 레코드 대조](workflow-evidence/hierarchy-1171dec/H06-F02-Cross.md)에서 확장 응답 21,019B와 실패 영수증을 확인했다. 서버 UI 이벤트 부재와 확장 응답 부재를 구분한다. 아래는 최초 관측이다.

독립 Critic·Judge는 각 1회 UI 전송, 응답 저장, ACK를 확인했다. 교차 Run `query_69967ed8-0c21-42f6-95a4-db35c8b5fd51`의 Critic은 `BROWSER_PROMPT_REQUEST_ACCEPTED` 뒤 `WEB_TURN_AMBIGUOUS`로 `RECOVERY_REQUIRED`가 됐다. `UI_SEND_ATTEMPT_CONFIRMED`, user/assistant message ID, `RESPONSE_SAVED`, ACK는 없다. Run 생성 HTTP 202는 전송 성공으로 계산하지 않는다.

공식 DOM 검사는 `QUERY_OBSERVATION_UNAVAILABLE`로 끝났다. 원장에 단일 send confirmation이 없어서 target을 만들 수 없었다. Read-only delivery review에서는 server와 extension의 currentDeliveryId·sessionId·runId가 같았지만 extension conversationUrl은 실제 기존 ChatGPT 대화 URL, server 기대값은 root URL이라 `exact=false`; 기존 four protected slots도 그대로 반환됐다. 이를 다른 Turn 또는 단순 표식으로 맞추지 않는다.

고정 소스에서 SUBMITTING 재개의 `inspectQueryRecovery`는 기존 전달·응답을 조회한다. 이 경로에 web.submitTurn 호출은 없다. 동일 Turn 공식 resume을 한 번 수행한 뒤 `SAME_TURN_RESPONSE_INVALID`와 responseStored=false가 남았다. 이 결과는 UI 전송 여부를 확정하지 않는다. 같은 요청을 반복하지 말고 원장·extension exact check·message identity가 새로 입증될 때까지 해당 Run을 보존한다. Judge는 NOT_STARTED이며 시작하지 않는다. 자세한 증거는 [H06-F02 교차 기록](workflow-evidence/hierarchy-1171dec/H06-F02-Cross.md).

별도 입력 품질 문제도 발견됐다. H06 독립 입력은 “No provider shim was used”라 했지만 실험 코드는 임시 service/adapter에 synthetic Node JSONL shim을 사용했다. 기존 입력·응답은 보존했고 provenance를 정정했다. 해당 답변을 실제 공급자 계약 검증으로 확대하지 않는다. [정정과 재개 제한](workflow-evidence/hierarchy-1171dec/H06-F02-input-correction.md).

## H05-F02 교차 입력 보류 및 복구 완료 · 0.2.138

Judge 승인에서 DASHBOARD_ORIGIN_REQUIRED가 발생했다. 원장 PENDING 유지 확인 후 H05-F02-live.mjs:19와 동일한 로컬 Origin을 포함해 TURN 승인했다. 기존 응답만 복구해 양쪽 ACK와 [Run 완료](workflow-evidence/hierarchy-1171dec/H05-F02-0138-completed.json)를 확인했다. 아래는 승인 전 이력이다.

Judge에서 DOCUMENT_NOT_FOCUSED 확정 미전송 후 사용자가 동일 Turn 재결속을 허용했다. COMPOSER_USER_EDITED 탭은 보존하고 다른 관리 문서의 무편집·무첨부·지문 일치 입력을 재사용했다. 최초 제출 뒤 PLAIN_PROMPT_MISMATCH로 바뀌면 미전송 재결속 절차를 종료한다. [실행 기록](workflow-evidence/hierarchy-1171dec/H05-F02-Cross.md)

첫 독립 Run은 Worker 체크아웃 전에 실패했다. 격리 재현에서 Windows 경로 길이 제한을 확인했으나 운영 stderr가 없어 최초 실패 원인은 추정이다. 로컬 Git longpaths를 일시 적용해 체크아웃한 뒤 원래 설정을 복원했다. 독립 답변 두 건은 저장·ACK됐다.

교차 Critic은 전송 전 포커스 실패와 작성창 재검증을 거쳐 1회 전송됐다. 공식 검증은 PLAIN_PROMPT_MISMATCH로 보류했다. [비교 지문과 차이](workflow-evidence/hierarchy-1171dec/H05-F02-0138-prompt-review.json)에 따르면 27줄에서 백틱 56개가 빠졌다. 나머지 문자는 일치한다. 자동 승인과 재전송을 금지하고 기존 PENDING과 소유권을 보존한다. [실행 기록](workflow-evidence/hierarchy-1171dec/H05-F02-live-state.json)

<a id="x4-0131"></a>
## X4 Query 재기동 복구 배포 (2026-12-28)

0.2.131을 `npm.cmd run providers:sync -- --release=0.2.131 --stage-only`로 준비하고 회귀 후 `npm.cmd run providers:sync -- --publish`로 게시했다. 관리 런처가 PARKED_DELIVERIES_UNVERIFIED로 보류했다. 기존 유지보수 탭이 같은 창에서 비어 있음을 확인하고, 전용 콘솔만 정상 종료한 뒤 이전 인계 도구의 별도 실행 사본에 0.2.130 부팅·수신기·소유권 지문과 최신 X4 원장 지문을 고정했다. 이전 버전용 명령을 재실행하지 않는다.

인증된 rebind와 prepareUpdate로 5건을 보관한 뒤 원래 전체 지문을 대조해 X4를 복귀시켰다. 별도 liveQueryProof는 반환되지 않았다. `node scripts/sync-provider-catalog.mjs --check-published` 후 보존·격리 Worker 설정으로 `node scripts/start-live.mjs`를 기동했다. Windows가 PID 13260을 재사용해 새 부모 23324, 서버 생성 시각과 확장 부팅 지문을 대조했다. 런처 VERIFIED, runtimeReady, 대상 수신기 0.2.131과 보호 4건을 확인했다. [전환 전](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-preflight.json) · [인계](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-handoff.jsonl) · [전환 후](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-final.json)

격리 서버 시험은 제한 환경에서 agentReport.close 실패 후 호스트 임시 포트에서 통과했다. 운영 전달 조회에서 Run·세션·탭·문서·프레임·대화 URL 및 ID, 유휴 상태, 완료 응답 부재, ACK 부재와 충돌 없음을 대조했다. 실제 복구 요청은 보내지 않았다.

<a id="x4-bootstrap"></a>
## X4 보존 최초 전환 (2026-12-28)

0.2.129의 v2는 현재 소유 탭이 살아 있으면 갱신을 거절한다. 새 기능은 갱신 전 확장에 없으므로 버전 변경만으로 해결되지 않는다. 이 사례에서만 사용한 절차이며 이미 게시한 뒤에는 반복하지 않는다.

1. 동일 창의 별도 빈 관리 탭에서 `npm.cmd run release:handoff -- preflight <tabId>`로 원장·메시지 쌍·보호 4건을 확인했다. 전용 콘솔 구성원을 대조하고 기존 런처와 서버만 Ctrl+C로 정상 종료했다. 콘솔 분리 후 같은 셸에서 Node를 실행하면 핸들 오류가 나므로 새 셸을 사용한다.
2. BRIDGE_ISOLATED_PLAIN_WORKER와 BRIDGE_PRESERVE_PENDING_DELIVERIES를 각각 1로 설정하고 `npm.cmd run release:handoff -- apply <tabId>`로 관리 Bridge를 기동했다. 기존 rebind가 X4를 소유자 그대로 보관했다. 공개 진단에서 유지보수 세션 ID가 가려져 첫 검사가 중단됐다. 인증된 inspectDelivery로 세션과 ROOT_READY를 대조하고 같은 기록에서 이어갔다.
3. 보관 5건의 v2 지문과 새 부팅을 prepareUpdate로 검증했다. 복귀 직전 보관 지문과 복귀 예정 상태의 원래 지문을 저장 직렬화 구간에서 모두 대조했다. RESTORED 후 수신기 UUID는 바뀌었고 저장된 소유 문서와 실제 메시지 ID 쌍은 유지됐다. 별도 liveQueryProof 미반환 원인은 미확정이다. 일회성 프로세스의 리스너 수 경고에 대해 임시 어댑터 종료 처리를 추가했다. 전환 자체는 반복하지 않았다.
4. VERIFIED 후 `npm.cmd run providers:sync -- --publish`, `node scripts/sync-provider-catalog.mjs --check-published`, 같은 환경의 `node scripts/start-live.mjs` 순으로 진행했다. 초기화 중 503과 조회 시간 초과가 있었다. 런처 VERIFIED와 runtimeReady 이후 `npm.cmd run release:handoff -- verify <tabId>`로 MANAGED를 확인했다. X4가 진행되면 고정 원장 검사가 실패하므로 이후에는 과거 전환 기록을 참조한다. 복사·재전송·응답 복구·ACK는 수행하지 않았다.

<a id="blind-audit-auth-query-differential"></a>
## PR 영향 범위 블라인드 감사 — 인증 조회 경로 구분 (2026-12-23)

- `POST /api/session`은 존재하지 않는 경로로 `Unknown API route`를 반환했다. 이는 인증 상태와 무관하다.
- 공식 `POST /api/dashboard/session`에 Host 셸에서 Origin만 포함한 요청은 `403 LOCAL_BROWSER_REQUIRED`였다. 코드상 loopback peer, configured Host, `Sec-Fetch-Site: same-origin`, 허용 Origin 모두 필요하다. 세션은 발급되지 않았고 token/body를 출력하지 않았다.
- 이전 인증된 `GET /api/delivery-review`의 `503 DELIVERY_INSPECTION_UNAVAILABLE`은 인증 후 inspection 예외다. 이전 `GET /api/selector-diagnostics` 성공에서 관찰한 Claude owner tab은 별도 사실이며, 실제 소유권 불일치나 extension disconnect가 아니다.
- 세션을 OS/browser 저장소에서 추출하거나 응답 원문을 내보내지 않는다. Dashboard 진단 로그 저장도 raw selector payload가 들어갈 수 있어 이 감사에서 취소했다. route·auth 종류·status·비민감 code·시점 차이를 [조회 차이표](workflow-evidence/pr-impact-blind-audit/auth-query-differential.json)에 기록한다.
- 재기동 승인은 남아 있지만 최신 owner snapshot을 얻지 못해 종료·재기동은 수행하지 않았다. 현재 소유권은 `NOT_REOBSERVED`다. 조회가 복구되면 같은 시점에 health, delivery-review, selector-diagnostics를 재수집하고 보호 조건 통과 후 기존 터미널 Ctrl+C와 공식 launcher만 사용한다.
- 감사 준비와 source 조사 자료는 [PR 영향 범위 evidence](workflow-evidence/pr-impact-blind-audit/)에 있다. Worker/Critic/Judge는 아직 실행되지 않았다.

<a id="blind-audit-worker-reviewer-bind-failure"></a>
## PR 영향 범위 감사 — Worker 완료 후 Critic bind 실패 (2026-12-23)

- 승인된 공식 재기동은 PID 7836 정상 종료 및 listener 해제 뒤 현재 root의 `start-live.cmd`로 완료됐다. 감사 WORKSPACE는 e59770f detached target, Controller DB는 `%LOCALAPPDATA%\Bridge-Audit\pr-impact-e59770f\controller`의 별도 경로, conversation-store pointer 없음, 보존 모드 on이다. extension build/버전은 재기동 전후 동일했고 reload하지 않았다.
- 새 Run `plain_b2e1b940-cfb7-4f07-9f66-bfba4696a411`에서 Worker는 보고서 문서 하나를 작성했고 diff artifact 11,151 bytes로 저장됐다. Worker 응답 및 문서는 `workflow-evidence/pr-impact-blind-audit/worker/worker-report.md`에 보존한다.
- Critic은 `TURN_FAILED`, `OWNERSHIP_BIND`, `PREPARATION_TAB_OWNERSHIP_BIND_FAILED`; 진단은 `dispatchStatus=NOT_DISPATCHED`, `sendAttempted=false`, `browserDispatchStarted=false`, message ID 없음이다. 이는 extension disconnect나 Critic 응답 거절이 아니라 전송 전 탭/session ownership bind 실패다. Judge는 시작되지 않았다.
- 코드에는 저장된 Worker diff를 새 independent reviewer Run에서 `diffMode:"reuse"`로 재사용하는 경로가 있다. 하지만 해당 run의 UI 입력 chooser가 automation 세션에서 만료돼 이 재사용 Run은 생성하지 않았다. Worker를 재실행하거나 run state를 직접 수정하지 않았다. [runtime status](workflow-evidence/pr-impact-blind-audit/runtime-status.json)에서 정확한 role 상태와 미해결 경계를 확인한다.
- Worker가 report-only 요청에도 다섯 테스트를 시도했으나 모두 test body 전 `spawn EPERM`으로 실패했다. 성공한 테스트로 기록하지 않으며, 이 감사에서 제품 코드를 수정하지 않았다.

### 격리 재현 및 진단 개선 후속

- 과거 실패의 당시 source/extension build 차이와 런타임 storage 값을 재현 자료 없이 확정하지 않았다. 별도로 현재 source에서 ownership 검증 함수를 호출하는 격리 회귀를 추가했다. 검증 항목은 missing record, read failure, window/document mismatch, ACK, role mismatch, 같은 tab owner Delivery 충돌, handoff binding mismatch, 정상 같은 역할 handoff, 다른 Provider의 다른 tab Delivery다. preflight가 실제 bind보다 약했는지도 각 fixture에서 확인했다.
- 진단 API는 기존 boolean 호출을 유지하고 `{details:true}`에서 reason 및 tab/window/document/role만 반환한다. `store.bindSession()` 뒤 실패한 rebind는 binding identity를 조건부 복원하고, 복구 과정에서 Delivery snapshot이 있으면 보존 우선으로 rollback을 막는다. 원문/인증값은 기록하지 않는다.
- preflight는 일반 사용자 tab을 거절하고 미 ACK `web_prep_*` 준비 소유자를 검증한다. 실제 역할 bind는 문서·창·역할·handoff·Delivery를 재확인한다. 통합 집중 회귀는 75/75 통과했다.
- 현재 서버의 확장 build는 `build-d6968e9…`, source build는 `build-a27bd55…`로 불일치했다. 설치 중인 확장 코드의 reload handler는 `currentDeliveryId` 또는 임의 `deliveryScopes` 미결 시 reload를 `BUSY`로 거절한다. Claude Delivery 소유권을 변경하지 않고 live update/reload를 진행할 수 있다는 증거가 없어 설치 확장을 재로드하거나 감사 Run을 시작하지 않았다. source 변경은 아직 live 검증되지 않았다.
- 새 Run은 미생성. 신규 Worker/Critic/Judge 실전 실행 및 blind finding은 없음. 독립적으로 통과한 focused tests는 live Bridge workflow 성공 근거가 아니다.

<a id="pr11-browser"></a>
## PR #11 브라우저 회귀 재현 (dec0043 기반, Windows Node 22)

- 구조화된 준비 테스트는 기본 평문 모드에서 시작하지 않도록 structuredCodeChange를 선택한다. UF-05와 UF-24의 준비 응답 및 UF-01A의 초기 요청을 개별 확인했다. 세션 응답의 plainWorkerAvailable이 false이면 미등록 API 폴링을 생략한다.
- 확장 모의 환경에서 마지막 메시지 리스너만 보존하면 인증 거절 후 재연결이 멎는다. 전체 리스너에 전달하고 응답은 첫 건만 쓴다. HTML 주입은 replace 콜백으로 처리해 스크립트 속 치환 문자가 해석되지 않게 한다.
- `node --experimental-sqlite --test scripts/content-lifecycle-browser-suite.mjs`에서 초안 경합은 activePreparation을 명시하고 선행 조회 중 자동 폴링에 의존하지 않는다. 새 작업 가능 상태를 확인한 후 새 요청에만 오류를 주입한다. 최초 19/20, 마지막 new-run 수정 후 단독 1/1. `npm run test:ui`에서 실제 적용 확인 버튼과 모바일 탐색을 거쳐 pageErrors가 비어야 한다.
- 첫 전체 실행에서 Windows T00 P12가 30초를 넘겨 별도 호출에서도 재현됐다. 테스트 자체의 Windows T00 한도만 60초로 바꾼 뒤 `node --experimental-sqlite --test --test-name-pattern="diagnostic fixture callers|separate file budget" tests/platform/test-runner-gate.test.js` 2/2 통과. 실제 잠금 4종의 재시도와 로그 닫힘 검사는 유지한다. selector-repair.test.js는 기존 180초에 16건까지 끝나 Windows 파일 예산만 360초로 지정했다. `node scripts/run-tests.mjs tests/selector-repair.test.js`의 FILE_RESULT와 종료 코드를 확인한다.
- Windows Node 22 재실행에서 개별 292개 파일은 통과했지만 discovery-4가 server-cutover 실행 중 25분에 도달했다. 정리 계약을 기존 직렬 그룹에 배치하고 25분 제한과 전체 목록을 유지했다. repair-plan.log 43/43 통과. 새 전체 판정은 repair-full.log의 VERIFICATION 결과로 확인한다.
- agent-diagnostics-complete.test.js의 두 번째 EPERM 기대가 간헐적으로 실패했다. ready는 첫 기록만 기다리므로 100ms 뒤 예약된 SERVER_CREATED 수집이 쓰기 거부 해제 뒤 성공할 수 있다. 거부 중 refresh를 기다려 해당 쓰기를 끝낸 뒤 deliveryFailure와 서버 복구를 구분한다. repair-focused.log의 42번째 검사 통과.
- 후속 변경으로 discovery 단계의 25분 경과만 경고로 전환했다. Windows Node 22에서 4초 축소 실험으로 느린 성공, 실패 종료 코드 유지, 동일 파일 반복 시 정지 감지를 확인했다(warn-smoke.log). warning-plan.log 44/44. repair-full.log는 이 변경 직전의 격리 사본이다.
- 전체 검증 단계에 경고 정책을 확장했다. Windows Node 22에서 `node --experimental-sqlite --test --test-concurrency=1 tests/verification-plan.test.js tests/test-completion-gate.test.js tests/platform/test-runner-gate.test.js`로 검사한다. all-warn-smoke.log는 느린 성공·실패·정지·wave, all-warn-file.log는 예산 초과 후 실제 완료한 파일의 결과다. 처음 집중 실행에서 server.listening 6초가 경합으로 만료되어 시작 6초에 경고, 12초에 준비 실패로 바꾸고 1초 HTTP·7초 상태 조회 검사는 유지했다. repair-full.log 실행 사본에는 경고 변경이 없다.
- 로컬 로그는 workflow-evidence/ci-repair 아래 six.log, life2.log, life-all.log, newrun2.log, ui7.log에 있다. 개별 통과로 원격 CI나 전체 회귀를 판정하지 않는다.


현재 실행 절차는 [작업 런북](./BRIDGE_RUNBOOK.md)을 따른다. 아래 원기록의 차단 상태와 복구 제한은 당시 버전에 해당한다. 과거 식별자와 실행 명령은 현행 설정으로 재사용하지 않는다.

## 2026-12-15 후속 결과 — Luna 보고 기준

- 같은 작업공간·DB에서 서버 변경을 반영한 뒤 기존 Run을 재개했다. 직전 완료 Run의 ACK된 Critic 요청 사본을 공통 출처 검증으로 자동 정리했고, 기존 Critic Turn의 응답 저장과 ACK가 완료됐다. 아래 원기록 말미의 역할 제한과 차단 상태는 이 시점에 해소됐다.
- Judge 준비 중 `TAB_NAVIGATION_IN_PROGRESS`가 발생했다. 소유권·문서·빈 작성창·바인딩을 재확인하고 같은 Run을 재개했다. Judge 응답 저장과 ACK 후 Run은 `COMPLETED`로 보고됐다.
- 이 시점에 390px에서 후보 문구만 바꾸는 A→B→A 실험과 전체 GUI 검토는 남아 있었다.

## 2026-12-15 Luna GUI 검토 시행착오 기록

이 절은 이번 `Luna-Bridge-GUI-Execute` 실행에서 실제로 겪은 실패와 복구 순서다. 인증값, 사용자 대화문, 원문 작성창은 기록하지 않는다.

### 시작과 역할 전송

- ZIP 도구가 `undefined/Luna-Query-8321dff`에 놓였다. 압축 해제 직후 `START-HERE.md`, 도구 스크립트, JSON의 실제 경로를 확인한다.
- 첫 `send`는 Run만 만들고 여러 ChatGPT 시작 탭 때문에 `AMBIGUOUS`로 중단됐다. 이 시점에는 역할 메시지가 전송되지 않았다. 새 ID로 중복 질의하지 말고 같은 Run을 복구한다.
- 탭 132556034는 사용자 소유라고 확인됐지만 Bridge 소유권을 확인할 수 없어 `PREPARATION_TAB_OWNERSHIP_BIND_FAILED`가 났다. 사용자가 정리 조작을 위임한 후 빈 시작 탭임을 확인하고 닫았다. 사용자 탭은 소유권 확인 없이 정리하지 않는다.
- 확장/컨트롤러 인증에서 `AUTH_HMAC_INVALID`가 있었다. 연결 URL 외에 인증 상태를 확인하고, 비밀값은 출력하거나 기록하지 않는다.
- 관리형 Critic 탭에서 Critic을 한 번 전송해 응답 저장과 ACK를 확인했다. 오류 후에는 원장에서 먼저 저장·ACK를 확인하고 완료된 역할을 재전송하지 않는다.

### Judge 작성창과 보호 규칙

- Judge 준비 중 `ROOT_INPUT_NOT_EMPTY`가 발생했다. 공식 지문에서 편집 가능 영역은 1034바이트였고 해시가 같은 Run의 ACK된 Critic 프롬프트와 일치했으며 첨부는 없었다. 작성 원문은 보고서에 기록하지 않았다.
- `prepare-review-tab` API는 `DELIVERY_PRESERVATION_REQUIRED`로 거절됐다. 우회하지 말고 보류 전송·소유권 보호를 유지한다.
- 사용자가 제공한 코드는 같은 Run에서 ACK된 Critic 프롬프트 사본만 식별해 Judge 전에 정리하도록 했다. 사용자 작성·편집 초안과 첨부는 보호한다. 사용자 보고 기준 회귀 73/73, 정적 검사 4/4 통과.

### 서버 반영과 작업 디렉터리

- 최초 재기동은 프로젝트 루트에서 실행돼 루트 `.agent-controller` DB를 선택했다. PID/DB 소유권 점검에서 불일치를 발견해 즉시 멈췄고 루트 DB는 건드리지 않았다.
- `WORKSPACE=.` 해석은 프로세스 작업 디렉터리에 좌우된다. 실행 파일 경로와 함께 작업 디렉터리, 적용 DB 절대 경로를 확인한다.
- 이후 `.agent-controller/bridge-gui-baseline-cdf0b2b8`에서 루트 `.env`를 명시해 재기동했다. 7개 소스 파일 해시, PID 22092, 버전 0.2.99, 런타임, 확장 인증·빌드, 기준 DB 잠금 소유자를 재확인했다.
- 기존 첫 Run은 Critic/Judge 모두 완료·ACK됐지만, Judge 시각이 코드 반영 전이었다. 해당 Run에는 `ACKNOWLEDGED_PROMPT_COPY_CLEARED` 이벤트가 없다. 따라서 실행 완료는 입증됐고 새 자동 정리 로직의 실시간 발동은 입증되지 않았다.

### 후속 질의 복구 대기

- 실제 HTML/CSS/JS 추적을 포함한 후속 요청은 새 request ID로 검증된 PID/DB에 한 번 접수됐다. 첫 복구는 `ROOT_WINDOW_SELECTION_REQUIRED`로 멈췄다. 일반 Chrome 창이 둘 이상이고 시작 탭이 없을 때의 오류다.
- Bridge 대시보드가 열린 Chrome 창에 ChatGPT 시작 페이지를 열어 복구했으나 작성창이 비어 있지 않아 `ROOT_INPUT_NOT_EMPTY`로 중단됐다. Run은 `RECOVERY_REQUIRED`, Critic `PREPARING`, `TURN_CALL_STARTED` 없음, Judge `NOT_STARTED`다. 후속 메시지는 전송되지 않았다.
- 작성창을 비우거나 탭을 닫지 않았고, 사용 중인 다른 Chrome 창도 변경하지 않았다. 이 Run을 유지하고 사용자가 의도한 빈 시작 탭이 마련된 뒤 같은 요청으로 `status`/`resume`한다. 작성창이 계속 차 있으면 중단한다.

### 현재 재측정

- 수정된 0.2.99 서버의 대시보드에서 320/390/768/820/1440px 문서 넘침이 각각 375/305/169/118/0px로 관측됐다. 390px에서 확인 버튼은 화면 안에 온전히 보였으므로 조작 불가로 확대 해석하지 않는다.
- `artifacts/Bridge-GUI-Resume-2026-12-15-result/review-files/workflow-evidence/RESPONSIVE-OVERFLOW.md`에 이전 표본과 현재 표본을 분리해 기록했다. `min-width:0` 실험과 원복은 아직 하지 않았다.

### 2026-12-15 창 자동 선택 수정 및 후속 Run 재개

- 원장상 follow-up은 request `089740c3-d600-4b76-b458-e7573fcbd528`, Run `query_7ca5a2f6-a0d2-450b-a438-02c6b7c8b50f`였다. 첫 복구에서는 확장 인벤토리로 단 하나의 준비된 ChatGPT 탭과 일반 창 `132555945`를 식별할 수 있었지만, 실행 사본이 검증한 `windowId`를 확장 요청 payload에서 누락했다.
- 수정 경로는 `src/plain-routes.js`에서 현재 바인딩 또는 읽기 전용 확장 탭 인벤토리로 단일 창을 고르고, `src/orchestration/plain-sequential-query.js`에서 Run에 보존한 뒤 `web.resume` 바인딩에 넣고, `src/runtime/web/session-adapter.js`에서 `windowId`를 `web.session.prepare` payload에 전달하는 순서다. 확장 경로는 query Run의 신규 Bridge 탭을 지정 창에서 생성하며 기존 사용자 탭을 재사용하거나 닫지 않는다.
- 첫 런타임 반영 때 실행 사본의 `session-adapter.js`가 빠져 있어 창 선택 후에도 `ROOT_WINDOW_SELECTION_REQUIRED`가 남았다. 루트/실행 사본 파일 해시를 대조하지 않고 일부 변경만 복사하면 이 문제가 생긴다. 누락 파일을 동기화하고 `tests/web-session-provider.test.js`, `tests/preparation-stale-tab-integration.test.js`, `tests/plain-sequential-draft-copy-recovery.test.js`, `tests/extension-build-id.test.js`, `tests/preparation-tab-ownership.test.js`를 다시 실행했다: 66/66 통과.
- 같은 베이스라인 런처를 한 번 정상 종료하고 다시 띄웠다. PID 23488이 포트 8787과 기존 `.agent-controller/bridge-gui-baseline-cdf0b2b8/.agent-controller/controller.sqlite`를 소유하며, 서버/확장 버전 0.2.100, 빌드 `build-810cef50f9f17965a71105883f7bb6086552452fe3d8537b0700151327901f6d`, 확장 인증·연결을 확인했다. 실행 사본, DB, 사용자 탭은 유지했다.
- 동일 Run에서 Critic은 새 Bridge 탭 132556060에 기존 turn `plain_turn_b56e377d-514c-4c64-aa59-955e4e01de8a`로 전송됐다. 응답 6595 UTF-8 바이트가 영수증과 함께 저장되고 `ACK_CONFIRMED`를 받았다. Bridge 소유 Critic 탭은 ACK 후 정리됐다.
- Judge는 기존 turn `plain_turn_2dbbb268-b47a-4b9e-9f41-bd3b11cab364` 준비 중 `ROOT_INPUT_NOT_EMPTY`를 만났다. 새 Judge 관리 탭의 작성창 지문(2227 UTF-8 바이트, SHA-256 `131f0f81f52478e82f0723e0765fe5fc43e34aef653d9ed595ed31b4394d4408`)은 같은 Run에서 이미 ACK된 Critic 프롬프트와 정확히 일치했다. 이 일치는 `readAcknowledgedRoleDraftCopy`로 확인됐다. 자동 복구는 문서 재검증에서 `WEB_DOCUMENT_CHANGED`로 멈췄고 `ACKNOWLEDGED_PROMPT_COPY_CLEARED`는 기록되지 않았다. Judge의 전송·응답·저장·ACK는 아직 없으므로 그 작성창은 보존하고 Judge를 미완료로 보고한다.
- 후속 동일 Run resume도 `WEB_DOCUMENT_CHANGED`를 재현했다. 이 시점부터는 자동 바인딩/작성창 정리 경로를 추가 수정하고 실시간 재검증하기 전까지 resume를 반복하지 않는다. 사용자 탭 132556056은 그대로 유지되며, 검증된 소유권 없는 탭은 조작하지 않는다.
- Judge의 `ROOT_INPUT_NOT_EMPTY` 작성창은 Critic prompt의 정확한 ACK된 사본(2227 bytes, 위 SHA-256)으로 안전하게 식별됐지만, `clearVerifiedPlainDraftCopy`의 문서 재바인딩이 매번 `WEB_DOCUMENT_CHANGED`로 종료됐다. 같은 Run의 `resume`을 2회 더 시도할 때마다 새 Bridge Judge 탭(132556067, 132556070)이 생겼고 각 탭도 같은 `ROOT_INPUT_NOT_EMPTY`를 반환했다. 미확인 작성창이 있는 이 Bridge 탭들은 보호 상태로 남겼다. 추가 resume는 탭을 더 만들 수 있으므로 중단했다. Critic ACK는 확정, Judge turn은 아직 미전송이다.

### 2026-12-15 최신 소스 반영, 완료 Run 판정 및 390px 실험

- 앞 절의 “Judge 미전송” 상태는 이후 복구 전 시점 기록이다. 실제 실행 사본의 `query_7ca5a2f6-a0d2-450b-a438-02c6b7c8b50f` 원장과 `transcript.jsonl`을 재확인한 결과, Critic `plain_turn_b56e377d-514c-4c64-aa59-955e4e01de8a` 및 Judge `plain_turn_2dbbb268-b47a-4b9e-9f41-bd3b11cab364` 모두 응답 저장·ACK됐고 `RUN_COMPLETED`가 기록됐다. `run.json` 요약의 과거 `TAB_NAVIGATION_IN_PROGRESS` 값은 완료 transcript와 구분한다. 이 질의를 다시 전송하지 않았다.
- 루트와 실행 사본을 대조해 `plain-sequential-query.js`, `bound-session.js`, `conversation-bootstrap.js`의 최신 변경을 실행 사본에 반영했다. 생성된 실행 manifest/build marker는 보존했다. 기동 후 서버 PID 7460, 같은 baseline 작업 디렉터리·DB, 버전 0.2.102/build `.91b`, 런타임 준비와 웹 연결을 확인했다. 관련 회귀 검증은 60/60 통과했다. 제품 수정은 하지 않았다.
- 기존 Judge의 다음 행동 지시에 따라 실제 390 CSS px 대시보드에서 후보 목록을 유지한 채 DevTools로 `#plainWorkerTabPreflight`의 `min-width`만 임시 `0`으로 설정하고 측정 후 속성만 제거했다. 기준/적용/원복 문서 `scrollWidth/clientWidth`는 680/390 → 390/390 → 680/390px, fieldset 폭은 656.2 → 342.4 → 656.2px, select 폭은 632 → 318.2 → 632px였다. 버튼은 전 상태 119.4px였다. 적용 후 문서 넘침이 0px이 되었고 원복 후 기존 폭이 재현됐다. 이번 표본의 필드셋 min-content 최소 너비가 넘침에 인과적으로 관여한다는 근거다. 옵션 문구가 최초 원인인지, 버튼이 실제로 조작 불가였는지, 768/820px에서 같은 결과가 나는지는 확정하지 않는다. 상세 수치와 스크린샷은 `artifacts/Bridge-GUI-Resume-2026-12-15-result/review-files/workflow-evidence/MIN-WIDTH-390-EXPERIMENT.md`에 있다.
- 현재 후보 집합은 과거 Judge 표본(806/375, fieldset 783, select 758px)과 다른 요약 길이/스크롤 상태였다. 따라서 이전 절대치와 단순 비교하지 않고, 동일한 현재 후보 상태에서 before/apply/restore를 비교했다. 선택값은 비어 있었고 `ROOT_INPUT_NOT_EMPTY · PREFLIGHT` 상태 및 작성창이 있는 후보는 선택하거나 건드리지 않았다.
- 대시보드의 공식 “새 검토 탭 한 개 열고 검사” 요청은 HTTP 409로 끝났으며 응답 본문을 보존하지 못했다. 이후 인벤토리에는 `132556085 · 페이지 미확인 · PROTECTED`가 나타났고, 총 5개 보호·0개 안전 종료 가능으로 보고됐다. 새 후보를 고르거나 기존 탭을 닫지 않았다. 요청 후속 Critic/Judge turn은 검증된 빈 탭을 확보할 수 없어 보내지 않았다. 기존 완료 Run의 역할 응답과 ACK는 온전하게 보존한다.
- 390px 결과의 새 역할 평가 요청은 request `73abab13-3d88-4601-a505-b770c45948f3`, Run `query_7b83197d-c8a9-4014-b0f4-e70e5e6b8576`으로 한 번 제출했다. 실제 전송 전 `QUERY_START_WINDOW_UNVERIFIED`로 `RECOVERY_REQUIRED`; Critic turn `plain_turn_0b3ba771-8ff6-4712-ac61-28b4dd61dbfe`는 `PREPARING`, `TURN_CALL_STARTED` 없음, Judge `NOT_STARTED`다. API Run 조회로 이를 확인했으며 재전송하지 않았다.
- 공식 진단은 현재 Delivery null, scoped delivery 0, truncated false였지만 READY 후보의 실제 document ID와 Bridge preparation record가 일치하지 않았다. 132556070의 실제 문서는 `cda63991-4841-4d17-9e4e-7a58adfc0947`, 소유 기록 문서는 `ac30210a-2614-444b-b1c0-ff385b50b779`; 132556085의 실제 문서는 `36444523-f7df-4f08-8e14-4f9b049b74e6`, 소유 기록에는 문서 ID가 없고 `TAB_OR_DOCUMENT_UNCONFIRMED`였다. 두 탭 모두 composer non-empty, 첨부 없음, 유휴 상태다. 나머지 후보는 실제 문서 식별 불가 또는 `DOCUMENT_CHANGED_OR_UNREADABLE`였다. 알려진 Chrome window ID는 132555945지만 동일 문서 기준을 통과한 탭이 없어 resolver가 이를 안전한 시작 창으로 인정하지 못했다.
- 보호 지문만 읽은 132556085의 작성창은 2227 UTF-8 bytes, SHA-256 `131f0f81f52478e82f0723e0765fe5fc43e34aef653d9ed595ed31b4394d4408`이었다. 이전 ACK된 Critic prompt 사본 지문과 일치하지만 이 탭의 현재 문서·소유 기록이 매치되지 않는다. 원문은 읽지 않았고, 다른 Run의 프롬프트를 자동 정리하지 않았으며, 탭은 계속 보호했다. 자세한 재현과 제품 담당 인계는 `artifacts/Bridge-GUI-Resume-2026-12-15-result/review-files/blockers/QUERY-START-WINDOW-UNVERIFIED.md`에 있다.

### 2026-12-15 최신 생성·복구 분리 반영 및 동일 Run resume 결과

- 루트/실행 사본 간 실제 코드 차이를 해시로 확인한 뒤 다음 8개 파일만 복사했다: `src/orchestration/plain-sequential-query.js`, `src/plain-routes.js`, `extension/background.js`, `extension/bound-session.js`, `extension/build-id.js`, `extension/manifest.json`, `extension/runtime/conversation-bootstrap.js`, `scripts/start-live.mjs`. 각 복사 후 SHA-256이 루트와 일치했다. UI/public 및 adapter/preflight 파일은 이미 같았다. 제품 코드는 수정하지 않고 루트 변경만 반영했다.
- 실행 사본은 `.agent-controller/bridge-gui-baseline-cdf0b2b8`, 실제 데이터는 `.agent-controller/bridge-gui-baseline-cdf0b2b8/.agent-controller/controller.sqlite`였다. `.env`의 비민감 설정은 `WORKSPACE=.`, `CONTROLLER_DATA_DIR=.agent-controller`, `HOST=127.0.0.1`, `PORT=8787`로 확인했다. 기존 DB와 Run 파일이 존재하는 것을 확인하고 유지했다.
- 기존 managed launcher PID 15540와 server PID 7460을 `/api/health`의 release identity 및 CIM 실행 경로로 대조한 뒤, launcher에 SIGINT 정상 종료를 보내고 같은 실행 사본·`.env`·DB에서 재기동했다. 새 server PID 12844, version 0.2.102, runtimeReady true, authenticated extension build `build-496dade56a3ccccc917335089e3242b436d166f9604d177ab7a9b7fd2360987e`를 확인했다. extension은 사용자의 기존 unpacked 설치 경로 `app-web-agent-bridge/extension`에서 reload됐고, 보호 탭/사용자 작성창은 조작하지 않았다.
- 사용자 제공 최신 격리 결과는 회귀 186/186, 정적 검사 4/4이다. 이번 동기화·기동 중 Worker는 테스트를 재실행하지 않았다. 앞선 관련 live targeted checks 60/60은 별도 증거다.
- 첫 공식 POST는 `Origin` 누락으로 HTTP 403 `DASHBOARD_ORIGIN_REQUIRED`를 반환했고 Run에 부작용이 없었다. 인증·Origin을 포함해 기존 `query_7b83197d-c8a9-4014-b0f4-e70e5e6b8576`의 `/resume`를 빈 JSON으로 딱 한 번 호출했다. HTTP 202. 최초 Run 재생성이나 새 request 제출은 하지 않았다.
- 최신 분리 경로는 verified window 132555945에 Bridge Critic 탭 132556093을 만들었다. pendingDraft와 extension preparation owner가 동일 tab/document/session을 가리켰다. `/api/selector-diagnostics`에서 live URL `https://chatgpt.com/`, document `52936738-0436-4484-9f8d-2626786f802b`, `composerEmpty=false`, attachments absent, busy/generating false를 확인했다. 관리 탭 소유권은 해당 Critic session, acknowledged false, `DRAFT_OR_COMPOSER_UNCONFIRMED`다.
- 작성 내용을 읽지 않고 얻은 fingerprint는 2227 bytes, SHA-256 `131f0f81f52478e82f0723e0765fe5fc43e34aef653d9ed595ed31b4394d4408`. 이전 완료 Run `query_7ca5a2f6-a0d2-450b-a438-02c6b7c8b50f`의 Critic prompt SHA-256과 일치한다. Judge prompt는 8786 bytes, SHA-256 `698430e863ab5c25cd6a18a9cb88cc6abea969b8e10355084caeab2082cbe0e4`로 다르다. 새 Critic의 cross-run copy recovery가 허용하는 것은 바로 앞 완료 Run의 Judge prompt뿐이므로 자동 clear가 발생하지 않았고, 이는 draft 보호를 우회하지 않은 결과다.
- 동일 Run 현재 상태는 `RECOVERY_REQUIRED / ROOT_INPUT_NOT_EMPTY`, Critic `PREPARING`, Judge `NOT_STARTED`. transcript에는 `TURN_CALL_STARTED`, `PERSISTED`, ACK가 없다. 이 동일 pinned target에서 resume를 반복하지 않는다. 제품 담당자는 fresh root에서 ChatGPT가 직전 Critic draft를 복구해 오는 조건과, 사용자 초안과 구분되는 좁은 안전 규칙을 검토해야 한다. 다음 재개는 제품 변경/경로 조정 후 새로 비었고 owner/document 확인이 된 target에서만 한다.
# 2026-12-23 — Worker worktree 경로 충돌 재발

<a id="worker-worktree-outside-target"></a>

- 기존 Cycle G (`workflow-evidence/architecture/web-critic/cycle-G.md`, `cycle-G-source.md`)와 이번 블라인드 감사에서 같은 계약 위반이 관측됐다. Cycle G 기록은 stderr의 Run 귀속이 강한 상관관계로 제한돼 있었지만, 이번에는 감사 Run `plain_de565145-bc99-4a45-af26-c5bf9e97b6eb`에 시간상 직접 귀속된 런처 로그를 확보했다.
- 원문: `Worker worktree must be outside the target repository.` 호출은 `src/orchestration/plain-worker-loop.js:34` → `GitChangeWorkspace.create`; 거절은 `src/repository/git-change-workspace.js:149`이다. 감사 Controller/`plainRunRoot`를 target 저장소 안에 두어 `<Run>/worktree`도 target 내부가 된 것이 원인이다.
- 실패는 Worker 객체 시작과 브라우저 dispatch 전에 발생했다. 기존 Run 디렉터리는 보존했고, Claude Delivery 소유권은 변경하지 않았다. 같은 실행을 재전송하지 않았다.
- 복구는 e59770f detached target worktree를 `WORKSPACE`로 지정하고, `CONTROLLER_DATA_DIR`를 target 저장소 밖의 별도 절대 경로로 옮기는 것이다. 신규 Run 전에 realpath/HEAD/cleanliness 및 예상 `<Run>/worktree` 경계를 검사하고, 실제 `GitChangeWorkspace.create` 임시 생성·빈 capture·cleanup을 검증한다. 구체적인 재기동·감사 상태는 `workflow-evidence/pr-impact-blind-audit/runtime-status.json`에 기록한다.
- 재현 명령: `node --input-type=module`에서 대상 worktree와 외부 고유 temp path를 `GitChangeWorkspace.create({targetRoot,workspaceRoot,artifactStore})`에 전달하고 `capture({allowUnchanged:true})`, `cleanup()` 후 경로 부재를 확인한다. 성공 기준은 target HEAD e59770f, `outside=true`, 빈 capture, cleanupConfirmed=true다.
- 확정 경계: 이 동일 원인이 확인됐다. 실제 Worker/Critic/Judge 결과는 새 외부 Controller 경로의 실행 이후 별도 기록한다.

<a id="preserve-0122"></a>
## 2026-12-23 보존 업데이트 0.2.121 → 0.2.122

- 기존 관리 런처가 v1 보관 지문으로 업데이트했다. 이전 current는 null, 별도 scope 1개였다. 서버 PID 12664 → 19520, 실제 Chrome build-d6968e9b… → build-97f00c08…, boot 변경, runtimeReady=true. 미결 Claude 소유자의 Delivery·탭·문서·세션과 ACK/폐기 이력이 유지됐다. 확장의 일치 scope 1개, 감사 서버에서는 MISSING이다. 운영 인계는 원래 대화의 복구 시험과 별개다.
- workflow-evidence/pr-impact-blind-audit/의 reload-before.json, reload-after.json, reload-target-review.json 참조. 식별자 없는 조회가 503이었지만 네 필드를 채우면 HTTP 200이다. query 식별자는 이전 진단 필터에서 누락될 수 있다.
- 샌드박스에서 agentReport.close 실패 1건, 같은 범위의 권한 재실행 143/143 통과(reload-elevated.log). 배포 뒤 `node --test tests/extension-build-id.test.js tests/live-update.test.js` 7/7. v2 current 인계는 모의 확장 시험이다. 실제 탭이 있는 current를 강제 재로드하지 않는다.

### 2026-12-23 블라인드 재개 차단 — WEB_TURN_AMBIGUOUS_UNRESOLVED

- 기존 Run `plain_2dee66ac-d78a-4850-a0ea-b9d4f562a98f`는 Worker transcript가 있으나 `blindAudit` manifest 없이 생성됐고, Critic Turn `plain_turn_75c08571-23ca-440b-8307-76f02e2f6260`에서 `RESPONSE_COMPLETION / WEB_TURN_AMBIGUOUS`로 실패했다. Critic 입력 자료에는 이전 audit-evidence가 포함돼 독립 블라인드 결과로 집계할 수 없다.
- 서버/확장 0.2.123, PID 15664, runtimeReady 및 preservePendingDeliveries true를 인증 조회로 확인했다. 같은 세션의 tab-preflight는 HTTP 409 `PLAIN_START_TAB_NOT_VERIFIED`; 공식 freshOnly 준비 요청은 HTTP 409 `WEB_TURN_AMBIGUOUS_UNRESOLVED`였다. 이는 인증 거부나 확장 연결 실패가 아니다.
- 읽기 전용 exact-identity Delivery Review는 HTTP 200 `MATCHED`, `UNRESOLVED`, active=true, responseStored=false, completion=false, ACK=false를 반환했다. 탭은 reachable, busy=false, generating=false였다. 30초 뒤 재조회도 동일했다. 전송 이력이 있으므로 재전송 금지이며 강제 ACK/discard/owner 해제는 실행하지 않았다. 새 Run은 생성하지 않았다.
- selector diagnostics에는 기존 Claude scope의 Run/Session/owner tab 132557333 row가 남아 있었다. 해당 응답은 그 row의 deliveryId를 생략했으므로 이 조회만으로 exact Delivery ID를 다시 확인했다고 주장하지 않는다. 보호 상태를 변경하지 않았다.
- 일반 샌드박스의 127.0.0.1:8787 호출은 ETIMEDOUT이었지만, 승인된 호스트 권한의 공식 same-origin session/API 경로는 응답했다. 브라우저 자동화는 “local browser access unavailable”를 반환했다. 이것을 서버 부재나 인증 실패로 분류하지 않는다.
- 비민감 상태 기록은 `workflow-evidence/pr-impact-blind-audit/retry-status-20261223.json`이다. 해결 가능한 새 completion/ACK 증거 또는 공식 owner recovery 전에는 같은 Turn 재전송·새 Run 시작을 하지 않는다.
- 사용자가 추가 제공한 Critic 관측은 처리 303,000ms, extension limit 300,000ms, timeout 시 generating=true, `stableForMs=0`, assistant matched, 부분 응답 846 bytes다. 원문 응답은 수집·기록하지 않았다. 현재 source/build ID 대조상 content wait 기본값 300,000ms, stable gate 3,500ms, transport 여유 15,000ms, role-loop recovery 최대 120,000ms다. completion gate는 generating 종료와 stable 상태 및 send/composer 확인 후에만 copy/persist로 진행한다. timeout 경로는 `UNCONFIRMED`를 기록하고 observer를 끝낸다. 뒤의 120초는 page observer 재개가 아니라 완료 evidence 조회다. 같은 Delivery의 추가 공식 GET도 HTTP 200/MATCHED였으나 UNRESOLVED, responseStored=false, hasCompletedDelivery=false, ACK=false였다. 세부 상태와 사용자 보고/직접 확인 구분은 `workflow-evidence/pr-impact-blind-audit/critic-timeout-analysis-20261223.json`을 참조한다.

### 2026-12-28 H04-F02 교차 본문 귀속 불일치

- **0.2.132 전환 결과** — 관리 런처가 `PARKED_DELIVERIES_UNVERIFIED`를 반환했다. 별도 유지보수 탭을 같은 창에 열어 빈 작성창·무첨부·유휴·다른 준비 세션 없음과 기존 메시지 쌍, 보호 4건의 문서·프레임까지 확인했다. 전용 런처 콘솔을 정상 종료하고 기존 보존 절차로 5건을 보관한 뒤 prepareUpdate, 소유권 복귀, 공식 관리 런처 기동과 VERIFIED를 확인했다. [전환 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0132-handoff.jsonl)의 liveProof는 false다. 원래 전체 소유권 지문과 별도 메시지 쌍·원장·수신기 대조는 통과했다. 자동 전환 보류의 세부 원인은 미확정이다. 당시 인계 스크립트는 특정 부팅과 문서 및 원장에 한정되므로 다음 배포에서 재실행하지 않는다.
- 첫 병렬 시험의 Windows EBUSY는 임시 서버 종료 전에 저장 폴더를 지우는 단계에서 발생했다. 시험 서버를 먼저 닫도록 변경하고 임시 폴더 정리에 제한된 재시도를 적용했다. [별도 프로세스 재검증](workflow-evidence/hierarchy-1171dec/H04-F02-0132-lifecycle.tap) 85건 통과. [운영 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0132-after.json)와 [골든셋](workflow-evidence/hierarchy-1171dec/H04-F02-0132-golden.json)은 실제 응답 복구 영수증과 구분한다.

- **0.2.131 오프라인 재현** — 저장소 루트에서 `node workflow-evidence/hierarchy-1171dec/H04-F02-body-check.mjs` 실행. [7개 대조 결과](workflow-evidence/hierarchy-1171dec/H04-F02-body-check.json). 저장된 요청으로 rolePrompt를 재조립해 원장 지문 135,051바이트를 확인했다. 고정 입력의 CRLF 1,310개가 chatgpt-page.js의 작성창 입력 단계에서 LF로 바뀌어 133,741바이트가 된다. 작성창 검사는 변환된 값끼리 비교하지만 content.js의 Query 제출 확인과 plain-sequential-query.js의 복구 지문은 변환 전 원문을 기준으로 한다. 작성창 값이 그대로 반환되는 대역에서도 제출 확인과 복구가 실패한다. LF 기준 대조는 통과하고 LF 하나를 삭제하면 거절된다. 가상 Critic 응답을 넣은 Judge에도 재현된다.
- 운영 관측 130,852바이트는 message-dom-inspection.js의 body.textContent 지문이다. 제공자 원문이 아니다. 작성창 예상값과의 2,889바이트 차이는 미확정이다. bootstrap-recovery.js는 QUERY_PROMPT_COPY_REQUIRED에서만 원문 복사를 호출한다. 기존 원장 지문은 보존하고 실제 공급자 원문을 독립 대조하기 전에는 귀속을 확정하지 않는다.

- Bridge 0.2.131에서 독립 응답 2건은 저장·ACK됐다. 후속 교차 Critic은 UI 전송 시도 및 사용자 메시지 ID가 관측됐으나 PLAIN_PROMPT_MISMATCH로 종료됐다. Judge는 시작하지 않았다.
- 같은 Run의 공식 resume은 web.delivery.inspect의 QUERY_RECOVERY_BODY_MISMATCH로 실패했다. 사용자 ID와 인접 응답은 관측됐지만 예상 본문 135051바이트와 DOM 투영 130852바이트의 지문이 달랐다. 줄바꿈·백틱 변환만으로 원인을 확정하지 못했다.
- [진단](workflow-evidence/hierarchy-1171dec/H04-F02-cross-diagnostics.json)과 [진행 기록](workflow-evidence/hierarchy-1171dec/H04-F02-live-state.json)을 보존한다. 동일 요청을 재전송하거나 강제 ACK하지 않는다. 제품 수정 없이 정확한 본문 귀속을 증명하는 공식 복구 경로가 확인되지 않았다. [사후 소유권 대조](workflow-evidence/hierarchy-1171dec/H04-F02-live-owner-compare.json)는 공개된 네 필드에 한정된다.
- **0.2.132 재개 결과** — 저장 원문과 wire 전송 지문을 서버 코드 및 기존 메시지 ID에서 대조한 뒤 기존 Run resume를 한 번 요청했다. extension `web.delivery.inspect`가 `QUERY_PROMPT_COPY_UNCONFIRMED`를 돌려줬다. 기존 Critic 전송 1건, 추가 전송 0건, 저장·ACK 0건, Judge 미시작이다. provider copy 자체의 호출 여부와 반환 fingerprint는 extension의 이 영수증에 기록되지 않는다. `otherActiveDeliveries`의 보호 owner 네 행은 document/frame 지문까지 기준과 일치했다. 조회한 선택 기준 Delivery의 `extension.exact`는 false여서 이 범위를 넘는 exact 판정은 하지 않는다. [사전·호출 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0132-resume-live.jsonl), [세부 진단](workflow-evidence/hierarchy-1171dec/H04-F02-0132-diagnostics.json), [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0132-postflight.json), [owner 비교](workflow-evidence/hierarchy-1171dec/H04-F02-0132-protected-owner-compare.json).
- <a id="h04-copy-check"></a>**0.2.132 수동 대조** — 기존 Critic 사용자 메시지의 복사 버튼으로 얻은 text/plain을 오프라인에서 UTF-8로 측정했다. wire와 LF 2911개, 탭 66개가 같고 2912줄 중 2637줄의 SHA-256이 다르다. 줄 첫 공백 2587개의 `&#x20;` 표기, 역슬래시 230개 추가와 링크 표기 24바이트로 증가량 13189바이트를 설명할 수 있다. 제공된 규칙을 독립 구현해 수동 복사 SHA-256 전체 일치를 확인했다. 이 규칙으로는 줄 첫 공백과 리터럴 `&#x20;`이 같은 문자열이 된다. 이 충돌은 가설 구현에서 확인했으며 공급자의 실제 엔티티 처리는 미확정이다. [측정값](workflow-evidence/hierarchy-1171dec/H04-F02-0132-manual-copy.json)은 이전 확장 호출의 반환값을 증명하지 않는다. bootstrap-recovery.js에서 witness 누락과 복사 상태·지문 불일치에 같은 오류를 쓴다. 임의 역변환으로 승인하지 않는다.
- 0.2.132 검토 중 과거 plain Judge 자료로 v3의 적용 범위를 대조했다. 로컬 code-review-live-3cbb342의 judge-dom-observation.json과 transcript.jsonl에서 Run·Turn 및 sentBodySha256을 확인하고, H04-F02-0132-verify-manual.mjs의 project를 sent에 적용하면 211603→211879바이트다. 기존 messageCopy.copiedBody는 214904바이트로 SHA-256도 다르다. 첫 차이 위치만 56바이트로 일치한다. 당시 입력에 연속 밑줄, XML 선언 시작, 중복 대상 URL, 리터럴 공백 엔티티가 없어 이 네 규칙은 판별할 수 없다. 과거 plain과 현재 Query의 공급자 동작이 같은지도 미확정이다.
- <a id="h04-copy-replay"></a>**0.2.132 격리 대조** — `H04-F02-0132-golden.mjs` 26·32행은 H04에서 LF 전부를 삭제해 130830바이트를 만들고 wire 자체를 복사 성공 지문으로 넣는다. 실측 DOM은 130852바이트다. 재실행 시 X4 원장 해시는 일치했고 H04 원장 전체 해시만 달라졌다. 두 Turn과 입력 SHA-256은 기준과 일치했다. `tests/extension-query-response-recovery.test.js` 160행의 fixture에서 기대 지문을 [측정값](workflow-evidence/hierarchy-1171dec/H04-F02-0132-manual-copy.json)의 wire로 두고 `recoverSubmittedQueryResponse`를 격리 실행했다. `executeScript`가 wire를 반환하면 모의 저장 1회, paste 지문 또는 `COPY_CONTROL_NOT_UNIQUE`를 반환하면 복사 시도 1회·recheck 0회·저장 0회였다. witness 누락은 복사 0회였다. 세 실패 모두 `QUERY_PROMPT_COPY_UNCONFIRMED`였다. 실제 이전 확장 반환값은 미확정이다.
  - 위 fixture의 errorPayload를 운영 document-binding.js의 함수로 교체하면 세 실패의 메시지까지 동일하다. diagnostic-projection.js가 코드 기반 요약을 생성한다. 격리 환경에서 agentReport.close 단계로 실패한 여섯 사례는 샌드박스 밖에서 `node --test tests/plain-sequential-query-response-recovery.test.js`로 재실행해 13/13 통과했다. 구체적인 내부 종료 예외는 미확정이다.

<a id="handoff133"></a>

### 0.2.133 H04-F02 인계와 복사 검사
#### 승인 이후 복구 결과

운영 서버와 기존 Chrome 프로필을 기동해 0.2.133 게시 빌드의 인증 연결을 확인했다. 기존 대화는 새 탭·문서에서 열렸고 읽기 전용 검사에서 기존 사용자 ID와 인접 응답을 찾았다. 공식 resume 1회는 HTTP 202 이후 확장 오류 QUERY_PROMPT_COPY_UNCONFIRMED로 끝났다. 기존 Critic 전송 총 1회, 추가 전송 0회, 저장·ACK 0회, Judge 미시작이다.

서버의 승인 조회 함수로 계산한 TURN 승인 지문과 wire 지문은 기존 영수증과 일치했다. 실제 확장 요청 본문은 별도로 기록되지 않았다. 확장 오류는 witness 누락과 복사 실패 또는 지문 불일치를 구별하지 않는다. 복사 호출 여부와 현재 복사 지문은 미확정이다. [사후 진단](workflow-evidence/hierarchy-1171dec/H04-F02-0133-postflight.json)과 [호출 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.jsonl)을 참조한다. 같은 resume을 반복하지 않는다.

게시 후 PARKED_DELIVERIES_UNVERIFIED로 자동 전환이 보류됐다. 별도 창의 빈 탭으로 유지보수 세션을 결속해 5건 보관과 재로드까지 진행했지만 extension/runtime/storage.js의 같은 창 조건으로 HANDOFF_DIGEST_MISMATCH가 발생했다. 처음부터 대상과 같은 windowId의 별도 유휴 루트를 확인한다. 이번에는 기존 부팅과 보관 지문을 확인하고 원래 창의 빈 루트로 유지보수 세션만 옮겼다. 재로드 반복 없이 원 소유권 지문을 복원했다. liveProof=false이며 별도 메시지 쌍·원장·보호 4건과 관리 런처 VERIFIED를 대조했다. [인계](workflow-evidence/hierarchy-1171dec/H04-F02-0133-handoff.jsonl) 스크립트는 해당 부팅 전용이다. 재실행하지 않는다.

inspect-prompt 1회로 실제 복사값을 확보했다. node workflow-evidence/hierarchy-1171dec/H04-F02-0132-verify-manual.mjs "<expectedPath>" 출력과 observedPath의 실제 크기·SHA-256을 대조한다. 0.2.133에서 두 결과가 일치했다. 0.2.132 당시 확장의 반환값은 여전히 미확정이다.

### 0.2.134 승인된 동일 Turn 복구

#### 0.2.134 H04-F02 재개 후 Judge 준비 실패

APPROVED_TURN_DOM 검증 후 공식 resume 1회로 Critic 저장·ACK를 확인했다. Judge ROLE_PREPARING 다음 RUN_RECOVERY_REQUIRED의 코드는 BROWSER_SCOPE_UNCONFIRMED다. UI 전송 기록은 없다. 기존 preferredWindowId와 현재 관측 창이 달랐다. 서버는 저장된 창을 prepareRoleRoot에 전달하고 확장 conversation-bootstrap.js는 창 열거·대상 검사를 수행한다. 원장에는 확장 오류 세부 조건이 없어 최초 내부 분기는 미확정이다. 이전 QUERY_PROMPT_COPY_UNCONFIRMED는 0.2.133 이력이다. [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0134-postflight.json) · [실패 경계](workflow-evidence/hierarchy-1171dec/H04-F02-0134-outcome.json). 같은 resume은 반복하지 않는다.

<a id="judge-detached-root"></a>

<a id="held-query-restart"></a>

#### 승인 전 재개 후 Judge 승인이 거절되는 경우

0.2.137 공식 배포에서 `node scripts/sync-provider-catalog.mjs --write --release=0.2.137 --stage-only`로 준비하고 관련 회귀 81건을 통과한 뒤 구현을 커밋했다. `node scripts/sync-provider-catalog.mjs --write --publish`와 `node scripts/sync-provider-catalog.mjs --check-published`로 게시하고 런처 VERIFIED와 인증 health를 확인했다. 첫 사후 delivery-review GET은 20초 제한에 걸렸다. 읽기 제한을 90초로 늘려 재조회했으며 소유권 4건과 원장 지문을 확인했다. 배포나 Query 요청은 반복하지 않았다.

수정 후 통합 시험에서 양쪽 ACK와 COMPLETED를 확인했다. 관련 21개 파일 병렬 실행은 329건 중 328건 통과, 진단 이력 시험 1건 시간 초과였다. `node --test tests/agent-diagnostics-complete.test.js`로 단독 실행했을 때 해당 시험은 통과했으나 다른 시험에서 Git process tree cleanup failed가 발생했다. 설정 변경 없이 같은 파일을 재실행해 42/42 통과했다. 두 간헐 오류의 근본 원인은 미확정이다.

0.2.136 기반 작업본에서 [격리 통합 시험](tests/query-held-response-integration.test.js)으로 재현했다. 이미 ACK된 Critic의 탭 정리가 SKIPPED이면 다음 재개에서도 정리 결과를 쓰면서 Run을 RUNNING으로 저장했다. Judge의 PENDING 분기는 반환값만 RECOVERY_REQUIRED로 바꿨다. 이후 approve가 디스크에서 RUNNING을 읽어 QUERY_REVIEW_INVALID를 반환했다. 해당 분기에서 반환 전에 상태를 저장하도록 수정했다.

시험은 임시 원장과 확장 저장소를 유지한 채 승인 전후에 서버 어댑터와 확장 백그라운드 객체를 다시 만든다. 소켓과 페이지, 캡처 영수증은 모의 입력이다. Critic은 복사값, Judge는 화면에서 읽은 본문으로 각각 승인한다. 기존 운영 Judge는 이미 승인된 상태이며 이 결함이 과거 ChatGPT 오류를 일으켰다는 근거는 없다.

<a id="judge-observation-0135"></a>

#### 0.2.135 H04-F02 Judge 전송 후 응답 재확인 불가

격리 회귀에서 샌드박스 실행 중 plain-sequential-query-response-recovery.test.js의 8건이 agentReport.close에서 실패했다. 일반 Windows 권한으로 같은 파일 18/18, 이후 관련 20개 파일 328/328 통과했다. 종료 실패의 하위 원인은 확정하지 않았다. 실제 공급자 재전송이나 운영 배포는 수행하지 않았다.

0.2.136 기반 작업본에서 제출 검증 실패와 응답 관측 종료를 분리했다. 확장 진단 외에 로컬 decision-evidence의 decision.json도 기존 Judge Turn과 사용자 ID로 대조했으나 해당 캡처는 찾지 못했다. 과거 공급자 오류의 발생 시점은 미확정이다. 새 경로는 관측 중 대화·문서·사용자 본문이 달라지거나 복수 후보가 있으면 귀속을 거절한다. 확장 진단 전환과 실제 답변 보관은 별개다. 관측 도중 탭이 닫히거나 연결이 끊겼다면 전환 기록만으로 캡처를 추정하지 않는다.

당시 [확장 비교 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0135-judge-comparison.json)을 runtime-latest.json의 extension.incidents에서 추출했다. Judge Turn 및 transcript의 문서와 단계가 일치했다. 작성창과 wire의 SHA-256 일치, 제출 후 USER_MESSAGE_TEXT 143,496 B로 기대값보다 264 B 증가, 최초 차이 offset 500에서 Q 대신 LF였다. CRLF·CR을 LF로 통일해도 불일치했다. 이 지문은 이후 0.2.136에서 복사한 156,421 B와 별개다. 차이 전체의 구성은 미확정이다.

2026-12-29 재검증. 운영 transcript에서 Judge UI 전송 시도 확인 1건의 stage는 SUBMISSION_CONFIRMATION이고 이어서 PLAIN_PROMPT_MISMATCH가 기록됐다. 2c9692d의 src/orchestration/plain-sequential-query.js:267은 실패 처리 중 전송 근거를 기록한다. 두 기록의 시각 차이는 클릭부터 실패까지 걸린 시간이 아니다.

같은 커밋의 extension/content.js:604에서 사용자 본문 확인이 실패하여 614의 응답 대기에 진입하지 않고 656에서 작업을 해제한다. extension/background.js:812의 실패 분기에서 성공 시의 대화 결속과 완료 Delivery 처리를 건너뛴다. 서버의 응답 저장은 plain-sequential-query.js:955 이후 귀속 검증을 통과해야 한다. [격리 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0135-observation.mjs)에서 사용자와 assistant를 함께 반환하고 모의 복사값의 백틱 이스케이프만 바꾸면 대기와 captureDecision 호출이 각각 1회에서 0회로 줄었다. 전송 당시 복사값을 재현한 시험은 아니다.

0.2.136에서 원래 경로 지문과 일치하는 탭 1개, 제출 사용자 ID 일치, GET message-dom-inspection의 NO_ADJACENT_ASSISTANT_IN_DOM을 확인했다. Chrome 대화 하단에는 사용자 메시지 직후 일반 오류와 다시 시도 버튼이 표시됐다. Judge 입력은 APPROVED, 응답은 미저장이다. 오류 발생 시점과 공급자 내부 생성 여부는 미확정이다. 다시 시도, 재전송, 복구 호출은 하지 않았다.

**Judge 입력 승인 완료, 응답 귀속 미확정**. 기존 H04-F02 교차 Judge Turn에만 approve-prompt 1회로 APPROVED를 기록했다. 이번 승인에서 원문을 다시 복사하지 않았다. 기존 사용자 ID와 대화 지문은 일치하지만 NO_ADJACENT_ASSISTANT_IN_DOM이며 anchor가 없다. Critic ACK 및 보호 4건 유지. Judge 누적 전송 1회, 추가 전송·resume·저장·ACK 0건. 동일 상태에서 재시도하지 않는다. 기존 응답의 인접 관계와 귀속이 입증된 경우만 복구한다. H05 미진입. [승인 영수증](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-approved.json)

**이전 상태 기록**

**H04-F02 교차 Judge 원문 승인 대기, 응답 귀속 미확정**. 0.2.136 PID 12432에서 기존 Judge 대화 경로와 전송 사용자 ID가 일치했다. 이전 9,500B와 달리 140,263B가 관측됐다. 인접 assistant ID는 확인되지 않았다. 공식 inspect-prompt 1회가 HTTP 200으로 PENDING을 생성했다. Critic ACK와 보호 소유권 4/4 유지, 양쪽 전송 누적 각 1회. 이번 승인·resume·재전송·ACK 호출 0건. Q1~Q3 확정 및 H05 진입 보류. Judge wire.txt 143,232B와 observed.txt 156,421B를 직접 읽었다. 양쪽 3,022줄 중 2,637줄이 달랐다. 줄 첫 공백 2,587개가 HTML 문자 참조로 바뀌어 12,935B, 역슬래시 230개로 230B, URL 링크화 1건으로 24B 증가했다. 기존 Critic 가설의 순방향 변환 결과와 관측 파일이 바이트 단위로 일치했다. 이 비교는 자동 승인 기준이 아니다. 응답 연결 근거인 anchor가 없다. 사용자 승인과 인접 응답 확인은 각각 필요하다. [관측과 지문](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-pending.json). 기존 transcript는 마지막 QUERY_PROMPT_REVIEW_REQUIRED 1건을 제외하면 배포 전과 일치한다. 이전 TAB_CHANGED의 세부 원인과 관측 길이가 달라진 이유는 미확정이다.

2026-12-29 최초 전환 완료. 기존 PID 6296·17712 전용 콘솔 정상 종료 후 첫 인계는 READY 이전에 종료됐다. 이력 검증 종료 오류로 최초 원인은 미확정이다. 기존 설정과 보존 모드를 명시하고 최초 오류 기록을 추가한 뒤 READY 확인, Chrome의 해당 확장만 1회 새로고침, 동일 소유권 및 신규 부팅 VERIFIED 순으로 완료했다. 관리 런처 PID 15400, 서버 PID 12432에서 runtimeReady=true와 전체 빌드를 확인했다. [사후 증거](workflow-evidence/hierarchy-1171dec/H04-F02-0136-after.json). 일회성 인계 재실행 금지. 구버전에서 신규 협상 방식의 자동 전환을 시험한 사례로 집계하지 않는다.

0.2.136 재게시 빌드 31b0bc31…에서 확장의 detachedQueryProof가 분리된 current와 보호 슬롯 전체의 지문을 만들고 예약·커밋 때 재검증한다. 서버는 동일 Run·세션·Turn, 단일 UI 전송 기록의 안정 사용자 ID, 원장 및 transcript를 재연결 전후 대조한다. 일반 pendingReloadDigest의 누락 필드 거절은 유지한다. `node --test tests/live-update.test.js tests/managed-release.test.mjs tests/parked-delivery-selection.test.js tests/plain-sequential-query-response-recovery.test.js tests/extension-query-response-recovery.test.js tests/query-recovery-target.test.js tests/extension-build-id.test.js tests/unresolved-rebind-guard.test.js tests/query-judge-window.test.js` 114건과 lint·타입·아키텍처 검사가 통과했다.

구버전에는 이 협상이 없어 자동 전환되지 않는다. [사전 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-verify.mjs)의 preflight로 PID 17712, 기존 부팅, Judge SUBMITTING, Critic ACK 및 보호 4건 일치를 확인했다. [일회성 전환 검사](workflow-evidence/hierarchy-1171dec/H04-F02-0136-handoff.mjs)는 별도 승인이 필요한 유지보수용이다. 전용 런처와 서버의 정상 종료 및 포트 해제 후에만 동일 설정에서 보존 모드로 사용한다. READY 전에 확장을 다시 로드하지 않는다. 원래 확장 신원, 소유 레코드 및 양쪽 원장 지문 일치, 새 부팅과 인증 빌드, VERIFIED 이후 공식 관리 런처와 after 검증까지 확인해야 운영 적용으로 집계한다. 전환 검사만으로 응답 복구를 실행하지 않는다.

0.2.136 게시 뒤 관리 런처가 DEFERRED / PARKED_DELIVERIES_UNVERIFIED를 기록했다. 0.2.135 extension/runtime/reload-preservation.js의 pendingReloadDigest는 current를 포함해 모든 소유자의 tabId, documentId, frameId=0을 요구한다. Judge의 세 필드가 null이다. parkedReloadDigest도 current가 남아 있거나 보관 슬롯의 필드가 없으면 실패한다. liveQueryProof는 원래 탭을 확인할 수 없다. 기존 유지보수 탭 인계 스크립트는 이 상태에 적용하지 않는다. 원래 대화를 다시 열어도 소실된 원장 필드가 자동 복원된다는 근거는 없다. 기존 확장에서 이 소유자를 보존하는 전환 절차가 필요하다.

배포 전후 `node workflow-evidence/hierarchy-1171dec/H04-F02-0136-verify.mjs before` 및 `deferred`로 동일 PID·부팅 ID·원장 지문·보호 4건을 확인했다. 두 명령은 기록 생성용이며 반복하지 않는다. [사전 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-before.json) · [보류 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-deferred.json). 0.2.136 실제 전환과 Judge 복구는 미실행이다.

2026-12-28 재개 대조에서 게시 카탈로그의 0.2.136과 달리 인증 health는 서버·확장 0.2.135, PID 17712, extensionBootId `a981cc55-9266-47b1-acec-f77315c0db22`를 반환했다. PID와 boot ID는 deferred 기록과 그대로 일치한다. 기존 Run·transcript 지문도 before/deferred와 일치했다. Judge는 SUBMITTING/NEEDS_REBIND, tabId·documentId·frameId null, 실제 전송 1회, 저장·ACK 0건이다. read-only Delivery Review는 보호 4건을 전체 소유권 필드로 MATCHED했다.

이 조건에서 새 Judge 대화 검사나 resume를 하지 않는다. `H04-F02-0136-verify.mjs check`는 적용 빌드 전환 후 배포 상태를 검사하는 절차이므로 active health가 0.2.135일 때 실행하지 않는다. `PARKED_DELIVERIES_UNVERIFIED` 인계 경계가 해소되고 공식 런처에서 새 PID·extensionBootId·0.2.136 빌드·runtimeReady·webConnected·owner 보존을 확인한 뒤에만 H04-F02-0136-resume.md의 메시지/인접 응답 검사로 진행한다. [현재 확인](workflow-evidence/hierarchy-1171dec/H04-F02-0136-runtime-check.json).

후속 조회에서 Critic 대화만 남았고 Judge Delivery는 NEEDS_REBIND, tabId·documentId·frameId가 null이었다. extension/background.js의 tabs.onRemoved 처리와 일치하지만 탭 소실 원인은 미확정이다. 운영 원장에 Critic ACK, Judge 전송 1건, 보호 Delivery 소유권 4건 일치를 확인했다. 운영 resume 및 전송은 추가 호출하지 않았다.

로컬 수정은 inspect-query-recovery.js에서 원래 문서를 우선 선택하고 다른 역할의 대화를 제외한다. delivery-inspection.js와 bootstrap-recovery.js는 ChatGPT ROOT_READY에서 결속이 완전히 소실된 경우에도 같은 미결 Delivery와 안정적인 사용자 ID를 검증한다. 후보 선택만으로 원장이나 바인딩을 갱신하지 않는다. 복제 원장과 모의 Delivery로 Critic만 남은 경우 차단, Judge 후보 추가 시 recoverQuery 선택을 확인했다. 탭 교체와 서버 재시작, 승인 후 저장·ACK는 격리 시험 결과다. 실제 Judge 응답의 존재와 원문 차이는 미확정이다.

관리 서버와 확장 0.2.135, 같은 build, runtimeReady·webConnected를 확인했다. 기존 Judge Turn의 대체 창 선택, 문서 결속 및 전송 직전 검사는 통과했다. `UI_SEND_ATTEMPT_CONFIRMED` 1건과 관측 사용자 메시지 ID가 생긴 뒤 `PLAIN_PROMPT_MISMATCH / STARTED_UNCONFIRMED`가 기록됐다. 이를 미전송으로 재분류하지 않는다.

같은 Run의 공식 resume는 SUBMITTING 분기에서 응답 검사만 수행하며 재전송하지 않는다. H04에서 이 조회는 HTTP 202였으나 `RESPONSE_RECHECK_UNAVAILABLE`로 남았다. 공식 read-only message DOM inspection은 HTTP 503 `TAB_NOT_FOUND`; 확장 진단은 `tab_query / NO_MATCHING_CONVERSATION_TAB`이었다. selector-diagnostics에는 해당 tabId와 현재 conversation route, READY·유휴·빈 작성창이 보였지만 saved binding의 URL은 provider root이고 conversationId가 null이었다. 서로 다른 진단 소스의 일치만으로 사용자 메시지와 인접 응답의 귀속을 인정하지 않는다.

이후 동일 resume 또는 DOM 검사를 같은 조건으로 반복하지 않는다. observedUserMessageId, 현재 delivery owner, 문서 지문, 진단 requestId와 실패 stage/cause만 기록한다. 응답 복구에는 동일 사용자 메시지의 증명 및 인접 assistant 응답 또는 provider completed receipt가 필요하다. 응답 원문이 Run에 저장되고 PERSISTED·ACK_CONFIRMED가 기록되기 전에는 완료가 아니다. [H04 운영 결과](workflow-evidence/hierarchy-1171dec/H04-F02-0135-outcome.json) · [호출 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0135-response-recovery.jsonl).

0.2.133의 복사 실패 세부 원인은 미확정이다. 재기동 후 탭 식별자가 바뀌면서 이전 검사 API도 사용할 수 없었다. 0.2.134에서는 기존 H04의 검사 당시와 승인 직후에 각각 기록된 동일 경로·본문·메시지 쌍을 현재 문서 및 제출 원장과 대조했다. 승인 저장소에 해당 reviewId 전용 .anchor 파일을 추가했다. 원 승인과 Run을 변경하지 않았다. 이 파일은 운영 데이터이므로 저장소만 복제하면 따라오지 않는다. 과거 증거가 없는 승인을 현재 DOM만으로 소급 연결하지 않는다.

공식 게시 빌드 build-d207c80fd9dc9f841bf811497ebe8273c407d5a62e2a632af030c8ace50e84f6. 런처 VERIFIED, PID 12756. 새 확장과 기존 H04 문서에서 inspect-prompt 200, APPROVED_TURN_DOM, 130852B를 확인했다. 기존 recovery 오류 필드는 마지막 resume 기록이며 검사로 덮어쓰지 않는다. 실제 응답 저장·ACK는 이번 작업에 포함되지 않았다.

node --test tests/extension-query-response-recovery.test.js tests/plain-sequential-query-response-recovery.test.js 최종 43건 통과. 격리 회귀에서 이전 문서와 다른 탭에서 승인 적용, 복사 호출 0회, 본문·경로·사용자·인접 응답·중복·문서 교체 반례, 서버 재생성 후 PERSISTED·ACK를 확인했다. 9개 파일 217건 통과 후 서버 승인 시험 1건을 추가했다. 초기 Claude 분기 오류는 승인 자료가 없는 경우의 접근을 수정해 재검증했다. node scripts/verify-x4-prompt.mjs 통과.

<a id="judge-window-recovery"></a>

### 0.2.134 이후 작업 트리의 Judge 준비 회귀

초기 수정은 Critic 탭 ID까지 고정해 동일 창에서 탭만 교체돼도 다시 차단됐다. 현재 코드는 기존 탭이 사라진 경우 ACK의 정확한 대화 URL이 Critic 창의 유일한 해당 탭을 가리키는지 검사한다. 해당 탭을 Judge에 인계하지 않는다. 중복·이동 중·점유·이전 탭 재사용은 거절한다. Bridge가 정확한 Critic 문서를 닫은 기록이 있는 경우에는 그 창이 유일한 일반 창이고 기존 탭과 대화가 남아 있지 않을 때만 허용한다.

H04 원장과 이벤트 파일을 임시 경로에 복사해 실제 관측한 공급자 탭 목록, 모의 Chrome 창 열거·탭 생성으로 실행했다. preferredWindowId 132559268에서 Critic 창 132560137로 변경됐다. 원래 탭 132560138이 132560198로 교체된 관측값에서도 동일 Judge Turn으로 READY_TO_SUBMIT에 도달했다. 전송 전 검사를 제공하지 않아 QUERY_PREFLIGHT_UNAVAILABLE로 의도적으로 중단했다. 운영 원장 해시 불변. 실제 Chrome 전체 창과 전송·저장·ACK는 미검증이다.

node --test tests/query-judge-window.test.js tests/plain-sequential-query-response-recovery.test.js tests/plain-sequential-draft-copy-recovery.test.js tests/query-detached-review.test.js tests/query-same-turn-retry.test.js tests/preparation-stale-tab-integration.test.js tests/independent-review-scope.test.js tests/web-provider-bootstrap.test.js tests/extension-query-response-recovery.test.js tests/plain-sequential-provider.test.js tests/claude-query-recovery-integration.test.mjs tests/web-session-provider.test.js 실행 결과 183건 통과. node scripts/lint.js, node scripts/architecture-check.js, node_modules/.bin/tsc.cmd --pretty false 통과.

0.2.135 공식 전환에서 node --test tests/query-judge-window.test.js tests/plain-sequential-query-response-recovery.test.js tests/plain-sequential-draft-copy-recovery.test.js tests/query-detached-review.test.js tests/query-same-turn-retry.test.js tests/preparation-stale-tab-integration.test.js tests/independent-review-scope.test.js tests/web-provider-bootstrap.test.js tests/extension-query-response-recovery.test.js tests/plain-sequential-provider.test.js tests/claude-query-recovery-integration.test.mjs tests/web-session-provider.test.js tests/managed-release.test.mjs tests/live-update.test.js tests/parked-delivery-selection.test.js 209건 통과. 관리 런처가 12756에서 17712로 교체되고 새 확장 부팅을 확인했다. [배포 증거](workflow-evidence/hierarchy-1171dec/H04-F02-0135-after.json). 이번 전환에서는 resume을 실행하지 않았다.
## 2026-12-28 H04-F02 Judge 복구 재개

운영 0.2.136 서버·확장 build `build-31b0bc31659ff61249b07857c299ada2394726cad2cff209617462298b27d2cf`와 runtimeReady/webConnected를 확인했다. 저장된 Judge route hash가 일치하는 기존 대화를 연 뒤 공식 message DOM inspection에서 제출 사용자 ID는 맞았지만 인접 assistant를 찾지 못했다. 원문 본문 관측 지문만으로 응답 귀속을 승인하지 않았다.

inspect-prompt 첫 호출은 same-origin Origin 누락으로 middleware 403 `DASHBOARD_ORIGIN_REQUIRED`에서 거부되어 검사 로직에 도달하지 않았다. 같은 요청을 올바른 Origin으로 한 번 실행하자 409 `TAB_CHANGED`가 반환됐다. expectedPath/observedPath와 copy fingerprint는 반환되지 않았고 Judge promptReview도 생성되지 않았다. 이 증거로 extension의 정확한 내부 실패 지점을 특정할 수 없다. 따라서 resume을 호출하지 않았고 기존 Judge 전송 1회를 유지했다. 직후 Run은 `RECOVERY_REQUIRED`, Critic `ACK_CONFIRMED`, Judge `SUBMITTING`; 응답 저장/ACK와 RUN_COMPLETED는 없다. 공식 delivery-review는 보호 Delivery 4/4의 run/session/delivery/tab/document/frame을 보존 상태와 일치시켰다. 원문 대화나 인증값은 기록하지 않았다. 자세한 결과: [실행 관측](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-inspection.json).
## 2026-12-29 H04-F02 0.2.137 응답 미관측으로 정지

`node scripts/sync-provider-catalog.mjs --check-published`는 `build-e9af6ff4b1a0531ad461724e20a66bc7f2e9c9a5018b109e3563ff863ecd558a`를 반환했다. 인증 health에서 서버·확장 0.2.137, runtimeReady/webConnected 및 pending 보존이 true였고 런처 VERIFIED/PID 19596/extension boot ID는 0137 after 기록과 일치했다. Run·requestId·Judge 승인과 Turn은 유지됐으며 Critic ACK 및 응답 지문도 유지됐다.

공식 GET `/api/message-dom-inspection`은 200, 기존 route 및 제출 user ID를 찾았지만 `assistantObservation=USER_IDENTITY_UNCONFIRMED`, 인접 답변 확인 불가, bodyMatch=false였다. receiver tab은 준비/빈 작성창 상태였고 응답 영수증은 없었다. 같은 Turn transcript는 `TURN_CALL_STARTED` 1회와 `UI_SEND_ATTEMPT_CONFIRMED` 1회이며 Judge 복구·PERSISTED·ACK 이벤트는 0회다. 보호 소유권은 4/4 MATCHED. 재개 지시의 중단 조건에 따라 inspect-prompt와 resume은 각각 0회, 추가 제출도 0회로 유지했다. 응답을 소급 생성하지 않는다. [읽기 전용 관측](workflow-evidence/hierarchy-1171dec/H04-F02-0137-observation.json).

0.2.137의 extension/runtime/message-dom-inspection.js에서 sameUser가 성립하지 않으면 next는 null이다. 격리 DOM에서 실제 사용자와 답변을 함께 두고 어댑터가 사용자만 반환하게 해도, 사용자만 두고 어댑터가 빈 목록을 반환하게 해도 USER_IDENTITY_UNCONFIRMED가 나온다. 운영에서 어떤 조건이 실패했는지는 기존 영수증으로 확정할 수 없다.

후속 [실제 DOM 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0137-same-user.md)에서 사용자 검색 표식 3개와 응답 속성 내 동일 ID 반복을 확인했다. 두 조건은 각각 격리 재현에서 UI_CONTRACT_CHANGED와 DOCUMENT_LOCAL을 유발했다. 수정 후 회귀 9개 파일 166/166 통과. 첫 샌드박스 실행에서 agentReport.close 종료 오류 8건이 발생했고 일반 권한 재검증에서는 발생하지 않았다. 운영 승인·원장 변경과 재전송은 없었다.

추가 [저장·ACK 연결 시험](workflow-evidence/hierarchy-1171dec/H04-F02-0137-dom-ack.md)에서 복사 버튼 레이블만 바꿔 TAB_CHANGED를 재현했다. 사용자 검색 단위 전체 HTML을 비교하던 코드가 버튼 상태까지 포함했다. 단일 사용자 본문과 소유권을 고정하고, 본문 교체와 ID 충돌을 거절한다. 운영에서 같은 버튼 변화가 실제로 발생했는지는 미확정이다. 승인된 Critic의 TAB_NOT_BRIDGE_OWNED 정리 요청도 반복하지 않는다.

<a id="judge-four-rows"></a>

**운영 완료 (0.2.138)** 첫 시도에서 확장이 TAB_CHANGED를 반환했다. 정확한 내부 조건은 미확정이다. 승인 시점의 본문 140,263바이트 및 현재 경로·사용자·응답을 독립 자료와 대조하고 기존 승인에 별도 anchor를 연결했다. 공식 확인 후 승인 경로에서 [저장·ACK 완료](workflow-evidence/hierarchy-1171dec/H04-F02-0138-live-completed.json). 과거 recovery 값이 남았더라도 최종 상태와 영수증이 일치하면 다시 호출하지 않는다.

### 이전 기록

2026-12-29 H04-F02 Judge 후속 쌍의 발신 주체는 미확정이다. 기존 코드는 전체 메시지 4개를 모호성으로 분류했다. 0.2.138 작업 트리에서 원장 사용자 ID로 같은 턴의 유일한 인접 응답을 선택했다. 전체 outerHTML 1,120,590바이트의 SHA-256은 `24ab47bc61a31ea09949b22239d81eb7f2b3ffb78d80a29feaab87680556e7f0`이다. 로컬 고정 입력으로 `node .agent-controller/real-pair.mjs`를 실행했다. 외부 요청과 페이지 스크립트를 차단하고 원장·승인을 임시 디렉터리에 복제했다. 공급자 복사 이벤트는 보관한 승인 문자열로 재현했고 확장 저장소와 전송 계층은 격리 대역이다. 같은 witness와 응답 ID로 승인 적용, 저장, ACK, RUN_COMPLETED가 임시 원장에 남았다. 응답 textContent 7,281바이트는 이전 영수증과 일치하고 저장값은 같은 요소의 innerText 7,420바이트다. 실서비스 복구나 재기동을 입증하지 않는다.

## H06-F02 evidence receipt failure (read-only, 2026-12-30)

### 0.2.141 · H06 Critic 기존 응답 회수

최초 요청 수락에서 REMOTE_UNKNOWN까지 315,019ms. src/runtime/web/session-adapter.js의 #request는 기본 300초에 15초를 더해 만료 시 pending을 제거한다. 연결 해제도 같은 WEB_TURN_AMBIGUOUS다. 당시 persistSubmissionFailure가 reason을 남기지 않아 시간 초과가 강하게 지지되나 확정할 수 없다. 성공 시 validResponse 뒤에만 UI 이벤트를 쓰고, 실패 시 전송 플래그나 사용자 ID가 있어야 쓴다. 두 전송 계층 오류에는 그 필드가 없어 이벤트가 없었다. 이후 확장이 완료 응답을 보존했지만 실패 영수증으로 인해 서버는 캐시를 거절했다.

압축된 LevelDB 파일의 키워드 검색으로 promptSubmission 부재를 판정하지 않는다. 저장된 completedDelivery의 작성창과 제출 사용자 스냅샷은 각각 151,530B로 원장 wire SHA-256과 일치했다. 기존 제출 이벤트 0건을 유지하고 QUERY_SUBMISSION_WITNESS_VERIFIED를 별도 기록한다. 0.2.140에서는 저장 BOUND와 현재 AMBIGUOUS를 같다고 가정해 복구 호출 전 중단됐다. 0.2.141은 원래 소유권, URL 지문, 단일 현재 문서, 사용자·응답 쌍과 응답 원문, 새 영수증을 확인한다. 다른 대화 또는 소유권 전환 허용이 아니다.

2026-12-29 22:56:31.463Z 제출 증거 확인 → 22:56:32.771Z RESPONSE_RECOVERED → 22:56:32.773Z PERSISTED → 22:56:32.870Z ACK_CONFIRMED. 21,019B WAL 본문과 일치했다. 이전 role.recovery 값은 이력으로 남아 있어 최신 state와 transcript, 영수증을 함께 확인한다.

후속 [0.2.139 적용 결과](workflow-evidence/hierarchy-1171dec/H06-F02-0139.md). 교체 중 delivery-review 타임아웃이 발생했다. 정상 호스트에서 launcher VERIFIED 이후 재조회해 보호 소유권 4건을 확인했다. 제한 셸의 PID 미표시만으로 재기동하지 않는다.

후속 [Chrome 실측과 서버 조건 대조](workflow-evidence/hierarchy-1171dec/H06-F02-live-check.md)에서 단일 선택자가 P 116개와 LI 78개를 수집했다. 노드 중복은 없고 문자열 중복 제거 후에도 193개다. 현재 전체 캡처는 128개 제한을 넘는다. 당시 업로드 원본은 확보되지 않았다.

Existing extension WAL seq 205059 contains a 21,019-byte response and `EVIDENCE_INVALID_RECORD`; the durable response receipt is null. The response exists, so missing server `UI_SEND_ATTEMPT_CONFIRMED` is not evidence of non-send. The original uploaded decision record is unavailable, so the exact invalid field and whether `bodyHtml` exceeded 128 are unconfirmed. A same-Turn cache skips recapture and `validResponse` stops at the missing receipt; changing only that cache condition still reaches the exact-one send-event identity requirement. See [root-cause report](workflow-evidence/hierarchy-1171dec/H06-F02-evidence-root-cause.md) and [recovery path](workflow-evidence/hierarchy-1171dec/H06-F02-recovery-path.md). CUA timed out and no Chrome process was present, so no current production DOM counts or hash were claimed. No resume, resend, ACK, reload, ledger mutation, or product-code change was performed.

### 0.2.142 · H06 Judge 저장 이후 ACK

Judge의 RESPONSE_TIMEOUT 뒤 확장은 늦게 완료했다. 공식 재개로 PERSISTED 이후 bindSavedRole이 모호한 Turn에서 세션 작업을 시작해 WEB_TURN_AMBIGUOUS_UNRESOLVED로 거절됐다. 동일 소유자와 저장 영수증·응답 지문이 일치할 때 기존 expected 기반 ACK를 사용하고 확장 상태를 재조회한다. 열린 Judge 탭으로 PARKED_DELIVERIES_UNVERIFIED가 발생해 전용 콘솔과 보호 소유권을 확인한 뒤 보존 모드 관리 런처만 정상 재기동했다. 확장 0.2.141이 유지된 동안 서버 0.2.142에서 RESPONSE_SAVED 단계만 재개했다. ACK 후 런처가 확장까지 0.2.142 VERIFIED로 전환했다. 기존 증거가 없는 Turn에 이 경로를 적용하지 않는다. [결과](workflow-evidence/hierarchy-1171dec/H06-F02-0142-completed.json)

## H07-F02 교차 입력 보류 · 0.2.142

2026-12-30 KST. 001258.log의 WAL 205227 예약, 205235–236 응답·사용자 ID, 205237 완료 객체, 205239 최근 전이를 대조했다. 08:36:31.225 DISPATCH → 08:37:01.974 확장 불일치 감지 → 08:38:24.326 마지막 본문 변경 → 28.828 캡처 → 29.979 영속화 → 30.138·30.140 서버 제출·관측 이벤트 기록. 같은 분 내 초 단위 표기다. 원 캡처 manifest와 파일별 SHA-256, 응답 원문 14,370B(047bc51758c3e4e54555a7568c25efb05251c40ff3b9b45e3f09d3183583dea3), Run·Turn·문서·사용자·응답 ID와 사용자 다음 응답 순서가 일치했다. 클릭 시각은 미확정. content.js:358–380에서 confirmSubmittedCopy 호출 후 DOM 보류에 진입했다. 실제 버튼 클릭과 실패 세부 사유는 입증되지 않는다.

독립 Run의 첫 시도는 Worker thread와 transcript 및 역할 Turn 생성 전에 실패했다. 별도 복제본의 Git worktree에서 `Filename too long`을 재현했고 longpaths 사용 시 생성에 성공했다. 로컬 설정을 일시 적용해 독립 Run을 완료하고 원복했다. 운영 첫 오류의 stderr는 확보하지 못했다.

교차 Critic의 UI 전송 확인 1회 이후 본문 검토가 보류됐다. [실제 비교](workflow-evidence/hierarchy-1171dec/H07-F02-cross-prompt-diagnostic.json)와 [코드 영향](workflow-evidence/hierarchy-1171dec/H07-F02-cross-prompt-impact.json)을 확인한다. 70개 백틱과 두 JSON 펜스 표식이 제거됐다. Generic 소스에서도 20개가 빠져 코드 구문이 달라질 수 있다. 기존 Turn은 보존하고 별도 승인 없이 승인·재전송·resume을 실행하지 않는다.

<a id="h07-0144"></a>
### 0.2.144 게시 후 H07 인계 보류 및 해소

최종 결과는 [운영 영수증](workflow-evidence/hierarchy-1171dec/H07-F02-0144-completed.json) 참조. 기존 서버에서 두 역할을 각각 TURN 승인하고 저장 응답을 복구해 ACK했다. 재전송과 강제 재로드 없이 런처 VERIFIED, PID 45552, 새 확장 부팅 및 보호 4건 일치 확인. 아래는 전환 전 진단이다.

7173879 게시 빌드 build-f6636ac9016ee887818142ca454f60d4e1e61e67db1854141b4a80d8a993f823. 관리 런처의 .agent-controller/h06-ack-live.out에서 DEFERRED / PARKED_DELIVERIES_UNVERIFIED 확인. 인증 health는 전후 0.2.142, 같은 확장 부팅 ID, 보존 모드 유지. 실제 대화 URL로 조회한 delivery-review는 exact=true, hasCompletedDelivery=true, 보호 4/4 일치. 기존 탭 ID의 protectedRead는 409 TAB_URL_NOT_SUPPORTED, 원래 URL의 message-dom-inspection은 503 TAB_NOT_FOUND였다. 저장 소유권이 일치해도 실시간 문서가 확인된 것은 아니다.

22cb474의 extension/runtime/reload-preservation.js에서 ownerDigest는 기존 탭 ID가 있으면 거절하고 liveQueryProof와 detachedQueryProof는 completedDelivery가 있으면 거절한다. 전환 시도 직후 관측 기준으로 세 조건 모두 충족할 수 없다. 재게시나 강제 탭 조작으로 반복하지 않는다. 보존된 응답 처리와 실제 페이지 복사 재검증은 구분한다. 신규 복사·승인·resume·ACK 미실행.

### 0.2.143 게시 후 기존 HELD 응답 보존

관리 런처 .agent-controller/h06-ack-live.out에서 0.2.143 게시 후 DEFERRED / PARKED_DELIVERIES_UNVERIFIED를 확인했다. 서버 PID 18952와 확장 부팅 ID는 0.2.142 그대로였다. 기존 확장의 reload-preservation.js에서 ownerDigest는 현재 탭이 열려 있으면 제외하고 liveQueryProof와 detachedQueryProof는 완료 객체가 있으면 제외한다. H07 탭 존재와 hasCompletedDelivery=true가 동시에 확인됐다. 루트 URL로 exact=false였지만 전체 소유자 필드와 대화 URL 지문을 대조한 뒤 실제 대화 URL로 조회하니 exact=true였다. 기존 Run의 파싱 후 JSON 지문과 보호 소유권 4건은 게시 전후 동일했다. 강제 재기동 없이 [재개 절차](workflow-evidence/hierarchy-1171dec/H07-F02-resume.md)로 처리하고 ACK 이후 적용 여부를 확인한다.

제한 셸에서 하드링크 EPERM과 agentReport.close 실패가 있었다. 일반 권한에서 동일 v3 회귀가 통과했다. 이후 확장 회귀에서 Git 프로세스 정리 실패가 한 번 발생했고 --test-concurrency=3으로 같은 16파일을 재실행해 통과했다. 개별 종료 실패의 원인은 단정하지 않는다.

### 0.2.143 이후 로컬 검토안 · 재기동 표시값과 복사 콜백

기존 Chrome 대역이 요청 키와 무관하게 전체 상태를 반환해서 sentPrefixTruncated가 DEFAULT_EXTENSION_CONFIG에서 누락된 문제를 발견하지 못했다. 실제 요청 키만 반환하면 재시작 후 true가 false가 됐다. 또 콘텐츠의 DOM 리뷰보다 일찍 도착한 미확인 복사 콜백을 넣으면 HELD 대신 FAILED가 됐다. 두 반례를 회귀에 추가했다.

저장된 H04 사용자 요소와 H07 사용자 HTML의 원래 첫 64바이트에서는 두 건 모두 변경 전에도 후보가 일치했다. H07의 실제 인라인 코드 요소를 분리하여 앞에 둔 대조군에서는 wire 앞부분이 일치하지 않았다. 같은 렌더링에서 저장한 앞부분은 일치했고 첫 문자를 바꾸면 거절됐다. H04에서 p 108개를 관측했으나 두 문단이 처음부터 나오는 반례는 합성이다. 당시 H07 복사 실패 원인이나 운영 재기동 성공을 증명한 결과가 아니다.
### H03-F01 교차 Critic 본문 검토

0.2.144의 기존 Turn에 공식 `reverifyCopy`를 한 번 실행했다. [최종 증명](workflow-evidence/hierarchy-1171dec/H03-F01-proof.json)를 확인한다. wire 46,095B, DOM 46,273B, 공급자 복사 46,301B로 공식 결과는 exact=false였다. DOM에는 코드 콜론 앞 역슬래시가 추가됐다. 공식 응답은 복사값의 지문을 반환하며 전체 본문은 보존하지 않아 실제 복사 차이는 미확정이다.

직접 복사값이 공식 지문과 일치했다. [Critic](workflow-evidence/hierarchy-1171dec/H03-F01-copy-proof.json)과 [Judge](workflow-evidence/hierarchy-1171dec/H03-F01-judge-copy-proof.json)의 Markdown 변환을 역변환해 wire 전체 바이트가 일치함을 확인했다. 개별 TURN 승인 후 기존 Run을 재개해 저장·ACK와 RUN_COMPLETED를 확인했다. 재전송과 강제 ACK는 사용하지 않았다.

### H03-F05 완료 저장 실패

고정 소스 콜백에서 최종 저장 실패를 주입해 메모리와 저장 모형의 상태 차이를 확인했다. 재현과 한계는 [F05 대조](workflow-evidence/hierarchy-1171dec/H03-F05-Cross.md)에 기록했다. 실제 운영 Run이나 보호 Delivery는 변경하지 않았다.

### H03-F06 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 조건부 미래 완료 문구의 오승인을 고정 분류 함수에서 재현했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F06-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F06-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F07 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 목적 구분 문자열 절단을 고정 복원 표현식으로 재현했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F07-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F07-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F08 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 기존 요청과 resume의 전역 검사 공백을 고정 라우트 합성 시험으로 확인했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F08-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F08-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F09 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 고정 hello와 send 함수의 합성 소켓 교체에서 인증된 새 소켓으로 이전 상태가 전송됨을 확인했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F09-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F09-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F16 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 중복 READY 이후 COMMIT은 이미 전송됐지만 Promise가 거절됨을 재현했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F16-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F16-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F14 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. listen 실패에서 close 미호출을 고정 main에 실패 주입해 확인했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F14-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F14-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F15 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. 상태 투영의 복구 저장과 동시 호출 버전 증가를 고정 함수로 확인했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F15-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F15-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F17 검토 근거

0.2.144 독립·교차 응답 저장과 ACK, RUN_COMPLETED를 확인했다. capture 누락 시 RECOVERABLE·CONSISTENT 분류를 고정 함수에서 재현했다. [대조](workflow-evidence/hierarchy-1171dec/H03-F17-Cross.md)와 [증명](workflow-evidence/hierarchy-1171dec/H03-F17-proof.json)을 참조한다. 제품 코드는 변경하지 않았다.

### H03-F10 전송 결과 불확실

**자동 대조 재검토 결론(0.2.144, 기준 6e7955e).** F10 보류와 V6 동결을 유지한다. 이력 귀속은 제외하고 `reconcile.patch` 전체 병합을 보류한다. 아래 판정은 기존 검토 번들의 차단 2건 및 권고 1·2를 정정한다.

- 핵심 사유는 승인 API의 동작 변화다. 후보 `src/plain-routes.js:224–240`에서 유휴 시 승인 직후 저장·ACK까지 수행하고, 작업 중이면 승인만 처리하며 후속 대조도 예약하지 않는다. 승인 우회는 관측되지 않았다. 승인과 재개를 분리한다.
- 충돌 캐시를 일반 resume이 수용하는 현상은 기준 코드에서도 재현됐다. `extension/content.js:425–426`은 SHA-256과 길이가 모두 같아야 일치로 기록한다. 모순된 합성 캐시는 방어 보완 후보로만 남긴다. 정상 승인본은 일치값이 false일 수 있다(`tests/content-lifecycle.test.js:163–165`). 자동 대조의 원문 일치 조건을 일반 재개에 일괄 적용하라는 권고를 철회한다.
- ACK 직전 슬롯 충돌은 모형에서 재현했다. 외부 검토의 실제 확장 저장소 시험에서는 자기 Delivery만 ACK하고 다른 슬롯을 보존했다. `extension/runtime/storage.js:483–492`의 소유권 검사도 확인했다. 피해가 입증되지 않아 추가 검사 권고를 철회한다.
- 동기 제출 거절은 대조 범위 밖이다. 성공 후 과거 recovery 사유가 남는 것은 경미한 상태 표시 문제다. Run 상태만으로 성공을 판단하지 않고 저장·ACK 영수증을 따로 확인한다. 재발 시에만 완료 실패 직후 1회 대조를 검토한다.

격리 재현은 `reconcile-critical-review.zip`의 기준 소스와 시험을 사용해 `node --test --experimental-test-isolation=none tests/critical-review.test.js`를 후보 적용 전후에 실행한다. 기존 번들의 재현 6건과 회귀 75건은 외부 Linux 검토에서도 같은 결과였다. Linux에서는 줄바꿈을 LF로 맞춘 뒤에야 패치가 적용됐다고 보고됐다. 운영 F10 복구를 입증한 시험은 아니다.

후속 ChatGPT 기록 검색에서 Judge 질문과 인접 답변 1건을 확인했다. 검색된 두 채팅 중 기존 Critic URL을 제외했다. Judge 검색 결과 메시지 ID aa09dac0-7206-438b-ad72-5d99347b8550. 원장 19,233B와 접근성 표시본 19,255B는 원시 지문이 다르다. 공백류와 백틱을 제외한 전체 16,507B의 SHA-256은 양쪽 모두 4a9e0c8b6e7636fd5f21e868ebe7d09290f753bc601567735e4ddabea18d6f92이며 반론 이후 4,452B도 같은 방식으로 일치했다. 끝 52자는 변환 없이 일치했다. 인접 답변 표시본 1,293B의 SHA-256은 4076ad3e589de2fae19e8878988c42313db17220259144a5a85c9f5313ff4256이다. 대화 존재와 공급자 측 답변은 확인됐지만 Bridge Turn 귀속 영수증과 ACK는 미확인이다.

0.2.144 추가 대조(2026-12-31 UTC). Chrome History의 visits.id와 context_annotations.visit_id를 결합하면 61491–61495 모두 Judge 탭 132561106이다. 00:51:47.056 루트 → 00:52:23.268 local-chatgpt 임시 경로 → 00:52:24.080 타 사이트 → 00:52:25.550 동일 임시 경로 → 00:52:34.204 루트. 확장 001278.log seq 207970 진단 스냅샷에는 00:52:05.512 RESERVED, 05.884 DISPATCH, 25.298 WEB_EXTENSION_ERROR(browserDispatchStarted=true)가 남았다. 원장은 24.948 TURN_OUTCOME_UNCERTAIN이다. 문서 이동과 오류의 인과 및 공급자 접수는 미확정. 원 문서 지정 protectedRead는 409 WEB_DOCUMENT_CHANGED, 같은 탭 현재 문서는 200 EMPTY였다. 기존 Run과 transcript 지문 불변. 재전송 금지 유지.

F11·F12 종료 후 0.2.144 인증 GET 재점검에서 F10 Judge는 delivery-review의 otherActiveDeliveries에 원래 소유권으로 남았다. 전역 응답은 F10에 귀속할 수 없고 canRestoreParkedResponse=false였다. 기존 바인딩의 루트 URL과 Judge Turn으로 message-dom-inspection 조회 시 HTTP 404 QUERY_OBSERVATION_UNAVAILABLE이었다. 실제 DOM이 비었다는 증거는 아니다. transcript는 BROWSER_PROMPT_REQUEST_ACCEPTED 뒤 TURN_OUTCOME_UNCERTAIN으로 끝나며 UI 전송 확인이 없다. 재전송·resume 없이 보류했다.

0.2.144에서 F11 교차 전송 의도 기록 전 보호 대상 수가 4에서 5로 바뀌어 중단됐다. 인증 조회로 추가 대상이 보류 중인 F10 Judge임을 확인하고 기존 4건과 별도로 소유권을 고정했다. F11·F12 완료 후 F10의 run.json과 transcript.jsonl SHA-256이 모두 사전 기록과 일치했다. F10의 실제 제출 여부는 여전히 미확정이다. [진행 기록](NIGHTLY-STATUS.md)

브라우저 요청 수락과 실제 UI 전송을 구분한다. 공식 읽기 조회에서 응답 없음과 페이지 식별 미확인이 관측됐다. 자동 승인 검토가 resume의 중복 전송 가능성을 이유로 거절했다. 기존 Run·Turn을 보존하고 공식 소유권·제출 증거가 확보될 때까지 보류한다. [기록](workflow-evidence/hierarchy-1171dec/H03-F10-Cross-partial.md)

### F06 v5 검토와 회귀 시험

0.2.144 CHATGPT_WEB 검토에서 DOM의 Markdown 서식이 제거됐다. 공식 reverifyCopy의 바이트·SHA가 wire와 일치하고 DOM 차이가 서식에 한정된 각 TURN만 승인했다. 동일 Run을 공식 재개해 응답 저장·ACK를 확인했다. 재전송과 강제 ACK는 사용하지 않았다.

전체 시험 2167건 중 4건은 CLI 2건과 확장 페이지 계약 2건으로 기준 커밋에서도 실패했다. 앞선 실행의 Git 정리·시간 초과 실패는 직렬 재확인 결과가 달라 원인이 미확정이다. [F06 증명](docs/F06-v5-proof.json)과 [검토 기록](docs/F06-v5-progress.md)을 참조한다.
