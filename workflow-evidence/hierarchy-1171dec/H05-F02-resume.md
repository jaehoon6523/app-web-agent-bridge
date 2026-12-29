# H05-F02 교차 검토 재개

> 종료된 Run의 과거 지시문이다. 재실행하지 않는다. [완료 영수증](H05-F02-0138-completed.json)

기존 H05-F02 교차 Run을 실제로 재개해라. 계획이나 상태 확인으로 종료하지 마라. AGENTS.md, BRIDGE_RUNBOOK.md, BRIDGE_TROUBLESHOOTING.md와 이 폴더의 INDEX.md, H05-F02-start.md, H05-F02.md, H05-F02-Cross.md, H05-F02-proof.json, H05-F02-0138-prompt-review.json, H05-F02-0138-critic-turn-approved.json을 읽어라. 과거 PENDING 기록보다 승인 영수증과 현재 원장이 우선한다.

## 고정 대상

- 분석 기준 1171dec10f3e9a9265f42f59d7eb1923b95b416b, Bridge ceb372b, 운영 0.2.138, CHATGPT_WEB
- Run query_548d2668-f290-4afc-874c-ddd865de4b89
- requestId 255a3143-11a1-4122-9de0-8e142715e346
- Critic plain_turn_50ab97db-a27b-4e76-84c1-db5edd235d4a
- HELD captureId f41c37b4-e718-497c-9543-b6ec48a6df12
- reviewId a6729a09d0a86583968865aec7cf10e212d5bfbc6d02a65599acc3d9ba55f324

## 실행

1. 기존 Run과 transcript, 승인 원본과 영수증, 독립 답변 두 건과 교차 입력 지문을 확인해라. 이미 진행 중이면 관측하고 완료됐다면 영수증을 검증한다. 저장 후 ACK만 남았다면 공식 ACK 조정 절차만 사용한다. H04 및 H05 독립 검토를 다시 실행하지 마라.
2. 저장소 루트에서 `node scripts/sync-provider-catalog.mjs --check-published`와 `node workflow-evidence/hierarchy-1171dec/H05-F02-live.mjs inspect`로 사전 대조해라. 인증 서버·확장, 보존 모드, 활성 작업, 보호 Delivery 4건의 run/session/delivery/tab/document/frame을 전후 비교해라.
3. 최초 재개 조건은 RECOVERY_REQUIRED, Critic SUBMITTING, 실제 전송 1회, USER_MESSAGE_TEXT에 대한 기존 TURN 승인 APPROVED, 동일 HELD captureId, responseObserved=true, 동일 확장 소유권, Judge NOT_STARTED다. 기존 66,467B와 66,411B 지문을 영수증과 대조해라. 백틱 차이는 이번 Turn에서만 승인됐다. 재승인·재복사·anchor 추가·메시지 재입력은 하지 마라.
4. 위 조건을 충족하면 인증된 공식 POST /api/plain-sequential-query/query_548d2668-f290-4afc-874c-ddd865de4b89/resume 에 {"provider":"CHATGPT_WEB"}만 한 번 보내라. 기존 응답을 approvedHeldResponse로 검증하는 경로다. rebind, reuseUnsent, 기존 전송 스크립트, 새 Run, Critic 재전송은 금지한다. HELD 응답이 사라졌거나 귀속이 다르면 중단하고 실제 실패 조건을 남겨라.
5. HTTP 202 이후 Critic QUERY_PROMPT_APPROVAL_APPLIED, RESPONSE_RECOVERED, PERSISTED, ACK_CONFIRMED를 확인해라. 같은 Run의 순차 경로에서 미시작 Judge의 최초 전송 1회만 허용한다. 별도 수동 제출은 금지한다. Judge도 실제 응답 귀속·저장·ACK와 RUN_COMPLETED를 추적한다. Judge가 새로 PENDING이면 이번 승인으로 통과시키지 말고 비교 파일 위치·지문·차이와 원장 상태를 기록한 후 별도 승인을 기다려라.
6. 양쪽 저장·ACK 및 RUN_COMPLETED 확인 후 독립·교차 답변 네 건, 고정 소스와 기존 격리 24사례를 비교해라. 완료 수신 시점과 캡처 직전 검사의 실제 부작용, 내부 세션과 다음 Turn, 제출 시점 세션 고정 필요성, persistCapture.threadId 소비와 start·영속화 책임을 판정한다. 직접 어댑터와 서비스 재생성 경로, 외부 계약 미확정을 구분하고 최소 검증 위치를 제시해라.
7. 진행 트리, 구조 보고서, 교차 기록, 증명 파일과 런북에 결과·근거·호출 수를 반영해라. 운영 원장 직접 수정, 강제 ACK, 자동 승인, 재전송, 제품 코드 변경, 배포, 공급자 변경, 관리 대화에 조사 메시지 추가를 금지한다. 로컬 추론으로 실제 답변을 대체하지 마라. H06-F02는 질문과 범위만 준비한다.
