---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 인증과 등록 선후관계

[명세 홈](../bridge-implementation/README.md)



## 라우팅 우선순위

`/api` 폴백보다 먼저 등록되는 HTTP 계약을 [5.1 요청별 표](../bridge-implementation/http.md)에서 메서드와 경로로 식별한다. `app.all`의 3개 경로 및 `app.post` 반복문의 4개 동작은 각 경로에 처리기를 등록한다. 세 가지 작성창 초기화 경로는 `clearComposer`의 세 번째 인수로 검증 정책을 선택한다.

<a id="route-gates"></a>

## A01~A03 · 라우팅 선후관계

[서버 인증 미들웨어](../../src/server.js)와 [등록 코드](../../src/dashboard-routes.js)의 처리 순서를 적용한다. 표의 결과는 앞선 인증·작업 경합 검사를 통과한 요청 기준이다.

| ID | 요청 또는 환경 | 먼저 적용하는 처리기 | 이후 동작 |
|---|---|---|---|
| A01 | `requireDashboardRead` | `verifyDashboardAuthorization` | 조회 처리기. `POST /api/conversations/search`도 이 경계를 쓴다. |
| A01 | `requireDashboardMutation` | `verifyDashboardOrigin → verifyDashboardAuthorization` | 갱신 중, 자동 ACK 중, 허용되지 않은 활성 Plain 작업이면 503 `RUN_BUSY`. 허용하면 카운터를 증가시키고 `finish` 또는 `close`에서 한 번 감소 |
| A01 | `requireCriticContinuationMutation` | `requireDashboardMutation(...,{allowPlainRun:true})` | 활성 Plain 검사만 완화하고 각 이어가기 처리기가 저장된 Turn과 소유권을 대조한다. |
| A02 | `BRIDGE_ISOLATED_PLAIN_WORKER=1` | `registerPlainRoutes` 다음, 일반 명령·준비 처리기 앞에 등록한 POST 배열 처리기 | 아래 4개 경로 패턴은 409 `{code:"ISOLATED_PLAIN_WORKER_ONLY"}`로 종료 |
| A03 | 일반 모드 `POST /api/commands`의 `type==="run.start"` | 본문 형식 검사 → 직접 시작 거절 | 400 `command.error`. `executeDurable` 호출 전 종료 |
| A03 | `POST /api/runs/start` | `requireDashboardMutation` | 410 `PREPARATION_API_REQUIRED` |
| A03 | 내부 `DashboardController.execute({type:"run.start",payload})` | 작업·사전 점검·미종료 Run, `expectedVersion===0` 검사 | `mode==="CODE_CHANGE"` 또는 생략 시 `codeChanges.start`. `DISCUSSION`은 `provisionRun`으로 전달 |

| POST 등록 패턴 | 격리 모드 | 일반 모드에서 도달하는 처리기 |
|---|---|---|
| `/api/commands` | 409 | `commandReceipts` → `dashboard.executeDurable(req.body)` |
| `/api/preparations` | 409 | `preparationRoute("preparation.start")` |
| `/api/preparations/web` | 409 | `preparationRoute("web")` → `input.command` 허용 목록 검사 |
| `/api/preparations/:id/:action` | 임의의 한 경로 세그먼트에 대해 409 | `reply`, `approve`, `cancel`, `discard`를 반복 등록한다. 그 밖의 미등록 동작은 API 폴백으로 진행한다. |

`POST /api/preparations/tab-focus`는 `:id/:action`보다 한 세그먼트 짧다. 격리 차단 배열을 통과한 뒤 자체 처리기의 검사 결과를 반환한다.

## 로컬 대시보드

| 경계 | 검사 순서 |
|---|---|
| `loadConfig` | `HOST` 기본 `127.0.0.1`. `isLoopbackHost`가 허용하는 `localhost`, `127.0.0.1`, `::1`. `PORT` 기본 8787, 범위 1–65535 |
| `verifyLocalBrowser(req)` | `remoteAddress`가 `127.0.0.1`, `::1`, `::ffff:127.0.0.1` 중 하나이고 `Host`는 `new URL(runtimeConfig.baseUrl).host`와 일치. `Sec-Fetch-Site: same-origin`, 허용 Origin 검사 |
| `POST /api/dashboard/session` | 로컬 브라우저 확인 → `{token,staticTokenConfigured,plainWorkerAvailable}`. `LocalSessionAuthenticator.issue`가 브라우저 세션 발행 |
| `verifyDashboardAuthorization` | 설정된 `DASHBOARD_TOKEN` 검증을 먼저 시도한다. `LocalAuthError`이면 브라우저 세션으로 검증한다. `Authorization: Bearer <token>` |
| `requireDashboardRead` | Authorization 검증. `POST /api/conversations/search`에도 적용 |
| `requireDashboardMutation` | Origin → Authorization → 업데이트·자동 ACK·Plain 실행 경합 확인 → `dashboardMutations++` → 응답 `finish` 또는 `close`에서 한 번 감소 |
| `requireCriticContinuationMutation` | `allowPlainRun:true`로 위임. 실제 이어가기 소유권과 기존 실행 판정은 [src/plain-routes.js](modules/src/plain-routes.js.md)의 각 처리기에 있다. |
| `POST /api/dashboard/copy-extension-secret` | `verifyLocalBrowser` 및 브라우저 세션 토큰 검사. `Cache-Control:no-store`, 설정 여부와 복사 중복 검사 후 [src/security/extension-clipboard.js](modules/src/security/extension-clipboard.js.md) 호출 |
| 공개 조회 | `GET /api/health`와 `GET /api/preflight`는 별도 인증 미들웨어 없이 등록. 정적 파일은 `publicDir`에서 제공 |

## Web 확장과 공급자

- `DEMO_MODE=false`에서 `WEB_EXTENSION_SHARED_SECRET`과 `WEB_EXTENSION_EXPECTED_IDENTITY` 설정 여부가 다르면 설정 오류다. `MIN_SHARED_SECRET_BYTES=32`다. `extensionConfigured`는 `demoMode===false && webExtension?.enabled===true`다.
- [src/runtime/web/auth.js](modules/src/runtime/web/auth.js.md)의 `WebExtensionAuthenticator`가 `nonce`, `challengeId`, 만료 시각을 발급한다. 기본 `challengeTtlMs`는 30,000이다. `computeWebChallengeHmac`은 공유 비밀로 UTF-8 nonce의 HMAC-SHA256을 계산해 hex로 반환한다. 검증 시도마다 nonce를 소비한다.
- 인증 응답의 `extensionIdentity`가 기대값과 다르면 후보를 `pendingPairing`에 5분간 보관하는 분기가 있다. `POST /api/extension-pairing`은 `candidateIdentity`, `expectedCurrentIdentity`, `unresolvedStateConfirmed===true`, 사용 중 소유권을 다시 검증한다.
- `BOUND`와 `ROOT_READY` 결속은 `documentId`가 있고 `frameId===0`이어야 한다. [src/runtime/web/binding.js](modules/src/runtime/web/binding.js.md)가 대화 URL과 워크플로별 대상 결속을 검증한다.

| provider | rootUrl | route | workflows | reviewAttachments | responseAccess |
|---|---|---|---|---|---|
| `CHATGPT_WEB` | `https://chatgpt.com/` | `legacy-thread` | `plain`, `review` | true | `dom-only` |
| `CLAUDE_WEB` | `https://claude.ai/new` | `/chat/` | `plain`, `review` | false | `dom-only` |

`CODE_WORKER_PROVIDER`는 `codex`, `deepseek`, `claude`, `qwen`, `gemini`를 허용한다. Codex 실행 승인 정책은 `untrusted`다. [src/runtime/codex/approval-bridge.js](modules/src/runtime/codex/approval-bridge.js.md)의 런타임 승인과 [src/orchestration/worker-approval-authority.js](modules/src/orchestration/worker-approval-authority.js.md)의 작업 권한, `code.apply`의 후보 승인은 각기 다른 검증 식을 사용한다.

## 7. 상태 관리 및 동작 흐름
