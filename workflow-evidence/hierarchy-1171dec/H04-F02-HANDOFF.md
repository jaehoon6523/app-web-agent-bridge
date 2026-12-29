# H04-F02 교차 Judge 응답 복구 인수인계

**인계 종료** [운영 완료](H04-F02-0138-live-completed.json). 기존 Judge 저장·ACK 완료. 이전 재개 명령을 실행하지 않는다.

### 이전 기록

2026-12-29 10:45 KST 기준 · 운영 0.2.137 · 저장소 HEAD `44a42fd` · 후속 수정 미커밋·미배포

**H04-F02는 미완료다. Judge는 이미 한 번 전송됐다. 기존 답변만 복구한다.** 기존 대화에서 답변과 완료 표식을 관측했으나 Bridge가 그 답변을 해당 Turn에 귀속해 저장하지 못했다. 지금 같은 운영 빌드에서 resume을 반복하지 않는다. H05-F02는 시작하지 않았다.

이 문서는 현황 인계용이다. 배포·복구 실행 지시를 겸하지 않는다. 다음 작업자는 [AGENTS](../../AGENTS.md), [런북](../../BRIDGE_RUNBOOK.md), [복구 이력](../../BRIDGE_TROUBLESHOOTING.md)을 읽고 아래 시점 이후 진행된 작업이 있는지 먼저 확인한다.

## 1. 보존 대상과 현재 상태

| 항목 | 고정값 또는 확인 결과 |
|---|---|
| 구조 분석 기준 | `1171dec10f3e9a9265f42f59d7eb1923b95b416b` |
| 공급자 | `CHATGPT_WEB` |
| 교차 Run | `query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff` · `RECOVERY_REQUIRED` |
| requestId | `ac4a324b-a64e-41f8-bd00-e212c9c4e3d6` |
| Critic | `plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724` · 제출 1회 · 응답 지문 일치 · `ACK_CONFIRMED` |
| Judge | `plain_turn_14f2dcb1-aad1-4ecb-b4e3-88d1a28a7e47` · 제출 1회 · `SUBMITTING` · TURN 입력 승인 유지 · 응답 저장·ACK 없음 |
| 확장 | Judge의 Run·세션·Turn 소유권 일치 · `responseObserved=false` |
| 보호 Delivery | [기준 4건](H03-F02-X4-0128-preflight.json)의 run·session·delivery·tab·document 지문·frame 모두 일치. 이 비교는 각 전달의 완료 여부를 판정하지 않는다. |

인계 시 인증 health, selector-diagnostics, delivery-review와 디스크 원장·transcript를 읽기 전용으로 대조했다. 서버·확장 모두 0.2.137이고 runtimeReady·webConnected·보존 모드는 true였다. transcript의 `UI_SEND_ATTEMPT_CONFIRMED`는 각 Turn 1회, `RUN_COMPLETED`는 0회다. 이번 인계 중 운영 변경·복구 호출·재전송은 없었다.

| 인계 시 SHA-256 | 값 |
|---|---|
| run.json | `65f8bfe8c08ab3965cf36b6057a4a6d8b1e4aca8175adabbed6b22c10240cda3` |
| transcript.jsonl | `d538c69abcd323ededa92558f959d7eff5098bcc0ef4e1858e5e84a405d9c7f1` |

지문이 바뀌었으면 새 이벤트와 영수증부터 읽는다. 위 상태로 되돌리지 않는다. 게시·디스크·인증 빌드와 런처 VERIFIED는 [이전 배포 기록](H04-F02-0137-after.json)에서 확인할 수 있다. 이번 인계에서는 전체 빌드 대조를 다시 수행하지 않았다.

## 2. 무엇이 달라졌나

| 시점 | 확인한 사실 | 다음 작업에 미치는 영향 |
|---|---|---|
| H03-F02-X4 | [0.2.131에서 완료](H03-F02-X4-0131-resume.md) | 현재 대상은 별도의 H04 교차 Run이다. X4를 다시 실행하지 않는다. |
| H04 독립 검토 및 교차 Critic | 격리 구조 시험 14건과 독립 답변 두 건 확보. 교차 Critic은 0.2.134에서 기존 응답 저장·ACK 완료 | 독립 검토와 Critic을 반복하지 않는다. |
| [0.2.135](H04-F02-0135-outcome.json) | Judge 전송 직후 본문 불일치, 이후 기존 탭 탐색 실패 | 전송된 Turn으로 취급한다. |
| [0.2.136](H04-F02-0136-judge-approved.json) | Judge 입력 차이를 검토해 TURN 승인. 당시 인접 응답 ID가 없어 승인에 응답 연결 정보가 없다. | 입력 승인은 답변 귀속이나 저장을 증명하지 않는다. |
| [0.2.137 공식 관측](H04-F02-0137-observation.json) | 사용자 ID를 찾았으나 `USER_IDENTITY_UNCONFIRMED` 발생. 코드상 다음 메시지 검사가 실행되지 않았다. | 이 결과로 응답이 없다고 결론 내릴 수 없다. |
| [후속 DOM 대조](H04-F02-0137-same-user.md) 및 [연결 시험](H04-F02-0137-dom-ack.md) | 같은 기존 대화에서 답변 노드와 완료 표식 1건, 사용자 복사 버튼을 확인했다. | 후속 관측이 이전 화면 기록보다 최신이다. 수정본의 운영 판정은 아직 없다. |

0.2.125부터 0.2.137까지는 버전 번호 13개에 해당한다. 재게시·적용 보류가 있었으므로 실제 배포 횟수로 사용하지 않는다. 0.2.138은 아직 배포되지 않았다.

## 3. 미배포 변경과 검증 한계

| 수정 위치 | 고친 동작 |
|---|---|
| [ChatGPT 어댑터](../../extension/runtime/providers/chatgpt-page.js) | 사용자 본문 내부 검색 표식을 단일 외부 본문으로 묶는다. 한 응답 노드의 동일 ID 반복을 한 번만 센다. 별도 노드 중복·다른 ID·본문 ID 충돌은 거절한다. |
| [확장 DOM 검사](../../extension/runtime/message-dom-inspection.js)와 [서버 결과 처리](../../src/orchestration/message-dom-inspection.js) | 어댑터 예외와 목록 불일치를 `identityFailure`로 구분한다. 복사 버튼 표시가 바뀌어도 사용자 본문 노드·내용·소유권을 다시 확인한다. |
| [순차 Query](../../src/orchestration/plain-sequential-query.js) | 이미 `TAB_NOT_BRIDGE_OWNED`로 정리를 건너뛴 Critic 탭에 같은 요청을 반복하지 않는다. |

실제 사용자 버블에서 검색 표식 3개와 내부 링크를 확인했다. 세 번째 표식의 태그는 확인하지 못했다. 실제 응답 속성에는 동일 ID 두 개가 있었다. 운영 어댑터가 당시 어느 줄에서 먼저 실패했는지는 영수증에 없다. 축약 DOM에서 중첩 표식은 `UI_CONTRACT_CHANGED`, 반복 ID는 `DOCUMENT_LOCAL`을 각각 재현했다. 버튼 표시 변화로 인한 `TAB_CHANGED`도 격리 재현 결과다.

**남은 핵심 불확실성은 현재 공급자가 돌려줄 복사값이다.** Judge 전송 문자열은 143,232바이트, 승인한 복사본은 156,421바이트, 관측 DOM은 140,263바이트다. 세 값은 출처가 다르다. 기존 승인에 응답 연결 정보가 없어 복구 중 원문 대조가 필요할 수 있다. 현재 복사 결과가 기존 승인과 일치한다고 가정하거나 승인 정보를 소급 생성하지 않는다.

신규 시험은 [메시지 식별](../../tests/chatgpt-search-identity.test.mjs), [DOM부터 ACK까지](../../tests/query-judge-dom-ack.test.mjs)다. [기존 진단 시험](../../tests/message-dom-inspection.test.js)도 변경됐다. 작업 트리에 별도 미추적 자료가 많으므로 인계 대상 파일과 구분한다.

```powershell
node --test tests/chatgpt-search-identity.test.mjs tests/message-dom-inspection.test.js tests/query-judge-dom-ack.test.mjs
```

[직전 12개 파일 회귀](H04-F02-0137-dom-ack.md)는 194/194 통과했다. 이 인계에서는 재실행하지 않았다. 실제 어댑터·콘텐츠 수신기·확장 상태 저장소·증거 저장·ACK 처리기를 사용했다. DOM과 문자열은 합성했고 Chrome API와 통신 채널은 시험 구현이었다. 운영 전체 DOM, 현재 복사 반환값, 실제 배포 후 연결과 운영 저장·ACK는 검증 범위 밖이다.

## 4. 실행 지시를 받은 뒤의 판단 순서

1. 현재 원장과 확장 소유권을 우선한다. 진행 중이면 관측한다. 저장 후 ACK만 남았다면 공식 ACK 조정만 사용한다. 완료됐으면 영수증을 검증하고 종료한다.
2. 수정본이 미배포면 운영 복구를 반복하지 않는다. 배포 지시가 있으면 관리 런처와 런북을 따른다. 게시 카탈로그, 디스크, 인증 서버·확장 빌드, 런처 VERIFIED, 대상 탭 수신기와 보호 4건을 전후 비교한다.
3. [원래 대화 지문](H04-F02-0135-judge-route.json)으로 같은 프로필에서 대상 탭 하나를 확인한다. 공식 GET `/api/message-dom-inspection`에 runId, controllerMessageId=Judge Turn, 검증한 conversationUrl, inspectControls=1을 지정한다. 제출 사용자 ID, 유일한 인접 assistant ID, 완료 표식, 소유권, 문서·frame 0, 유휴·빈 작성창·무첨부를 확인한다. 검사 필드가 누락되면 해당 조건은 미확정이다.
4. `USER_IDENTITY_UNCONFIRMED`이면 identityFailure와 수신기 빌드를 확인한다. `NO_ADJACENT_ASSISTANT_IN_DOM`이면 사용자는 확인됐지만 인접 답변은 확인되지 않은 상태다. 두 경우 모두 동일한 요청을 반복하지 않는다.
5. 기존 응답 귀속 근거와 동일 Judge의 `SUBMITTING` 복구 전용 분기가 확인된 경우에만 [재개 절차](H04-F02-0137-resume.md)의 POST `/api/plain-sequential-query/{runId}/resume`을 동일 조건에서 한 번 호출한다. 본문은 `{"provider":"CHATGPT_WEB"}`만 사용한다. 새 불일치는 expectedPath·observedPath와 지문을 대조하고 별도 승인 지시를 기다린다.
6. HTTP 202 이후 `QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED → RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED → RUN_COMPLETED`를 실제 원장과 영수증으로 확인한다. 각 역할 누적 전송 1회와 보호 소유권을 재대조한다.

새 Run·Turn, 재전송, 재생성, rebind, reuseUnsent, 임의 재승인, Critic 승인 전용, 원장 직접 수정, 강제 ACK·reload, 다른 공급자 사용은 금지한다. 이전 실행 스크립트를 그대로 재실행하지 않는다. 차단되면 첫 실패 단계와 관측 근거, 호출 수, 남은 조건만 기록한다.

## 5. 원래 구조 분석으로 복귀할 조건

양쪽 교차 응답 저장·ACK와 Run 완료 후 [H04 보고서](H04-F02.md), [교차 기록](H04-F02-Cross.md), [증명](H04-F02-proof.json)의 독립 답변·교차 답변·고정 소스·격리 14건을 비교한다. 아래 항목은 격리 관측이며 최종 판정은 보류 중이다.

- **Q1** Generic 제출 세션 S1과 완료 세션 S2가 달라도 capture와 candidate가 생성됐다. 실제 공급자 계약 위반 여부를 구분한다.
- **Q2** 서비스 저장 콜백에서 `persistCapture.threadId`를 소비하지 않았다. 최종 후보와 저장된 세션 귀속에 미치는 영향을 판정한다.
- **Q3** `start()` 두 번 호출에서 세션 생성과 자식 프로세스 실행은 각각 한 번이었다. 두 번째 호출의 실질 책임과 제거 대조 결과를 비교한다.

판정 근거와 반례를 [진행 트리](INDEX.md)에 연결한다. H05-F02는 질문과 코드 범위만 준비한다.
