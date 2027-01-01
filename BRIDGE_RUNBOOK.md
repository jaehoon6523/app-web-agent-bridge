# Bridge 작업 런북
[장애 및 복구 이력](./BRIDGE_TROUBLESHOOTING.md)은 당시 상황을 설명한다. 현재 작업에는 아래 규칙과 해당 작업의 인계 정보를 사용한다.

## 작업 기준

F06의 최신 기준은 [계약 v5](docs/contract-todo-verdict-v5.md)다. 0.2.144 기준 v4 실측에서 정상 판정문도 H4와 중첩 DIV로 직계 문단 0개(K=2)가 됐다. v5는 역할·Turn별 명시적 판정과 반려 항목만 재작업하는 규칙을 정한다. §2.3의 잔여 위험과 §5의 구현 시험을 확인한다. 구현·검토 결과와 전체 시험의 기준 실패는 [F06 v5 기록](docs/F06-v5-progress.md)을 참조한다.

구조 검토의 시작점은 [진행 트리](workflow-evidence/hierarchy-1171dec/INDEX.md)와 [야간 현황](NIGHTLY-STATUS.md)이다. F02는 H09에서 종료했고 H10-F02는 보류했다. H03-F04 독립·교차 저장·ACK 및 RUN_COMPLETED를 확인했다. 후속 플로우는 로컬 근거를 준비했으며 미확정 전달과 충돌하는 새 요청을 만들지 않는다. 단계 종료 시 실제 영수증을 확인하고 원장을 함께 갱신한다.

### H03 야간 검토 · 0.2.144

**F10 보류, V6 동결.** 기존 Run과 Judge Turn을 보존하고 재전송하지 않는다. 대화 검색 결과로 이력을 귀속하지 않는다. `6e7955e` 기준 `reconcile.patch`는 전체 병합을 보류한다. 승인 API가 다른 작업 유무에 따라 승인만 하거나 저장·ACK까지 수행하므로 승인과 공식 재개를 계속 분리한다.

일반 재개에 원문 해시 일치를 일괄 강제하면 정상 승인된 `PILOT_APPROVED_COPY`도 거절될 수 있다. 캐시 내부 모순과 다른 슬롯의 탭 중복은 이번 패치의 병합 차단 근거에서 제외한다. ACK 직전 추가 검사도 보류한다. 동일 장애가 반복될 때만 기존 제출 증거와 영수증을 바탕으로 `handle.completion` 실패 직후 같은 Turn을 한 번 대조하는 방안을 검토한다. 동기 제출 거절이나 과거 F10에 소급하지 않는다. [판정과 격리 재현 근거](BRIDGE_TROUBLESHOOTING.md#h03-f10-전송-결과-불확실)

기존 야간 도구의 제출 전 중복 검사는 [nightly-existing.mjs](scripts/nightly-existing.mjs)를 사용한다. 로컬 전용 `.agent-controller/nightly-bridge.mjs`의 `existing()`은 `../scripts/nightly-existing.mjs`에서 가져온 `existingNightlyRuns(conversationRoot(path.dirname(c.persistence.databasePath)), flow)`를 반환한다. 로컬 실행기는 Git 제외 대상이므로 다른 환경에서도 이 연결을 확인한다.

Worker는 objective의 야간 입력 경로, Query는 question 첫 토큰으로 대조한다. `node --test tests/nightly-existing.test.mjs`로 본문 오탐과 실제 중복 차단을 확인한다. 로컬 15개 플로우 대조에서 13개의 Worker·Query 26건이 상태 파일과 일치했고 F10 본문이 언급한 F11은 1건에서 0건으로 바뀌었다. F12도 0건이다. 이 검사는 현재 루트의 기존 야간 형식만 대상으로 하며 미전송을 보증하지 않는다. 기존 state와 전송 의도·소유권 검사는 계속 유지한다.

F13의 [격리 재시작 시험](workflow-evidence/hierarchy-1171dec/H03-F13-restart.mjs)은 REVIEW_RUNNING 저장 뒤 시험 자식 종료 시 RECOVERY_REQUIRED로 분류됨을 확인한다. 운영 Run은 재개하지 않는다. 재현에는 고정 소스 추출 후 `node --experimental-sqlite workflow-evidence/hierarchy-1171dec/H03-F13-restart.mjs`를 사용한다.

인증 health, 런처 VERIFIED, 게시 빌드 지문, 보호 Delivery 4건 소유권을 대조한다. F04 교차 Critic은 wire와 공식 공급자 복사값이 일치하고 DOM의 백틱 14개가 빠져 개별 승인 후 ACK됐다. Judge도 같은 방식으로 확인했으며 백틱 16개가 빠졌다. 공식 `reverifyCopy` 결과가 exact여도 PENDING은 개별 TURN 승인 대상이다. AGENTS.md의 H03 위임 기준에 따라 LLM이 소유권과 실제 차이를 확인한 경우에만 승인한다. 재전송·강제 ACK는 하지 않는다. [로컬 실험](workflow-evidence/hierarchy-1171dec/H03-F04.md)

적용 후 영수증 실패와 삭제 중 DB 실패는 임시 Git 대상에서 재현했다. 각각 APPLIED/INTENT와 Run 존재/worktree 부재가 남는다. 복구 시 기존 Run과 영수증을 대조한다. 운영 중단이나 공급자 계약까지 확인한 결과는 아니다.

고정 소스 검증은 `node workflow-evidence/hierarchy-1171dec/H03-prepare-fixed-source.mjs`로 실행한다. 기존 사본은 덮어쓰지 않고 Git blob과 대조하며 Windows checkout의 CRLF 변환을 구분한다. 시험 실행 시 `scripts/run-tests.mjs`처럼 시험 프로세스의 `BRIDGE_ISOLATED_PLAIN_WORKER`와 `BRIDGE_PRESERVE_PENDING_DELIVERIES`를 0으로 설정한다. F01 선택 시험은 이 조건에서 84/84 통과했다.

H03 야간 검토는 [TURN 승인 위임 기준](AGENTS.md#h03-야간-검토의-turn-승인-위임)을 적용한다. LLM이 공식 복사값과 wire의 일치 또는 가역 변환 후 일치, DOM 차이의 의미, Turn 소유권을 검토해 적합할 때만 해당 TURN을 승인한다. 승인 후 동일 Run을 복구하고 저장·ACK를 확인한다. 근거가 부족하면 사용자에게 묻는다.

### H08-F02 완료 · 0.2.144

[구조 판정](workflow-evidence/hierarchy-1171dec/H08-F02.md)과 [교차 증명](workflow-evidence/hierarchy-1171dec/H08-F02-proof.json)을 우선한다. H08을 재실행하지 않는다. Generic 직접 호출과 등록 서비스의 start 순서를 구분한다. 세션 충돌 후 일반 retry 거절과 감사 REWORK의 workspace 재사용은 서로 다른 경로다. 실측과 재현 명령은 판정 문서에 있다.

운영 0.2.144 Windows에서 긴 경로가 필요한 경우 [복구 이력](BRIDGE_TROUBLESHOOTING.md#h08-git-capture)을 확인한다. checkout 성공만으로 capture 성공을 가정하지 않는다. 임시 로컬 Git 설정은 capture 저장 확인 후 원복한다. 실제 공급자 계약과 외부 작성자 쓰기 지속은 미확정이다. [H09 준비](docs/H09-preparation.md)는 질문과 범위만 담는다.

<a id="conversation-prefix"></a>
### 대화 페이지 식별 기준 · 0.2.144 운영 적용 확인

H07-F02 완료. 재개 금지. [운영 영수증](workflow-evidence/hierarchy-1171dec/H07-F02-0144-completed.json). 0.2.142에서 기존 HELD 두 건을 별도 TURN 승인으로 복구했다. 양쪽 ACK 뒤 런처가 0.2.144로 전환했다. 기동 직후 runtimeReady=false에서 전환 완료까지 기다린 뒤 인증 health와 보호 소유권을 대조한다.

0.2.142(22cb474) 격리 확인. tests/query-held-response-integration.test.js에서 Critic도 USER_MESSAGE_TEXT로 구성하고 HELD 확인 뒤 원래 탭의 get·sendMessage를 거절했다. 격리 사본에서 node --experimental-sqlite --test tests/query-held-response-integration.test.js 실행으로 TURN 승인 후 기존 응답과 양쪽 ACK_CONFIRMED, 각 제출 1회, COMPLETED를 확인했다. HELD 전에 탭을 차단한 대조군은 TURN_OUTCOME_UNCERTAIN이었다. Chrome·소켓·공급자 영수증은 대역이며 운영 ACK를 입증하지 않는다. 재검증에는 원래 문서가 필요하지만 기존 HELD 승인 경로는 별개다. 실제 사용자의 명시적 승인 없이는 실행하지 않는다.

[H07 재개 절차](docs/H07-F02-resume.md) · [전환 차단 근거](BRIDGE_TROUBLESHOOTING.md#h07-0144). node scripts/sync-provider-catalog.mjs --check-published 성공 후에도 런처 VERIFIED와 인증 health의 실제 서버·확장·빌드를 대조한다. 보호된 탭의 존재 여부는 GET /api/selector-diagnostics?protectedRead=1&tabId={기존 탭 ID}로 확인한다. 대화 URL 조회의 TAB_NOT_FOUND만으로 탭 ID가 사라졌다고 판단하지 않는다.

ChatGPT 무첨부 순차 Query에서 각 역할은 별개 대화에 한 건을 제출한다. 신규 제출 시 미결 Turn에 UTF-8 앞 64바이트를 문자 경계까지 보관한다. 재기동 시 기존 사용자 ID에 결속된 메시지에서만 앞부분을 확인한다. 추가 대화가 있어도 된다. 이전 슬롯에 앞부분이 없으면 기존 인계 검사를 유지한다.

짧은 발신은 전체가 같아야 한다. ‘더보기’로 앞부분이 충분히 보이지 않거나 기존 ID가 없는 신규 슬롯은 자동 선택하지 않는다. 같은 문구가 반복되면 문구만으로 어느 Turn인지 알 수 없다.

공통 서두 뒤의 allow/deny는 페이지 후보 검사만으로 구별되지 않는다. 이전 검토본에서 USER_MESSAGE_PREFIX가 제출 검증을 대체하던 분기를 제거했다. 최초 제출과 복구에는 기존 본문·승인 검증을 적용하고 앞부분만 증거로 제시한 응답은 거절한다. 기존 H07 PENDING을 자동 해제하지 않는다.

#### 보류된 사용자 메시지 원문 재검증 (0.2.144)
같은 문서의 ChatGPT HELD 응답과 USER_MESSAGE_TEXT 검토가 남아 있을 때만 인증된 POST /api/plain-sequential-query/{runId}/inspect-prompt 요청에 기존 requestId, role, turnId, reviewId와 reverifyCopy=true(JSON boolean)를 지정한다. 생략하면 기존 PENDING 캐시를 반환한다. 이 요청은 원래 사용자 메시지의 복사 버튼을 사용한다. 소유권·인접 응답·복사 전후 관측값을 검증할 수 없으면 중단한다.
성공하면 transcript.jsonl의 QUERY_PENDING_COPY_REVERIFIED에 검토 ID, 캡처 ID, wire와 복사값의 SHA-256·바이트 길이, exact를 남긴다. exact는 두 표현의 일치만 뜻한다. 기존 DOM 검토와 응답은 그대로 두며 승인·재개·전송·ACK는 수행하지 않는다. H07의 별도 TURN 승인 요건도 유지한다.
격리 확인은 node --experimental-sqlite --test tests/query-held-response-integration.test.js 로 수행한다. 운영 H07의 최초 복사 실패 원인과 실제 재검증 성공은 미확정이다.

격리 확인은 `node --experimental-sqlite --test tests/query-message-prefix.test.js tests/query-judge-dom-ack.test.mjs tests/query-held-response-integration.test.js tests/live-update.test.js`로 실행한다. 짧은 접힘·반복 문구·상반된 뒷부분·기존 승인 보호를 대조한다. [H07 관측 한계](BRIDGE_TROUBLESHOOTING.md#h07-prefix)도 참조한다.

긴 발신의 앞부분만 저장했으면 sentPrefixTruncated를 함께 보존한다. 61~64바이트 원문 뒤에 다중 바이트 문자가 붙는 경우도 잘림 표시 없이 긴 메시지로 인정하지 않는다. 응답 채택에는 원래 전체 검증과 승인 기준을 유지한다.

0.2.143의 신규 복사 실패는 QUERY_PROMPT_COPY_CHECK에서 stage와 reason을 확인한다. 예외 메시지는 저장하지 않는다. 허용한 예외 종류 외에는 THREW로 남긴다. 보조 이벤트 기록에 실패하면 먼저 저장된 role.copyCheck를 확인한다. 복사값 불일치 시 확장이 보존한 원문과 Turn·사용자 지문이 검증돼야 recordPromptMismatch가 PENDING을 만든다. 기존 HELD 응답은 동일 리뷰 승인 후 approvedHeldResponse 검사와 영수증·ACK를 거친다. 진단 코드에 승인 권한이 없다.

검증 명령은 `node --experimental-sqlite --test tests/copy-check-reason.test.js tests/query-held-response-integration.test.js tests/query-message-prefix.test.js tests/query-judge-dom-ack.test.mjs`이다. 복사 예외 분류, 보조 로그 실패 후 리뷰 보존, 실제 응답과 DOM 관측값 각각의 수동 승인, 짧은 문구 오인 방지를 확인한다. [H07 기존 Run 재개](workflow-evidence/hierarchy-1171dec/H07-F02-resume.md)에 운영 버전별 진입 조건이 있다.

### 0.2.143 이후 로컬 검토안 · 미게시

운영 폴더를 수정하면 start-live가 UNPUBLISHED를 보고할 수 있다. 0.2.143 게시 중에는 독립 Git 작업 트리에서 작업하고 운영 폴더에서 `node scripts/sync-provider-catalog.mjs --check-published`를 확인한다. 이번 작업 트리는 codex/verified-rendered-locator이며 190dd19 기준이다.

ChatGPT의 무첨부 신규 Query에서 제출한 사용자 메시지가 기존 본문·복사 또는 승인 검증에 성공하고 작성창 일치와 안정 ID가 확인된 경우에만 표시된 말풍선의 앞 64바이트 이내를 구한다. 응답 대기 중 RESPONSE_TIMEOUT 또는 AMBIGUOUS_COMPLETION이면 기존 Run·Turn·세션·탭·문서와 빈 완료 슬롯이 같은지 재확인하고 확장 로컬에 사용자 ID, sentPrefix, sentPrefixTruncated를 함께 보존한다. 재기동 대조는 동일 표현끼리 한다. 이미 저장된 슬롯은 소급 변경하지 않는다. 표시가 다시 바뀌면 거절될 수 있다. HELD, 기존 PENDING, 본문 불일치는 이 경로를 쓰지 않는다.

복사 콜백만 남아 있으면 제출 증거가 될 수 없다. content의 확인된 지문과 일치하는 복사 원문 또는 별도로 검증된 DOM 불일치 자료만 기존 리뷰 경로에 진입한다. 서버의 재개와 HELD 채택은 같은 승인 검사를 사용한다. 미승인 PENDING에는 동일 관측 SHA-256과 길이에 대한 기존 PAIR 승인이 필요하며 APPROVED는 동일 reviewId를 요구한다. 승인이나 재전송을 자동화하지 않는다.

`node --experimental-sqlite --test tests/query-message-prefix.test.js tests/query-held-response-integration.test.js tests/copy-check-reason.test.js tests/web-root-start.test.js tests/query-judge-dom-ack.test.mjs`로 재현한다. 저장 키를 필터링하는 Chrome 대역, 늦은 복사 콜백, 응답 시간 초과, 인라인 코드·문단, 사용자 및 앞부분 변경 거절을 확인한다. H07 원장에 대해 실행하지 않는다.

### 운영 진단 도구와 호출 순서 · 0.2.138 실측

**아래 경로를 바로 사용한다.** 같은 세션에서 확인한 도구·브라우저·탭 핸들을 재사용한다. 도구 목록 전체 검색, 플러그인 탐색, 동일한 시간 초과 호출을 반복하지 않는다. 핸들이 만료되거나 대상이 바뀌면 해당 대상만 다시 확인한다.

1. **원장·소스** — `functions.exec`의 `tools.exec_command`로 PowerShell에서 `rg -n`, `Get-Content -Encoding UTF8`, `Get-FileHash -Algorithm SHA256`을 사용한다. 기존 Run·Turn과 응답 지문을 먼저 고정한다.
2. **운영 상태** — Node에서 `src/config.js`의 `loadConfig()`로 baseUrl과 인증 정보를 읽고 인증 GET `/api/health` → `/api/delivery-review` → `/api/selector-diagnostics` 순으로 확인한다. 토큰은 출력하지 않는다. 대시보드는 `mcp__cua_repl.js`의 인앱 브라우저에서 `http://127.0.0.1:8787/` 응답을 확인한다. 연결 거부 시 [공식 기동 절차](#server-recovery)를 따른다.
3. **운영 Chrome의 실제 공급자 DOM이 필요한 경우** — 이때만 해당 프로필의 Chrome을 사용한다. `mcp__cua_repl.js` 첫 호출은 `await cua.getState()` 단독으로 한다. 기존 세션이면 이미 선택한 대상을 재사용한다. Windows 창은 `await cua.listWindows({emit:false})`에서 식별하고 `await cua.getApp({windowId})`로 연결한다. 창 번호는 고정하지 않는다. 도구 시간 초과 시 PowerShell `Get-Process -Name chrome -ErrorAction SilentlyContinue`로 실행 여부부터 구분한다. 시간 초과만으로 DOM 부재를 판정하지 않는다.
4. **H06 증거 배열·본문 대조** — 공식 진단에 배열 길이가 없으면 기존 대화 URL과 사용자·인접 응답 ID를 확인한 뒤 해당 탭의 DevTools Console에서 읽기 전용으로 측정한다. `chatgpt-page.js`의 `evidence.content`에 `decisionNodes`의 선택자별 본인 일치 또는 자손 조회를 적용한다. 노드 수·고유 노드 수·고유 outerHTML 수를 따로 세고, 본문 innerText의 UTF-8 SHA-256을 WAL과 대조한다. 대화 원문은 출력하지 않는다. [실측 방법과 검증값](workflow-evidence/hierarchy-1171dec/H06-F02-live-check.md) · [JSON](workflow-evidence/hierarchy-1171dec/H06-F02-live-check.json)

위 관측은 확장 캡처·업로드나 복구 실행을 입증하지 않는다. 진단을 위해 resume·재전송·재로드·ACK를 호출하지 않는다.

### H05-F02 교차 검토 완료 · 운영 0.2.138

[완료 영수증](workflow-evidence/hierarchy-1171dec/H05-F02-0138-completed.json)에서 각 제출 1회, 양쪽 PERSISTED·ACK_CONFIRMED, RUN_COMPLETED 및 보호 4/4를 확인했다. 종료된 Run의 승인·재개는 반복하지 않는다. HELD 복구 시 승인 요청은 인증과 대시보드 Origin이 필요하다. 승인 전후 같은 captureId를 대조하고 ACK 후에는 마지막 ACK와 저장 지문으로 판정한다. 외부 세션 교체 계약은 미확정이다.

`node workflow-evidence/hierarchy-1171dec/H05-F02-live.mjs inspect`로 운영 빌드와 보호 소유권을 읽기 전용 확인한다. `node workflow-evidence/hierarchy-1171dec/H05-F02-diagnose.mjs`는 공식 원장에 기록된 비교 파일의 지문과 차이 유형을 확인한다. 백틱 56개 누락은 진단 결과다. 명시적 승인 없이 승인 API와 resume을 호출하지 않는다. 이미 전송된 Critic을 재전송하지 않는다. 승인 후에도 동일 Turn의 귀속과 저장·ACK를 확인해야 한다.

### H06-F02 완료 · 0.2.142

[완료 영수증](workflow-evidence/hierarchy-1171dec/H06-F02-0142-completed.json). 재개하지 않는다. 제출 스냅샷 복구 및 ACK 경계는 [복구 이력](BRIDGE_TROUBLESHOOTING.md)에 기록했다. 격리 검증은 `node --experimental-sqlite --test tests/plain-sequential-query-response-recovery.test.js tests/extension-query-response-recovery.test.js tests/decision-evidence-store.test.js`로 실행한다. 재기동 후 일치하는 제출 지문에서만 복구하고 지문 충돌 시 거절하는지, 늦게 저장된 응답이 재전송 없이 동일 소유자 ACK에 도달하는지 확인한다.

격리 결과는 4 variant × 12 service case와 8 direct adapter concurrency probe다. 서비스가 Turn을 순차 처리하는 관측과 adapter 병렬 probe를 구분한다. session/thread ID 충돌을 capture 전에 거절하는 변형은 시험된 explicit mismatch를 막았으나 missing fields/default status 및 capture 뒤 report JSON parse 실패는 별도 경계다. 재현은 `node workflow-evidence/hierarchy-1171dec/H06-F02-replay.mjs`; 입력 지문이 실험에 사용한 shim 설명과 맞지 않으면 그 사실을 correction에 기록하고 기존 독립 입력을 덮어쓰거나 재전송하지 않는다.

2026-12-29 H04-F02 Judge 추가 대조. 운영 0.2.137에서 응답 노드가 있어도 사용자 확인 전에 목록을 잃을 수 있다. [DOM 대조와 격리 결과](workflow-evidence/hierarchy-1171dec/H04-F02-0137-same-user.md). 로컬 수정은 미배포다. `node --test tests/chatgpt-search-identity.test.mjs tests/aud14-role-provenance.test.js tests/message-dom-inspection.test.js`로 중첩 검색 표식과 단일 노드의 반복 ID를 재현한다. 정상 쌍만 ADJACENT_ASSISTANT가 되어야 한다. 적용 후 기존 탭에서 GET /api/message-dom-inspection으로 먼저 확인한다. identityFailure가 있으면 해당 분기를 조사한다. DOM 관측만으로 응답을 채택하거나 재전송하지 않는다.

### ChatGPT Query 제출 불일치와 응답 보류 (0.2.137)

**H04-F02 운영 완료 (0.2.138)** [영수증](workflow-evidence/hierarchy-1171dec/H04-F02-0138-live-completed.json). 재개 금지. `node scripts/sync-provider-catalog.mjs --check-published`로 게시 빌드를 확인한다. 이전 TURN 승인에 anchor가 없는 경우 승인 당시 DOM 본문과 원장 사용자 ID, 독립 실물 영수증의 경로·응답 ID를 전부 대조한 뒤에만 attachReviewAnchor를 사용한다. inspect-prompt가 APPROVED_TURN_DOM을 확인하고 동일 쌍이 유지돼야 한다. [복구 이력](BRIDGE_TROUBLESHOOTING.md#judge-four-rows)에서 격리와 운영을 구분한다.

### 이전 기록

H04-F02의 최신 상태는 [Judge 인수인계](workflow-evidence/hierarchy-1171dec/H04-F02-HANDOFF.md)를 우선한다. 초기 관측과 후속 DOM 확인을 구분하고, 실행 전에는 현재 원장과 운영 영수증을 재대조한다.

배포 전 [Judge 저장·ACK 회귀](workflow-evidence/hierarchy-1171dec/H04-F02-0137-dom-ack.md)를 확인한다. `node --test tests/query-judge-dom-ack.test.mjs`에서 완료 표식 없는 답변과 승인 불일치는 저장·ACK 전에 차단되고, 승인 일치 시 응답 저장 후 ACK와 RUN_COMPLETED가 순서대로 남아야 한다. 운영 0.2.137은 수정 전이다. 기존 Judge에는 승인 anchor가 없어 복구 시 공급자 입력 복사 결과를 기존 TURN 승인 지문과 비교한다. 지문이 달라지면 새 검토가 필요하다. 실제 복구 전에 수정 빌드의 동일 문서 진단에서 사용자와 인접 응답 귀속을 재확인한다.

2026-12-29 관리 런처 VERIFIED. 구현 cafe311, 서버 PID 19596. [게시·운영 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0137-after.json) 및 [H04-F02 재개 지시문](workflow-evidence/hierarchy-1171dec/H04-F02-0137-resume.md)을 우선한다. 기존 Judge는 승인됐으나 보관 응답이 없다. 단순 배포나 승인만으로 resume을 호출하지 않는다.

2026-12-29 현행 읽기 전용 확인에서도 기존 Judge Turn은 `SUBMITTING`, 총 제출 1회, 저장/ACK 0건이었다. 기존 route를 가리키는 준비된 tab에서 recorded user ID 문자열은 확인됐지만 확장은 `USER_IDENTITY_UNCONFIRMED`를 반환했고 인접 답변 유무는 확인할 수 없었다. 이 경우 0137 절차의 정지 조건을 적용한다. inspect-prompt·resume·재전송을 반복하지 말고 결과를 기록한다. [관측](workflow-evidence/hierarchy-1171dec/H04-F02-0137-observation.json). `USER_IDENTITY_UNCONFIRMED`는 인접 검사 전 단계의 실패다. `NO_ADJACENT_ASSISTANT_IN_DOM`과 구분한다.

승인 대기 상태의 재기동 검증은 `node --test tests/query-held-response-integration.test.js`로 실행한다. Critic 탭 정리가 SKIPPED인 상황에서 Judge 승인 전 재개를 호출해도 반환값과 디스크의 run.json이 모두 RECOVERY_REQUIRED여야 한다. 두 역할 모두 승인 후 각 1회 제출과 1회 ACK로 완료해야 한다. [재현 조건과 검증 범위](BRIDGE_TROUBLESHOOTING.md#held-query-restart)

신규 관리 대화의 최초 무첨부 전송에서 작성창 일치와 안정 사용자 ID를 확인한 경우, 제출 본문 불일치가 발생해도 동일 문서의 답변과 오류를 계속 확인한다. 확장 진단의 `QUERY_PROMPT_REVIEW_REQUIRED` 전환에는 비교 정보만 들어간다. 관측 종료 후 Run의 `promptReview.expectedPath`, `observedPath`, `source`와 `queryObservation`을 확인한다. 제공자 복사값과 화면에서 읽은 본문은 승인 키가 다르다. 관측 중인 답변 본문은 일반 진행 이벤트로 전달하지 않는다.

- `HELD`는 캡처 보관 상태다. 확장의 completedDelivery에 pendingPrompt가 있으면 일반 완료로 집계하지 않는다. 기존 승인 절차 후 동일 Run을 재개한다. 승인 지문, 전송 기록, 소유권, 인접 응답, 캡처 영수증이 일치해야 저장하고 해당 승인과 캡처를 지정해 ACK한다.
- `FAILED`는 오류 코드를 확인한다. 입력 승인만으로 응답을 확정할 수 없다. 이전 H04-F02 Judge처럼 응답이 없었던 기록에는 새 관측 결과를 소급 생성하지 않는다.
- 재현은 저장소 루트에서 `node --test tests/content-lifecycle.test.js tests/web-root-start.test.js tests/query-same-turn-retry.test.js tests/web-extension-storage.new.test.js`로 한다. 본문 불일치 후 응답 또는 오류 관측, 재기동 후 미승인 ACK 거절, 다른 문서·캡처 거절, 승인 후 추가 제출 없이 응답 저장과 ACK가 기준이다. [사례와 검증 한계](BRIDGE_TROUBLESHOOTING.md#judge-observation-0135)

0.2.135 제출 불일치는 먼저 `.agent-controller/diagnostics/runtime-latest.json`의 `extension.incidents`에서 requestId가 해당 Turn인 사건을 찾아 transcript의 documentId·stage와 대조한다. 최근 사건만 유지하므로 promptComparison의 길이·지문·최초 차이를 보존하고 사후 복사값과 구분한다. [Judge 실측 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0135-judge-comparison.json)

H04-F02 Judge의 0.2.135 제출 경로는 저장소 루트에서 `node workflow-evidence/hierarchy-1171dec/H04-F02-0135-observation.mjs`로 격리 검증한다. 같은 모의 응답에서 복사값 일치 시 대기·캡처 각 1회, 불일치 시 각 0회가 기준이다. 0.2.136에서 기존 대화의 오류 표시와 인접 응답 부재를 별도로 확인했다. 입력 승인만으로 재개하지 않는다. [관측 범위와 근거](./BRIDGE_TROUBLESHOOTING.md#judge-observation-0135)

**Judge 입력 승인 완료, 응답 귀속 미확정**. 기존 H04-F02 교차 Judge Turn에만 approve-prompt 1회로 APPROVED를 기록했다. 이번 승인에서 원문을 다시 복사하지 않았다. 기존 사용자 ID와 대화 지문은 일치하지만 NO_ADJACENT_ASSISTANT_IN_DOM이며 anchor가 없다. Critic ACK 및 보호 4건 유지. Judge 누적 전송 1회, 추가 전송·resume·저장·ACK 0건. 동일 상태에서 재시도하지 않는다. 기존 응답의 인접 관계와 귀속이 입증된 경우만 복구한다. H05 미진입. [승인 영수증](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-approved.json)

**이전 상태 기록**

**H04-F02 교차 Judge 원문 승인 대기, 응답 귀속 미확정**. 0.2.136 PID 12432에서 기존 Judge 대화 경로와 전송 사용자 ID가 일치했다. 이전 9,500B와 달리 140,263B가 관측됐다. 인접 assistant ID는 확인되지 않았다. 공식 inspect-prompt 1회가 HTTP 200으로 PENDING을 생성했다. Critic ACK와 보호 소유권 4/4 유지, 양쪽 전송 누적 각 1회. 이번 승인·resume·재전송·ACK 호출 0건. Q1~Q3 확정 및 H05 진입 보류. [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-pending.json). 원장 변경 전용 0136-verify.mjs check는 이제 반복하지 않는다. 기존 PENDING의 expectedPath와 observedPath를 사용한다. 별도 승인 전 approve-prompt 및 resume을 호출하지 않는다. 인접 응답과 사용자 귀속을 확인하기 전에는 응답을 채택하지 않는다.

### 이전 배포 이력

**H04-F02 현행 재개 결과 (2026-12-28 UTC):** 0.2.136 운영 적용 확인 후 기존 Judge 대화를 route 지문과 stable user ID로 확인한다. 인접 assistant가 없거나 Judge 전용 inspect-prompt가 `TAB_CHANGED`로 종료되면 동일 검사나 resume을 반복하지 않는다. expected/observed 원문 경로가 없으면 본문 일치·불일치 모두 판정하지 말고 저장/ACK 미확정으로 유지한다. 공식 원장과 보호 Delivery 전체 소유권을 읽기 전용으로 재대조한 뒤 최초 실패 계층과 미확정 내부 단계를 기록한다. [H04-F02 관측](workflow-evidence/hierarchy-1171dec/H04-F02-0136-judge-inspection.json).

**2026-12-29 운영 0.2.136 전환 완료**. 관리 런처 VERIFIED, 서버 PID 12432, 인증 확장과 게시 빌드 일치. Critic ACK, 기존 Judge Turn, 원장 지문 및 보호 4건 유지. Judge 전송 누적 1회, 추가 복구·전송 0건. H04-F02는 Judge 응답 저장과 ACK 대기 중이다. [인계](workflow-evidence/hierarchy-1171dec/H04-F02-0136-handoff.jsonl) · [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-after.json) · [재개 지시](workflow-evidence/hierarchy-1171dec/H04-F02-0136-resume.md) 재확인은 node workflow-evidence/hierarchy-1171dec/H04-F02-0136-verify.mjs check 로 한다. 최초 전환과 after 기록 생성은 반복하지 않는다. 아래 보류 기록은 이전 상태다.

- **0.2.136 재게시**. 새 빌드는 `build-31b0bc31659ff61249b07857c299ada2394726cad2cff209617462298b27d2cf`다. 아래 최초 게시 기록과 구분한다. `node scripts/sync-provider-catalog.mjs --check-published` 통과 후 0.2.135는 계속 DEFERRED였다. 일반 보존 갱신에서 양쪽이 detachedQueryProtocol 1을 지원하면 완전히 분리된 ChatGPT ROOT_READY 질의의 미결 소유권과 전송 원장을 검증한다. 새 탭을 결속하거나 응답을 채택하지 않는다. [최초 전환과 검증 범위](BRIDGE_TROUBLESHOOTING.md#judge-detached-root).

- **0.2.136 게시, 운영 전환 보류**. 797019c의 288건 회귀 후 `node scripts/sync-provider-catalog.mjs --write --publish` 및 `node scripts/sync-provider-catalog.mjs --check-published` 성공. 0.2.135 관리 런처의 PARKED_DELIVERIES_UNVERIFIED로 기존 서버와 확장이 유지됐다. [인계 제한](BRIDGE_TROUBLESHOOTING.md#judge-detached-root)과 [재개 조건](workflow-evidence/hierarchy-1171dec/H04-F02-0136-resume.md)을 확인한다. 아래 미배포 로컬 수정은 이 게시 후보에 포함됐다.

- 2026-12-28 H04-F02 재개 대조에서 게시 카탈로그는 0.2.136 / `build-bbd843a7d90af1f18a8669a40f799fb7c3029cdf437af247420ef74a76ae1569`였지만 인증 health는 서버·확장 0.2.135, PID 17712, extensionBootId `a981cc55-9266-47b1-acec-f77315c0db22`였다. PID·boot ID는 deferred 기록과 동일하므로 전환 미적용이다. 기존 Judge는 SUBMITTING/NEEDS_REBIND, tab·document·frame null, UI send 1회다. 현재 원장 지문은 0136 before/deferred와 같고 보호 owner 4/4 MATCHED. 새 resume/API 복구를 호출하지 않는다. [운영 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0136-runtime-check.json). 새 런처/확장 부팅, runtimeReady·webConnected와 owner 보존을 확인하기 전에는 Judge 대화 귀속 검사를 시작하지 않는다.

- 대시보드 조회 경로 검토(1171dec)에서 `rg -n 'listRuns\(|codeChanges\.snapshot\(|store\.getRun\(|this\.getRun\(' src/orchestration/dashboard-controller.js src/persistence/sqlite-store.js`로 목록과 선택 상세의 호출을 대조한다. 정상 경로에서 토론 N건 목록은 SELECT 1+N회이며 코드 변경 M건 중 하나를 선택하면 snapshot은 M+1회다. 개선 검증 시 선택 항목의 중복 조회 제거와 기존 JSON·버전 검증 유지를 함께 확인한다. 실제 응답 시간은 미측정이다.

- PR 준비·CI 실패 분석 시 [PR History](./PR_HISTORY.md)의 변경 영역별 예방 검사와 과거 실행 근거를 먼저 확인한다. 새로 확인한 실패 원인과 재검증 결과는 해당 PR 항목에 추가한다.
- 2a0967b 후속 후보에서 SQLite 경합 검사 실패 시 먼저 자식의 `server.listening` 수신 시각과 HTTP 요청 시작을 구분한다. Windows 기동 6초 경고·30초 한도 적용 후 [13개 파일 재현 명령](./PR_HISTORY.md#재현-명령)으로 219건 통과했다. 원격 OS별 판정은 별도로 기록한다.

- 현재 요청에서 목표, 허용된 조작, 검토 대상 버전과 완료 조건을 확인한다. 환경별 경로, 주소, 실행 ID는 해당 작업의 인계 기록에서 관리한다.
- 장애가 생기면 그 전제조건을 직접 사용하는 단계만 보류한다. [서버 기동·복구](#server-recovery)와 독립 작업을 병행하고, 복구가 확인되면 중단 지점에서 계속한다. 이전 결과는 대상 SHA와 입력이 같을 때 재사용한다.
- 신규 작업과 기존 작업의 복구를 구분한다. 복구할 때만 기존 실행의 소유권과 마지막으로 확인된 상태를 대조해 이어간다.
- 현재 폴더와 실제 실행 대상이 같은지 확인한다. 지정 버전이 현재 폴더에 없으면 기존 격리 사본과 원격 저장소를 확인한다. 필요하면 허용 범위에서 별도 사본을 준비한다. 사용자 변경과 기존 실행 기록은 보존한다.

<a id="lyra"></a>
## 서버 대화 영구 저장소

- 2026-12-23 내보내기 도입본에서 보관함의 현재 검색·필터 결과를 ZIP으로 받는다. 전체가 필요하면 초기화 후 내보낸다. 같은 프로젝트 안에서 작은 기록을 병합하고 긴 기록은 UTF-8 100,000바이트 이하로 나눈다. 복원할 때 같은 폴더의 TXT를 번호 순으로 구분자 없이 연결한다. 내보낸 파일은 비공개로 관리한다. `node --test tests/conversation-export.test.mjs tests/conversation-library-ui.test.mjs` 4건과 아래 격리 브라우저의 filteredDownload를 확인한다. 최초 전체 출력은 188개 고유 ID, TXT 60개, ZIP CRC 및 UTF-8 검사 통과다.

- 대화 보관함 도입본에서 프로젝트 탐색 → 대화 보관함 · 검색을 사용한다. 폴더 지정은 conversation-labels.json에만 기록한다. 원본 Run을 이동하지 않는다.
- 이관 당시 분류는 `node workflow-evidence/conversation-migration/project-origins.mjs`로 쓰기 없이 집계한다. project-counts.json 기준 Git 경로 96건과 연결 Run 30건을 5개 프로젝트에 배정했고 62건은 미분류다. 원본 작업 경로가 사라지면 재집계가 달라질 수 있으므로 보존된 conversation-origins.json을 우선한다. GUI 회귀는 [격리 검증 지시서](docs/GUI-CONVERSATION-LIBRARY-REGRESSION.md)에 따라 별도로 확인한다.

dec0043 기반 2026-12-22 변경. [설계와 이관 결과](./docs/server-conversation-store.md)를 참조한다. 시작 시 controller.sqlite 옆의 conversation-store.json을 확인한다. 새 실행 사본은 같은 CONTROLLER_DATA_DIR을 지정하거나 서버를 모두 정지한 뒤 검증된 포인터를 새 컨트롤러 데이터 폴더로 복사한다. 기존 대화가 있으면 먼저 충돌을 확인한다. 한 저장소에 동시에 두 서버를 쓰기 연결하지 않는다. 테스트 사본에는 운영 포인터를 복사하지 않는다.

인증된 GET /api/conversations 및 ?runId=... 로 목록과 상세를 확인한다. history 아래의 미결 기록은 조회 전용이며 복구·재전송·ACK 근거가 아니다. 이전 포인터가 없으면 기본 저장 경로를 쓰므로 업데이트 후 Run 수와 storeId를 확인한다. 이관 이후 새 기록이 있으면 과거 사본으로 바로 되돌리지 않는다.

  ### 보관함 회귀 절차

  2026-12-23 보관함 Reader 수정본은 `node --experimental-sqlite workflow-evidence/conversation-library-regression/reader-browser.mjs`로 재현한다. 설치된 Chrome을 Playwright 임시 프로필로 실행한다. 격리 서버의 첫 /api/state 성공 후 열고, 명세 181건 외 추가 7건도 복사본 파일 목록에서 포함한다. [실측](workflow-evidence/conversation-library-regression/reader-browser.json)은 1440px 상세 188건, 390·320px 각 1건, 검색 및 포커스 복귀 통과다. 검색 입력 중 Esc는 먼저 값을 지우고 다시 누르면 닫힌다. 인앱 브라우저 연결과 Reader 자체의 원문 해석은 별도 검증 대상이다.

  2026-12-22 격리 회귀에서는 운영 포인터를 읽기만 하고 `migration.json`, `conversation-origins.json`, 선택적 라벨 파일 및 허용된 Run 자료만 별도 임시 저장소로 복사한다. 임시 controller 포인터는 복사본의 절대 경로와 migration `storeId`로 새로 만든다. API 검증은 원본 경로를 직접 쓰지 않고 임시 서버의 인증 API만 호출한다. 익명 집계와 재현 도구는 [회귀 증거](./workflow-evidence/conversation-library-regression/report.md)에 있다. ID 집합 일치, reader 본문 대조, 라벨 영속성, 권한 거부와 원본 해시는 GUI 표시 검증과 분리해 판정한다. 인앱 브라우저가 격리 서버의 루프백 포트에 연결되지 않으면 GUI 수용 조건을 미실행으로 남긴다.

## LYRA 합성 Workflow 검증

기준 커밋 `6be94d1`. 신규 Provider의 등록부터 CRITIC → JUDGE → RUN_COMPLETED까지 검사한다. 운영 서버나 사용자 탭을 사용하지 않는다. 실제 사이트 동작과 독립 LLM 구현 능력은 별도 검증 대상이다.

### 실행

저장소 루트에서 프로젝트 의존성을 설치한 뒤 Node 22.5 이상과 로컬 포트 바인딩이 가능한 환경을 사용한다. PowerShell에서 각 명령의 종료 코드를 따로 확인한다.

```powershell
node scripts/sync-provider-catalog.mjs
node provider-sdk/conformance-tests/run.mjs provider-sdk/conformance-tests/lyra provider-sdk/conformance-tests/lyra/lyra-fixture.mjs
$out = Join-Path 'workflow-evidence' ('lyra-' + [guid]::NewGuid().ToString())
node --experimental-sqlite tests/lyra-workflow.mjs $out normal
Get-Content (Join-Path $out 'events.jsonl') -Tail 5
```

### SDK 등록과 URL 대조

- PR #11의 dec0043 기준으로 응답 브라우저 검사는 `tests/page-runtime-fixture.mjs`의 `loadResponseRuntime`을 사용한다. 첫 manifest 그룹에서 content.js 직전까지 순서대로 주입한다. 별도 Provider 그룹은 실제 해당 그룹의 listener를 검사한다.
- Catalog 생성 사본은 `tests/helpers/catalog-stage.mjs`의 `stageProviderCatalog`로 만든다. 전체 LYRA 경로에는 `{workflow:true}`를 넘긴다. SDK 원본 누락을 막고 원본 작업 트리는 건드리지 않는다.
- Windows Node 22에서 `node --experimental-sqlite --test --test-concurrency=2 tests/content-lifecycle.test.js tests/response-counterexamples.test.mjs tests/response-recovery-boundaries.test.mjs tests/lyra-recovery.test.mjs tests/response-scope-review.test.mjs tests/response-isolated.test.mjs tests/provider-catalog-build.test.js tests/agent-report.test.js tests/preparation-service.test.js` 실행. 128건 통과, skip 0건. 플랫폼 전용 검사는 PR #5의 5ac8d98처럼 대상 OS에서만 등록한다. [브라우저 회귀 이력](./BRIDGE_TROUBLESHOOTING.md#pr11-browser) 참조.

- 67f6ae0 기반 작업 트리에서 `node provider-sdk/conformance-tests/run.mjs --builtins`를 실행한다. manifest의 실제 ChatGPT·Claude Page가 신규 후보와 같은 `exercise()`를 사용한다. 정상·이력 전송은 각각 한 번, 입력 전 취소·중복 작성창·guard 거절은 입력과 클릭 모두 0회, 입력 후 취소·작성창 분리는 클릭 0회여야 한다. 첨부 미지원 선언 시 첨부 요청도 전송 전에 거부한다.
- `scenarios[].blocked`에서 inputs, attempts, clicks를 따로 확인한다. 이전에는 취소 오류를 반환해도 초안이 바뀌었고, 중복 작성창에서도 클릭했다. DOM 샘플은 `provider-sdk/conformance-tests/manifest-dom.mjs`에 두고 공통 판정에 공급자 ID 분기를 추가하지 않는다. 합성 전송 기록은 `workflow-evidence/provider-shared-send/scenarios.json`에 있다. 실제 사이트 전송은 별도 검증 대상이다.
- 신규 Provider에서 `ROOT_TAB_CREATE_FAILED`가 나면 `node --test tests/provider-catalog-build.test.js`로 별도 manifest 그룹에서 response-text → SDK → definitions → registry → Page → content 순서와 실제 listener 응답을 확인한다. 임시 사본에 `provider-sdk/page-sdk.js`도 복사한다. 생성기 입력을 바꾼 뒤 `npm run providers:sync`와 `npm run providers:check`를 실행한다.
- 승인 선언은 `src/domain/approved-web-providers.js`, URL 규칙은 `src/domain/web-provider-catalog.js`에서 관리한다. 기존 Page의 직접 등록 fallback은 제거됐다. Claude는 raw-segment를 사용해 인코딩된 ID를 거부한다. 합성 정상 2 Run의 4개 역할 근거는 `workflow-evidence/provider-contract-judge/final/role-audit.json`에 있다. 소스 복사 도중에는 생성기와 도메인 파일을 변경하지 않는다.

### 합성 시험의 범위

- 첫 검사는 현행 Catalog의 동기화 상태를 읽는다. 기준 버전의 승인 목록에는 ChatGPT와 Claude만 있다. LYRA를 운영 목록에 추가하지 않는다.
- 두 번째 검사는 Page 계약만 다룬다. 세 번째 Node 명령의 [시험 코드](./tests/lyra-workflow.mjs)가 임시 사본에 SDK 번들과 승인 선언을 추가하고 그 안에서만 Catalog를 동기화한다. 실행마다 새 출력 경로를 쓴다.
- 빈 저장소에서 `POST /api/plain-sequential-query`로 시작한다. 인증 WebSocket, Background, Content Script, 저장과 ACK는 제품 경로를 거친다. Chrome API·저장 매체·DOM·모델은 합성이다. `submitTurn` 대체나 소유권·영수증 직접 주입은 전체 Workflow 근거에서 제외한다.

### 판정과 재사용

- `normal`은 W01·W04 두 Run을 실행한다. 종료 코드 0과 마지막 `TEST_EXIT`의 code 0을 확인한다. `events.jsonl`의 서로 다른 두 verified Run ID를 각 `transcript.jsonl`과 연결한다. 역할별 응답 파일·영수증 해시·ACK·소유권 해제 및 최종 RUN_COMPLETED를 대조한다. verified 이후에도 종료 검사가 실패할 수 있다.
- W02·W03은 단일 Provider를 선택하는 현행 순차 질의에서 지원하지 않는다. 역할별 선택 계약이 바뀌면 재평가한다. 장애 시험은 normal 대신 M01~M08 또는 M10을 새 경로로 실행한다. M09는 normal의 연속 실행이다.

### 재발 시 확인 순서

| 증상 | 확인 및 해결 | 당시 근거 |
|---|---|---|
| 새 질의의 첨부 검사가 막힘 | 텍스트 전용 Page도 첨부 부재를 확인한 뒤 attachmentCount 0과 attachmentsPresent false를 제공한다. 관측 불가를 부재로 처리하지 않는다. | a3.log, LYRA Page 및 SDK 계약 |
| 전송 후 버튼 비활성으로 완료 대기 | 빈 작성창에서 버튼이 비활성일 수 있다. LYRA Page의 유휴·빈 작성창 판정과 별도의 응답 완료 근거를 확인한다. | a4.log |
| 빠른 거절이 미처리 Promise로 종료됨 | plain-sequential-query.js에서 transcript 기록을 기다리기 전에 completion 거절을 관찰하고 기록 후 원래 오류를 전달한다. | bM04·06·07·10 실패와 대응 cM 로그 |
| dashboard-controller 종료 훅의 agentReport.close 오류 | Workflow 판정과 분리해 `node --experimental-sqlite --test tests/dashboard-controller.test.js`로 재현하고 하위 예외를 보존한다. 과거 478/479 이후 479/479 통과. 근본 원인 미확정. | regression-verified.log는 후속 통과 근거 |

로컬 증거가 있을 때만 `workflow-evidence/lyra-workflow-judge/`의 report.md, findings.json, role-audit.json, regression-verified.log와 `artifacts/Provider-LYRA-Full-Workflow-Judge.zip`을 참조한다. 이전 복구 시험은 일부 소유권을 직접 구성했다. 초기 Full-Workflow ZIP의 진행 상태는 후속 Judge 결과로 갱신됐다. 증거가 없는 새 체크아웃에서는 위 명령으로 재현한다.

## 실행 환경 확인 — 탭 검사 전 필수

실제 Bridge 통신을 시작하거나 재개할 때 다음 세 항목을 같은 시점의 증거로 한 번에 대조한다. 작업 기록에 항목별로 기대값, 실제값, 근거, 일치 여부를 한 줄씩 남긴다. 확인하려고 먼저 프로필을 만들거나 확장을 갱신하지 않는다.

1. **서버** — 대상 주소와 포트를 소유한 PID, 기동 시각, 실제 실행 파일·소스 경로, 작업 디렉터리와 버전을 확인한다. 서버가 꺼져 있고 실행이 요청 범위라면 지정된 환경과 공식 명령으로 기동한 뒤 확인한다.
2. **데이터** — 해당 프로세스에 적용된 작업공간, DB 파일과 Run 저장 위치를 절대 경로로 확인한다. 설정 파일의 존재나 기본값만으로 추정하지 않는다. 기존 Run 복구는 그 경로에서 대상 ID와 마지막 기록을 대조한다. 신규 검토는 지정한 데이터가 맞고 빈 상태가 의도된 것인지 확인한다. 목록이 비었다는 사실만으로 신규 작업을 시작하지 않는다.
3. **확장** — 현재 서버에 인증된 연결의 대상 포트, 확장 버전·빌드, 연결 식별 근거를 실제 브라우저 프로필과 대조한다. 창이 열렸거나 연결 표시가 있다는 사실만으로 프로필을 확정하지 않는다. 인증값, 전체 환경 변수, 대화 내용은 출력하지 않는다.

세 항목이 일치한 뒤에만 탭 사전검사와 역할 통신을 진행한다. 불일치나 미확인이 있으면 해당 연결부터 좁혀 확인한다. 의도한 대상이 특정된 뒤에만 승인된 범위에서 필요한 조치를 하고, 영향을 받은 항목을 다시 대조한다. 다른 세션을 종료하거나 검증을 우회하지 않는다. 동일한 실행과 연결이 유지되면 매 전송마다 위 절차를 반복하지 않는다.

## 신규 질의와 기존 질의 복구

- 테스트 러너는 자식 프로세스의 `BRIDGE_ISOLATED_PLAIN_WORKER`와 `BRIDGE_PRESERVE_PENDING_DELIVERIES`를 0으로 지정한다. 모드 전용 테스트는 서버 생성 전에 명시적으로 1을 설정한다. 운영 `.env`는 유지한다. `test-completion-gate`의 dotenv 회귀로 확인한다.
- Promotion은 재확인된 run·delivery·문서·대화·사용자 메시지에 한해 완료 증거 저장을 허용하고 작업 종료 시 허용 범위를 해제한다. `node --experimental-sqlite --test tests/promotion-preserved-evidence.test.js`에서 격리/보존 조합 3개를 검증한다. 실제 확장 핸들러와 증거 저장소를 사용하며 Chrome DOM과 최종 ACK 이후 단계는 시험하지 않는다.

- 2026-12-26 전체 게이트에서 selector CLI 파일 예산의 30분 설정과 테스트의 8분 기대값이 달랐다. `tests/platform/test-runner-gate.test.js`의 기대값을 30분으로 맞춘 뒤 해당 파일 7건이 통과했다. 전체 게이트 재통과는 별도 확인 대상이다.

- 강제 파일 타임아웃을 지정하면 soft 경고와 hard 종료 타이머를 함께 등록한다. `node --experimental-sqlite --test --test-name-pattern='explicit hard timeout' tests/test-completion-gate.test.js`에서 멈춘 자식이 `FILE_TIMEOUT`으로 종료되는지 확인한다. 2026-12-26 해당 회귀 1건과 게이트 테스트 13건이 각각 통과했다.

- 2026-12-26 회귀 확인에서 LYRA/ORBIT 합성 Provider의 완료 신호를 `ASSISTANT_TURN_COMPLETE`로 맞추고 ACK 테스트 응답에 실제 소유권 영수증을 유지했다. 응답 관측 테스트는 경과시간을 비음수로 검증한다. 진단 자식 프로세스 테스트는 운영 `.env`의 격리·보존 모드를 상속하지 않도록 두 값을 0으로 지정한다. 관련 복구·준비·HTTP 회귀 47건이 통과했다.
- Windows selector CLI 검증은 전체 소스 복제와 lint·architecture·typecheck·회귀를 실제 실행한다. `node --experimental-sqlite --test --test-name-pattern='CLI collects|CLI internal' tests/selector-repair-cli.test.js`에서 기존 210초 제한으로 두 건이 취소됐고, 시간 예산 조정 후 두 건이 통과했다. 근거는 `workflow-evidence/remaining-selector-cli-recheck.log`다. 전체 게이트 통과 여부는 별도다.

- 확장 실행 모듈을 추가하면 빌드 생성 입력과 `tests/extension-build-id.test.js`의 독립 입력 목록에 같은 순서로 추가한다. `node --test tests/extension-build-id.test.js`와 `npm run providers:check`로 새 모듈 변경 감지 및 빌드 ID 일치를 확인한다. 2026-12-26 promotion 재확인 모듈 누락 수정 후 1건 통과했다.

- 크기 제한 대응 시 promotion 함수는 원본 검증을 유지해 `plain-run-promotion-history.js`로 분리한다. 기존 history export는 호환용으로 유지한다. 확장 핸들러를 분리하면 `scripts/sync-provider-catalog.mjs`의 빌드 입력에도 새 모듈을 등록하고 `providers:sync`와 `providers:check`를 실행한다. 2026-12-25 분리 검증에서 lint·typecheck 통과, 관련 회귀 88건 통과·1건 건너뜀, 확장 회귀 117건 통과·1건 건너뜀이었다. 운영 확장 적용은 별도 확인 대상이다.

- 2026-12-25 두 모드 적용 후 `prepare-review-tab`의 `CHATGPT_WEB / CRITIC / freshOnly:true`와 반환된 tabId·documentId를 사용한 `tab-preflight`가 각각 HTTP 200, verified=true였다. 작성창 비어 있음, 첨부·생성 없음과 포커스를 확인했다. 이 검사는 Critic 응답 저장이나 ACK를 증명하지 않는다. 순차 질의는 별도 `createRoleRoot` 소유권 조건을 사용한다.

- 검토 탭 준비에는 격리 Worker와 Delivery 보존 모드가 모두 필요하다. 두 환경변수는 관리 런처를 시작하는 셸에도 지정한다. 2026-12-25 Windows에서 기존 직접 실행 서버에 비강제 `taskkill`을 시도했으나 콘솔 종료가 지원되지 않았다. 기존 터미널의 Ctrl+C로 정상 종료하고 리스너 해제 후 공식 런처를 시작한다. 강제 종료는 미결 소유권 손실 위험으로 승인 검토에서 거절됐다. 재기동 후 health의 보존 모드와 PID를 확인한다.
- `fresh-review-composer`의 소유권 fixture에 `preparationTabs`와 탭 `windowId`를 추가했다. `node --experimental-sqlite --test tests/fresh-review-composer.test.js`에서 2건 통과했다. 두 번째 테스트는 수정 전에도 통과했다.

- 2026-12-25 순차 질의 사전검사에서 `PLAIN_START_TAB_OWNERSHIP_UNKNOWN`이 반환됐다. `GET /api/selector-diagnostics`의 현재 Delivery와 `scopedDeliveriesTruncated`를 확인한다. `createRoleRoot()`는 현재 Delivery가 있거나 scope를 완전히 확인할 수 없으면 새 질의를 전송하지 않는다. 같은 Run의 이벤트에 `TURN_CALL_STARTED`가 없음을 확인하고 소유자의 원장을 읽기 전용으로 대조한다. 소유권을 강제 해제하거나 신규 질의를 반복하지 않는다. 보존 모드가 꺼져 있으면 별도 검토 탭 준비 경로도 사용할 수 없다. 연결 인증 성공만으로 전송 가능 판정을 내리지 않는다.

- 신규 순차 질의에서는 시작 창 선택과 탭 소유권 검증을 분리한다. 검증된 창에서 제품이 새 관리 탭을 준비하도록 한다. 창 선택만으로 기존 탭을 인수하지 않는다. 창이 불명확하면 연결 정보와 지정된 창을 대조한다.
- 기존 질의에서는 인증된 `GET /api/plain-sequential-query?runId=<Run ID>`와 원장으로 요청 ID·Run·역할·Turn·고정된 탭과 문서를 확인한다. HTTP 202만으로 전송 여부를 판단하지 않는다.
- 이미 ACK된 역할은 건너뛴다. `TURN_CALL_STARTED` 또는 전달 흔적이 있으면 요청 접수·응답 저장·영수증·ACK를 추적한다. 전송 여부가 불확실하면 재전송하지 않는다.
- 해당 Turn이 미전송이고 준비 차단 조건이 해소되면 인증된 `POST /api/plain-sequential-query/<Run ID>/resume`에 빈 JSON 객체를 보내 같은 Turn을 이어간다. 최초 제출이나 상태 변화 없는 재개를 반복하지 않는다.

### 미확정 Delivery가 검토 탭을 막는 경우

Worker 상태 판독(e59770f, 2026-12-23) — [화면의 세션 비교](public/plain-workspace.js#L546)는 threadId가 있는 Worker 기록이 두 개 미만이면 ‘비교 대기’를 표시한다. 실제 진행 단계는 run.json의 status와 transcript, artifacts, worker-thread.json을 대조한다. FAILED이고 전사가 없어도 격리 worktree에서 `git --no-optional-locks status --porcelain --untracked-files=all`로 생성 파일을 확인한다. 실제 사례에서 보고서와 코드 자료가 남았다. 이 파일들은 제출 완료 증거가 아니다. 작업 사본 정리 전에 같은 시각의 런처 stderr에서 [bridge:plain-worker] 하위 예외를 확보한다.

신규 블라인드 감사는 [단일 실행 지시서](docs/BRIDGE-BLIND-AUDIT.md)를 따른다. 과거 실패 원인의 확정과 현재 시험의 안전한 실행 가능성을 따로 판정한다. 아래 합성 반례는 수정 전 기록이다.
- 0.2.123 이후 소스 변경. `npm.cmd run audit:blind-input -- <workspace> <base SHA> <target SHA>`로 입력 명세를 생성하고 위 지시서의 blindAudit 모드를 사용한다. 이번 범위에서 제품·테스트 등 52개 포함, 문서·이력·증거 8개 제외. Worker가 생성한 변경을 검토 패키지로 사용하지 않는다. `blind-input.json`과 실제 저장된 review.diff 해시가 일치해야 한다.
- `WEB_TURN_AMBIGUOUS` 발생 시 Run 폴더의 `turn-boundaries.jsonl`과 transcript의 firstFailure를 같은 turnId로 대조한다. RESPONSE_TIMEOUT과 SESSION_DISCONNECTED는 전송 후 서버가 관측한 경계다. UI 전송 성공 근거로 쓰지 않는다. 기존 완료 응답은 소유권·문서·응답 및 영수증 검증을 거쳐 저장과 ACK로 이어진다. OWNER_CONFLICT, OWNER_MISMATCH, DOCUMENT_MISMATCH, NO_CONFIRMED_COMPLETION이면 재전송·강제 ACK 금지. 이전 Run의 빈 diagnostics에는 원인을 소급 대입하지 않는다. 검증 명령은 `node --experimental-sqlite --test tests/blind-input.test.js tests/plain-role-loop.test.js tests/web-runtime-contract.test.js`이다.
- 2026-12-23 재개 관측: 공식 `prepare-review-tab` with `freshOnly:true`가 `WEB_TURN_AMBIGUOUS_UNRESOLVED`로 거절되면 해당 Run/Turn을 보존하고 새 Run을 만들지 않는다. 같은 session에서 읽기 전용 `/api/plain-worker-loop?runId=…`, exact-identity `/api/delivery-review`, `/api/selector-diagnostics`를 대조한다. 이번 응답은 MATCHED/UNRESOLVED, responseStored=false, hasCompletedDelivery=false, ACK 미확인으로 30초 뒤에도 같아 안전 복구 조건이 충족되지 않았다. 비민감 요청 결과는 [재개 증거](workflow-evidence/pr-impact-blind-audit/retry-status-20261223.json)에 있다. 전송 불확실성은 시간 경과만으로 해소로 간주하지 않는다.
- 2026-12-23 Critic timeout 관측: extension 300,000ms 시점에 generation이 계속되고 `stableForMs=0`이면 `assistant-response.js` 완료 게이트를 통과하지 않는다. 응답 연결 성공과 부분 progress는 완료·저장 영수증이 아니다. timeout 뒤의 role-loop 최대 120,000ms는 기존 완료 증거를 inspect하며 content observer를 연장하지 않는다. 사용자 측 측정값과 코드 대조는 [timeout 분석](workflow-evidence/pr-impact-blind-audit/critic-timeout-analysis-20261223.json)을 분리해서 참조한다.

2026-12-23 로컬 수정본 기준으로 Worker 세션 비교는 기록된 threadId 비교용이다. 실행 여부는 run.json의 status와 마지막 이벤트로 확인한다. 실패 시 error와 workerFailureStage를 함께 확인한다. 구버전에서 단계가 없으면 역추정하지 않는다. CODE_CHANGE 세션에서 turn/completed 뒤에도 동일 thread·turn에 시작된 commandExecution 또는 fileChange가 남으면 종료 이벤트까지 캡처를 보류한다. 늦은 실패는 CODEX_LATE_WORKSPACE_ITEM_FAILED, 30초 안에 종료 확인 불가 시 CODEX_WORKSPACE_NOT_SETTLED로 차단한다. 이 한도는 미확정 파일 게시를 막는 조건이다. WORKSPACE_CAPTURE_CHANGED에도 자동 재캡처·재전송하지 않는다. 이벤트로 추적되지 않는 외부 프로세스의 종료는 보장하지 않는다.

재현 명령은 `node --experimental-test-module-mocks --experimental-sqlite --test tests/codex-runtime.new.test.js tests/code-change-worker.test.js tests/git-change-workspace.test.js tests/plain-worker-refresh.test.js tests/plain-worker-loop-reviewer-forwarding.http.test.js tests/plain-role-loop.test.js tests/plain-start-tab.test.js tests/preparation-stale-tab-integration.test.js tests/preparation-tab-ownership.test.js`다. 지연 종료 반례는 기존 어댑터에서 Missing expected rejection, 수정 후 전체 선택 회귀 130/130 통과. workflow-evidence/pr-impact-blind-audit/의 worker-settlement-before.log, worker-settlement.log, worker-live-probe.log 참조. 실제 Codex 합성 파일 생성·Diff 확인은 격리 시험이며 응답 파일 저장은 시험 코드가 담당했다. 과거 a7d43076에서 자료 관련 명령이 완료 신호 뒤 실패한 사실은 관측했으나 당시 서버 예외와의 인과는 미확정이다.

2026-12-23 e59770f 이후 미커밋 수정본의 합성 반례 — 동일한 빈 탭과 문서에 미 ACK 소유자 `web_prep_audit`를 두면 `verifyPlainStartTabs`는 CRITIC 후보를 허용하지만, 소유권 인계 없이 같은 레코드로 `bindOwnedPlainRoot`를 호출하면 `OWNER_SESSION_INVALID`다. 두 함수를 연결해 검증한다. 과거 라이브 실패의 원인은 미확정이다. 확장 수정 후에는 `npm run providers:check`로 build-id.js 정합성을 먼저 확인한다. 디스크에 기록된 이전 ID를 수정본 ID로 인용하지 않는다.

**Worker 결과 재사용 사전검사** — e59770f에서 전송 전 실패 후 재검토할 때 파일 선택 전에 [원장 검증 함수](src/plain-run-history.js)를 같은 controller의 plainRunRoot에서 읽기 전용으로 호출한다. 전체 재사용은 원본 Run의 expectedDiff·coverageContractSha256 및 단일 Worker 기록과 저장 파일 일치가 필요하다. 부분 재사용은 원본 검증에 더해 sourceFiles가 review-input/ 아래의 신규 파일이어야 한다. 원본에 두 필드가 없고 경로도 다른 사례에서 readReusablePlainDiff와 readReusablePlainDiffSubset 모두 null을 확인했다. 선택 창 재시도나 사후 원장 수정으로 해결하지 않는다. Worker 최초 결과를 보존하고 별도 후속 검수의 입력·실행 방식을 구분한다.

**적용 범위** — 아래 1~6은 기존 미확정 전송 때문에 검토 탭을 확보하지 못한 경우의 복구 절차다. 팝업에서 owner가 보였다는 사실만으로 모든 신규 Worker가 거절됐다고 기록하지 않는다. 반대로 Worker의 마지막 조건만 보고 새 탭 준비가 가능하다고 판단하지 않는다.

| 단계 | 판정 근거와 조치 |
|---|---|
| 관측 | 같은 시점에 서버 원장, 확장 `currentDeliveryId`, `scopedDeliveries`, 목록 잘림 여부, busy 및 대상 탭을 구분한다. 감사 DB가 비어 있어도 기존 확장 소유권은 남을 수 있다. [인증된 GET](src/server.js)의 기존 세션 또는 설정된 Dashboard Token으로 `/api/delivery-review`를 확인한다. 인증 불가와 소유권 없음은 구분한다. 각 조회에는 HTTP method/route, 인증 방식 종류(값 금지), status, 비민감 응답 code, 이전 관측 대비 차이를 남긴다. |
| 관리 탭 준비 | [prepare-review-tab](src/dashboard-routes.js)에서 격리 Worker·보존 모드, 인증, 점유를 확인한다. [preparePlainReviewTab](src/plain-review-preflight.js)은 미결 owner와 `detachedReviewProtocol:1`이 확인되면 기존 바인딩을 교체하지 않고 새 역할 탭만 준비한다. 구버전에서 current owner가 있으면 검증된 parking이 필요한 기존 동작을 유지한다. 기존 Delivery 변경 금지 작업에서는 parking과 강제 reload를 실행하지 않는다. |
| 기존 후보 검증 | `verifyPlainStartTab`은 소유권 조회 불완전, 같은 탭 소유 또는 소유 탭 번호 불명을 거절한다. 다른 탭의 scoped owner만 있으면 그 사실만으로 거절하지 않는다. 탭·문서·페이지 조건을 별도로 검증한다. |
| Worker 시작 | [plain-routes](src/plain-routes.js)의 `plainContinuationBlocked`는 작업 중이거나, 서버에 미결이 있고 안전한 대상 검증이 없을 때 차단한다. 이 한 조건의 통과는 다른 단계의 성공을 보장하지 않는다. 미호출은 사전 보류, 실제 거절은 요청 단계와 응답 코드로 구분한다. |

2026-12-23 소스 빌드 `build-c25faca1…` 기준. 인증된 확장 inspection의 프로토콜 지원을 확인한다. 구버전 진단 필터는 query Run·Session ID를 null로 표시할 수 있다. 원본 inspection과 대조하고 실제 소유자가 없거나 중복되면 중단한다. 탭 준비 전후 owner 지문 일치, 역할·창·문서 및 포커스 확인 후에만 Run을 시작한다. 실제 rebind에서는 기존 미결 owner를 세션별 deliveryScopes로 보존하므로 currentDeliveryId 하나만 비교하지 않는다. 새 ACK 뒤 이전 scope와 완료 응답을 대조한다. 전체 저장 위치 변경도 금지된 작업은 준비까지만 허용한다.

재현 명령은 `node --experimental-sqlite --test tests/independent-review-scope.test.js tests/diagnostic-plain-identity.test.js tests/plain-start-tab.test.js tests/preparation-tab-ownership.test.js tests/preparation-stale-tab-integration.test.js tests/web-extension-storage.new.test.js tests/web-session-provider.test.js`. 격리 시험 86/86 통과. 근거는 `workflow-evidence/pr-impact-blind-audit/review-scope-local.log`. ACK 입력은 합성이며 실제 사이트 전송·운영 교체 여부는 별도 확인한다.

2026-12-24 unresolved plain/query 재바인딩 가드: 일반 `prepareBoundSession`과 `rebindSession`은 unresolved owner가 있을 때 기존 tabId/documentId와 다른 바인딩을 `DELIVERY_REBIND_REQUIRES_EVIDENCE`로 거절한다. 같은 탭·문서 재준비는 허용한다. 이는 소유권 덮어쓰기 방지이며 새 문서 응답 검증·복구 기능은 아니다. `node --test tests/unresolved-rebind-guard.test.js`는 5/5 통과했다. Windows Node 22.14 전체 `npm test`는 HEAD e59770f, source SHA `442c8c4b7b678203d1a490c05ed9ec00d6993a77c7ac24871324151e2fb33cd2`에서 311개 중 128개 파일까지 실행, 97 pass·31 fail 후 `minimal-native-reload-matrix-v2`의 CHILD_CLOSE_DEADLINE/FORCED_CLEANUP_FAILED에서 멈췄다. 진단 report hard-link EPERM와 다른 스위트 실패가 포함돼 전체 gate는 FAIL이며 가드 통과 근거로만 focused test를 사용한다. 기준 작업 트리와의 별도 baseline 비교는 하지 않았다. 현재 요약은 `.agent-controller/latest-test-result.json`이다.

같은 검증에서 `rollbackCommittedBinding` 실패 두 건은 `store.updateIf`가 `acknowledgedDeliveries`를 JSON 구조 비교 목록에서 빠뜨린 것이 원인이었다. 배열을 구조 비교에 포함한 뒤 `node --test tests/independent-review-scope.test.js tests/unresolved-rebind-guard.test.js`는 13/13 통과했다. 요청값 `build-cc7542…`는 현재 extension source fingerprint와 일치하지 않아 그대로 쓰지 않는다. 공식 `npm run providers:sync`가 build-id를 `build-fb56d633fb0b0d03267bdae26a05c2082ac58340fe465ca74fefa657a8a33010`으로 재생성했고, `npm run providers:check` 및 `node --test tests/extension-build-id.test.js` 모두 통과했다. 생성기가 다른 산출물 변경을 요구하지 않았다.

`DELIVERY_OWNERSHIP_ACTIVE`, `DELIVERY_PRESERVATION_REQUIRED`, `RESPONSE_RECHECK_UNAVAILABLE` 또는 `UNSAFE_TO_RETRY`와 함께 검토용 새 대화 탭이 없다고 나오면 다음 순서로 처리한다.

1. 새 Run이나 대체 프롬프트를 만들지 않는다. 같은 시각에 health, 인증된 delivery review, 확장 소유권/다른 활성 전달 목록을 읽고 server·extension의 버전/build ID·boot ID·연결·`preservePendingDeliveries`를 대조한다.
2. 정확한 Run/Turn/Delivery ID를 인증된 기존 Run API와 원장에서 조회한다. 해당 응답의 저장 여부·capture/저장 영수증·ACK 영수증·마지막 이벤트를 서로 대조한다. 브라우저에 답이 보인다는 것, HTTP 202, 목록이 비었다는 것만으로는 저장·미전송·완료를 추정하지 않는다.

### 인증 및 진단 route 실패 분류

- 브라우저 세션은 대시보드와 같은 프로세스의 `POST /api/dashboard/session`에서 발급한다. 서버는 loopback peer, 설정된 Host, `Sec-Fetch-Site: same-origin`, 허용 Origin을 함께 검사한다. Host 셸에서 `Origin`만 붙인 호출은 `LOCAL_BROWSER_REQUIRED`(403)로 거절될 수 있으며 이는 인증 실패 후 owner 없음이나 확장 단절을 뜻하지 않는다. 세션 응답의 token과 전체 body는 출력·기록하지 않는다.
- 설정된 Dashboard Token은 명시적으로 허용된 로컬 자동화 클라이언트에서만 사용한다. 비밀값이 설정 파일에서 발견되지 않거나 승인 검토가 응답 전체 출력 위험을 거절하면 토큰을 탐색·추출·우회하지 않는다. 같은 프로세스 browser session을 dashboard UI에서 발급받아 사용한다.
- 조회 순서: `GET /api/health`, `GET /api/delivery-review`, `GET /api/selector-diagnostics`. 요청 실패를 다음처럼 구분한다: 미인증/잘못된 자격 증명(401), session precondition 거부(예: `LOCAL_BROWSER_REQUIRED`, 403), route 미존재(`Unknown API route`), 인증 성공 후 Delivery 검사 실패(`DELIVERY_INSPECTION_UNAVAILABLE`, 503), 확장 진단 실패(`TAB_INSPECTION_FAILED`/503 또는 route의 명시 code), 성공 응답 안의 서로 다른 owner/tab ID(실제 소유권 불일치). 503은 미결 없음이 아니며 `currentDeliveryId`만으로 불일치를 단정하지 않는다.
- UI 경로가 필요하면 dashboard 연결 진단 화면의 기본 “진단 로그 내보내기”는 클릭하지 않는다. 해당 기능은 로컬 JSON 저장 전 원시 내용 위험 확인을 띄우며, 기본 모드에도 selector raw payload가 포함될 수 있다. owner 필드만 받는 API/화면을 사용하고, 없으면 읽기 중단 사유를 기록한다.
- 이전의 안전한 정상 종료 증거는 새로 확인 가능한 단서로 승계하지 않는다. 종료 직전 소유권과 listener PID를 다시 읽고, 변경 없음을 확인한 후 기존 launcher 터미널의 Ctrl+C를 사용한다. 이후 리스너 해제 확인 뒤 공식 launcher를 실행한다.
- Blind Worker 이후 reviewer bind 실패가 `TURN_FAILED`/`OWNERSHIP_BIND`이고 `dispatchStatus=NOT_DISPATCHED`, `sendAttempted=false`, `browserDispatchStarted=false`이면 reviewer 대화 전송이 없음을 기록한다. 다만 같은 Run에 Reviewer-only retry가 정의돼 있는지 먼저 확인한다. 지원되는 공식 recovery가 없고 Worker diff가 정상 저장됐으면 Worker를 재실행하지 않는다. `src/plain-routes.js`의 `diffMode:"reuse"`와 `sourceRunId`/`sourceFiles`가 조건을 충족할 때는 저장된 Worker diff를 참조하는 별도 reviewer-only Run을 만들 수 있다. 이 경로는 기대 byte count/hash를 필수로 하고 독립 Critic→Judge 순서를 유지한다. 입력 파일 UI가 실패하면 파일 전송이나 상태 주입을 우회하지 말고 장애 원문과 Run ID를 보존한다.
3. `TAB_MISSING`은 탭이 현재 인벤토리에 없다는 관측이다. 이전 문서 ID나 오류만으로 탭 소유권과 delivery 완료를 결론내리지 않는다. 보호된 다른 탭, 사용자 탭, 초안은 유지한다. 닫기, 작성창 지우기, 재바인딩, ACK, discard, 원장/DB 변경, 확장 소유권 강제 해제는 하지 않는다.
4. 원장상 같은 Turn이 명백히 미전송이고 현재 연결·대상·문서·소유권 및 preflight가 일치할 때에만 기존 Run의 공식 동일 Turn resume 절차를 쓴다. 전송 흔적이 있거나 결과가 불확실하면 재전송하지 않고 제품의 read-only delivery/recovery 경로로 같은 Turn의 응답을 확인한다. 상태 변화가 없는 resume 반복은 중단한다.
5. 전송 결과가 불확실하면 해당 전송만 `UNSAFE_TO_RETRY`로 보류한다. 이미 승인된 공식 조치가 거절되면 아래 절차로 거절 조건을 판별한다. 승인이 실제로 필요한 별도 조치가 확인된 경우에만 `WAITING_USER_AUTHORIZATION`으로 분류한다. 보존 설정과 안전 검증을 유지한다.
6. owner가 정상 절차로 해소된 것을 서버 원장과 확장 receipt에서 다시 확인한 뒤 새 Bridge 관리 탭을 준비한다. Critic/Judge 각각 실제 CHATGPT_WEB conversation/document binding과 독립된 역할 대화임을 확인하고, 그 다음에만 검토 입력을 보낸다. 두 역할 모두 응답 저장과 ACK가 확인되기 전 Run을 완료 판정하지 않는다.

새 검토 탭이 없어도 owner 및 기존 Run을 읽기 전용으로 식별·진단하는 작업은 진행한다. 보호된 owner를 새 탭 준비 조건으로 임의 정리하지 않는다.

### QUERY 폐기 요청이 거절된 경우

1. 복구 UI의 정리 가능 표시는 예비 판정이다. GET `/api/delivery-review`의 `MATCHED`와 `exact`는 저장된 소유권에 대한 결과다. 같은 시점의 GET `/api/plain-sequential-query?runId=…`에서 해당 역할의 binding과 discardIntent를 읽고 GET `/api/selector-diagnostics`에서 그 tabId 하나를 찾아 대조한다. 인증 정보와 무관한 탭은 기록하지 않는다.
2. 명시적 폐기는 지정된 미결 전송의 Bridge 소유권을 해제한다. 요청의 Run·Session·Delivery·저장 URL과 저장된 소유권 스냅샷을 대조한다. 사용자가 탭에서 다른 대화나 문서로 이동해도 현재 URL·문서·프레임은 폐기 대상 식별에 쓰지 않는다. 원래 탭을 닫거나 되돌릴 필요가 없다. 응답 귀속과 ACK는 별도로 검증한다.
3. 생성 중이거나 다른 활성 소유자 또는 완료 응답이 있으면 해당 상태부터 확인한다. 페이지 상태를 읽지 못하면 UI의 미확정 상태 확인 절차를 사용한다. 기존 확장이 페이지 위치를 검사하는 버전이면 새 코드가 실제로 로드됐는지 먼저 확인한다.
4. 서버가 확장 확인 전에 폐기 의도를 기록할 수 있다. `discardIntent.confirmed=false`이면 동일 Turn 재개는 차단된다. 이미 승인된 동일 대상의 폐기만 원인 해소 후 다시 검증한다. 수동 ACK, 원장 직접 수정, 탭 종료, 재전송은 하지 않는다.
5. 폐기 성공은 서버의 확정 기록, 동일 Delivery의 확장 폐기 영수증, 해당 소유권 해제를 함께 재조회해 판정한다. 폐기는 응답 저장·ACK·Run 완료 실적으로 집계하지 않는다. 별도 승인을 요청하려면 그 조치가 필요한 기술적 이유와 승인 후 검증할 조건을 먼저 제시한다.

<a id="server-recovery"></a>
## 서버 미응답 시 공식 기동·복구

기준은 `e59770f`의 Windows 관리 런처다. 아래 명령은 실행 사본의 저장소 루트에서 사용한다. 배포별 진입점이 따로 있으면 해당 인계 기록의 설정을 먼저 적용한다. 이 절차는 서버 복구와 새 전송을 별개로 판정한다.

### 1. 접속 실패 범위 확인

인앱 브라우저에서 [기본 대시보드](http://127.0.0.1:8787/)를 열어 실제 응답을 확인한다. 연결 거부는 그 주소에 대한 관측이다. 아래에서 호스트와 포트를 대조한 뒤 실제 기동 주소도 확인한다.

~~~powershell
git rev-parse --show-toplevel
git rev-parse HEAD
node --version
npm.cmd pkg get engines scripts.start:live scripts.start:managed
node --input-type=module -e "import {loadConfig} from './src/config.js'; const c=loadConfig(); console.log(JSON.stringify({url:c.baseUrl,workspace:c.workspace,database:c.persistence.databasePath,demo:c.demoMode}))"
~~~

[설정 코드](src/config.js)는 프로세스 환경과 현재 디렉터리의 `.env`를 읽는다. 기본은 루프백 127.0.0.1, 포트 8787이다. 관리 런처는 자식의 작업 디렉터리를 실행 사본 루트로 지정한다. 설정 확인 명령은 현재 셸 기준이므로 별도 래퍼가 주입하는 값을 혼동하지 않는다. 전체 환경·인증값은 출력하지 않는다. 설정 로드 실패 시에도 리스너와 기존 기동 기록은 확인한다.

~~~powershell
$base = 'http://127.0.0.1:8787'  # 확인한 실제 루프백 주소로 맞춘다
$listeners = @()
try {
  $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop |
    Where-Object { $_.LocalPort -eq ([uri]$base).Port })
  if (!$listeners.Count) { Write-Output 'NO_MATCHING_LISTENER' }
} catch { Write-Warning $_.Exception.Message }
$listeners | Select-Object LocalAddress,LocalPort,OwningProcess
foreach ($owner in ($listeners | Select-Object -ExpandProperty OwningProcess -Unique)) {
  Get-Process -Id $owner | Select-Object Id,ProcessName,StartTime,Path
}
try {
  $health = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 5 -ErrorAction Stop
  $health | Select-Object ok,demoMode,preservePendingDeliveries,webConnected,webRuntimeReady,release
} catch { $_.Exception.Message }
~~~

- 리스너 조회에서 일치 항목 없음과 접근 거부를 구분한다. 조회 실패만으로 빈 포트로 판단하지 않는다. 필요하면 `netstat -ano -p tcp`로 해당 주소의 LISTENING과 PID를 교차 확인한다.
- Windows 격리 셸에서 CIM 접근 불가와 HTTP timeout이 함께 발생하면 재기동 전에 허용된 호스트 셸에서 위 조회를 반복한다. 2026-12-23 e59770f에서는 호스트의 Get-NetTCPConnection·netstat·health가 같은 기존 PID를 확인했다. 버전이 같아도 `release.extensionBuildId`와 `extension/build-id.js`가 달랐다. 버전, 빌드, `webConnected`, `webRuntimeReady`를 각각 기록한다.
- HTTP 응답이 있고 인앱에서만 실패하면 브라우저 접근 문제로 분리한다. 동일 DB로 두 번째 서버를 띄우지 않는다. 401·403은 인증, 503은 해당 서비스의 준비 상태를 먼저 확인한다.
- 다른 프로세스가 점유하거나 `EADDRINUSE`이면 PID와 실행 주체를 확인한다. 기존 프로세스를 임의 종료하거나 임의 포트에 새 운영 사본을 만들지 않는다. 리스너가 있는데 응답이 늦다면 마지막 기동·종료 로그와 초기화 상태를 확인한다.

### 2. 서버가 꺼져 있을 때 기동 판단

1. 실제 실행 사본, 배포 래퍼, 작업공간, controller DB와 같은 DB를 쓰는 다른 실행 여부를 대조한다. `WORKSPACE`는 실행 루트 기준, `CONTROLLER_DATA_DIR`는 작업공간 기준이다. 기본 DB는 작업공간의 `.agent-controller/controller.sqlite`다. DB 옆 `conversation-store.json`이 있으면 [conversationRoot](src/conversation-store.js)가 가리키는 절대 경로와 `migration.json`의 storeId까지 비교한다. 기존 데이터가 예상되는데 없거나 `CONVERSATION_STORE_UNAVAILABLE`이면 경로부터 바로잡는다. 포인터 삭제·빈 DB 생성으로 우회하지 않는다.
2. 기존 Delivery 보존 요청이 있으면 기동 전 인계 자료와 원장의 Run·Turn·Delivery 식별자 및 ACK 상태를 읽기 전용으로 기록한다. 조회 불가는 UNKNOWN으로 둔다. [서버](src/server.js)의 `scheduleAutoAck`와 `recoverStoredAck`는 일반 모드에서 연결 후 저장된 ACK를 재조정할 수 있다. 원장 변경이 금지돼 있고 일반 기동의 영향이 불명확하면 해당 운영 연결만 보류한다.
3. 기존 운영 절차가 보존 모드를 요구하면 관리 런처를 실행하는 **셸에서** `$env:BRIDGE_PRESERVE_PENDING_DELIVERIES = '1'`을 설정한 뒤 기동한다. 전용 셸을 사용한다. 런처 자체는 dotenv를 읽지 않으며 업데이트 요청에 사용할 설정을 부모 환경에서 읽는다. 이 플래그는 위 두 자동 ACK 경로를 막지만 [일반 소유권 검사](src/orchestration/delivery-ownership.js)가 UNAVAILABLE을 반환할 수 있고 준비 소유권 갱신 예외도 있다. 읽기 전용이나 미결 없음의 증명이 아니다. 격리 Worker 모드나 배포별 포트·키를 임의로 추가하지 않는다.
4. 대상이 맞고 기동이 허용되면 별도 터미널 또는 백그라운드 실행 세션에서 아래 **한 가지**를 직접 실행한다. 서버가 계속 떠 있어야 하므로 후속 점검은 다른 세션에서 한다.

~~~powershell
.\start-live.cmd
~~~

[start-live.cmd](start-live.cmd), `npm.cmd run start:live`, `npm.cmd run start:managed`는 모두 [scripts/start-live.mjs](scripts/start-live.mjs)를 실행한다. 런처는 manifest 버전과 build-id.js를 읽고 SQLite 옵션으로 서버를 fork한다. `npm.cmd start`는 [package.json](package.json)의 직접 서버 실행으로 관리 업데이트 감시가 없다. 관리 런처와 동시에 실행하지 않는다. Node는 engines 기준 22.5 이상을 사용한다. 모듈이 없으면 적합한 Node와 lockfile을 확인하고 전용 설치 사본에서 `npm.cmd ci` 후 재시도한다. 실행 중인 사본의 의존성을 덮어쓰지 않는다.

### 보존 업데이트와 운영 대조 (0.2.122)

- 0.2.129부터 관리 런처의 게시 기준은 [managed-release.json](scripts/managed-release.json)의 버전과 전체 빌드 ID다. `npm.cmd run providers:sync`만 실행하면 생성물만 갱신한다. 검증 후 새 버전은 `npm.cmd run providers:sync -- --release=<새 버전>`, 동일 버전의 변경된 확장 빌드는 `npm.cmd run providers:sync -- --publish`로 게시한다. 서버만 바뀌고 확장 빌드가 같으면 동일 빌드 재게시로 서버가 교체되지 않는다. 시작과 갱신 전 `node scripts/sync-provider-catalog.mjs --check-published`로 게시 파일·디스크·생성물 일치를 확인한다. 게시 파일은 생성물 검사가 끝난 뒤 원자적으로 교체된다.
- 런처는 인증 확장의 버전·빌드와 현재 게시값을 대조하고 BUSY만 재시도한다. 실패한 동일 조합의 자동 재요청은 같은 런처 프로세스에서 차단한다. 보호 모드에서는 소유권 증명과 새 부팅 ID가 필요하다. 런처 자체 교체 시 전용 콘솔 정상 종료 뒤 기존 포트 해제와 대상 확인을 거쳐 보존 환경에서 `node scripts/start-live.mjs`로 기동한다. 서버 기동 직후 연결 거부나 runtimeReady=false가 일시적으로 관측될 수 있다. 새 PID, 인증된 전체 빌드, runtimeReady=true와 보호 소유자를 함께 확인한다.
- `node --test tests/managed-release.test.mjs tests/live-update.test.js`로 같은 버전의 게시와 재인증, 거절·경합을 격리 검증한다. 0.2.129의 관련 9개 파일 106건 통과. 운영에서는 기존 런처로 0.2.128 → 0.2.129를 반영하고 새 런처를 기동했다. [운영 대조](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129.md)에서 보존 Delivery 4건 및 X4 불변을 확인했다. 같은 버전의 변경 빌드 갱신은 격리 시험으로 검증했다.

- 0.2.128 운영에서 `providers:check`의 build-a7742078…과 인증 확장의 build-9ed0573c…이 달랐다. 양쪽 버전 문자열은 0.2.128이었다. [런처의 갱신 검사](scripts/start-live.mjs:36)는 활성 버전과 같으면 `bridge.update`를 보내지 않는다. PID·인증·보호 소유권 확인에 성공해도 전체 빌드가 다르면 그 빌드에 의존하는 문서 준비 및 전송은 보류한다. [F02 운영 대조](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0128.md)

- 0.2.128까지의 런처는 manifest 버전을 감시한다. 실행 중인 런처는 시작할 때의 코드를 유지한다. 0.2.122부터 런처 자체를 새로 시작하면 같은 버전의 잘못된 빌드를 VERIFIED로 표시하지 않는다. 항상 health.release에서 서버·확장 버전, 디스크 build-id.js와 extensionBuildId, 새 boot ID, PID 및 runtimeReady를 확인한다.
- 보존 모드에서 v1은 currentDeliveryId가 비어 있고 검증 가능한 deliveryScopes가 있을 때 기존 지문으로 인계한다. v2 양단은 진행 중인 실제 작업이 없어야 하며 현재 소유 탭이 없는 경우에 한해 current 소유자까지 포함할 수 있다. 예약·커밋 때 브라우저 탭 목록과 지문, 재인증 때 프로필·부팅·빌드·소유권 지문을 대조한다. 살아 있는 current 탭, 불완전한 데이터, 겹치는 소유자, 서버 작업 또는 미확정 서버 원장은 강제 통과시키지 않는다. 구버전의 current 소유권은 v2로 소급 적용하지 않는다.
- 0.2.130 후보부터 서버와 **갱신 전 확장**이 모두 `liveQueryReloadProtocol:1`을 지원할 때만 별도 인계를 협상한다. 현재 소유자가 ChatGPT 순차 질의이며 원장의 SUBMITTING·유일 전송·안정 사용자 ID가 일치해야 한다. 예약·커밋 때 동일 Chrome 문서와 완료된 유일 메시지 쌍의 지문, 유휴·무첨부·빈 작성창, 기존 보존 지문을 확인한다. 재인증 후 같은 Chrome 문서의 수신기를 확인하고 지문을 대조한 `QUERY_VERIFIED`까지 받아야 성공이다. 콘텐츠 스크립트 UUID와 Chrome 문서 ID를 혼용하지 않는다. 이 절차는 응답을 저장하거나 ACK하지 않는다.
- 2026-12-28에 운영 0.2.129의 v2에서 [X4 최초 전환](BRIDGE_TROUBLESHOOTING.md#x4-bootstrap)을 마쳤다. 게시·디스크·인증 확장 빌드는 `build-cf4bb636b7c2ba17476df699921a3d667d514a39a6a36e2a74ed92814ca4adce`다. 서버·확장·대상 수신기 0.2.130, 런처 VERIFIED, runtimeReady, 전환 전후 전체 소유권 지문과 메시지 ID 쌍, 보호 4건을 확인했다. 최초 전환은 한 번만 실행한다. 별도 liveQueryProof는 반환되지 않았으며 양단의 새 프로토콜을 검증한 사례로 집계하지 않는다.
- `node scripts/sync-provider-catalog.mjs --check-published`와 `node --experimental-sqlite --test tests/parked-delivery-selection.test.js tests/live-update.test.js tests/managed-release.test.mjs tests/plain-sequential-query-response-recovery.test.js`로 검증한다. 33건 통과. [전환 기록](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0130-handoff.jsonl)과 [재개 조건](docs/F02-X4-RESUME.md)을 확인한다. 본문 투영 일치는 진단 전용이다.
- `GET /api/delivery-review`는 목록 API가 아니다. Dashboard 인증과 함께 currentDeliveryId, sessionId, runId, conversationUrl 네 값을 URLSearchParams로 전달한다. 식별자가 빠져도 503이 발생한다. 확장의 별도 소유자는 extension.otherActiveDeliveries에서 대조한다. extension.exact는 현재 바인딩을 비교한다. 서버 MISSING은 선택한 DB에서 기록이 없다는 뜻이다. 이전 Delivery의 폐기나 ACK를 추론하지 않는다.
- 0.2.132 [미완료 건 대조](workflow-evidence/hierarchy-1171dec/H04-F02-open-review-0132.md)에서 selector-diagnostics의 scopedDeliveries에는 conversationUrl이 없었다. 현재 소유자로 delivery-review를 조회하고 extension.otherActiveDeliveries의 실제 conversationUrl로 소유자마다 다시 조회한다. URL 누락으로 생긴 MISMATCH와 실제 영수증 오류를 분리한다. H03-F03b의 정확한 조회 결과는 서버 MATCHED / ACK_PENDING, canAcknowledge=false였다.
- 2026-12-23 운영 적용 및 재현 근거는 [복구 이력](BRIDGE_TROUBLESHOOTING.md#preserve-0122)을 참조한다.

### 3. 기동과 복구 성공 판정

- 0.2.128의 [동일 버전 빌드 재대조](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0128.md#동일-버전-재대조)에서 게시 신호 이후의 content.js 변경 하나로 운영 빌드 차이를 재현했다. 다음 배포에서는 확장 수정과 lint를 끝낸 뒤 새 버전의 manifest를 마지막에 게시한다. `node scripts/sync-provider-catalog.mjs`와 `/api/health`의 release.extensionBuildId를 전체 문자열로 비교한다. 같은 버전으로 런처만 재시작하면 불일치가 감지돼도 갱신 요청은 발생하지 않는다. 보호 소유권 대조 시 selector-diagnostics의 scope에서 문서·프레임이 null이면 각 소유자의 인증 delivery-review에서 extension.otherActiveDeliveries를 확인한다.

| 관측 | 확인된 범위와 다음 행동 |
|---|---|
| `SERVER_STARTING` | 자식 생성 단계다. `HTTP server listening at`과 실제 주소를 확인하고 1단계 health 조회를 다시 실행한다. |
| `ok=true` | [health 응답](src/dashboard-routes.js)의 `release.serverProcessId`를 리스너 PID와 맞춘다. 런처 PID와 구분한다. 인앱 대시보드 응답도 재확인한다. |
| `webConnected=false` 또는 `runtimeReady=false` | 확장 인증과 서버 런타임 준비를 분리한다. `/api/preflight`의 `checks.extensionAuthenticated`, `release.runtimeReady`, 버전 및 부팅 ID를 확인한다. HTTP만 필요한 작업은 계속한다. |
| `VERIFIED` | 런처가 런타임 준비와 서버·확장 버전, 교체 시 기대 boot ID를 확인했다. `release.extensionBuildId`와 배포 build ID는 별도로 대조한다. 탭 바인딩·전송·저장·ACK 성공은 별도 증거가 필요하다. |
| `DEFERRED` 또는 `FAILED` | 업데이트의 reason을 기록한다. BUSY에 따른 DEFERRED는 런처가 재확인한다. FAILED는 같은 요청 버전이 자동 재시도되지 않는다. 강제 reload·폐기·재전송으로 풀지 않는다. |
| `PROCESS_ERROR`, `SERVER_STOPPED`, manifest/build 오류 | 최초 stderr와 종료 코드를 보존한다. 런처의 자동 재기동은 교체가 준비되고 기존 자식이 코드 0으로 종료된 경우에 한정된다. 원인을 바로잡은 뒤 리스너를 다시 확인하고 공식 런처를 재실행한다. |
- 0.2.144 F04 복구에서 `SERVER_STARTING`과 listener 존재만으로 health 응답을 보장하지 않았다. 일반 Windows 권한의 인증 GET도 timeout이면 실패로 기록한다. 내가 실행한 관리 런처만 정상 종료하고, 기존 게시 사본·DB·보존 모드로 재기동한 뒤 인증 health, release.runtimeReady, webConnected, 게시 빌드, dashboard와 보호 Delivery 소유권을 다시 확인한다. [복구 이력](BRIDGE_TROUBLESHOOTING.md#f04-02144-로컬-bridge-복구)

인증된 대시보드 경로로 `GET /api/project`의 `defaults.targetRoot`와 선택 프로젝트를 구분하고, `GET /api/conversations?runId=…`와 `GET /api/delivery-review`에서 대상 소유권과 저장·ACK 변화를 대조한다. `DELIVERY_INSPECTION_UNAVAILABLE`은 미결 없음으로 해석하지 않는다. 원장·확장·대상 세션이 일치하고 요청 범위가 허용할 때만 해당 작업을 재개한다. 정상 종료가 필요하면 기존 관리 터미널의 Ctrl+C를 사용한다. SIGINT/SIGTERM 처리기가 `bridge.shutdown`을 보내므로 종료 로그와 포트 해제까지 확인한다.

### 4. 병행할 작업과 인계

서버가 없어도 커밋 비교, 호출자·소비자 추적, 감사 자료 준비는 계속한다. 미추적 파일이 많으면 `git worktree add --detach <저장소-밖-새-경로> <대상-SHA>`로 분리한다. 격리 검증에는 별도 데이터와 빈 포트를 사용하며 운영 포인터를 복사하지 않는다. 블라인드 감사에서는 사전 발견을 역할 입력과 분리하고 실제 Worker·Critic·Judge의 전송·저장·ACK는 각각 증명한다.

복구가 막히면 시각, 대상 SHA, 실패 작업과 오류 원문(비밀값 제거), 적용한 조항, 복구 시도·결과, 독립 작업 산출물, 남은 의존 작업과 재개 조건을 기록한다. 사용자에게 넘길 때는 직접 처리할 수 없는 부분과 필요한 최소 조치만 요청한다.

## 재기동과 인증

- 수정 반영이 필요하면 승인된 대상과 실행 사본의 변경 파일 해시를 대조한다. 서버 코드가 바뀌면 공식 실행기로 재기동하고, 확장 변경은 해당 확장의 적용 빌드와 재연결을 확인한다. 탭 준비 지연만으로 서버나 확장을 다시 시작하지 않는다.
- 실행 전 인계 자료의 시작 문서·도구·입력·기존 시도 기록을 찾는다. 이전 PID, 포트, 탭 번호는 참고값이다. 재기동 전후 같은 Run을 사용하는지 확인한다.
- 재기동 전 실행 파일과 별개로 작업 디렉터리, 설정 출처, `WORKSPACE`, `CONTROLLER_DATA_DIR`를 확인한다. 상대 경로는 실제 기동 디렉터리에서 작업공간을 먼저 해석하고, 그 작업공간에서 데이터 경로를 해석한다. 예상 DB와 Run 경로를 사전에 비교한다.
- 재기동 후 리스너 PID, `/api/health`의 서버 PID, 인증된 `/api/project`의 작업공간, DB를 실제로 연 프로세스, 대상 Run 원장을 대조한다. 실행 도구에 이전 PID가 고정돼 있으면 새 PID와 기동 시각·경로·DB를 검증한 뒤 해당 실행의 기대값만 갱신한다. 서로 다른 DB라면 전송을 보류하고 허용 범위에서 올바른 기동 설정으로 복구한다. DB를 옮기거나 초기화하지 않는다.
- `AUTH_HMAC_INVALID`가 발생하면 해당 확장의 연결 주소와 실제 서버의 확장용 공유 키 설정을 대조한다. 대시보드 인증 토큰과 구분한다. 승인된 설정에서만 불일치를 바로잡고 재연결한 뒤 인증 상태와 빌드·부팅 ID를 확인한다. 키는 출력하거나 기록하지 않는다.

## Plain Worker worktree 사전검사

- 새 plain Worker Run을 만들기 전에 `WORKSPACE`, Controller DB, `conversationRoot`, `plainRunRoot`, 예상 Run 디렉터리 및 `<Run 디렉터리>\\worktree`를 정규화한 절대 경로로 기록한다. `WORKSPACE`는 의도한 대상 Git 저장소와 realpath까지 일치하고, 요구된 baseline/target HEAD와 작업 트리 상태를 만족해야 한다.
- `CONTROLLER_DATA_DIR`와 예상 Worker worktree는 target Git 저장소 밖이어야 한다. 구현과 같은 검사식을 쓴다: `relative = path.relative(targetRoot, path.resolve(workspaceRoot))`; `relative`가 `..${path.sep}`로 시작하지도 않고 절대 경로도 아니면 거절한다. 문자열 prefix 비교로 대체하지 않는다.
- 예상 Run/worktree 경로는 신규 Run ID를 만들기 전에 경로 규칙으로 계산한다. 별도의 고유 임시 경로에서 실제 `GitChangeWorkspace.create`, 빈 capture, cleanup을 실행하고 worktree 등록과 디렉터리가 제거됐는지 확인한다. 사전검사가 실패하면 Run이나 브라우저 전송을 시작하지 않는다.
- 임시 생성 확인은 Git 공용 `.git/worktrees` 등록을 쓸 수 있다. 권한 오류가 나면 원문을 보존하고 지원되는 호스트 실행 컨텍스트에서 제한된 임시 검증만 재시도한다. 기존 서버를 중복 기동하거나 기존 Run/Delivery를 정리하지 않는다.
- Worker 작업공간 생성 실패가 확인되면 Worker dispatch 여부를 Run 원장과 런처 로그에서 먼저 확인한다. Worker 시작 전 실패였음이 증명돼도 기존 실패 Run은 보존하고, 새 경로와 기존 실패 Run 분리 여부를 확인한 뒤 별도 감사 실행을 만든다.
- 동일 유형의 과거 사례는 [Cycle G 복구 이력](BRIDGE_TROUBLESHOOTING.md#worker-worktree-outside-target)과 [PR History](PR_HISTORY.md#worker-worktree-path-preflight)에 연결한다.

## 탭 준비 차단 시 확인 사항

### Plain reviewer 탭 ownership bind 사전검사

- 신규 Worker의 `verifyPlainStartTabs()`는 같은 탭에 단 하나의 미 ACK 소유 레코드, 일치하는 창·문서 및 요청 역할의 plain/query 세션을 요구한다. 이 경로는 준비 세션 인계를 호출하지 않으므로 일반 사용자 탭, `web_prep_*`, 소유 문서 누락을 거절한다. 실제 bind 직전에도 상태를 재검증한다. 2026-12-23 `node --experimental-sqlite --test tests/preparation-tab-ownership.test.js tests/preparation-stale-tab-integration.test.js tests/plain-start-tab.test.js tests/plain-role-loop.test.js`에서 동일 소유자·문서를 사용하는 연결 테스트가 수정 전 실패했고 수정 후 75/75 통과했다. `providers:sync` 후 `providers:check`는 build-a2007ecd…로 일치했다. 설치 확인과는 별개다.
- 실제 bind는 `bindOwnedPlainRoot(..., {details:true})`를 써서 `OWNERSHIP_RECORD_MISSING`, `OWNERSHIP_STORE_READ_FAILED`, `WINDOW_ID_MISMATCH`, `DOCUMENT_ID_MISMATCH`, `OWNER_ACKNOWLEDGED`, `ROLE_MISMATCH`, `SESSION_HANDOFF_BINDING_MISMATCH`, `OWNER_DELIVERY_CONFLICT` 등을 비민감 진단으로 기록한다. 기본 호출의 boolean 반환은 호환된다. preflight와 bind 사이의 변경은 실제 bind에서 다시 판정한다.
- `store.bindSession()` 뒤 ownership bind가 실패하면 직전 binding identity를 조건부 rollback한다. 직전 snapshot에 현재/parked 미결 Delivery가 있으면 rollback하지 않고 `PRESERVED_DELIVERY_PREVENTED_ROLLBACK`로 남긴다. 새 Run 전에 `node --test tests/preparation-tab-ownership.test.js tests/preparation-stale-tab-integration.test.js tests/plain-start-tab.test.js tests/plain-role-loop.test.js`로 실제 함수 회귀를 실행한다. 2026-12-23 수정 후 75/75 통과.
- 설치 확장 build와 현재 source build가 다르면 이 회귀 통과만으로 live 동작을 판정하지 않는다. 공식 `start-live.cmd` 업데이트는 미결 `deliveryScopes`가 있으면 `BUSY`로 미룰 수 있다. 보존 모드 설정만으로 reload 허용을 가정하지 말고, 인증된 현재 owner 및 launcher의 실제 결과를 대조한다. 소유권 강제 해제·reload 우회는 금지한다.

아래 조치는 미전송 준비 단계에 적용한다. 오류명만으로 정리 권한을 부여하지 않는다.

| 관측 | 처리 |
| --- | --- |
| `AMBIGUOUS` | 시작 탭 후보와 소유권을 확인한다. 같은 역할에 귀속된 대상만 선택한다. Bridge 소유로 확인된 정리 가능 탭만 정규 절차로 정리한다. 후보가 여러 개인 상태에서 임의 선택하거나 새 Run을 만들지 않는다. |
| `PREPARATION_TAB_OWNERSHIP_BIND_FAILED` | 작성창이 비어 있어도 소유권은 별도다. 사용자 탭은 명시적으로 허용된 경우에만 정리한다. 충돌을 해소한 후 기존 Run의 관리 탭 생성·바인딩을 재개한다. |
| `DELIVERY_PRESERVATION_REQUIRED` | `canPrepareReviewTab`을 확인한다. 격리 Worker 모드와 미확정 전송 보존이 모두 활성화된 경우에만 전용 준비 API를 쓴다. 비활성 상태에서는 설정을 바꾸거나 같은 호출을 반복하지 않는다. 순차 자문은 위의 신규 질의 또는 기존 질의 복구 경로를 사용한다. |
| `TAB_INSPECTION_BUSY` · `TAB_NAVIGATION_IN_PROGRESS` | 검사 점유가 풀리거나 로딩이 끝나면 고정된 탭의 창·소유권·문서·바인딩·유휴·무첨부 상태와 작성창을 다시 확인한다. 확인이 끝나면 같은 Turn을 재개한다. |
| `WEB_DOCUMENT_CHANGED` | 실제 문서 변경과 진단 필드 누락을 구분한다. 첨부 여부가 누락되면 무첨부로 추정하지 않는다. 문서가 바뀌면 기존 초안을 보존한다. 이전 소유자·현재 연결 탭·창·미전송·미확정 전달 부재가 확인된 경우에만 제품의 1회 대체 경로를 사용한다. `STALE_DRAFT_TAB_PRESERVED` 이후 수동으로 탭을 추가하지 않는다. |
| `ROOT_INPUT_NOT_EMPTY` | 아래 출처와 정리 권한을 모두 검증하는 제품 경로로만 복구한다. 수동으로 지우거나 덮어쓰지 않는다. |

## 작성창 복구의 공통 조건

- 4482123 운영 0.2.131에서 재기동 후 기존 X4 소유권으로 Critic 응답을 복구했다. Critic ACK 뒤 최초 전송된 Judge도 제출 확인에서 PLAIN_PROMPT_MISMATCH가 발생했다. 생성 종료 후 안정 ID와 투영을 다시 대조하고 같은 Turn을 복구했다. 두 역할 모두 RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED이며 RUN_COMPLETED를 확인했다. UI 전송은 역할별 1회, 보호 Delivery는 4건이었다. [실전 기록](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-resume.md)

- ce05e0e 운영 0.2.130에서 관리 런처 교체 후 확장의 기존 X4 소유권과 메시지 ID 쌍은 일치했다. `npm.cmd run verify:x4`와 `node scripts/sync-provider-catalog.mjs --check-published`를 통과했고 읽기 전용 DOM 진단은 투영 일치를 확인했다. 공식 재개 1회에서 서버의 recoverQuery가 `INSPECTION_PRE_DISPATCH` 및 `DELIVERY_RECOVERY_MISMATCH`를 기록했다. 실패 검사는 bindingPresent, bindingRunId, bindingSessionId로, 재기동 후 서버 전송 객체의 바인딩이 비어 있었다. 확장 요청·공급자 복사·저장·ACK는 실행되지 않았다. 기존 확장 소유권과 대화 탭을 보존한다. [실전 복구 기록](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0130-resume.md)
- 0.2.130 수동 복원 조사에서 `rg -n 'setBinding\(|bindingPresent|web.session.rebind|reviewer.resume' src scripts`로 경로를 대조했다. 대시보드 rebind는 기존 바인딩을 요구하고 codeChanges의 재시작 복원은 별도 영수증 경로다. 전환 도구의 setBinding은 임시 프로세스에만 적용된다. 운영 중인 서버에 이미 전송된 query의 바인딩만 복원하는 공식 경로는 확인되지 않았다. inspectDeliveryRequest 격리 시험에서 null은 세 검사 실패, 타 세션은 bindingSessionId 실패, 일치 시 모의 web.delivery.inspect에 1회 도달했다. 실제 원문 복사와 응답 귀속은 미검증이다. 상태가 같으면 resume을 반복하지 않는다.
- 0.2.131에서 SUBMITTING Query의 서버 바인딩이 null이면 해당 검사에 한해 기존 원장과 인증 확장의 일치하는 소유자를 사용한다. 정상 응답·영수증 검증 후에만 반환 바인딩을 채택한다. `node --experimental-sqlite --test tests/plain-sequential-query-response-recovery.test.js`로 임시 서버 종료·재기동, 저장·ACK 및 불일치 거절을 검증한다. 확장 응답과 ACK는 모의 처리했다. 관련 13개 파일 148건 통과. [배포 이력](BRIDGE_TROUBLESHOOTING.md#x4-0131)과 [운영 대조](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-final.json)를 확인한다. 실제 X4 복구와 Judge 진행은 별도 재개 지시가 필요하다.

- 0.2.129 배포 후 로컬 수정본(미게시 `build-4da93171…`)에서 ChatGPT 질의 복구는 `chatgpt-stable-pair`를 사용한다. 기존 Chrome 주입 결과의 documentId와 콘텐츠 스크립트 자체 UUID 비교를 없애고 같은 수신기에서 사용자 ID·전체 본문 SHA-256과 UTF-8 길이·인접 응답 및 완료 상태를 검증한다. 서버는 복구된 관측 지문과 현재 문서의 사용자 식별 증명을 확인한다. 기존 X4는 이미 전송된 상태이므로 미전송 입력 재사용 대상에서 제외한다. 현재 소유 탭이 살아 있으면 보존 갱신이 차단될 수 있다. 탭을 닫거나 강제 재로드하지 않는다.
- `node --test tests/content-lifecycle.test.js tests/extension-query-response-recovery.test.js tests/plain-sequential-query-response-recovery.test.js tests/message-dom-inspection.test.js`로 재현한다. 71,089바이트 합성 본문에서 문단 경계 18개를 제외한 textContent가 71,071바이트일 때 구조 판독으로 원문이 일치하고 한 글자 변경 시 거절되는 것을 확인했다. 이 합성 시험은 실제 X4 차이를 재현하지 않는다. 운영 0.2.129에서 기존 대화 지문과 일치하는 탭의 실제 대화 URL로 `GET /api/message-dom-inspection`을 재조회했다. [최초 관측](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129-resume-observation.json)과 같은 71,071바이트·SHA-256 및 인접 응답을 확인했다. `bodyMatch=null`은 비교 미실시다. 운영 응답 귀속·저장·ACK는 미실행이다.
- 0.2.129 X4의 `runtime-latest.json`에서 작성창 일치, 최초 불일치 UTF-16 인덱스 28437, 기대 코드 96(백틱), 관측 코드 101을 확인했다. Node에서 원장 Critic 본문에 `text.replace(/\x60([^\x60\r\n]+)\x60/g, '$1')`을 적용한 진단용 사본의 UTF-8 길이와 SHA-256을 최초 관측과 대조한다. 한 줄 내 백틱 9쌍만 빠지고 LF 1,048개는 그대로인 71,071바이트가 관측 지문과 정확히 일치했다. 제출 문자열 변경과 인라인 코드 렌더링을 구분하려면 동일 메시지의 원문 또는 실제 DOM 구조 증거가 필요하다. 이 변환은 귀속 판정에 사용하지 않는다.
- [X4 골든셋](docs/F02-X4-GOLDEN.md)은 원래 장비에서 `npm.cmd run verify:x4`로 대조한다. 미게시 `build-b644c871…`에서 가상 CODE 9개의 경계로 원문 지문이 재현되고 첫 경계를 옮기면 달라진다. query 진단의 `inlineCode.projectionMatches`는 귀속 근거로 쓰지 않는다. 운영 0.2.129는 경계를 반환하지 않는다. 실제 X4의 DOM 구조와 공급자 저장 원문은 미확정이다.
- 후속 미게시 `build-361429e0…`에서 최초 실패 시점의 `promptComparison.inlineCodeCount`, `inlineProjectionSha256`, `inlineProjectionUtf8Bytes`, `inlineProjectionMatches`를 확인한다. 최초 시험에서 diagnostic-projection 허용 목록 누락으로 필드가 사라져 서버·확장 스키마와 함께 수정했다. `node --test tests/content-lifecycle.test.js tests/extension-build-id.test.js tests/message-dom-inspection.test.js tests/agent-diagnostics-complete.test.js tests/diagnostic-plain-identity.test.js` 104건 통과. 실제 X4 본문과 가상 CODE 9개로 최초 오프셋 28437과 복원 71,089바이트를 확인했으며 제출은 계속 불일치로 거절됐다.
- 미게시 `build-e92f56d5…`는 ChatGPT query에서 CODE 경계와 원장 지문이 일치해도 별도의 사용자 메시지 복사 결과가 정확히 일치해야 승인한다. 기존 GET은 읽기 전용이다. 제출 및 복구에서만 `PROVIDER_USER_COPY`를 허용한다. `npm.cmd run verify:x4`와 `node --test tests/content-lifecycle.test.js tests/extension-query-response-recovery.test.js tests/message-dom-inspection.test.js`로 확인한다. 실제 원장 입력·모의 복사 시험은 정확한 사본을 승인하고 CRLF 변경·누락·잘못된 대상·문서 변경은 차단했다. 확대 회귀 29개 파일 372건과 후속 소유권·캡처 시험 2건이 통과했다. 운영 0.2.129의 동일 탭·인접 응답 및 보호 4건은 그대로다. 설치된 수신기로 새 복사 검증을 할 수 없으므로 이전 복구를 반복하지 않는다. [재개 조건](docs/F02-X4-RESUME.md)을 따른다.
- `node --test tests/plain-sequential-query-response-recovery.test.js tests/extension-query-response-recovery.test.js tests/message-dom-inspection.test.js`로 복구 신원과 진단 분리를 검증한다. 기존 캐시가 허용했던 공급자·사용자 ID 교체, 제출 기록이나 복구 증거 누락은 저장·ACK 전에 거절됐다. 호스트 격리 23개 파일 293건 통과. 런처의 게시 파일은 0.2.129에 유지했다. 미게시 작업 트리로 관리 런처를 재시작하면 게시 일치 검사를 통과할 수 없으므로 운영 프로세스를 중지하지 않는다.
- `node --test tests/live-update.test.js tests/extension-query-response-recovery.test.js`로 보존 갱신과 복구를 따로 검증한다. 0.2.129의 hello 지문은 탭 목록을 검사하지 않는다. 게시 전 `GET /api/selector-diagnostics`에서 현재 Delivery의 tabId가 탭 목록에 있으면 게시를 보류한다. 루트에서 대화로 URL이 바뀌어도 같은 탭이다. 목록 누락만으로 탭 부재를 확정하지 않는다. 실제 확장이 예약과 실행 직전에 검사한다. 격리 시험에서 현재 소유 탭과 별도 4건을 유지한 채 예약 시 `BUSY / PARKED_DELIVERIES_UNVERIFIED`, 재로드 0회, 예약 뒤 탭 등장 시 `PARKED_DELIVERIES_CHANGED`를 확인했다. 로컬 수정은 이미 설치된 확장의 예약 조건을 바꾸지 못한다. 호스트 임시 저장소에서 22개 파일 확대 회귀 283건이 통과했다.

- 7f0c068 / 0.2.129 X4의 제출 검증과 응답 복구는 서로 다른 검사다. `git grep -n -E "chatgpt-legacy|pairRequired|promptFingerprint:" 7f0c068 -- src/domain/approved-web-providers.js extension/runtime/bootstrap-recovery.js`로 분기를 확인한다. ChatGPT의 안정 ID 복구는 페이지 유휴·준비(482행), 사용자 ID와 인접 응답 ID(536행), 완료 응답 캡처(564행 부근)를 확인한다. 공통 오류 DELIVERY_RECOVERY_UNCONFIRMED만으로 실패 조건을 특정할 수 없다. 584행의 promptFingerprint는 요청의 기대값을 복사하므로 제출 본문 일치 증거로 집계하지 않는다. 일반 DOM 진단의 bodyMatch=null은 비교 생략이다. 같은 Turn의 실제 전송이 확인된 뒤에는 미전송 재사용 절차를 다시 실행하지 않는다.

- 7f0c068 운영 0.2.129에서 `node scripts/sync-provider-catalog.mjs --check-published`와 인증 확장의 build-238d8657…을 대조했다. [F02 실제 재개](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129-resume.md)에서 `rebind.reuseUnsent=true`로 71,089바이트 사본을 결속했다. 성공 근거는 `UNSENT_QUERY_DOCUMENT_REVERIFIED` 및 `TURN_CALL_STARTED.reusedDraft=true`다. 실제 전송 뒤 `GET /api/message-dom-inspection`으로 같은 사용자 메시지의 본문 지문과 인접 응답을 확인했다. 제출 후 관측 지문은 71,071바이트였고 `PLAIN_PROMPT_MISMATCH`가 기록됐다. 같은 Turn의 응답 복구 1회는 `DELIVERY_RECOVERY_UNCONFIRMED`였다. 이때 기존 전달을 보존하고 새 전송을 시작하지 않는다. 실제 본문 또는 DOM 추출 중 어디서 차이가 생겼는지는 미확정이다.

- 0.2.128 로컬 빌드 `build-a7742078…`에서 ChatGPT 순차 질의가 `SEND_CONTROL` 단계의 `DOCUMENT_NOT_FOCUSED`로 확정 미전송된 경우, 새 관리 문서에 복원된 동일 입력을 그대로 사용할 수 있다. 일반 준비는 계속 `409 ROOT_INPUT_NOT_EMPTY`로 차단할 수 있다. 이때 탭을 계속 만들거나 초안을 삭제하지 않는다. 새 빌드에서 생성한 같은 창·같은 역할의 관리 문서를 확인한다. 기존 Turn의 NOT_DISPATCHED 또는 재준비 중 PREPARING에서 아래 빈 문서 재결속 요청의 `rebind` 안에 `"reuseUnsent":true`를 추가하고 그 문서를 지정한다. **실제 전송 요청**이므로 진단 목적으로 호출하지 않는다. 재사용 재결속 뒤 사전 검사에서 중단된 READY_TO_SUBMIT도 명시적으로 다시 검증해야 한다.
- [시도 판정](src/orchestration/query-attempts.js)에서 원장·소유권·전달 충돌을 확인하고 본문의 SHA-256과 UTF-8 길이, 편집 감시 시작값, 숨김·비편집 입력 0바이트, 무첨부를 대조한다. 전송 직전 편집기·내용·포커스를 다시 검사한다. 검증이 깨지면 삭제·재입력·자동 재전송 없이 중단한다. 성공 근거는 `UNSENT_QUERY_DOCUMENT_REVERIFIED`, 같은 Turn의 `TURN_CALL_STARTED.reusedDraft=true`와 별도의 실제 전송·응답 저장·ACK 기록이다.
- `node --test tests/query-same-turn-retry.test.js tests/composer-guarded-send.test.js tests/plain-start-tab.test.js tests/protected-composer-diagnostics.test.js`로 재현한다. 71,089바이트 합성 입력에서 재작성 없이 한 번 클릭하고 편집·첨부·지문 불일치 시 클릭하지 않는지 확인한다. X4 원장은 읽기 전용으로 시도 판정과 모의 지문 대조를 통과했다. 운영 재결속과 전송은 미검증이다.

- 13e1eed 운영 0.2.127의 [X4 사전검사와 결과](workflow-evidence/hierarchy-1171dec/H03-F02-X4-0127.md)에서 디스크·인증 확장 빌드, 관리 런처가 기동한 새 서버 PID, 보존 Delivery 4건을 대조했다. X4의 기존 미전송 원장은 `currentAttempt(…, "prepare")`를 통과했다. `POST /api/plain-worker-loop/prepare-review-tab`에 ChatGPT Critic과 `freshOnly:true`를 지정하자 같은 창의 새 관리 문서를 등록했지만 409 ROOT_INPUT_NOT_EMPTY가 반환됐다. 보호 진단의 editable 71,089바이트는 기존 미전송 입력과 지문이 일치했고 hidden·nonEditable은 0바이트였다. 다른 적격 빈 관리 문서가 없으면 해당 초안과 원장을 보존한다. 재개 성공 기준은 같은 Turn의 새 문서 결속, 실제 전송, 응답 귀속·저장, ACK다.

- 48b475b 후속 0.2.127 로컬 빌드 `build-d8478c4d…`에서 같은 Turn의 호출·미전송·재준비 이력을 [시도 판정](src/orchestration/query-attempts.js)으로 대조한다. 실패한 호출은 동일 Run·역할·Turn·세션·문서의 미전송 증명과 재준비 시작이 모두 확인되어야 이전 시도로 분리된다. 원장 자체는 보존한다. 기존에는 4건의 무관한 전달을 둔 격리 재결속이 QUERY_REBIND_PROOF_UNVERIFIED로 막혔다. 수정 후 `node --test tests/query-same-turn-retry.test.js tests/composer-guarded-send.test.js tests/plain-sequential-draft-copy-recovery.test.js`에서 동일 Turn 재시도·ACK 출처 확인과 모호한 증거·소유권 경합 차단을 확인했다. 아래 15개 파일과 신규 시도 테스트 및 순차 질의·응답 복구 관련 7개 파일을 합한 23개 파일 255건 통과. 작성창 입력 후 일시적인 포커스 상실에는 두 검사 지점 합산 최대 10회 100ms 대기하며 포커스와 내용이 확인되지 않으면 클릭하지 않는다.
- 미전송 확정 후 PREPARING에서 멈춘 경우 기존 Run의 requestId와 Turn을 유지한다. 같은 창의 **다른 빈 관리 문서**를 먼저 확인한다. 소유자는 해당 세션 또는 동일 역할의 Bridge 일반 검토 준비 세션이어야 한다. 보호된 편집·숨김·비편집 입력 0바이트, 무첨부, 유휴, 다른 전달과 충돌 없음이 필요하다. `POST /api/plain-sequential-query/<runId>/resume`에 `{"rebind":{"requestId":"<기존 요청>","role":"CRITIC","turnId":"<기존 Turn>","target":{"tabId":123,"documentId":"<새 문서>"}}}` 형식으로 지정한다. 실제 요청은 전송으로 이어질 수 있고 HTTP 202는 완료 증거가 아니다. 0.2.126의 X4 원장은 읽기 전용 시도 판정을 통과했으나 운영 재결속은 미실행이다. 새 문서에도 입력이 복원되면 해당 문서를 정리하거나 반복 재개하지 않는다.

- 48b475b 운영 0.2.126의 [새 문서](workflow-evidence/hierarchy-1171dec/H03-F02-X3-CRITIC-draft.json)에서 ignoredBefore=1, ignoredAfter=0, changedAt·reason·editGuard=null을 관측했다. `POST /api/composer/clear-verified-review-copy`로 105바이트 일반 검토 ACK 사본을 verifyOnly 검증한 뒤 [동일 문서의 빈 지문·정리 감사](workflow-evidence/hierarchy-1171dec/H03-F02-X3-CRITIC-cleared.json)를 확인했다. 정리 이후 편집 감시가 COMPOSER_USER_EDITED로 바뀌면 그 관측을 보존한다. 0.2.125의 실제 제거 요소는 미확정이다.
- 0.2.126 F02의 [전송 전 포커스 손실과 재결속](workflow-evidence/hierarchy-1171dec/H03-F02-X4.md)에서 `BROWSER_PROMPT_REQUEST_ACCEPTED` 다음 `TURN_NOT_DISPATCHED`가 기록됐다. `rg -n 'priorNotDispatched|recoverRoleRoot|resolvePromptSource|scopedDeliveries.length' src/orchestration/plain-sequential-query.js`로 같은 Turn 및 준비 문서부터 확인한다. 보호 대상 4건을 유지한 채 새 탭에 71,089바이트의 동일 미전송 사본이 복원됐다. ACK 없는 순차 질의는 사본 API 검증 전용 요청에서 409 UNSENT_DRAFT_NOT_VERIFIED였다. 대상 문서가 바뀌거나 편집 이력이 끊기면 자동 정리를 멈춘다. 빈 탭과 원래 Turn을 공식적으로 결속할 수 있을 때 재개한다.

- 245e3de 후속 0.2.126 로컬 빌드 `build-4b06f502…`에서 초기 빈 textarea 제거가 기존 감시기의 `COMPOSER_EDITOR_CHANGED`로 이어지는 오탐을 재현하고 수정했다. `node --test tests/composer-guarded-send.test.js tests/protected-composer-diagnostics.test.js` 34건 및 아래 15개 파일 순차 회귀 202건 통과. 임시·무관 입력란 제거는 통과하고 실제 작성창·상위 컨테이너 제거, 다른 편집기로 교체, 최초 확인 전 내용이 있는 전용 작성창 제거와 사용자 재입력은 차단한다.
- 0.2.126 적용 후 새 관리 문서에서 보호된 진단의 `composerFingerprint.editHistory`를 확인한다. observedAt은 편집기 최초 확인, changedAt과 reason은 최초 교체 판정 시각과 원인이다. ignoredBefore/ignoredAfter는 확인 전후 차단하지 않은 입력 요소 관련 제거 건수다. 기존 0.2.125 두 문서의 정확한 제거 대상은 소급 확인할 수 없다. 수정본은 운영 재현 전이며 기존 문서의 보호 상태를 초기화하지 않는다.

- 245e3de 기반 0.2.125 운영 대조에서 0.2.124의 관리 런처는 같은 manifest 버전의 빌드 변경을 건너뛰었다. `npm.cmd run providers:check` → `npm.cmd run providers:sync -- --release=0.2.125` → `npm.cmd run providers:check`로 당시 배포했다. manifest도 해시 입력이므로 배포 전 build-61cb8efd…에서 배포 후 build-145e06c5…로 바뀌었다. [재기동 대조](workflow-evidence/hierarchy-1171dec/H03-F02-X-release.json)에서 양쪽 버전·빌드와 새 PID·boot ID, 보존 소유자 4건 일치를 확인했다. 후속 배포에는 현재 버전보다 높은 버전을 쓴다.
- 같은 버전에서 `GET /api/selector-diagnostics?tabId=…&documentId=…&protectedRead=1`의 `composerFingerprint.editGuard`와 `POST /api/composer/clear-verified-review-copy`의 `verifyOnly:true`를 대조한다. 새 query와 plain 관리 문서에서 같은 105바이트 ACK 사본이 관측됐고 두 검증 모두 409 `COMPOSER_EDITOR_CHANGED`였다. 문서 등록과 편집기 교체 판정은 동시에 성립한다. [두 원장과 복구 진단](workflow-evidence/hierarchy-1171dec/H03-F02-X2-check.json)에서 전송 호출 전 차단을 확인했다. 교체된 요소와 교체 주체는 미확정이다. 같은 문서를 반복 정리하지 않고 해당 초안을 보존한다.

- 1171dec 기반 build-61cb8efd…에서 문서 전체의 클릭·방향키가 편집으로 집계되던 문제를 격리 재현했다. 양식·입력 영역 밖 일반 버튼 클릭과 방향키 이동은 허용하며, 신뢰된 편집 이벤트가 있거나 감시 이력이 없으면 같은 내용으로 돌려놓아도 정리하지 않는다. 다른 상호작용은 보수적으로 차단될 수 있다.

- 1171dec 기반 수정본에서 일반 검토와 순차 질의가 생성 콜백으로 확인한 새 탭의 문서 ID를 작성창 판정 전에 저장한다. 기존 원장에 ID가 빠졌으면 `DOCUMENT_ID_MISSING`으로 거절한다. 사본 정리 API의 `verifyOnly:true`는 `{verified,tabId,documentId}`를 반환한다. 일반 검토 API의 검증과 실제 정리 모두 기존 바인딩을 유지하고 실제 정리는 확장에 등록된 정확한 소유자를 다시 검사한다. 이전 동작에서 반환하던 `sessionReady`는 재결속의 결과였다. 저장된 발췌의 실제 운영 서버 및 설치 확장은 0.2.124, build-c821c09c…였고 로컬 수정본의 생성 빌드는 build-61cb8efd…다. 운영 소유권 4건과 F02 순차 질의 준비 상태를 읽기 전용으로 확인했다.
- 순차 질의는 대상 세션과 원장이 이미 일치해야 한다. 기존 결속을 유지한 채 사본을 검증·정리하고, 동일 문서에서 빈 입력과 소유권을 재확인한 뒤 결속한다. 정리 요청 실패나 재입력 시 재결속은 0회여야 한다. 일반 검토는 같은 작업공간의 직전 Run이 완료됐고 동일 지문의 저장·ACK가 있으면 COMPOSER_SOURCE_AMBIGUOUS로 거절한다. 대상 Turn은 문서와 대응하는 근거가 있을 때만 기록한다.
- 정리 전에는 같은 작업공간의 허용된 Run에서 유일한 저장·ACK 사본을 찾고, 문서 처음부터 편집을 관측한 ChatGPT 콘텐츠 스크립트의 보호 상태와 지문을 확인한다. 기존 문서에 감시가 없으면 `COMPOSER_EDIT_HISTORY_UNCONFIRMED`로 보존한다. 일반 검토 정리의 의도와 결과는 컨트롤러 데이터의 `diagnostics/composer-recovery.jsonl`에 남고, 순차 질의의 정리 증거는 기존 Run 원장을 사용한다. 탭을 다시 준비한 뒤 별도로 전송 여부를 확인한다.
- 격리 재현은 아래 명령을 사용한다. 기준 소유권 회귀 103건과 수정 후 Windows 호스트 순차 회귀 202건이 통과했다. 샌드박스는 진단 파일 잠금의 하드 링크를 EPERM으로 거절했으므로 호스트에서 테스트용 임시 서버로 재실행했다. `npm run lint`, `npm run typecheck`, `npm run architecture:check`, `npm run providers:check`와 `git diff --check`도 통과했다. 운영 브라우저 정리·전송 성공은 별도 확인 대상이다.

```powershell
node --test --test-concurrency=1 tests/composer-guarded-send.test.js tests/preparation-stale-tab-integration.test.js tests/preparation-tab-ownership.test.js tests/plain-start-tab.test.js tests/plain-sequential-draft-copy-recovery.test.js tests/independent-review-scope.test.js tests/independent-review-followup.test.js tests/query-detached-review.test.js tests/fresh-review-composer.test.js tests/protected-composer-diagnostics.test.js tests/selector-diagnostics-http.test.js tests/server-sequential-query-preflight.contract.test.js tests/plain-run-history.test.js tests/extension-build-id.test.js tests/provider-catalog-build.test.js
```

- 1171dec / 0.2.124에서 [작성창 복구 API](src/dashboard-routes.js:323)는 `clear-verified-unsent`와 `clear-verified-review-copy`로 나뉜다. `rg -n 'verifyUnsentPlainDraft|verifyCopiedPlainDraft|verifyOnly' src/plain-run-history.js src/dashboard-routes.js`로 허용 조건을 확인한다. 인증 GET `/api/selector-diagnostics?tabId=…&documentId=…&protectedRead=1`에서 metrics.editable의 SHA-256과 UTF-8 길이를 대조한다. 사본 전용 `POST /api/composer/clear-verified-review-copy`에 runId·turnId·tabId·documentId와 `verifyOnly:true`를 보내면 내용 삭제 전에 공식 소유권 연결 검사를 수행한다. 문서 결속까지 하는 요청이므로 활성 전달과 소유 대상을 먼저 대조한다. 성공은 verified·sessionReady와 탭·문서 일치다. 1171dec F02의 무첨부 후보는 원문 지문 일치 후 HTTP 409 PREPARATION_TAB_OWNERSHIP_BIND_FAILED였다. 준비 원장 documentId가 없는 상태와 [관리 탭 인계 요건](extension/runtime/preparation-tab-ownership.js:287)을 확인했다. 정확한 실패 세부 코드는 미관측이다. [비민감 비교 기록](workflow-evidence/hierarchy-1171dec/composer-verification.json).

- **빈 작성창**은 0바이트 지문과 무첨부 상태를 확인한다. `EMPTY_QUERY_DOCUMENT_REVERIFIED`는 빈 문서 재확인만 증명한다.
- **초안 출처**는 역할 조합으로 추정하지 않는다. 같은 작업공간의 현재 Run 또는 직전 완료 Run에서 전송·저장 영수증·ACK가 확인된 요청 중 편집 영역의 SHA-256과 UTF-8 바이트 수가 일치하는 출처가 정확히 하나여야 한다.
- **정리 권한**은 대상에서 별도로 확인한다. 제품이 현재 세션의 Bridge 소유권, 창·탭·문서, 미전송 상태, 충돌하는 미확정 전달 부재, 무첨부·유휴와 지문 일치를 재검증한 경우에만 자동 정리한다. 출처 중복·사용자 편집·소유권 불명 등 검증 실패 시 원본을 보존한다.
- **복구 증거**는 `ACKNOWLEDGED_PROMPT_COPY_CLEARED`의 출처 Run·역할·Turn과 대상 역할·Turn·탭·문서를 대조한다. 정리 이후 전송·저장·ACK는 별도로 확인한다.

## Bridge 협업

- 1171dec·0.2.124에서 독립 응답 두 건을 ACK한 다음 Critic 교차 검토가 BINDING에서 실패하면 [교차 입력 검증](src/plain-run-history.js)의 `readPlainCrossReviewSource`를 먼저 읽는다. H03-F02는 전송 전 실패였지만 expectedDiff·coverageContractSha256이 없고 후속 TAB_CLEANUP이 있어 검증 결과가 null이었다. 원본을 유지하고 해당 체크포인트를 사용할 수 없는 것으로 기록했다. `rg -n 'readPlainCrossReviewSource|readReusablePlainDiff|diffMode !== undefined' src/plain-routes.js src/plain-run-history.js`로 확인한다. 같은 diff 전체를 공식 재사용할 때 sourceRunId와 일치하는 expectedDiffBytes·expectedDiffSha256·coverageContract를 제공한다. diffMode:reuse는 sourceFiles에 의한 부분 재사용 경로여서 sourceFiles가 빠지면 400 INVALID_PLAIN_DIFF_SOURCE다. H03-F02d에서 DIFF_REUSED와 독립 Critic 저장·ACK까지 확인했다. Judge 전송 직전 DOCUMENT_NOT_FOCUSED는 별도로 남았다. [실행별 증거](workflow-evidence/hierarchy-1171dec/H03-F02-check.json).

- 1171dec, 0.2.124에서 탭 사전검사 200 뒤 장시간 Worker 준비 중 포커스가 바뀌면 실제 역할 연결이 `PLAIN_START_TAB_NOT_FOCUSED`로 실패할 수 있다. `rg -n 'waitForFocusedPlainStartTab|PLAIN_START_TAB_NOT_FOCUSED' src/plain-review-preflight.js`와 해당 Run의 transcript를 대조한다. H02 최초 Run에는 Worker 저장과 Critic TURN_FAILED만 있고 DISPATCH_PENDING이 없었다. 저장된 입력을 확인하고 소유자 대조 후 새 freshOnly 탭으로 다시 preflight하고 격리 Worker가 원문만 복사했다. [H02 역할 영수증](workflow-evidence/hierarchy-1171dec/H02r-proof.json)에서 두 대화의 입력 일치와 저장·ACK 세 쌍, COMPLETED·VERIFIED를 확인했다. 최초 포커스 전환 주체는 미확정이다.

- 1171dec의 H01에서 `GET /api/delivery-review`에 소유자 인자가 없으면 인증 후 503 DELIVERY_INSPECTION_UNAVAILABLE였다. `src/orchestration/delivery-ownership.js:17`은 currentDeliveryId, sessionId, runId, conversationUrl을 요구한다. 인증된 selector의 해당 scope와 해당 Run 원장의 저장 URL을 대조해 같은 GET에 네 필드를 제공하면 200 MATCHED와 otherActiveDeliveries를 확인할 수 있었다. 소유자 셋이 동일하고 목록 잘림 없이 current가 비어 있을 때 공식 freshOnly 역할 탭과 preflight를 통과했다. 전송 성공 기준은 [H01 기록](workflow-evidence/hierarchy-1171dec/H01-proof.json)의 독립 대화 두 개, 동일 첨부, 저장·ACK 세 쌍 및 VERIFIED다.
- H01a에서 Critic ACK 뒤 Judge의 BIND 단계가 DELIVERY_RECOVERY_MISMATCH로 종료됐다. `rg -n 'readInitialJudgeRecovery|readAcknowledgedCriticCheckpoint' src/plain-run-history.js`로 복구 조건을 확인한다. 1171dec에서 이 경우는 두 체크포인트의 허용 조건 밖이다. Run별 transcript에서 Judge의 TURN_FAILED와 DISPATCH_PENDING 부재를 대조한다. 원인은 미확정이며 해당 역할의 전송·응답으로 집계하지 않는다.

- 0.2.124 (1171dec) 독립 구조 검토는 `POST /api/plain-worker-loop`에서 `reviewerOrder:"CRITIC_INDEPENDENT_FIRST"`와 `independentOnly:false`를 사용한다. 두 독립 응답의 저장과 ACK 뒤 Critic 교차 검토까지 확인한다. `plain-sequential-query`는 Judge 입력에 Critic 답변을 포함한다. `rg -n 'independentOpening|criticIndependentFirst' src/orchestration/plain-role-loop.js`와 `rg -n 'rolePrompt|CRITIC.response' src/orchestration/plain-sequential-query.js`로 구분한다. 일반 검토에 TODO 전용 requestId를 붙이면 400 INVALID_PLAIN_REQUEST_ID다.
- 독립 검토용 Worker가 생성한 소스 발췌의 경로와 본문은 전송 전에 [오염 검사](src/orchestration/blind-input.js)를 함께 통과해야 한다. 1171dec에서 `hierarchy-evidence/`와 최상위 문서 목록이 포함된 입력은 BLIND_INPUT_UNSAFE로 거절됐다. `node --test tests/blind-input.test.js`로 검사 계약을 확인한다. 새 자료는 제품 진입점 원문과 출처만 포함하고 기존 평가나 운영 기록을 제외한다. 실패한 Run의 transcript에서 Worker 단독 기록과 웹 미전송을 확인한 뒤 새 요청을 구분한다.

- H04-F02는 Windows Node v22.14.0에서 저장소 루트의 `node workflow-evidence/hierarchy-1171dec/H04-F02-replay.mjs`로 재현한다. Git과 tar가 필요하다. `1171dec`를 새 폴더에 추출하고 manifest와 계측 코드의 지문을 확인한다. 성공 기준은 14/14 통과와 관측 대조 일치다. T03은 별도 Run이고 T03b는 같은 어댑터의 다음 제출이다. SQLite 저장은 쓰기 전후의 BEGIN/ROLLBACK 검사와 구분해 COMMIT과 행 수를 확인한다. [시험 근거](workflow-evidence/hierarchy-1171dec/H04-F02.md). 실제 외부 shim 계약은 미확정이다.
- Generic Registry 경로는 adapter 생성 때 process를 한 번 spawn한다. service `start()`와 wrapper `submitTurn()`의 내부 `start()`는 각각 session 초기화와 session persistence 앞에 놓여 호출 수는 두 번이지만 process는 하나다. 격리 제거 실험에서 내부 호출을 없애고 `externalSessionId` persistence를 남겨도 정상 후보가 생성됐다. thread persistence 자체를 생략하면 후보가 생겨도 `workerThread` 귀속이 빠졌다. 제거 검토는 provider-specific 책임을 유지하며 진행하고 Codex 공통 start 경로를 바꾸지 않는다.
- 0.2.131에서 Worker 진행 표시가 남으면 인증 상태의 Turn을 DB Run 단계, processState, 서버 자식 프로세스와 대조한다. `projectWorkerRuntime`은 취소된 Run에도 workerTurnId가 남으면 ACTIVE를 표시할 수 있다. [H04-F02 두 시점 대조](workflow-evidence/hierarchy-1171dec/H04-F02.md)에서 취소된 Turn과 열린 DISCUSSING 준비 1건을 구분했다. 준비의 대상·연결 전달과 실제 실행 작업을 각각 확인한다. `webOperationBusy`는 준비 작업 수 등도 검사한다. 기존 준비를 종료하거나 전환하지 않는다. 재개 직전 서버 PID·경로·빌드, DB·workspace, 인증 확장 identity와 대상 및 보호 전달을 다시 대조하고 공식 사전검사를 따른다. 충돌이나 미확정 사항이 있으면 해당 전송만 보류한다.

- 0.2.132부터 ChatGPT 순차 Query는 원본 입력을 보존하고 CRLF 및 단독 CR을 LF로 바꾼 전송 문자열을 확정한다. 새 역할은 원문과 전송 지문을 함께 기록한다. 구버전의 복구 기대값은 당시 작성창 변환으로 계산한다. 관측 결과에는 추가 변환을 하지 않는다. DOM 본문이 일치하지 않으면 안정 사용자 ID, 렌더링 전후 일치, 제공자 복사 원문의 정확한 SHA-256·UTF-8 길이를 검증한다. 기존 인접성·완료·저장·ACK 검사는 유지한다.
- 저장소 루트에서 `node --experimental-sqlite --test tests/plain-sequential-query-response-recovery.test.js tests/query-same-turn-retry.test.js tests/content-lifecycle.test.js`로 85건을 확인했다. [19개 파일 회귀](workflow-evidence/hierarchy-1171dec/H04-F02-0132-final.tap)는 258건 통과했고 두 집합은 중복된다. `node --experimental-sqlite workflow-evidence/hierarchy-1171dec/H04-F02-0132-golden.mjs`는 배포 전과 동일한 로컬 원장 두 건이 필요하다. 모의 복사는 전송 기준과 정확히 일치해야 하며 변경된 값은 거절해야 한다. [인계와 한계](BRIDGE_TROUBLESHOOTING.md#2026-12-28-h04-f02-교차-본문-귀속-불일치).
- H04-F02 독립 Critic·Judge는 저장·ACK됐다. 0.2.132 build-d78933e320ca81de37397107218740d95762f4885949254c73589632f610297b에서 기존 Critic Turn 복구를 한 번 호출했다. 원장 원문 135051바이트와 서버 코드가 계산한 wire 문자열 133741바이트를 구분한다. 확장 오류는 QUERY_PROMPT_COPY_UNCONFIRMED다. 실제 copy 호출 여부와 반환 지문은 지원 영수증에 없다. [전용 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0132-resume-live.jsonl), [진단](workflow-evidence/hierarchy-1171dec/H04-F02-0132-diagnostics.json), [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0132-postflight.json)를 참조한다. 이 상태에서 Judge나 추가 Critic 전송을 시작하지 말고 기존 요청에 새 응답 귀속 근거가 생겼는지 원장으로 확인한다. 전송이 이미 시작된 Turn을 새 요청으로 재전송하지 않는다.
- 0.2.132 H04-F02의 [수동 복사 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0132-manual-copy.json)에서 기존 사용자 메시지 복사 후 오프라인 text/plain 붙여넣기는 146930바이트였다. 같은 메시지의 wire는 133741바이트, DOM은 130852바이트다. 원문 검증 시 세 지문을 구분한다. 수동 복사 결과로 확장 호출 성공이나 응답 귀속을 인정하지 않는다. [상세](BRIDGE_TROUBLESHOOTING.md#h04-copy-check) 저장소 루트에서는 `node workflow-evidence/hierarchy-1171dec/H04-F02-0132-verify-manual.mjs H04-private/wire.txt`, 압축 해제 루트에서는 `node workflow-evidence/hierarchy-1171dec/H04-F02-0132-verify-manual.mjs wire.txt`로 수동 복사 지문 재현을 확인한다. 성공 기준은 2637줄 차이, 146930바이트, 측정 SHA-256 전체 일치다. 이 구현은 제공된 규칙표에 기반한다. 한 입력의 일치만으로 다른 입력의 변환이나 응답 귀속을 판정하지 않는다.

#### ChatGPT 순차 Query의 본문 차이를 파일럿이 검토하는 절차

0.2.135 수정 ea520ca, 관리 런처 VERIFIED, PID 17712. 재개 전 node scripts/sync-provider-catalog.mjs --check-published 및 node workflow-evidence/hierarchy-1171dec/H04-F02-0135-verify.mjs check 로 확인한다. 배포 전후 Run·이벤트 지문, Critic 응답·ACK와 보호 4건이 일치했다. 복원된 Critic 대화 탭의 수신기는 응답하지 않았으며 창 식별용 주소와 창은 일치했다. Judge 새 문서의 수신기·전송은 별도 검증 대상이다. [0.2.135 Judge 재개 절차](workflow-evidence/hierarchy-1171dec/H04-F02-0135-resume.md)만 사용한다.

**0.2.135 공식 배포 · Judge 창 선택** — node --test tests/query-judge-window.test.js 로 재현한다. 새 Judge 및 기존 PREPARING에서 원래 창이 사라진 경우 같은 Run의 저장 영수증과 확장 Critic ACK를 대조한 뒤 Critic 창에 새 탭을 만든다. 기존 창이 유효하면 유지한다. 기존 문서·초안·재전송 시도에는 대체 창을 적용하지 않는다. 성공 시 ROLE_WINDOW_SELECTED에 ACKNOWLEDGED_CRITIC과 이전·현재 창이 남는다. 확인 후에도 역할별 전송 직전 검사를 수행한다. H04는 기존 Critic ACK를 보존한다. 아래 0.2.134 실행 스크립트를 다시 호출하지 않는다. [창 선택 회귀](BRIDGE_TROUBLESHOOTING.md#judge-window-recovery)

0.2.135 H04 운영에서는 첫 resume HTTP 202만으로 Judge 전송을 집계하지 않았다. `ROLE_WINDOW_SELECTED`, 기존 Judge Turn의 `ROLE_DOCUMENT_BOUND`, `TAB_PREFLIGHT_CONFIRMED`와 실제 `UI_SEND_ATTEMPT_CONFIRMED`를 각각 확인한다. 실제 전송 뒤 `PLAIN_PROMPT_MISMATCH` 및 `STARTED_UNCONFIRMED`가 있으면 전송을 반복하지 않는다. 동일 Run의 SUBMITTING 응답 확인 resume는 활성 delivery·기존 Turn·전송 1회를 사전 확인하고 한 번만 호출하며, 이 분기는 response inspection만 하고 새 submit은 하지 않는다. 이후에도 `RESPONSE_RECHECK_UNAVAILABLE`이면 메시지 DOM 검사를 한 번 읽기 전용으로 수행한다. `TAB_NOT_FOUND / NO_MATCHING_CONVERSATION_TAB`은 응답 부재 증명이 아니다. 새 동일 메시지 ID와 인접 assistant 또는 완료 영수증을 지원 경로에서 얻기 전까지 같은 복구 요청을 반복하지 않고 원장·소유권을 보존한다. [실측](workflow-evidence/hierarchy-1171dec/H04-F02-0135-outcome.json)

0.2.135 후속 읽기 검증. selector-diagnostics의 Judge 탭·창·문서 및 현재 Delivery 소유권과 전송 사용자 ID를 대조하고 해당 탭의 실제 대화 URL을 GET /api/message-dom-inspection의 conversationUrl에 지정했다. runId, controllerMessageId=Judge Turn, inspectControls=1로 탭을 고정해 200 FOUND를 확인했다. [결과](workflow-evidence/hierarchy-1171dec/H04-F02-0135-judge-route.json)는 사용자 ID 일치, bodyMatch=false, NO_ADJACENT_ASSISTANT_IN_DOM이다. 완료나 응답 부재의 증거로 쓰지 않는다. 0.2.135에서 Run 복제본과 모의 어댑터로 검사하면 당시 대화 2개에서 refreshCompleted만, Judge 탭만 주입한 대조군에서 recoverQuery를 선택했다. 실제 Judge QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED 0건과 일치한다.

**0.2.135 이후 로컬 수정, 미배포**. 기존 사용자 메시지가 있는 ChatGPT 대화가 필요하다. Critic만 남아 있으면 QUERY_RECOVERY_TARGET_MISSING에서 멈춘다. 새 질의를 보내거나 다른 탭을 닫지 않는다. 기존 Judge 대화를 다시 열었을 때 원장과 현재 Delivery의 Run·세션·Turn, 선택 창·탭·문서·프레임, 사용자 ID 및 본문, 응답 귀속을 차례로 확인한다. NEEDS_REBIND에서 일부 식별자만 소실된 경우 중단한다. 사용자만 보이면 명시적 inspect-prompt로 불일치 원문을 검토할 수 있지만 인접 응답 없이 복구·ACK할 수 없다. 재현은 `node --test tests/query-recovery-target.test.js tests/plain-sequential-query-response-recovery.test.js tests/extension-query-response-recovery.test.js tests/content-lifecycle.test.js tests/message-dom-inspection.test.js`. [검증 범위와 남은 조건](BRIDGE_TROUBLESHOOTING.md#judge-detached-root).


**0.2.134 H04-F02 실제 재개 결과** — 공식 resume 1회에서 기존 Critic의 승인 적용·귀속·저장·ACK가 확인됐다. Judge 준비는 BROWSER_SCOPE_UNCONFIRMED로 중단됐다. 기존 창 ID와 현재 대화 창 ID가 달랐으며 정확한 내부 실패 조건은 기록되지 않았다. [실행](workflow-evidence/hierarchy-1171dec/H04-F02-0134-live.jsonl) · [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0134-postflight.json) · [실패 경계](workflow-evidence/hierarchy-1171dec/H04-F02-0134-outcome.json). resume은 반복하지 않는다. 읽기 전용 상태 조회는 node workflow-evidence/hierarchy-1171dec/H04-F02-0134-live.mjs poll 로 한다.
- 0.2.134 Judge 창 선택 격리 대조. 저장소 루트에서 node --input-type=module로 extension/runtime/conversation-bootstrap.js의 createConversationBootstrapTab에 createFresh=true, 정상 창 132560137 하나와 일치하는 모의 탭 목록을 제공한다. windowId=132559268이면 BEFORE_CREATE에서 BROWSER_SCOPE_UNCONFIRMED, rootCount=0, 생성 호출 0회다. windowId만 132560137로 바꾸면 모의 tabs.create에 1회 도달한다. 실제 Chrome 전체 창 목록과 당시 실패 분기는 미확정이다. 기존 preferredWindowId가 null이 아니면 plain-sequential-query.js에서 복구된 Critic 창으로 갱신되지 않는다. 단순 resume은 동일한 옛 창을 요청한다.

**0.2.134 운영 기준** — 같은 Turn의 기존 승인이 대화 경로·사용자와 인접 응답 쌍·사용자 본문 지문에 연결돼 있으면 inspect-prompt와 resume이 동일한 APPROVED_TURN_DOM 검사를 사용한다. inspect-prompt는 requestId, role, turnId로 호출하며 verifiedReview.source와 reviewId를 확인한다. 이때 사용자 메시지를 다시 복사하지 않는다. 기존 APPROVED 상태에서 증거가 빠졌다면 검사 실패를 승인으로 취급하지 않는다. 다른 Turn의 PAIR에는 이 검증 자료가 전파되지 않는다. 대화나 본문이 바뀌면 기존 승인을 넓히지 않는다.

H04는 [전환 전 증거](workflow-evidence/hierarchy-1171dec/H04-F02-0134-attach.json)와 [운영 검증](workflow-evidence/hierarchy-1171dec/H04-F02-0134-verify.json)을 확인한다. 재개 전 읽기 전용 대조는 node workflow-evidence/hierarchy-1171dec/H04-F02-0134-verify.mjs check 이다. attach와 verify는 이미 실행했다. [재개 절차](workflow-evidence/hierarchy-1171dec/H04-F02-0134-resume.md)를 사용한다. 아래 0.2.133 복구 명령은 재실행하지 않는다.

- 승인 이후 기존 H04-F02 Run의 공식 resume은 1회 실행됐다. HTTP 202 이후 확장은 QUERY_PROMPT_COPY_UNCONFIRMED를 반환했다. 보호 4건의 문서·프레임까지 일치했고 Critic 추가 전송은 없었다. [사후 진단](workflow-evidence/hierarchy-1171dec/H04-F02-0133-postflight.json)과 [실행 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.jsonl)을 참조한다. 동일 resume은 반복하지 않는다.
- 0.2.133 사후 기록에서 원래 탭 132559840과 재기동 후 유일한 대화 탭 132560138이 다르다. 해당 탭 목록과 승인 상태를 inspectPromptOnly에 주입한 격리 재현에서 QUERY_INSPECTION_INVALID, 검사 대상 조회 0회였다. 서버는 binding.tabId, 확장 검사 분기는 priorTabId를 요구한다. resume의 고유 대화 탐색과 조건이 다르며 이 결과로 실제 resume의 복사 실패 원인을 확정하지 않는다. node --test --test-name-pattern="pilot review" tests/extension-query-response-recovery.test.js 1건은 복사 성공을 모의한다. 실제 복사 실패는 검증하지 않는다.
- 서버가 꺼진 경우 보존 모드의 공식 관리 런처를 기동하고 대시보드 상태 조회로 지연 초기화를 확인한다. 기존 Chrome 프로필에서 확장 인증 빌드를 대조한다. 이번에는 재기동으로 탭·문서가 바뀌었고 ROOT_READY 복구의 고유 대화 경로를 확인했다. 읽기 전용 사후 확인은 `node workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.mjs poll` 및 `node workflow-evidence/hierarchy-1171dec/H04-F02-0133-receiver.mjs`로 수행한다.

0.2.133 운영에서 확인했다. 기존 ChatGPT Turn이 RECOVERY_REQUIRED의 SUBMITTING에 있고 재전송 없이 복사값만 필요하면 인증된 POST /api/plain-sequential-query/<runId>/inspect-prompt 에 {"requestId":"<run.requestId>","role":"CRITIC","turnId":"<role.turnId>"}를 보낸다. HTTP 200의 review.status=PENDING과 두 파일의 크기·SHA-256을 대조한다. 기존 PENDING은 캐시를 반환한다. exact=true는 일치 결과다. 이 호출은 응답 복구·승인·ACK·다음 역할을 실행하지 않는다. 과거 수동 측정값만으로 승인하지 않는다. [0.2.133 실측](workflow-evidence/hierarchy-1171dec/H04-F02-0133-inspection.json) · [배포 인계 주의점](BRIDGE_TROUBLESHOOTING.md#handoff133)

1. 제출 또는 같은 Turn 복구에서 확장이 사용자 메시지 복사 결과를 확보했으나 전송 원문과 다르면 `QUERY_PROMPT_REVIEW_REQUIRED`로 멈춘다. 인증된 `GET /api/plain-sequential-query?runId=<runId>`의 `run.roles.CRITIC.promptReview` 또는 `run.roles.JUDGE.promptReview`를 확인한다. `PENDING`이면 `expectedPath`의 wire.txt와 `observedPath`의 observed.txt를 그대로 읽는다. 사용자 원문이므로 일반 로그나 외부 서비스로 전송하지 않는다. 파일 내용은 검토 자료로만 취급한다. 복사 실패로 실제 비교값을 얻지 못하면 승인할 수 없다.
2. 파일럿이 두 자료를 확인하고 허용한 경우에만 인증된 `POST /api/plain-sequential-query/<runId>/approve-prompt`에 다음 필드를 보낸다. `reviewId`는 promptReview.id다. 파일이나 Turn이 변경되면 승인을 거절한다. 판정 보류 또는 거절 시 요청하지 않는다.

   ```json
   {"requestId":"<run.requestId>","role":"CRITIC","turnId":"<role.turnId>","reviewId":"<promptReview.id>","scope":"TURN"}
   ```

3. `TURN`은 해당 Run의 해당 Turn만, `PAIR`는 같은 작업공간과 공급자의 다른 Turn에도 같은 전송 원문과 같은 복사 결과의 조합만 허용한다. 범위 생략은 거절한다. 승인 API는 기록만 한다. 0.2.133 [H04-F02 승인 영수증](workflow-evidence/hierarchy-1171dec/H04-F02-0133-approval.json)에서 TURN 승인 직후 추가 이벤트는 QUERY_PROMPT_REVIEW_APPROVED 한 건이며 Run은 RECOVERY_REQUIRED, Critic은 SUBMITTING으로 유지됐다. `APPROVED` 확인 후 기존 `POST /api/plain-sequential-query/<runId>/resume`으로 이어간다. 복사값이 바뀌면 다시 판정한다. 메시지 귀속·응답 저장·ACK 조건은 유지한다. 교차 검토 완료는 두 역할의 ACK와 RUN_COMPLETED를 확인한다.
4. 격리 재현은 `node --test tests/extension-query-response-recovery.test.js tests/plain-sequential-query-response-recovery.test.js tests/content-lifecycle.test.js tests/query-same-turn-retry.test.js tests/message-dom-inspection.test.js tests/plain-sequential-draft-copy-recovery.test.js`와 `node scripts/verify-x4-prompt.mjs`로 수행한다. 실제 브라우저의 복사 결과와 운영 배포는 이 시험에 포함되지 않는다.

- 0.2.138 작업 트리에서 ChatGPT 복구는 원장의 안정 사용자 ID가 유일하고 같은 턴의 다음 응답도 유일할 때만 후속 대화가 있는 문서를 허용한다. 복사 전후 선택이 달라지면 중단한다. 여러 쌍이 있는 재로드 검사에는 확장에 저장된 사용자 ID가 필요하다. 분리된 NEEDS_REBIND 소유권 검사는 별도다. `node --test tests/query-judge-dom-ack.test.mjs tests/extension-query-response-recovery.test.js tests/live-update.test.js`로 중복·누락·교체·다른 턴 거절을 확인한다. [실물 DOM 격리 재생](BRIDGE_TROUBLESHOOTING.md#judge-four-rows)은 운영 ACK가 아니다. 조사 대화는 별도로 유지한다.
- 0.2.132 골든셋을 재검사할 때 `node workflow-evidence/hierarchy-1171dec/H04-F02-0132-golden.mjs`는 배포 전 원장 전체를 고정한 시험임에 유의한다. H04 복구 시도 후 17행에서 중단된다. 원장 보존 대조와 별도로 고정 입력·실측 반환 지문을 사용해 [복구 분기 대조](BRIDGE_TROUBLESHOOTING.md#h04-copy-replay)를 수행한다.
- 재현 기록의 전용 명령은 `node workflow-evidence/hierarchy-1171dec/H04-F02-0132-resume.mjs preflight` 및 `node workflow-evidence/hierarchy-1171dec/H04-F02-0132-resume.mjs resume`다. resume는 같은 Run에 한 번만 보낸다. 완료 기준은 기존 Critic 메시지 ID 귀속, wire 지문 또는 검증된 provider copy, 응답 원문 저장·ACK, 순차 Judge 저장·ACK와 RUN_COMPLETED다. 이 H04-F02의 resume는 이미 실행됐고 결과가 실패이므로 같은 명령을 재실행하지 않는다. 사후 기록은 `H04-F02-0132-postflight.json`, 보호 4건 전체 지문 대조는 `H04-F02-0132-protected-owner-compare.json`이다.
- 실제 검토는 Bridge의 역할별 대화로 진행한다. 필수 안전 검사를 통과하면 전체 자료 수집을 기다리지 말고, 검토자가 판단할 수 있는 첫 자료를 보낸다.
- Worker는 실행, 관측, 전달, 기록을 맡는다. 허용된 범위에서 기술적 장애를 해결한다. 문제 여부, 심각도, 우선순위, 개선안은 Judge와 Critic의 실제 답변에 근거해 기록한다.
- Judge는 요구사항과 실제 동작을 대조한다. Critic은 독립적으로 반례와 누락을 검토한다. 의견이 갈리면 근거를 나란히 남기고, 판단에 필요한 자료를 추가로 제공한다.
- 같은 맥락의 자료와 질문은 묶어서 전달한다. 추가 요청이나 새 증거가 있을 때 해당 부분만 이어 보낸다. 충분한 답변을 받았으면 형식적인 재질문을 생략한다.
- 역할별 TODO와 실제 전송·응답·저장·ACK를 같은 실행과 대화 차례에 연결한다. 이전 답변을 재사용하거나 미수신 의견을 대신 작성하지 않는다.

## 도구와 진행 관리

- 상태 조회와 반복 수집에는 공식 진단, 원장, 로그를 우선한다. 화면은 프로젝트가 지정한 브라우저에서 확인한다. 데스크톱 조작은 그 환경에서만 가능한 작업에 한정한다.
- 문제가 생긴 단계만 진단한다. 조건이 바뀌면 해당 단계부터 재확인하고, 정상화되면 즉시 협업으로 돌아간다. 안전 검사나 인증을 우회하지 않는다.
- 중간 보고는 진행에 영향을 주는 차단점이나 사용자 승인이 필요한 경우로 제한한다. 반복 작업은 실행 기록으로 남긴다.
- 장시간 작업은 백그라운드에서 실행하고 완료 신호를 우선 사용한다. 점검이 필요하면 합의한 간격을 따른다. 프로세스 종료만으로 성공을 판정하지 않는다.

## GUI 자체 감사의 격리 UI 재검증 (2026-12-21)

현재 checkout GUI 화면과 합성 API 상태를 검증할 때는 `workflow-evidence/gui-self-audit-resume/` 산출물의 진행 원장을 우선 읽고, 지정된 baseline/HEAD를 확인한다. 현재 재개 시 확인 버전은 `67f6ae05f1dde7c38b1882db518a6e869a4b20e5`다.

### 실행

저장소 root에서 PowerShell로 실행한다. 이 probe들은 임시 isolated server/DB와 fixture route를 사용하고 extension/provider/운영 ledger/기존 Delivery를 연결하지 않는다.

```powershell
Push-Location workflow-evidence/gui-self-audit-resume/ui-runtime-rerun
node ui-probe.mjs
node history-probe.mjs
node review-tab-probe.mjs
Pop-Location
```

- `ui-probe.mjs`: dashboard readiness를 기다린 뒤 search button→Enter→Escape 및 alternate control→Ctrl+K→Escape 포커스 경로를 관측한다. `/api/plain-worker-loop` GET fixture가 실제 select change → `refreshPlainWorker` → `showPlainWorker` 경로를 통과해 18-turn summary를 렌더한다. CSP console violations, computed white-space와 320/390/768/820/1440 document/Timeline geometry를 `ui-probe-result.json`에 저장한다. 성공 기준은 route fixture가 선택되고 마지막 `turn-17`이 출력에 있으며, 5폭 overflow가 별도로 측정되는 것이다. 이 fixture는 production receipt/ACK 증거가 아니다.
- `history-probe.mjs`: 기존 `createUiScenarioFixture`의 state route를 사용한다. 2개 합성 Run을 화면에 렌더하고 부분검색, CLOSED+검색, clear의 표시 목록과 count를 대조한다. 성공 기준은 1/2, 1/2, clear 뒤 2/2, pageErrors 0, mutation 0이다. fixture route는 durable production history와 동일시하지 않는다.
- `review-tab-probe.mjs`: `/api/selector-diagnostics`와 `/api/plain-worker-loop/tab-preflight`를 합성 route로 제공하고 같은 선택 후보를 320/390/768/820/1440px에서 잰 뒤 390px에서 선택/확인한다. 관측 결과는 320px document overflow 53 및 select right=360.5 (viewport 밖), 390/768/820/1440px overflow 0, 390px preflight 상태 확인됨, pageErrors 0이다. `studioExplorerWidth`/`studioInspectorWidth`도 320px에서 right≈411.7로 나와 원인 분리는 후속이다. 따라서 procedure 자체 성공 기준은 각 폭 실제 수치와 control bounds를 기록하는 것이며, 다섯 폭을 무조건 PASS로 처리하지 않는다. 실제 extension/browser tab 상태를 증명하지 않는다.
- 0.2.122에서 UI preflight 통과 후 Run 시작이 거절되면 동일 시점의 내부 진단 snapshot으로 `verifyPlainStartTab`과 `verifyPlainStartTabs`를 순서대로 호출해 `failedChecks`를 비교한다. 공개 selector 응답에 extensionBusy가 없으면 임의로 false를 넣지 않는다. 인증된 Delivery Review로 대조한다. 실제 재현에서 단일 검사는 통과했으나 역할 검사는 `PLAIN_START_TAB_OWNERSHIP_NOT_READY [windowId]`였다. extension/runtime/tab-diagnostics.js의 tabs 항목에 창 ID가 빠지고 preparationTabs에만 있었다. Chrome에서 독립 관측한 창 ID로 일치 시 통과·불일치 시 거부를 확인할 것. owner 값을 복사하거나 Claude 미결을 해제하지 않는다.
- 0.2.122 소스 수정본 `build-f63d455e…`부터 Chrome 탭의 두 관측값으로 창 번호를 확인한다. `POST /api/plain-worker-loop/tab-preflight` 요청에는 tabId, documentId와 첫 검토 role(CRITIC 또는 JUDGE)이 필요하다. 이전 대시보드는 새로고침한다. 포커스 전후와 Run 접수 시 같은 역할·창·문서 소유 검사를 적용한다. 역할 누락은 400, 다른 역할 또는 창 불일치는 409, 일치하는 준비 탭은 200이어야 한다. 재현은 `node --experimental-sqlite --test --experimental-test-isolation=none tests/independent-review-scope.test.js tests/plain-start-tab.test.js tests/selector-diagnostics-http.test.js`로 한다. 격리 회귀 결과이며 운영 설치와 실제 Run은 별도로 확인한다.
- 운영 0.2.123 배포 확인(2026-12-23). `npm.cmd run providers:sync -- --release=0.2.123` 후 PID 19520→15664, 양쪽 버전 0.2.123, build-8ba621bd…와 새 boot ID, release.runtimeReady=true, Claude scope 동일 확인. 재사용 탭은 restore-review-tab-receiver 200 후에도 문서 ID가 owner와 달랐다. 이 경우 이전 문서로 요청하지 않는다. prepare-review-tab(role=CRITIC, freshOnly=true) → 반환된 tabId·documentId로 tab-preflight(role=CRITIC) 모두 HTTP 200 verified=true, scope 불변을 확인했다. webRuntimeReady는 세션 준비 상태로 당시 false였다. Run 전송 검증과 구분한다.

### 해석과 known limit

인라인 `#plainWorkerTimeline` style은 CSP `style-src 'self'`에서 차단되고 현재 Chromium의 computed `white-space`가 normal이어서 role/turn 구분 개행이 접힌다. 긴 hash는 wrap되고 합성 18턴 상태 다섯 폭의 문서 overflow는 0이므로 이들을 별도 finding으로 둔다. 검색 dialog는 keyboard button activation과 alternate control 단축키 두 경로에서 Escape 뒤 focus를 해당 source로 복귀시킨다. 390px 한 짧은 reviewer 후보도 fixture 상태에서 선택 및 preflight response 표시가 가능하다.

mini probe가 exit 0으로 끝나도 diagnostics `agentReport.close`에서 Windows sandbox temp hard-link `EPERM`를 출력할 수 있다. 종료 경고와 화면 assertion 결과를 분리하고, 공식 전체 UI runner는 clean shutdown/exit 확인 전까지 PASS로 기록하지 않는다. diagnostics lock 코드를 수정해 오류를 가리지 않는다.

실제 운영 history, extension tab, delivery receipt/ACK, query_7de 상태와 ordinary Worker TODO→diff→rework→PASS는 이 procedure에서 확인되지 않는다. 범위 및 현재 재개 지점은 [진행 원장](./workflow-evidence/gui-self-audit-resume/AUDIT_PROGRESS.json)을 따른다.

## 실패와 종료

- Windows Node 22.14.0, `ab7cc97`의 316파일 게이트는 311개 파일 통과, 5개 파일에서 9건 실패했다. `workflow-evidence/gate-316-failures-review.zip`의 `evidence/full-gate.log`에서 HTTP 종료 5·7의 준비와 기동 합계는 17.10·17.85초, 검증 수명주기의 audit 완료는 10.12초였다. 검증 CLI 3건은 30초 전후에 종료됐고 중첩 ACK 실행은 15초 기한을 넘겼다. Judge 복구 조회의 `fetch failed`는 하위 원인 미상이다.
  후속 수정본은 HTTP 준비·기동, CLI 자식과 부모, 복구 저장과 중첩 ACK의 시간 예산을 구분한다. 복구 조회 실패 시 runId와 소켓 오류 코드를 확인한다. 재현 명령은 `node scripts/run-tests.mjs tests/plain-worker-loop-reviewer-forwarding.http.test.js tests/platform/code-history-http-closure.test.js tests/verification-command.test.js tests/verification-lifecycle.test.js tests/windows-diagnostics.test.mjs tests/source-checkout.test.mjs`이다. 중첩 호출을 포함해 6개 파일 모두 PASS, 종료 증거와 ACK 범위 일치, 복구 후 추가 구현 0건이 성공 기준이다. 수정 후 실행 결과는 미확인이다.

- Windows Node 22 장기 회귀는 별도 사본에서 Start-Process -WindowStyle Hidden으로 npm.cmd run verify:all -- --discovery-concurrency=1을 실행한다. dec0043 기반 실행 예시는 workflow-evidence/ci-repair/warning-run-20261222/run.ps1에 있다. status.txt의 PID·EXIT, heartbeat.txt의 30초 기록과 full.log의 실제 단계 진행을 함께 확인한다. RUNNING만 남았으면 PID와 로그 시각을 대조하고 종료 코드가 없으면 성공으로 처리하지 않는다.

- dec0043 기반 Windows·Linux 검증에서 전체 실행 90분(minimum 10분), 모든 단계의 예산, 개별 파일과 E2E 묶음의 예산 경과는 각각 VERIFICATION_BUDGET_EXCEEDED, STAGE_WARNING, FILE_WARNING으로 기록한다. GitHub 자체 러너 제한은 별개다. 단계·파일은 경고 뒤 해당 예산만큼 새 결과가 없으면 정지로 실패한다. 예정 파일의 새 FILE_RESULT 또는 새 TAP 번호만 진행으로 인정한다. 실패·영수증 누락·리소스 정리 실패는 계속 실패다. 개별 node:test 제한과 HTTP·ACK 등 동작 계약은 유지한다. [검증 이력](./BRIDGE_TROUBLESHOOTING.md#pr11-browser) 참조.

- 개별 순차 질의는 역할별 전송·저장·ACK의 Turn 귀속, 원문과 영수증 해시, `RUN_COMPLETED`와 최종 상태를 대조한다. 이전 오류가 남아 있어도 완료된 질의를 다시 보내지 않는다.
- 검토자가 요청한 추가 실험과 미검토 항목은 별도 후속 작업으로 남긴다. 개별 Run이 완료돼도 전체 검토의 완료 조건은 따로 확인한다.
- 최초 실패 지점을 로그와 실제 상태로 확인한다. 전송 결과가 불확실하면 저장 기록과 수신 확인을 대조하기 전까지 재전송하지 않는다.
- 허용 범위에서 원인을 해결하고 재검증한다. 해결할 수 없는 단계만 차단으로 기록하고 독립적인 작업은 계속한다.
- 외부 검토가 막히면 독립적으로 수집할 수 있는 사실과 증거를 확보한다. 답변을 받지 못한 항목은 미검토로 남긴다.
- 최종 결과에는 대상 버전, 수행한 작업, 확인 근거, 미검증 항목과 남은 판단을 구분해 기록한다. 요청된 형식으로 제출하고 추가 승인이 필요한 작업은 보류한다.


GUI responsive probe 후속 검증: 선택 후보 상태의 320px overflow 원인을 DOM-only A/B/A로 구분한다. #studioExplorerWidth/#studioInspectorWidth를 임시 숨겨도 overflow 53px가 유지되고, #plainStartReviewerTab에 임시 width/max-width:100% 적용 시 0px, 원복 시 53px 재현됐다. 따라서 이번 fixture의 직접 원인은 후보 select 고정 폭 sizing이며 workspace width inputs는 원인이 아니다. 이 실험은 진단용으로만 수행하고 source는 변경하지 않는다. 측정 원본은 [review-tab-390.json](./workflow-evidence/gui-self-audit-resume/04-worker-evidence/measurements/review-tab-390.json).


A/B/A 결과는 특정 요소의 기여를 보여주지만 source selector/cascade까지 단정하지 않는다. probe에 computed width/min-width/max-width, offset parent/containing block 폭, 적용 stylesheet rule을 기록해 324px 폭을 만드는 원본 선언을 추적한다. 기존 전역 select max-width:100% 선언이 있어도 실제 계산 폭이 324px였으므로, 선언 존재만으로 반응형 해결됐다고 판정하지 않는다.


### GUI 수평 원장 계산 (2026-12-21)
workflow-evidence/gui-self-audit-resume/03-current-gui/gui-inventory.csv는 10개 고정 필드를 가진 16개 구성요소 원본이다. 열 안의 쉼표는 CSV quoting으로 저장한다. 검증별 boolean은 horizontal-verification.json 각 component record에 두고, horizontal-counts.json과 AUDIT_PROGRESS.json 집계는 해당 16개 원본 record의 boolean에서 자동 생성한다. 상태 수를 수기로 더하지 않는다. UI 시나리오 종료 오류/viewport assertion은 각각 해당 GUI의 예외 결과로 기록하고 전체 PASS와 분리한다.


Horizontal audit evidence is recorded per GUI-01..GUI-16 at [horizontal-verification.json](./workflow-evidence/gui-self-audit-resume/03-current-gui/horizontal-verification.json). Its boolean outcome fields generate [horizontal-counts.json](./workflow-evidence/gui-self-audit-resume/03-current-gui/horizontal-counts.json). The current isolated scenario reached the final mobile check and observed a document overflow assertion failure at 390px; its pageErrors were empty. Never mark the whole scenario PASS from the earlier component assertions alone.


GUI-12 fixture probe procedure: run node delivery-probe.mjs from workflow-evidence/gui-self-audit-resume/ui-runtime-rerun. It renders mixed persisted-receipt/ACK UI and INTERRUPTED no-auto-resend status, lists a synthetic READY ChatGPT tab, preflights it as Critic, then asserts POST critic-continuation carries the acknowledged Judge turn ID and selected tab/document IDs. Results are limited to a route fixture; see measurements/delivery-receipt-ui-result.json and measurements/delivery-recovery-action.json. The diagnostic shutdown can emit EPERM; UI route assertions are separately recorded.

Recompute and validate the GUI horizontal audit ledger after evidence updates:

```powershell
node workflow-evidence/gui-self-audit-resume/recompute-horizontal-counts.mjs
```



## GUI 수평 감사 재개 (2026-12-22)

현재 GUI 감사 기준 원장: `workflow-evidence/gui-self-audit-resume/`.

- `03-current-gui/gui-inventory.csv`는 GUI-01..16, 10열이어야 한다. `node workflow-evidence/gui-self-audit-resume/recompute-horizontal-counts.mjs`가 CSV 구조와 matrix ID 정렬을 확인한 뒤 수치를 다시 계산한다.
- 실제 UI 관측은 현재 소스의 isolated dashboard 및 합성 fixture에 한정한다. 운영 DB, extension, Provider, 사용자 세션, 기존 Delivery 상태로 확대 해석하지 않는다.
- `06-disposition/direct-reviews-20261221.json`의 `horizontalCritic`과 `horizontalJudge`는 전체 16개 수평 자료의 독립 직접 검수다. 두 응답은 제공된 요약을 심사한 것이며 직접 source review나 test rerun이 아니다.
- 공식 통합 UI 시나리오는 390px overflow assertion에서 실패했고 진단 shutdown에서 Windows temp hard-link `EPERM`을 냈다. pageErrors가 0이어도 전체 PASS로 기록하지 않는다.
- GUI-02/10 populated responsive와 GUI-14 Timeline 개행은 확인된 기존 결함이며, 수평 1차가 다시 완료될 때까지 같은 CSS 속성의 추가 심층 분석/동일 증거 외부 재검수를 하지 않는다.
- GUI-07 다음 단계: 격리된 `LIVE_V1` TODO 여정에서 사용자 조작→Worker diff→Judge/Critic rework 판단→새 diff→PASS까지 같은 Run identity와 화면/TODO ledger를 대조한다. control-only fixture는 완료 근거가 아니다. Worker·reviewer 역할을 실제 실행하는 경우 운영 연결을 사용하지 말고 fixture/isolated runner임을 결과에 표시한다.
- GUI-12 다음 단계: ACK된 Judge 저장 결과와 verified Critic tab/document identity로 continuation POST 후, source UI의 refresh GET 응답에 Critic 상태 및 이전 Judge 기록을 투영한다. 요청 중 버튼 잠금과 1회 POST를 관측한다. GET projection이 고정된 fixture만으로는 completion 근거가 아니다.
- 성공 기준: component별 input/action, API identity, visible outcome, failure path를 남긴다. 전체 runner 성공을 주장하려면 마지막 viewport assertion과 diagnostics teardown 모두 정상 종료해야 한다.
- 현재 상태 `INCOMPLETE`; `AUDIT_PROGRESS.json`의 remainingChecks와 component matrix를 이어서 갱신한다. 기존 query_7de를 재전송하거나 운영 Delivery를 수정하지 않는다.

GUI03 no-match follow-up (2026-12-22): run from repository root with `node workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/history-probe.mjs`. On the synthetic history fixture, expect summary “1건 중 0건 표시”, empty run list, and visible “조건에 맞는 실행 기록이 없습니다.”; page errors and fixture mutations must both be zero. This proves only isolated source UI behavior. GUI16 isolated gate observations are in horizontal-verification.json; do not infer authenticated production ownership from fixture POSTs. After record changes, regenerate with `node workflow-evidence/gui-self-audit-resume/recompute-horizontal-counts.mjs`.

GUI12 downstream UI probe follow-up (2026-12-22): `node workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/gui12-recovery-ui-probe.mjs` uses isolated synthetic API routes. The probe confirms the product UI's recovery button remains hidden immediately after successful Critic tab preflight. It then dispatches the existing run-selection change as a harness refresh and verifies one continuation POST with the ACKed Judge turn ID and Critic tab/document IDs, disabled while pending, followed GET showing Critic continuation with Judge receipt/ACK retained. This establishes downstream acceptance only; rerun without harness refresh after the product preflight handler is corrected. No operational Delivery is used or altered.

GUI-12 전환 경합 (2026-12-22, 67f6ae0 + 미커밋 GUI 변경): 저장소 루트에서 `node --experimental-sqlite workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/gui12-race.mjs late-fail` 실행. 같은 명령으로 fail, late-ok도 확인한다. 주기 조회와 혼동하지 않도록 사전검사 후 보류한 바로 그 요청의 응답을 대조한다. 성공 조건은 세 모드 모두 종료 0, pass=true, 전환 후 이전 오류 표시 없음, continuation POST 0건이다. 수정 전에는 이전 503이 새 Run 상태를 덮었다. refreshPlainWorker에서 실패에도 조회 순번을 대조한 뒤 세 모드 모두 통과했다. 같은 폴더의 verified-recheck.json과 fixed-results.json을 비교한다. 빠른 역순 오류 회귀는 `node --test tests/plain-worker-refresh.test.js`로 실행한다. 운영 Delivery 동작은 별도 검증 대상이다.


GUI self-audit fixes completed (2026-12-22):
- GUI02/10 candidate select is bounded by `#plainStartReviewerTab` in `public/workspace.css`; verify with `node workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/review-tab-probe.mjs`. Expected Tab 7 selection/preflight at 320px and document overflow 0 at 320/390/768/820/1440.
- GUI12 successful preflight now calls `refreshPlainWorker` to recalculate recovery action visibility. Verify with `node workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/gui12-recovery-ui-probe.mjs`; expect one exact identity continuation POST, pending disabled/duplicate suppressed, follow-up GET with Critic continuation and Judge receipt/ACK retained.
- GUI14 Timeline styles are in same-origin workspace.css. The same GUI12 probe validates 18 events/27 rendered lines, computed pre-wrap, no console/page errors and five-width overflow 0.
- Full isolated harness: `node workflow-evidence/gui-self-audit-resume/ui-runtime-rerun/audit-ui-scenarios.mjs`; expected JSON result PASS, including final mobile and Apply cancellation. Focused regression: `node --experimental-sqlite --test tests/plain-todo-cycle.test.js tests/plain-history-recovery.test.js`; on Windows sandbox hard-link EPERM, rerun with approved unsandboxed workspace execution. Latest verified result 29/29 PASS.
- Recompute ledger with `node workflow-evidence/gui-self-audit-resume/recompute-horizontal-counts.mjs`. Keep operational DB/provider/extension/delivery parity separate; isolated synthetic evidence does not establish them.

## 프로젝트 코드 기능 전수조사

- [격리 데모](docs/tutorial/first-run.md)는 0.2.144에서 별도 `CONTROLLER_DATA_DIR`과 포트 `18787`로 확인했다. `/api/health`는 `ok=true`, `demoMode=true`, `webConnected=false`를 반환했고 `/api/preflight`에 `checks`가 있었다. Run 저장과 ACK는 문서에 명시된 선택 시험으로 확인한다.
- 구현 문서는 [Bridge 구현 문서](docs/bridge-implementation/README.md)에서 시작한다. [문서 검증](docs/how-to/validate.md)은 OpenAPI 3.1, AsyncAPI 2.6, 모듈 앵커와 MkDocs 빌드의 재현 명령을 제공한다. 0.2.144, `6091a40f` 작업 트리에서 413개 모듈과 함수 8,528개를 대조했다. Express 등록식, 전개한 OpenAPI 경로와 메서드, 격리 조건은 [HTTP 계약](docs/reference/http.md)에서 각각 집계한다. 현재 소스의 분기 판정과 이전 격리 시험 결과는 [검증 원장](docs/reference/verification.md)에 연결한다.

- 2026-12-27 구조 검토에서 웹 Critic에 보고서만 첨부하면 실제 호출부를 검증할 수 없어 `NEEDS_EVIDENCE`가 반환됐다. 격리 Worker가 지정 소스의 사본과 보고서만 새로 만들게 하고, 기존 문서·제품 파일 수정은 금지한다. Git 첨부의 줄바꿈이 정규화될 수 있으므로 UTF-8 CRLF→LF SHA-256을 원본과 대조한다. 실제 Critic·Judge 응답과 ACK를 확인하고, 첨부 밖의 호출부·테스트는 별도로 검토한다. 근거는 [구조 검토 보고서](workflow-evidence/structure-review/REPORT.md)에 있다. 전송이 미확정이면 같은 Turn을 재전송하지 않는다.

감사 산출물과 진행 원장은 `workflow-evidence/project-function-census/`에 둔다. 기존 `architecture/as-is/` 자료를 근거 출발점으로 사용하되 해시와 모듈 집합을 현행 코드에서 다시 계산한다.

```powershell
node workflow-evidence/project-function-census/refresh-static-inventory.mjs
node workflow-evidence/architecture/asis-audit/06-reproduction/reproduce-static-graph.mjs --mode=both --output=workflow-evidence/project-function-census/static-graph-current.json
node workflow-evidence/project-function-census/build-module-register.mjs
node workflow-evidence/project-function-census/supplemental-inventory.mjs
node workflow-evidence/project-function-census/build-full-static-graph.mjs
node workflow-evidence/project-function-census/build-function-register.mjs
node workflow-evidence/project-function-census/build-http-route-traceability.mjs
node workflow-evidence/project-function-census/build-capability-function-map.mjs
node workflow-evidence/project-function-census/snapshot-test-run.mjs
npm run lint
npm run architecture:check
npm run typecheck
npm test
```

정적 인벤토리 성공 기준은 독립 소스 검색과 그래프의 모듈 집합·관계 multiset이 정확히 일치하고 미해결 상대 import가 0인 것이다. 그래프 일치만으로 함수 동작이나 런타임 경계의 완전성을 인정하지 않는다. 모듈별 사용자/운영자 목적, 입력, 호출 경로, 출력·부작용, 예외·복구, 저장소/소유권과 테스트 assertion을 따로 대조한다. 전체 테스트 실행은 개별 기능 관측을 대신하지 않는다. Windows sandbox의 hardlink·하위 프로세스 제한으로 실패하면 원 오류를 보존하고 승인된 실행 환경에서 같은 대상을 재현한다. 테스트가 순차 실행되는 경우 실행 중 상태와 완료 영수증을 기록한다.

회귀 후속 확인: 이전 full `npm test`는 255개 통과 후 `selector-repair-cli.test.js` 210초 test timeout으로 중단됐다. 최신 목록 후반 46개는 Windows sandbox 밖에서 PASS 46/46, `selector-repair.test.js` 전체는 직접 Node elevated 실행 PASS 22/22, 새 GUI12 refresh test는 1/1이다. 임시 parent test timeout 300초 실행을 통해 CLI child의 자체 150초 timeout을 관측했다. lint·architecture·typecheck·regression 네 검증 명령은 모두 exit 0, candidate capture 뒤 CLI가 최종 AWAITING_APPROVAL 결과를 반환하지 않았다. stdout/stderr 및 cleanup 오류는 0이다. test 파일은 원래 timeout 설정으로 복원했다. 합계 303/304 고유 테스트 파일 PASS 근거는 split run이며 단일 전체 PASS가 아니다. 정확한 대기 위치는 아직 미확정이다. `supplemental-test-runs.json` 참조.

후속 현재 트리 재계수: 전체 정적 그래프 757파일/2,035 관계, 미해결 상대 import 0, 핵심 260/730 집합 정확 일치. `build-http-route-traceability.mjs`는 route argument의 정적 함수 레코드 링크 후보를 재생성한다. 이는 auth/middleware 효과 또는 assertion coverage 증거가 아니다. `build-capability-function-map.mjs`는 10 capability와 50 primary-source module 안 함수 후보를 연결하며, 함수 호출·assertion 확인은 별도다. GUI-12 회귀 `node scripts/run-tests.mjs tests/plain-worker-refresh.test.js`는 독립 실행에서 1/1 통과했다. 후속 46파일 batch는 Windows sandbox 밖에서 46/46 통과했고 selector-repair.test.js도 직접 실행 22/22다. selector-repair-cli는 검증 명령 네 개 통과 후 자체 150초 child timeout으로 종료됐다. 상세와 제한은 `supplemental-test-runs.json` 참조.

2026-12-21 재현: Acorn 8.19.2에서 `src/`, `extension/`, `public/` 260 modules, 730 static relations, 0 unresolved imports로 양쪽 재탐색이 일치했다. 전체 6개 코드 루트에서는 756 files, 2,034 relative static relations, 0 unresolved imports다. TypeScript `.ts` import declarations는 literal-source regex fallback을 쓴다. 이전 snapshot의 257 module count는 최신 코드에서 3개 module과 그 관계가 빠져 있었으므로 graph/inventory를 갱신했다. 이 단계의 런타임 관측·모듈 기능 검토는 미완료이며 `AUDIT_PROGRESS.json`을 이어서 갱신한다.

2026-12-21 후속: `node workflow-evidence/project-function-census/build-function-register.mjs`는 260개 core module에서 함수/화살표/메서드 5,864개를 기록한다. 0 parse failure여도 모든 record는 `NOT_REVIEWED`; module 단위 test reachability를 function/assertion coverage로 승격하지 않는다. `node workflow-evidence/project-function-census/build-http-entrypoints.mjs`는 52 route의 정적 인자 모양과 일부 소스 excerpt를 기록하지만, middleware 작동이나 effective route registration을 입증하지 않는다. 동일 소스 run 기록을 합산하면 selector-repair-cli 한 파일을 제외한 302/303개 고유 테스트가 통과했지만 단일 full-suite PASS는 없다. CLI fixture worker는 `REPAIR_STARTED` 뒤 210초 test timeout을 두 번 재현했으며 root cause 미확정이다. direct Web Critic과 별도 새 대화 Web Judge 모두 `NEEDS_EVIDENCE`; 판단과 한정된 G-01..G-06 closure 조건은 `critic-review.md`, `judge-review.md`, `INTERIM_REPORT.md`에 남긴다.
### UNCONFIRMED response promotion

소스 스냅샷에서 `SOURCE_MANIFEST_MISMATCH`가 발생하면 stderr의
`SOURCE_MANIFEST_MISMATCH` JSON을 확인한다. `source-after-copy`는 원본 재검사,
`checkout-after-copy`는 복사본 재검사를 뜻한다. 상대 경로와 전후 SHA-256은
최대 25개까지 출력하며 전체 차이 수와 잘림 여부를 함께 기록한다. 파일 본문은
기록하지 않는다. `node --experimental-sqlite --test tests/verification-source-diagnostics.test.js`로
추가·삭제·변경 및 경계 진단을 재현한다. 기존 불일치의 개별 파일은 이전 로그로 확정할 수 없다.

`POST /api/delivery/promote-unconfirmed` is an explicit operator recovery action. Keep the original UNCONFIRMED evidence capture immutable. The service reads the decision-evidence store under `<workspace>/.agent-controller`, checks its file hashes and manifest, and matches delivery/run/session/role/document/conversation/user/assistant identities before it inspects the currently owned browser tab. The extension must re-extract the complete response and report `ASSISTANT_TURN_COMPLETE`; promotion then records the completed extension receipt, `RESPONSE_SAVED`, browser persistence receipt, and ACK in order. Retries reuse an already saved exact response and reject conflicting evidence.

Response recheck does not verify downloaded attachment bytes. A delivery with an attachment must stop with `PROMOTION_ATTACHMENT_RECHECK_UNSUPPORTED`; do not infer a matching attachment from dispatch metadata. Local focused validation: `node --test tests/promotion-service.test.js tests/plain-run-history.test.js tests/web-runtime-contract.test.js` (66 passed, 1 skipped; the server concurrency case skips when Windows denies hard links). This validates service and adapter contracts, not an authenticated live extension or successful production promotion.

2026-12-26 수동 Plain 복구의 inspect 레코드에는 documentId가 없어 보존 모드에서
증거 준비가 거부될 수 있다. 현재 범위는 documentId가 있는 경우 일치를 검사한다.
`node --experimental-sqlite --test tests/plain-recovery-scope.test.js tests/promotion-preserved-evidence.test.js tests/promotion-service.test.js`
검증은 6건 통과했다. 수동 복구 테스트의 READY 이후 ACK는 409로 종료되므로 실제
브라우저 ACK 완료는 별도 확인이 필요하다. 로그는 workflow-evidence/recovery-scope-regression.log에 있다.

### H06-F02 — same-Turn response exists but evidence receipt failed

0.2.139부터 128개 초과 배열은 순서대로 body-fragments.json에 저장하고 manifest로 보호한다. 동일 Turn에서 EVIDENCE_INVALID_RECORD가 발생하면 독립 제출 이벤트 한 건과 소유권·메시지 일치를 먼저 확인한다. EVIDENCE_RECAPTURE_IDENTITY_UNCONFIRMED 상태에서는 같은 resume을 반복하지 않는다. [배포 및 검증](workflow-evidence/hierarchy-1171dec/H06-F02-0139.md)

0.2.138 후속 [실측](workflow-evidence/hierarchy-1171dec/H06-F02-live-check.md)에서 현재 배열은 194개, WAL 205059와 본문 SHA-256 일치, 과거 업로드 배열은 미확인이다. 기존 빌드 확인은 `node scripts/sync-provider-catalog.mjs --check-published`로 한다. 기존 대화의 사용자·인접 응답 ID를 먼저 확인한 뒤 본문 노드에서 선택자별 개수와 innerText UTF-8 지문을 대조한다. 본문 일치만으로 변경된 탭·문서 귀속이나 제출 이벤트를 대체하지 않는다.

For query-owned sequential deliveries, distinguish the extension's completed response observation from durable evidence persistence. A same-Turn cached `completedDelivery` with a missing/FAILED `decisionEvidence` receipt is rejected by `responseReceipt()` / `validResponse()` and does not automatically recapture. Do not interpret the absence of server `UI_SEND_ATTEMPT_CONFIRMED` as proof of non-send, and do not synthesize that event from response-derived IDs. Before any future recovery, inspect the original failed evidence record if retained, check the exact schema predicate, and preserve the existing owner record until a new durable receipt is verified. The recovery path and remaining gates are documented in [H06-F02-recovery-path.md](workflow-evidence/hierarchy-1171dec/H06-F02-recovery-path.md). The current DOM yielded 194 fragments. The original upload count remains unknown.

### H07-F02 교차 검토 보류 · 0.2.142

2026-12-30 [재개 운영 대조](workflow-evidence/hierarchy-1171dec/H07-F02-resume-check.md)에서 인증 확장 빌드가 22cb474의 0.2.142와 일치했다. reverifyCopy·heldPrompt는 운영 미적용이다. 기존 PENDING과 보호 4/4를 유지하고 inspect-prompt를 호출하지 않았다. 실제 공급자 복사값은 미확인이다. 운영 적용 및 소유권 확인 후에만 재검증한다.

사건 당시 분기는 `git show 22cb474:extension/build-id.js`와 H07-F02-proof.json의 buildId를 먼저 대조하고 `git show 22cb474:extension/content.js`에서 확인한다. 361행의 confirmSubmittedCopy 앞에 승인 목록 조건이 없다. USER_MESSAGE_TEXT 보류 경로에서 함수 진입과 실제 복사 버튼 클릭을 구분한다. 승인 목록 조건은 미배포 중간안에만 있었다. 직전 검토본 대비 차이 패치를 HEAD 기준 패치에 추가 적용하지 않는다.

로컬 증거 보존 확인은 `git check-ignore -v -- workflow-evidence/hierarchy-1171dec/H07-F02-cross-request.json`과 실제 파일 지문 대조를 함께 수행한다. Git 제외는 백업을 보장하지 않는다. 기존 추적 파일은 제외 규칙을 추가해도 계속 추적된다.

승인 감사 시 `src/orchestration/query-prompt-review.js:10–26,48–66`의 key와 reviewId 산식을 대조한다. 승인 JSON은 observed를 직접 담고 wire SHA-256은 key 계산에 사용한다. 원장의 promptReview.expected와 wire.txt로 재계산할 수 있다. 승인 JSON 자체에는 검토자나 차이 수용 사유 필드가 없다.

HELD 건의 승인 대상을 확인할 때 `rg -n 'observedPath|approvedAt|QUERY_PROMPT_REVIEW_APPROVED' src/orchestration/query-prompt-review.js`로 대조한다. 기존 approve-prompt는 PENDING의 observedPath 지문을 승인한다. H07에서는 116,104B DOM이며 수동 복사한 116,182B를 승인하는 요청이 아니다. TURN 승인 후에도 resume은 별도이며 plain-sequential-query.js:866–879에서 cached와 approvedHeldResponse 검증 실패 시 HELD_RESPONSE_UNCONFIRMED로 남는다. 이 설명은 실행 허가나 복구 성공 증거가 아니다.

복사 실패를 조사할 때 동일 Turn의 run.json, transcript.jsonl, completedDelivery, decision.json에서 `rg -i 'copyAttempted|copyWitness|captureQueryPrompt|copyFailure|copyReason|promptCopy|QUERY_PROMPT_COPY_' <파일>`로 후보를 찾고 발생 시각과 Turn을 확인한다. completedDelivery는 WAL에서 디코딩한 객체를 대상으로 한다. H07에는 이 네 기록에서 당시 복사 실패 사유를 찾지 못했다. controller-connection.js:105–113의 거절 반환과 response-text.js:183의 false 반환은 클릭 여부를 입증하지 않는다. 원문과 지문이 같은 수동 복사도 승인 영수증을 대신하지 않는다.

최초 차이의 두 문자만으로 치환을 판정하지 않는다. [H07 삭제 위치 대조](workflow-evidence/hierarchy-1171dec/H07-F02-deletion-check.json)에서 원래 1629의 달러 문자가 1628로 이동했다. WAL 205239의 QUERY_PROMPT_COPY_UNCONFIRMED 두 건은 이전 날짜 사건이다. 진단 스냅샷의 수록 시점과 개별 사건 occurredAt·Turn을 구분한다.

시간 대조는 서버 transcript의 at과 확장 recentTransitions.occurredAt, decision.json의 observation.lastTextChangeAt·capturedAt·persistedAt을 분리한다. UI_SEND_ATTEMPT_CONFIRMED의 at은 클릭 시각으로 쓸 수 없다. [H07 실측](BRIDGE_TROUBLESHOOTING.md#h07-f02-교차-입력-보류--02142)

H07에서 responseObserved=true와 HELD·PENDING은 공존한다. tab-diagnostics.js:205는 같은 Turn의 완료 객체 존재를 뜻한다. inspect-query-recovery.js:51–54에서 캐시 반환 뒤에도 완료 객체가 있으면 신규 검사를 거절하며, 81–82행의 exact 반환 자체는 승인 상태를 바꾸지 않는다. query-response-receipt.js:48–69는 같은 reviewId의 승인 또는 PENDING에 적용 가능한 PAIR 승인을 요구한다. 수동 복사 일치를 승인·채택으로 집계하지 않는다.

로컬 운영 22cb474에서 인증 health와 기존 Run을 읽어 SUBMITTING·HELD·USER_MESSAGE_TEXT·PENDING, 관측 지문 일치 승인 없음 확인. src/orchestration/plain-sequential-query.js:844–850은 inspectDelivery 전에 반환하고 inspect-query-recovery.js:51은 기존 검토를 cached로 반환한다. 동일 요청 반복으로 공급자 복사값을 취득할 수 없다. bootstrap-recovery.js:659의 rawText는 assistant 응답이다. 사용자 입력 동일성 검사와 구분한다.

본문 불일치 조사에서 작성창 지문은 wire와 같았고 저장된 관측은 `USER_MESSAGE_TEXT`였다. 같은 사용자 메시지의 수동 복사값은 메모장 개행 변환을 역으로 구분한 비교에서 wire와 일치했다. 현재 PENDING의 DOM 지문은 코드 문법이 달라 승인을 보류한다. [측정과 한계](workflow-evidence/hierarchy-1171dec/H07-F02-prompt-investigation.md) · [위치별 차이](workflow-evidence/hierarchy-1171dec/H07-F02-prompt-position-audit.json). 공식 경로에서 동일 Turn의 복사 근거를 검증하기 전 승인·resume·재전송을 하지 않는다.

[진행 증명](workflow-evidence/hierarchy-1171dec/H07-F02-proof.json)과 [교차 기록](workflow-evidence/hierarchy-1171dec/H07-F02-Cross.md)을 참조한다. 독립 두 답변 저장·ACK 및 보호 4/4를 확인했다. 교차 Critic은 1회 전송 후 `QUERY_PROMPT_REVIEW_REQUIRED`로 보류됐다. Judge는 미시작이다. 실제 비교에서 코드 백틱 70개와 JSON 펜스 표식 두 개가 삭제됐다. 코드 구문 영향이 있어 별도 승인 전까지 기존 Turn을 유지한다. 자동 승인·재전송을 수행하지 않는다.

고정 소스 실험은 `node workflow-evidence/hierarchy-1171dec/H07-F02-experiment.mjs`, `node --experimental-sqlite workflow-evidence/hierarchy-1171dec/H07-F02-service.mjs`로 재현한다. 출력 파일이 이미 있으면 덮어쓰지 않으므로 새 격리 경로에서 실행한다. 순서 동기화 보충 실험은 `node workflow-evidence/hierarchy-1171dec/H07-F02-ordered.mjs`다. 보충 실험은 제출된 검토 입력에 포함되지 않았다.
### H09-F02 검증 범위 · 0.2.144

[구조 검증](workflow-evidence/hierarchy-1171dec/H09-F02.md)과 [증명](workflow-evidence/hierarchy-1171dec/H09-F02-proof.json)을 확인한다. 독립·교차 네 응답 저장·ACK와 RUN_COMPLETED, 보호 4/4를 확인했다. 직접 자식 close와 분리 후손의 쓰기 종료는 별개다. 시작 전 제출, 등록 서비스의 시작·세션 저장, REWORK 후보 권한은 각각의 경계에서 검사한다.

포커스 실패는 transcript에서 BINDING 실패와 발신 부재를 먼저 확인한다. Worker diff와 기대 지문이 일치하면 [공식 전체 diff 재사용](src/plain-run-history.js)으로 연결된 검토 Run을 만들 수 있다. 기존 탭은 tab-preflight로 확인한다. 미확정 발신은 재전송하지 않는다. H09는 임시 core.longpaths를 캡처 뒤 원복했다.

재현은 새 격리 사본에서 고정 커밋을 추출한 뒤 [재검증](workflow-evidence/hierarchy-1171dec/H09-F02-null-recheck.mjs), [동시 제출](workflow-evidence/hierarchy-1171dec/H09-F02-overlap.mjs), [후손 REWORK](workflow-evidence/hierarchy-1171dec/H09-F02-rework-descendant.mjs)를 실행한다. 결과 파일은 덮어쓰지 않는다. 실제 공급자 계약과 운영 외부 작성자 격리는 미확정이다.

### H03-F05 완료 저장 장애 검증

0.2.144 고정 소스 검증에서 `node workflow-evidence/hierarchy-1171dec/H03-F05-save-failure.mjs`는 최종 저장만 실패시킨다. 메모리 COMPLETED, 저장 모형 RUNNING, Promise rejection, 완료 이벤트 없음이 성공 기준이다. [대조](workflow-evidence/hierarchy-1171dec/H03-F05-Cross.md)의 결과는 격리 콜백 시험이며 운영 장애 관측은 아니다. 실제 탭 소유권과 ACK 검증은 유지한다.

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

### H03-F10 미확정 교차 Judge

0.2.144에서 원래 문서가 없는 경우 동일 프로필 ChatGPT 전역 검색에 원장 Judge 입력 첫 줄의 고유 문구를 사용한다. 공통 근거는 Critic도 검색되므로 기존 Critic URL을 제외하고 Judge 전용 반론·최종 지시와 인접 답변을 확인한다. [F10 검색 결과](BRIDGE_TROUBLESHOOTING.md#h03-f10-전송-결과-불확실)의 화면 지문은 조사용이며 공식 제출 검증이나 ACK를 대체하지 않는다.

0.2.144에서 기존 문서의 GET /api/selector-diagnostics?tabId=<tab>&documentId=<document>&protectedRead=1이 WEB_DOCUMENT_CHANGED면 같은 탭에서 documentId만 생략해 현재 작성창을 읽는다. 현재 EMPTY는 과거 미전송 근거가 아니다. Chrome History의 context_annotations.tab_id로 방문 기록을 결속하고 확장 WAL의 occurredAt과 대조한다. local-chatgpt 임시 경로와 DISPATCH만으로 공급자 접수를 인정하지 않는다. [F10 시각 대조](BRIDGE_TROUBLESHOOTING.md#h03-f10-전송-결과-불확실)

후속 플로우 완료 뒤에는 인증 GET /api/delivery-review의 서버 MATCHED와 확장 전역 소유자를 분리해 확인한다. otherActiveDeliveries에만 있는 Turn은 별도 소유권과 복구 가능 여부를 각각 확인한다. GET /api/message-dom-inspection의 QUERY_OBSERVATION_UNAVAILABLE은 미전송 증명이 아니다. [0.2.144 재점검](BRIDGE_TROUBLESHOOTING.md#h03-f10-전송-결과-불확실)

0.2.144에서 F10을 보류한 채 F11·F12를 독립 진행했다. `node .agent-controller/nightly-validate.mjs`로 입력을 대조하고 기존 Run과 제출 의도가 없는지 확인한다. 로컬 `nightly-bridge.mjs`의 F11·F12 사전검사는 기존 보호 4건과 별도로 `f11-f12-held-owner.json`에 고정한 F10 Judge의 Run·세션·Delivery·탭·문서 지문·프레임까지 대조한다. 건수만으로 허용하지 않는다. 종료 시 같은 소유권과 F10 원장·transcript 지문 불변, 각 역할 저장·ACK 및 교차 RUN_COMPLETED를 확인한다. [보호 건수 변경 이력](BRIDGE_TROUBLESHOOTING.md#h03-f10-전송-결과-불확실)

0.2.144에서 브라우저 요청 수락 뒤 TURN_OUTCOME_UNCERTAIN이 기록됐다. 공식 전달 조회의 소유자는 MATCHED였지만 저장 응답과 PENDING 본문 검토가 없었다. reverifyCopy의 전제조건을 충족하지 않는다. 공식 resume 시도는 자동 승인 검토에서 중복 외부 전송 위험으로 거절됐다. 재전송이나 우회는 하지 않았다. [부분 증명](workflow-evidence/hierarchy-1171dec/H03-F10-partial-proof.json)을 확인한다.
