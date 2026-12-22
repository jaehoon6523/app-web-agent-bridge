# Bridge 작업 런북
[장애 및 복구 이력](./BRIDGE_TROUBLESHOOTING.md)은 당시 상황을 설명한다. 현재 작업에는 아래 규칙과 해당 작업의 인계 정보를 사용한다.

## 작업 기준

- PR 준비·CI 실패 분석 시 [PR History](./PR_HISTORY.md)의 변경 영역별 예방 검사와 과거 실행 근거를 먼저 확인한다. 새로 확인한 실패 원인과 재검증 결과는 해당 PR 항목에 추가한다.
- 2a0967b 후속 후보에서 SQLite 경합 검사 실패 시 먼저 자식의 `server.listening` 수신 시각과 HTTP 요청 시작을 구분한다. Windows 기동 6초 경고·30초 한도 적용 후 [13개 파일 재현 명령](./PR_HISTORY.md#재현-명령)으로 219건 통과했다. 원격 OS별 판정은 별도로 기록한다.

- 현재 요청에서 목표, 허용된 조작, 검토 대상 버전과 완료 조건을 확인한다. 환경별 경로, 주소, 실행 ID는 해당 작업의 인계 기록에서 관리한다.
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

- 신규 순차 질의에서는 시작 창 선택과 탭 소유권 검증을 분리한다. 검증된 창에서 제품이 새 관리 탭을 준비하도록 한다. 창 선택만으로 기존 탭을 인수하지 않는다. 창이 불명확하면 연결 정보와 지정된 창을 대조한다.
- 기존 질의에서는 인증된 `GET /api/plain-sequential-query?runId=<Run ID>`와 원장으로 요청 ID·Run·역할·Turn·고정된 탭과 문서를 확인한다. HTTP 202만으로 전송 여부를 판단하지 않는다.
- 이미 ACK된 역할은 건너뛴다. `TURN_CALL_STARTED` 또는 전달 흔적이 있으면 요청 접수·응답 저장·영수증·ACK를 추적한다. 전송 여부가 불확실하면 재전송하지 않는다.
- 해당 Turn이 미전송이고 준비 차단 조건이 해소되면 인증된 `POST /api/plain-sequential-query/<Run ID>/resume`에 빈 JSON 객체를 보내 같은 Turn을 이어간다. 최초 제출이나 상태 변화 없는 재개를 반복하지 않는다.

### 미확정 Delivery가 검토 탭을 막는 경우

`DELIVERY_OWNERSHIP_ACTIVE`, `DELIVERY_PRESERVATION_REQUIRED`, `RESPONSE_RECHECK_UNAVAILABLE` 또는 `UNSAFE_TO_RETRY`와 함께 검토용 새 대화 탭이 없다고 나오면 다음 순서로 처리한다.

1. 새 Run이나 대체 프롬프트를 만들지 않는다. 같은 시각에 health, 인증된 delivery review, 확장 소유권/다른 활성 전달 목록을 읽고 server·extension의 버전/build ID·boot ID·연결·`preservePendingDeliveries`를 대조한다.
2. 정확한 Run/Turn/Delivery ID를 인증된 기존 Run API와 원장에서 조회한다. 해당 응답의 저장 여부·capture/저장 영수증·ACK 영수증·마지막 이벤트를 서로 대조한다. 브라우저에 답이 보인다는 것, HTTP 202, 목록이 비었다는 것만으로는 저장·미전송·완료를 추정하지 않는다.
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

## 재기동과 인증

- 수정 반영이 필요하면 승인된 대상과 실행 사본의 변경 파일 해시를 대조한다. 서버 코드가 바뀌면 공식 실행기로 재기동하고, 확장 변경은 해당 확장의 적용 빌드와 재연결을 확인한다. 탭 준비 지연만으로 서버나 확장을 다시 시작하지 않는다.
- 실행 전 인계 자료의 시작 문서·도구·입력·기존 시도 기록을 찾는다. 이전 PID, 포트, 탭 번호는 참고값이다. 재기동 전후 같은 Run을 사용하는지 확인한다.
- 재기동 전 실행 파일과 별개로 작업 디렉터리, 설정 출처, `WORKSPACE`, `CONTROLLER_DATA_DIR`를 확인한다. 상대 경로는 실제 기동 디렉터리에서 작업공간을 먼저 해석하고, 그 작업공간에서 데이터 경로를 해석한다. 예상 DB와 Run 경로를 사전에 비교한다.
- 재기동 후 리스너 PID, `/api/health`의 서버 PID, 인증된 `/api/project`의 작업공간, DB를 실제로 연 프로세스, 대상 Run 원장을 대조한다. 실행 도구에 이전 PID가 고정돼 있으면 새 PID와 기동 시각·경로·DB를 검증한 뒤 해당 실행의 기대값만 갱신한다. 서로 다른 DB라면 전송을 보류하고 허용 범위에서 올바른 기동 설정으로 복구한다. DB를 옮기거나 초기화하지 않는다.
- `AUTH_HMAC_INVALID`가 발생하면 해당 확장의 연결 주소와 실제 서버의 확장용 공유 키 설정을 대조한다. 대시보드 인증 토큰과 구분한다. 승인된 설정에서만 불일치를 바로잡고 재연결한 뒤 인증 상태와 빌드·부팅 ID를 확인한다. 키는 출력하거나 기록하지 않는다.

## 탭 준비 차단 시 확인 사항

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

- **빈 작성창**은 0바이트 지문과 무첨부 상태를 확인한다. `EMPTY_QUERY_DOCUMENT_REVERIFIED`는 빈 문서 재확인만 증명한다.
- **초안 출처**는 역할 조합으로 추정하지 않는다. 같은 작업공간의 현재 Run 또는 직전 완료 Run에서 전송·저장 영수증·ACK가 확인된 요청 중 편집 영역의 SHA-256과 UTF-8 바이트 수가 일치하는 출처가 정확히 하나여야 한다.
- **정리 권한**은 대상에서 별도로 확인한다. 제품이 현재 세션의 Bridge 소유권, 창·탭·문서, 미전송 상태, 충돌하는 미확정 전달 부재, 무첨부·유휴와 지문 일치를 재검증한 경우에만 자동 정리한다. 출처 중복·사용자 편집·소유권 불명 등 검증 실패 시 원본을 보존한다.
- **복구 증거**는 `ACKNOWLEDGED_PROMPT_COPY_CLEARED`의 출처 Run·역할·Turn과 대상 역할·Turn·탭·문서를 대조한다. 정리 이후 전송·저장·ACK는 별도로 확인한다.

## Bridge 협업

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

### 해석과 known limit

인라인 `#plainWorkerTimeline` style은 CSP `style-src 'self'`에서 차단되고 현재 Chromium의 computed `white-space`가 normal이어서 role/turn 구분 개행이 접힌다. 긴 hash는 wrap되고 합성 18턴 상태 다섯 폭의 문서 overflow는 0이므로 이들을 별도 finding으로 둔다. 검색 dialog는 keyboard button activation과 alternate control 단축키 두 경로에서 Escape 뒤 focus를 해당 source로 복귀시킨다. 390px 한 짧은 reviewer 후보도 fixture 상태에서 선택 및 preflight response 표시가 가능하다.

mini probe가 exit 0으로 끝나도 diagnostics `agentReport.close`에서 Windows sandbox temp hard-link `EPERM`를 출력할 수 있다. 종료 경고와 화면 assertion 결과를 분리하고, 공식 전체 UI runner는 clean shutdown/exit 확인 전까지 PASS로 기록하지 않는다. diagnostics lock 코드를 수정해 오류를 가리지 않는다.

실제 운영 history, extension tab, delivery receipt/ACK, query_7de 상태와 ordinary Worker TODO→diff→rework→PASS는 이 procedure에서 확인되지 않는다. 범위 및 현재 재개 지점은 [진행 원장](./workflow-evidence/gui-self-audit-resume/AUDIT_PROGRESS.json)을 따른다.

## 실패와 종료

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
