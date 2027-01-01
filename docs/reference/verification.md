---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 검증 원장

[명세 홈](../bridge-implementation/README.md)

아래 실행 결과는 직전 명세 보완의 격리 시험 기록이다.

<a id="verification-ledger"></a>

## 분기별 검증 원장

**실행 합계 29건 통과, 실패 0건, 건너뜀 0건.** E01은 기존 시험 세 파일에서 선택한 25건, E02는 [보완 시험](../bridge-implementation/verification.test.mjs) 4건이다. V04는 HTTP 처리기와 영속 처리기 두 시험에 대응한다.

| 구분 | 실행 환경 | 결과 |
|---|---|---|
| 소스 기준 | `6091a40f78d739f07f35afb1952b21bdd92a9d1c` 작업 트리 · [파일 식별자](../bridge-implementation/sources.md) | 정적 대조와 실행 판정을 분리한다. |
| E01 | Windows x64 · Node.js v22.14.0 · `node:test` · `--experimental-sqlite` · 일반 로컬 권한 · 임시 Git/SQLite, loopback HTTP 및 모의 전송 | 기존 시험 25건 통과 · 실패 0 · 건너뜀 0 |
| E02 | 같은 OS·Node.js · [명세 분기 시험](../bridge-implementation/verification.test.mjs) · 임시 Git/SQLite 및 역할별 파일 · 모의 요청·전송 | 추가 시험 4건 통과 · 실패 0 · 건너뜀 0 |
| 관측 범위 | 격리 Git·SQLite·모의 확장·모의 웹 세션 · 각 시험 내 새 식별자 | V01~V07 총 7개 검증 항목에 E01 25건, E02 4건을 대응한다. 실제 공급자·운영 Run 관측은 집계에서 제외한다. |

| ID · 진입 분기 | 시험명 · 근거 위치 | 직접 검증한 assertion | 환경 · 결과 |
|---|---|---|---|
| V01 · A01/A03 | [HTTP dashboard enforces authentication and forbids direct run.start approval bypass](../../tests/dashboard-controller.test.js#L164) | 시작 capability 미노출. 상태 조회 401·200, 잘못된 Origin 403, 인증된 `run.start` 400 `command.error`, 준비 합의 승인 안내, `store.listRuns().length===0` | E01 · 1/1 통과 |
| V02 · C03/C04 | [V02 reviewed identity and apply count](../bridge-implementation/verification.test.mjs#L12) | `candidateId`, `reviewId`, `artifactHash`, `baseCommit`을 한 번에 하나씩 변조한다. 4회 모두 거절, `AWAITING_APPLY` 및 원래 인덱스 트리 유지, `apply` 0회. 원본 승인 시 1회, Run·application 모두 `APPLIED`, `write-tree===candidateTree` | E02 · 1/1 통과 |
| V03 · C04/C05 | [F04 binds read-only diagnostics to an applied run and an uncertain receipt](../../tests/f04-apply-receipt.test.js#L10) | `finishCommand` 실패 주입 후 저장소 재개. `APPLIED`와 `INTENT` 동시 잔존, 재접수 `RECOVERY_REQUIRED`, `APPLIED`·`AMBIGUOUS`·`NOT_APPLIED` 진단 및 일반 오류 분기. 추가 적용 0회, 목표 파일·HEAD·인덱스·Run·영수증 대조 | E01 · 1/1 통과 |
| V04 · C01/C02 | [V04 different commands in HTTP receipt cache](../bridge-implementation/verification.test.mjs#L32) · [F04 preserves conflict, in-flight and completed receipt handling](../../tests/f04-apply-receipt.test.js#L69) | 등록 처리기에서 같은 ID의 다른 명령은 409 `{error}`, `executeDurable` 호출 1회. 컨트롤러 직접 시험은 다른 Run에 `RUN_VERSION_CONFLICT`, 진행 중·완료 후 같은 요청 결과 일치, `executions===1`, `finish===1`, `observations===0` | E02 1/1 · E01 1/1 통과 |
| V05 · Q02/Q08 | [post-dispatch recovery](../../tests/plain-sequential-query-response-recovery.test.js#L16) · [재시작 검증](../../tests/plain-sequential-query-response-recovery.test.js#L183) · [valid 분기](../../tests/plain-sequential-query-response-recovery.test.js#L304) | 재시작 복구 성공 입력에서 저장 응답과 원문 일치, `CRITIC.state==="ACK_CONFIRMED"`, ACK 1회, `RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED`. `valid` 분기에서 `assert.deepEqual(options.expected,response.binding)`과 제출 0회를 검사한다. | E01 · 공급자·캐시·결속별 22/22 통과 |
| V06 · Q03 | [V06 resume saved Judge response](../bridge-implementation/verification.test.mjs#L53) | 저장된 JUDGE 응답과 일치하는 ACK를 제공한다. Web 호출 배열이 `["inspectDelivery"]`, 저장한 역할은 `ACK_CONFIRMED`, Run은 `COMPLETED`, 마지막 이벤트 두 건은 `ACK_CONFIRMED_RECOVERED → RUN_COMPLETED` | E02 · 1/1 통과 |
| V07 · Q06/Q07 | [V07 resume saved Judge response](../bridge-implementation/verification.test.mjs#L53) | `inspectDelivery → inspect → acknowledgeDelivery({turnId})` 순서. ACK의 `runId`만 다르게 반환하면 저장 Run의 `state`·`status`는 `RECOVERY_REQUIRED`, 역할의 `recovery`는 `ACK_UNCONFIRMED`. `confirm`과 신규 제출, `RUN_COMPLETED` 기록 0회 | E02 · 1/1 통과 |

V04의 HTTP 시험은 인증을 통과한 뒤 실행되는 등록 처리기를 직접 호출한다. V06·V07은 CRITIC의 확인 상태와 정리된 역할 탭을 설정하고 JUDGE의 `RESPONSE_SAVED`부터 재개한다. V06은 Q03의 기존 ACK 일치 분기를 재현한다. Q01의 저장 응답 누락, Q04의 승인 보류, Q07의 다른 세 불일치 필드는 [분기표](delivery.md#query-ack)의 정적 대조 범위다.

## 재현 명령

저장소 루트의 PowerShell에서 실행한다. 환경 변수는 시험 프로세스에 적용한다.

~~~powershell
$env:BRIDGE_ISOLATED_PLAIN_WORKER='0'
$env:BRIDGE_PRESERVE_PENDING_DELIVERIES='0'

# E01
node --experimental-sqlite --test --test-concurrency=1 --test-name-pattern='HTTP dashboard enforces authentication|F04 binds read-only|post-dispatch recovery' tests/dashboard-controller.test.js tests/f04-apply-receipt.test.js tests/plain-sequential-query-response-recovery.test.js

# E02
node --experimental-sqlite --test docs/bridge-implementation/verification.test.mjs
~~~

| 실행 경계 | 관측값 | 판정 범위 |
|---|---|---|
| 제한 셸 · 최초 기본 환경 | `dashboard-controller.test.js:188`에서 기대 400, 관측 409 | V01 최초 조건 불일치 |
| 제한 셸 · 격리 변수 0·0 | E01 15/25 통과. V01 및 순차 질의 재시작 계열 9건의 `Shutdown failed at agentReport.close` | 별도 서버 종료 재현에서 임시 진단 저장소 `claim.json`의 `link` 호출이 `EPERM`으로 거절됐다. |
| 일반 로컬 권한 · 동일 E01 | TAP `tests 25`, `pass 25`, `fail 0`, `skipped 0` | V01·V03·V04·V05 |
| 제한 셸 · E02 | TAP `tests 4`, `pass 4`, `fail 0`, `skipped 0` | V02·V04·V06·V07 |

## 산출물별 범위와 집계 기준

| 기준 | 포함 위치 | 집계 방식 |
|---|---|---|
| 기능별 진입·검증 | 2.2.1절 F01~F12, 8.4절 V01~V07 | 기능과 실행 분기로 식별한다. 같은 시험이 여러 ID에 대응할 수 있다. |
| Express 등록 | 5.6절, 5.6.1절, 5.6.2절 | 등록식, 조건부 선행 처리기, 배열 원소, 반복 전개 경로를 구별한다. |
| 함수·콜백 | 9절 및 [모듈 색인](../bridge-implementation/modules.md) | 모듈별 선언 행·열로 식별한다. `module` 초기화 행과 중첩 호출의 반복 표시는 함수 수에서 제외한다. |
| 문서·검증 자료 | [요구사항](../bridge-implementation/TODO.md), [격리 시험](../bridge-implementation/verification.test.mjs) | 보완 계약과 assertion 위치를 연결한다. 이 파일들은 1절의 제품 모듈 수와 해시 인벤토리 외부에 있다. |

<a id="scope-check"></a>

## 정적 범위 대조

| 검사 | 구현과 비교한 결과 |
|---|---|
| 입력 집합 | [인벤토리](../bridge-implementation/sources.md) 440건의 바이트 수와 SHA-256 일치. 남은 차이 0건 |
| 선언과 참조 | Acorn으로 JS·MJS 413개를 재파싱한 결과 함수 노드 8,528개, import·재수출·동적 import 1,646개. 상대 경로가 인벤토리 밖으로 나가는 리터럴 0건 |
| 등록식 | src의 Express 앱 등록식 66개. use 7개와 그 외 59개를 구분한다. 조건부 POST 배열과 반복 등록의 전개는 5.6.1~5.6.2절에 있다. |
| 상호 참조 | 정적 인덱스는 모듈·함수·호출식별 상세 근거다. 런타임 시나리오의 결과는 [E01·E02](#verification-ledger)의 시험 범위에만 대응한다. |

## 9. 모듈별 상세 계약

함수 표의 `module` 행은 파일 최상위 초기화 구문이다. 함수 표는 `선언·입력 → 호출 대상과 인수 → 반환 및 throw → 대입과 상태 갱신 → 분기 조건` 순서다. `파일:행 · 열`은 파일 내 식별자다. `async` 함수의 반환식은 Promise 이행값을 나타낸다. 선언된 타입, 런타임 검사 및 반환 객체를 해당 구현 단위에 표시한다. 동적 호출의 수신자는 호출 인수와 주입 위치를 따른다.

| 절 | 계약 묶음 | 모듈 | 주요 경계 |
|---|---|---|---|
| 9.1 | [extension](../bridge-implementation/contracts/extension.md) | 7 | 서비스 워커, 탭, 설정, 콘텐츠 이벤트 |
| 9.2 | [extension/runtime](../bridge-implementation/contracts/extension-runtime.md) | 46 | 결속·전송 기록·보관·DOM 응답·공급자 |
| 9.3 | [extension/selectors](../bridge-implementation/contracts/extension-selectors.md) | 5 | 작성창, 메시지, 전송 및 중지 선택자 |
| 9.4 | [provider/sdk](../bridge-implementation/contracts/provider-sdk.md) | 2 | 공급자 빌드와 페이지 런타임 |
| 9.5 | [provider/sdk-conformance-tests](../bridge-implementation/contracts/provider-sdk-conformance-tests.md) | 17 | 공급자 적합성 및 DOM 시험 도구 |
| 9.6 | [provider/sdk-provider-template](../bridge-implementation/contracts/provider-sdk-provider-template.md) | 2 | 공급자 템플릿과 선언 연결 |
| 9.7 | [public](../bridge-implementation/contracts/public.md) | 27 | 브라우저 요청, 화면 상태, 사용자 동작 |
| 9.8 | [scripts](../bridge-implementation/contracts/scripts.md) | 74 | CLI 기동·동기화·이관·검증·패키징 |
| 9.9 | [scripts/diagnostics](../bridge-implementation/contracts/scripts-diagnostics.md) | 3 | 명령줄 진단 |
| 9.10 | [scripts/e2e](../bridge-implementation/contracts/scripts-e2e.md) | 31 | 격리 브라우저 및 복구 검증 |
| 9.11 | [src](../bridge-implementation/contracts/src.md) | 12 | 호스트, HTTP, Plain, 대화, 설정 |
| 9.12 | [src/diagnostics](../bridge-implementation/contracts/src-diagnostics.md) | 15 | 요청 관찰·보고·장애 복구 기록 |
| 9.13 | [src/domain](../bridge-implementation/contracts/src-domain.md) | 25 | 실행, 메시지, 정책, 형식 검증 |
| 9.14 | [src/evidence](../bridge-implementation/contracts/src-evidence.md) | 4 | 산출물, 원문 및 결정 증거 |
| 9.15 | [src/orchestration](../bridge-implementation/contracts/src-orchestration.md) | 66 | 작업 조정, 평가, 준비, 탭, 복구 |
| 9.16 | [src/persistence](../bridge-implementation/contracts/src-persistence.md) | 30 | SQLite, 이력, 이벤트 체인, 투영 및 원장 |
| 9.17 | [src/repository](../bridge-implementation/contracts/src-repository.md) | 3 | Git 작업 공간과 폴더 선택 |
| 9.18 | [src/runtime](../bridge-implementation/contracts/src-runtime.md) | 33 | CLI, Web, Worker 및 세션 수명 |
| 9.19 | [src/security](../bridge-implementation/contracts/src-security.md) | 5 | 인증, 비밀값, 증거 편집, 공개 표현 |
| 9.20 | [tests/helpers](../bridge-implementation/contracts/tests-helpers.md) | 6 | 도구에서 참조하는 테스트 보조 함수 |
