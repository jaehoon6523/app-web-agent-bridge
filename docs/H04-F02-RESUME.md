# H04-F02 교차 검토 재개 프롬프트

0.2.132에서 H04-F02의 기존 교차 Run을 재개해라. 실제 Bridge에서 Critic을 재전송 없이 복구하고, Critic 저장·ACK 후 같은 Run의 Judge까지 완료해라. 계획이나 상태 조회로 끝내지 마라.

먼저 AGENTS.md, BRIDGE_RUNBOOK.md, BRIDGE_TROUBLESHOOTING.md를 읽어라. workflow-evidence/hierarchy-1171dec/ 아래 INDEX.md, H04-F02.md, H04-F02-proof.json, H04-F02-Cross.md, H04-F02-cross-diagnostics.json, H04-F02-0132-after.json, H04-F02-0132-handoff.jsonl과 독립 응답 두 건의 원문·영수증을 대조해라. 0.2.131 기록은 과거 실행 증거다. 운영 기준은 0.2.132다.

## 고정 대상

- 분석 기준 1171dec10f3e9a9265f42f59d7eb1923b95b416b
- 공급자 CHATGPT_WEB
- 독립 Run plain_4bf8987b-66ea-4f47-953c-1cd1e6558306
- 교차 Run query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff
- requestId ac4a324b-a64e-41f8-bd00-e212c9c4e3d6
- Critic Turn plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724
- 관측 사용자 메시지 e29e3170-5a2c-49a1-821e-dfa7209a7de7
- 운영 빌드 build-d78933e320ca81de37397107218740d95762f4885949254c73589632f610297b

## 실행

1. 인앱 대시보드와 인증 API, 실제 원장에서 서버·확장·대상 수신기 버전, 게시·디스크·인증 빌드, runtimeReady, 소유권, 탭과 대화, 문서, 유일한 사용자·응답 쌍, 완료·유휴 상태와 충돌 여부를 다시 확인해라. 보호 Delivery 4건을 전후 대조해라. H03-F02-X4는 완료 상태로 보존해라. 기존 준비나 Worker 표시는 원장 및 실제 작업과 구분해라.

2. GET /api/plain-sequential-query?runId=query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff 로 현재 진행 상태를 대조해라. 배포 직후 RECOVERY_REQUIRED, Critic SUBMITTING, Judge NOT_STARTED였다. 기존 UI 전송 시도 1건, 사용자 ID, 이후 전송·저장·ACK와 진행 중 작업 유무를 확인해라. 이미 진행됐다면 완료한 단계를 반복하지 말고 현재 상태에서 이어가라.

3. H04-F02-cross-request.json의 파일 SHA-256은 63f5326975c9b3c306062156006f123bbee25c79c684e221f7d805af3d57d3f7이다. 아래 세 값을 구분해라.

- 원장 원문 135,051바이트, SHA-256 69929b8066245da05ec418cd848a88d3e072bb77e0285609c6de12f9f24d507c
- ChatGPT 전송 기준 133,741바이트, SHA-256 9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38
- 이전 DOM textContent 관측 130,852바이트

전송 기준은 당시 작성창에서 CRLF 1,310개가 LF로 변환된 결과다. 원장을 변경하지 마라. DOM bodyMatch=false만으로 복구를 중단하지 마라. 전송 기준과 정확히 일치하는 본문 또는 동일 메시지의 검증된 공급자 원문 복사가 필요하다. 응답 인접성만으로 귀속하지 마라. 복사 결과를 임의로 정규화하거나 검증을 완화하지 마라.

4. 기존 H04-F02-live-review.mjs의 0.2.131 복구 의도 기록을 지우거나 이전 모드를 그대로 반복하지 마라. 현재도 동일한 SUBMITTING 미확정 전송이며 공식 복구가 가능할 때, 별도 0.2.132 실행 증거에 호출 의도를 먼저 남겨라. 기존 인증 방식과 동일 출처 Origin으로 아래 공식 API를 한 번 호출해라. 인증값은 출력·저장하지 마라.

POST /api/plain-sequential-query/query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff/resume
{"provider":"CHATGPT_WEB"}

신규 Run 생성, Critic 재전송, rebind, reuseUnsent, 작성창 입력·삭제, 대화 교체, 수동 ACK, 원장 직접 수정, 다른 공급자 전환, 제품 수정과 재배포를 금지한다. HTTP 202나 타임아웃을 성공 또는 미전송으로 간주하지 마라. 결과가 불명확하면 GET과 원장으로 추적하고 중복 POST하지 마라.

5. Critic의 기존 답변 귀속·원문 저장·ACK를 확인하고 추가 전송 0건을 입증해라. 같은 순차 Run이 이어서 수행하는 Judge의 최초 전송 1건은 허용한다. Judge가 이미 시작됐다면 새로 전송하지 마라. 두 교차 답변의 저장·ACK와 RUN_COMPLETED를 확인해라. 장애 시 최초 실패 계층, 실제 확장 요청 여부, QUERY_PROMPT_COPY_REQUIRED와 복사 증거 유무, 확인 가능한 지문·길이, 전송·저장·ACK를 구분해라. 증거가 없으면 미확정으로 기록해라.

6. 완료 후 독립 답변 두 건과 교차 답변 두 건, 1171dec 소스와 격리 시험을 대조해라. Q1의 동일 Turn 세션 변경과 다음 Turn 전파, Q2의 persistCapture.threadId 소비 여부, Q3의 Generic start 중복 및 저장 책임을 실제 호출 흐름 단위로 판정해라. 레거시·공회전·중복·보호 책임, 제거 반례, 계측 한계, 외부 계약 미확정 사항을 구분해라.

H04-F02-Cross.md, H04-F02.md, H04-F02-proof.json, INDEX.md 및 런북을 갱신하고 이전 증거를 보존해라. 완료 조건을 충족하기 전에는 구조 판정을 확정하지 마라. H05-F02는 필요한 질문과 코드 범위만 준비하고 실행하지 마라.
