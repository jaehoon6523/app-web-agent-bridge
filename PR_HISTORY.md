# PR History — Bridge 변경 이력과 푸시 전 점검

## PR 영향 범위 블라인드 감사 조회 장애 구분 (2026-12-23)

- 조회 비교와 현재 미해결 소유권 상태는 [auth-query-differential.json](workflow-evidence/pr-impact-blind-audit/auth-query-differential.json) 및 [runtime-status.json](workflow-evidence/pr-impact-blind-audit/runtime-status.json)에 기록한다.
- 공식 dashboard session은 browser peer + Host + same-origin fetch metadata + Origin을 요구한다. Origin-only shell request의 403은 authentication/Delivery/extension failure로 합치지 않는다. 인증된 Delivery Review의 503은 inspection unavailable이지 ownership mismatch가 아니다.
- 재기동 승인 유지. 최신 owner snapshot을 읽기 전용으로 확보하지 못해 stop/start는 미수행. Worker/Critic/Judge blind result는 미확보이며 audit incomplete.

## PR 영향 범위 ownership bind 진단 및 preflight 정합성 (2026-12-23)

- 격리 회귀에서 `bindOwnedPlainRoot`의 기존 false 반환이 missing record, storage read failure, window/document mismatch, ACK, role, handoff 및 Delivery conflict를 구별하지 못했다. 상세 옵션은 reason과 비민감 tab/document/role 진단을 반환하고 기본 boolean 호출 호환은 유지한다.
- `store.bindSession` 이후 ownership bind 실패 때 binding identity 복원을 시도한다. 이전 snapshot에 현재/parked Delivery가 있으면 보호를 위해 rollback하지 않는다. preflight는 사용자 소유 탭을 차단하고 Bridge preparation owner를 확인하며, bind에서 상태를 다시 대조한다.
- Cycle G와 기존 감사의 worktree path 오류는 사전검사 누락 유형으로 이미 연결돼 있다. 현재 소유권 bind의 과거 근본 원인은 당시 state 증거가 없어 미확정으로 유지한다. 집중 회귀 `node --test tests/preparation-tab-ownership.test.js tests/preparation-stale-tab-integration.test.js tests/plain-start-tab.test.js tests/plain-role-loop.test.js`: 75/75.
- 설치 extension build와 source build가 달라 live behavior에 이 수정은 반영되지 않았다. 기존 Claude Delivery가 남아 extension reload 보호 조건이 충족됐음을 입증하지 못했다. live 신규 Run 및 세 역할 결과는 미실행/미확보로 기록한다. [상세 복구 이력](BRIDGE_TROUBLESHOOTING.md#blind-audit-worker-reviewer-bind-failure).

PR을 준비할 때는 아래 표에서 변경 영역을 먼저 고른다. 실패가 재발하면 해당 PR의 실행 로그와 수정 커밋을 열어 **같은 조건에서 실패했는지** 확인한다. 운영 복구 절차는 [런북](BRIDGE_RUNBOOK.md), 상세 재현 과정은 [복구 이력](BRIDGE_TROUBLESHOOTING.md)에 둔다.

## 변경 영역별 예방 검사

| 변경 영역 | 먼저 확인할 증상과 원인 | 푸시 전 확인할 결과 | 선례 |
|---|---|---|---|
| 서버 시작·종료 | 시작 취소 후에도 리스너나 파일 핸들이 남는지 확인한다. 종료 시 `agentReport.close`가 실패하면 `AggregateError.errors`의 하위 오류와 파일 작업을 기록한다. | 정상 종료와 시작 중 취소 후 임시 폴더 정리·포트 재사용 가능. 본 검사와 종료 훅 결과를 각각 기록 | #1, #2 |
| Dashboard·초안 | 이전 요청의 늦은 응답이 현재 선택이나 새 초안을 덮는지 확인한다. | A 선택 → B 선택 → A 응답 도착 후에도 B 유지. 입력 교체 시 이전 요청 무효화 | #3, #5 |
| 원장·복구 | 테스트가 기다리는 상태와 실제 저장·ACK 시점을 같은 ID로 맞춘다. 체크포인트와 fixture 수명도 확인한다. | 최초 실패가 후속 정리 오류에 묻히지 않고 남음. 동일한 직렬화 바이트로 해시 비교 | #4의 `bb262a0`, `ce752d5`, `16f7fdc` |
| OS 전용 테스트 | 프로세스가 0으로 끝나도 예상 밖 skip 때문에 파일 판정이 실패할 수 있다. | Windows 전용 검사는 Windows에서 실제 실행. Ubuntu는 해당 검사 미등록과 예상 밖 skip 0을 함께 확인 | #5 → #11 |
| Provider·확장 | 수동 스크립트 목록이나 격리 사본에서 SDK·생성 정의가 빠질 수 있다. | `npm run providers:check` 실행. manifest의 로드 순서와 실제 listener를 확인하고 깨끗한 사본에서도 등록·전송을 재현 | #11 후속 |
| 준비·브라우저 | 일반 평문과 구조화된 제안의 기대값이 다르다. 인증 재연결 시 모의 확장이 마지막 listener만 호출하는지도 확인한다. | 요청 모드, 응답 형식, 저장, ACK, 화면 표시 순으로 첫 차이를 기록. CSP 위반과 HTTP 오류는 별개로 추적 | #11 |
| CI 설정·시간 제한 | 선택 검사 통과, 건너뜀, 시간 경고를 전체 성공으로 오인할 수 있다. | 후보 커밋의 workflow와 실제 실행 목록을 대조. 종료 코드, 실패, 경고, 미실행을 구분 | #6, #8~10 |

## PR별 근거

기존 PR #11 조사표에서 실행 링크와 판정을 계승했다. 마지막 열은 로컬에서 `git merge-base --is-ancestor <head> 2a0967b`로 다시 확인했다. **조상 여부는 커밋 이력만 설명한다.** 재작성하거나 일부만 이식한 코드는 별도로 비교해야 한다.

| PR | 변경 주제 | 당시 head | 당시 Actions 결과 | 2a0967b의 조상 |
|---|---|---|---|---|
| [#1](https://github.com/jaehoon6523/app-web-agent-bridge/pull/1) | Windows 자원 종료 | `7db632df` | [#159 실패](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/39273108255) | 아니요 |
| [#2](https://github.com/jaehoon6523/app-web-agent-bridge/pull/2) | 시작 취소 및 서버 기동 추적 | `bf5351fe` | [#168 전체 5개 성공](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/39920823846) | 아니요 |
| [#3](https://github.com/jaehoon6523/app-web-agent-bridge/pull/3) | Dashboard 로딩·선택 상태 보존 | `0424db75` | [#178 전체 5개 성공](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/40413918996) | 아니요 |
| [#4](https://github.com/jaehoon6523/app-web-agent-bridge/pull/4) | Dashboard 통합 및 복구 | `c0a75b0f` | [#182 전체 5개 성공](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/40890376560) | 예 |
| [#5](https://github.com/jaehoon6523/app-web-agent-bridge/pull/5) | CI 계약·초안 소유권·복구 조회 | `5ac8d982` | [#188 전체 5개 성공](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/41591417981) | 아니요 |
| [#6](https://github.com/jaehoon6523/app-web-agent-bridge/pull/6) | 실행 환경 및 배포 검사 | `0744caec` | [#193 선택 검사 실패](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/45343810137) | 아니요 |
| [#7](https://github.com/jaehoon6523/app-web-agent-bridge/pull/7) | 저장된 대화의 신규 탭 바인딩 | `f56e636e` | [#190 검증 4개 실패](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/45314566162) | 아니요 |
| [#8](https://github.com/jaehoon6523/app-web-agent-bridge/pull/8) | PR 검사와 배포 검사 분리 | `9bcfb9f1` | [#192 선택 검사만 성공](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/45343196729) | 아니요 |
| [#9](https://github.com/jaehoon6523/app-web-agent-bridge/pull/9) | master용 CI 분리 | `c9faa406` | [#194 건너뜀](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/45346405971) | 아니요 |
| [#10](https://github.com/jaehoon6523/app-web-agent-bridge/pull/10) | 협의 상태와 입력 보존 | `af43768d` | [#195 건너뜀](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/45376551135) | 아니요 |
| [#11](https://github.com/jaehoon6523/app-web-agent-bridge/pull/11) | Provider·LYRA 통합 | `67f6ae0` | [#201 최소 런타임만 성공, 전체 4개 환경 실패](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/50776937277) | 예 |

## PR #11에서 재사용할 진단 순서

[실행 #201](https://github.com/jaehoon6523/app-web-agent-bridge/actions/runs/50776937277)의 PR head는 `67f6ae0`, CI가 체크아웃한 커밋은 `1268dc9`였다. 아래 결과를 이후 커밋에 그대로 적용하지 않는다.

1. **Ubuntu Node 22·24** — `agent-report`는 10 통과·2 skip, `preparation-service`는 43 통과·1 skip이었다. 두 프로세스 모두 종료 코드 0인데 파일 판정은 실패했다. [#5 수정](https://github.com/jaehoon6523/app-web-agent-bridge/commit/5ac8d982)은 첫 파일의 Windows 전용 등록 선례다. 두 번째 파일은 별도 대조가 필요하다.
2. **Windows Node 22·24** — `tests/selector-diagnostics-http.test.js`에서 22는 작성창 지문 조회, 24는 수신기 복구가 각각 409였다. 요청별 거절 코드를 확보하기 전에는 원인이 같다고 판단하지 않는다.
3. **네 환경 공통** — UF-01A에서 CSP 위반 3건과 404가 관측됐다. UF-05 등 16개 프로필은 20초 상태 대기 실패였다. UF-05 하나에서 준비 ID와 Delivery ID를 고정해 요청부터 화면까지 대조한다. UF-24는 기대 `CONFIRMED`, 실제 `PLAIN_TEXT_DISCUSSION`이므로 요청 모드부터 본다.

**후속 근거** — `dec0043` 기반 Windows Node 22의 집중 검사 128건 통과·skip 0건은 [로컬 재현 이력](BRIDGE_TROUBLESHOOTING.md#pr11-browser)에 해당한다. 해당 수정이 푸시한 커밋에 포함됐는지와 원격 전체 통과 여부는 별도 판정한다.

## 2026-12-23 · 2a0967b 이후 미반영 변경 대조

기준 브랜치는 `codex/provider-lyra-workflow`다. 아래의 **후보**는 별도 사본에서 검사한 스테이징 변경이다. 커밋·푸시 및 새 GitHub Actions 결과는 아직 없다. 과거 #201의 판정과 구분한다.

| 항목 | 푸시된 2a0967b | 후보에 반영한 내용 | 확인할 검사 |
|---|---|---|---|
| Windows 전용 검사 | Ubuntu에서도 3건을 등록하고 skip. 실행기는 예상 밖 skip을 실패로 처리 | agent-report 2건, preparation-service 1건을 Windows에서만 등록 | Windows의 실행 수와 Ubuntu의 skip 수를 각각 확인 |
| 실제 Page 초기화 | Windows 로컬 전체 회귀에서 content-lifecycle 7번이 `Claude page adapter dependencies are unavailable.`로 실패 | [공통 fixture](tests/page-runtime-fixture.mjs)와 manifest 순서에 맞춰 SDK·정의와 런타임 주입 | content-lifecycle 및 response 계열 |
| Catalog 격리 사본 | 같은 회귀에서 lyra-recovery 1번은 stage의 `provider-sdk/page-sdk.js`가 없어 ENOENT | [stageProviderCatalog](tests/helpers/catalog-stage.mjs)를 LYRA 복구·Workflow·Catalog 검사에서 공유 | lyra-recovery, provider-catalog-build, 별도 전체 Workflow |
| Dashboard | Timeline 인라인 스타일 잔존. 세션이 평문 Worker 사용 가능 여부를 전달하지 않음 | CSS로 이동, 세션 응답과 폴링 연결, 뒤늦게 실패한 조회가 최신 선택을 덮지 않게 처리 | plain-worker-refresh, test:ui, UF-01A·05·24 |
| 검증 시간과 종료 | CI 작업 90분·10분 제한. 일부 테스트는 파일 예산 경과로 중단 | 작업 예산 경고, 진행 신호를 보는 단계·파일의 무진행 감지, 장기 2개 파일 직렬 분리, 진단 쓰기 완료 대기 | verification-plan, test-runner-gate, runtime-cleanup, agent-diagnostics-complete |

시간 정책은 모든 오류를 경고로 바꾸지 않는다. [watchBudget](scripts/e2e/platform/process.mjs)은 최초 예산 초과를 경고한 뒤 유효한 진행이 한 구간 동안 없으면 실패 처리한다. 중복 출력은 진행으로 인정하지 않는다. 자체 마감이 있는 다른 호출과 호스팅 환경의 상한은 남는다.

### 재현 명령

2026-12-23 Windows Node 22.14.0 격리 사본에서 아래 13개 파일을 처음 실행했을 때 218/219였다. `dashboard-snapshot-diagnostics.test.js`의 자식 서버는 12초 대기 종료 후 13.332초에 준비됐다. Windows 기동 한도를 30초로 분리하고 6초 경고와 실제 HTTP 1초·상태 조회 7초 기준을 유지했다. 재실행은 **219/219, skip 0**이었다. lint 750개 파일, architecture, typecheck, providers:check도 통과했다. 로컬 로그는 `workflow-evidence/conversation-ci/staged/focused.log`와 `final.log`다. 아래 장기 2개 파일, test:ui, 전체 Workflow 및 원격 매트릭스는 이 수치에 포함하지 않는다.

아래 명령은 저장소 루트에서 실행한다. 먼저 빠른 대조를 하고, 브라우저·장기 테스트와 전체 게이트 결과를 따로 남긴다.

~~~sh
npm run lint
npm run architecture:check
npm run typecheck
npm run providers:check
node --experimental-sqlite --test --test-concurrency=2 tests/plain-worker-refresh.test.js tests/content-lifecycle.test.js tests/response-counterexamples.test.mjs tests/response-recovery-boundaries.test.mjs tests/lyra-recovery.test.mjs tests/response-scope-review.test.mjs tests/response-isolated.test.mjs tests/provider-catalog-build.test.js tests/agent-report.test.js tests/preparation-service.test.js tests/agent-diagnostics-complete.test.js tests/verification-plan.test.js tests/dashboard-snapshot-diagnostics.test.js
node --experimental-sqlite --test --test-concurrency=1 tests/platform/test-runner-gate.test.js tests/runtime-cleanup/contract.test.js
npm run test:ui
~~~

## 푸시 전 확인과 결과 기록

1. `git diff --cached --stat`, `git diff --cached --check`로 범위를 확인한다. 실제 대화, 인증값, 운영 포인터, 내보낸 ZIP은 제외한다. 작업 트리에만 있는 공통 도우미를 테스트가 가져오지 않는지 확인한다.
2. 커밋 후 `git worktree add --detach <저장소 밖의 빈 경로> HEAD`로 사본을 만든다. 그 사본에서 관련 회귀와 아래 검사를 실행한다. 실행 중인 사본의 소스를 바꾸지 않는다.
3. [2a0967b의 Bridge gates](https://github.com/jaehoon6523/app-web-agent-bridge/blob/2a0967b/.github/workflows/bridge-gates.yml) 기준 전체는 Ubuntu 24.04·Windows 2025 각각 Node 22.14.0·24에서 `npm run verify:all`이다. 최소 런타임은 Ubuntu 24.04 Node 22.5.0에서 `npm run verify:all -- --scope=minimum`이다. workflow 변경 시 해당 SHA 기준으로 갱신한다.
4. 로컬 결과와 원격 결과를 별도 기록한다. `2a0967b`의 로컬 전체 회귀에서 관측한 실패는 위 표에 남겼다. 해당 로그를 새 후보의 통과·실패 근거로 쓰지 않는다.

### 다음 PR 기록 양식

- PR 번호·주제 / head SHA / 실제 checkout SHA / Actions 링크
- 환경·최초 실패 단계 / 기대값과 실제값 / 원인 확정 여부
- 적용한 과거 근거 / 수정 파일·함수·커밋 / 재현 명령
- 로컬 결과 / 원격 전체·최소 결과 / 경고·skip·미실행
- 다음 변경에서 반복을 막을 검사 / 런북 또는 복구 이력 링크

<a id="worker-worktree-path-preflight"></a>
## Worker worktree 경로 사전검사 (2026-12-23)

- 같은 오류가 [Cycle G](workflow-evidence/architecture/web-critic/cycle-G.md)와 블라인드 감사 Run `plain_de565145-bc99-4a45-af26-c5bf9e97b6eb`에서 관측됐다. `src/orchestration/plain-worker-loop.js:34`는 Run 디렉터리 아래 `worktree`를 만들고, `GitChangeWorkspace.create`는 그 경로가 target Git 저장소 밖인지 검사한다. Controller/`plainRunRoot`가 저장소 안에 있으면 Worker 시작 전에 `Worker worktree must be outside the target repository.`로 실패한다.
- 예방: [런북 사전검사](BRIDGE_RUNBOOK.md#plain-worker-worktree-사전검사)에 따라 `WORKSPACE`/target realpath와 HEAD, `CONTROLLER_DATA_DIR`, conversationRoot, 예상 Run/worktree 경로를 먼저 확인한다. 실제 `GitChangeWorkspace.create` 빈 capture 및 cleanup 시험을 통과해야 새 Run을 만든다.
- 재현 기준: e59770f target root와 그 외부 임시 workspace를 제공해 create/capture/cleanup 실행. 예상 결과는 same target HEAD, `outside=true`, 빈 capture, cleanup 확인이다. 상세 실패·복구 기록은 [복구 이력](BRIDGE_TROUBLESHOOTING.md#worker-worktree-outside-target)과 `workflow-evidence/pr-impact-blind-audit/runtime-status.json`에 있다.
