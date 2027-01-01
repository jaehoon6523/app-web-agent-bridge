# H05-F02 교차 검토

## 2026-12-29 12:07 UTC · 완료

사용자 승인 후 기존 Judge의 지문·HELD captureId·확장 소유권을 재대조했다. 승인 POST 2회 중 첫 요청은 Origin 누락으로 403 거절, PENDING 유지 확인 후 TURN 승인 1회 적용. provider만 지정한 resume 1회로 QUERY_PROMPT_APPROVAL_APPLIED → RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED → RUN_COMPLETED 확인. 전 구간 Critic 승인 이후 resume 합계 4회, UI 제출은 양쪽 누적 각 1회. Judge 4,118B와 Critic 8,024B의 저장 지문이 영수증과 일치했다. ACK 후 활성 응답 표시가 해제됐고 마지막 ACK가 Judge Turn과 일치했다. 보호 4/4 유지. [완료 영수증](H05-F02-0138-completed.json) · [최종 판정](H05-F02.md). 아래는 당시 기록이다.

## 2026-12-29 10:56 UTC · Judge 별도 승인 대기

Critic은 기존 TURN 승인 적용 후 재전송 없이 복구·저장·ACK가 완료됐다. Judge는 첫 호출에서 DOCUMENT_NOT_FOCUSED로 확정 미전송됐다. 사용자 허용 후 같은 Turn의 재결속 과정에서 COMPOSER_USER_EDITED 문서를 보존했다. 새 관리 문서에서 UNSENT_QUERY_DOCUMENT_REVERIFIED 및 reusedDraft=true를 확인했다. 10:54:45 UTC 최초 제출 후 QUERY_RESPONSE_OBSERVED → QUERY_PROMPT_REVIEW_REQUIRED로 응답이 HELD 상태다.

[Judge 지문 및 소유권](H05-F02-0138-judge-review.json)에서 1,533줄 중 27줄의 백틱 56개만 빠지고 16개는 유지됐다. 이번 구간 resume 3회, 관리 탭 준비 요청 1회, 승인 0회, 누적 UI 제출은 각 1회다. 보호 4건 일치. 아래는 과거 기록이다.

**2026-12-29 10:31:45 UTC** 사용자 지시에 따라 기존 Critic만 TURN 범위로 [승인](H05-F02-0138-critic-turn-approved.json)했다. 승인 파일과 QUERY_PROMPT_REVIEW_APPROVED 이벤트, HELD captureId 유지, 확장 응답 보유와 보호 소유권 4/4를 확인했다. 재개는 호출하지 않았다. [재개 지시문](H05-F02-resume.md)을 우선한다.

## 승인 전 기록

**미완료**. 기존 교차 Run `query_548d2668-f290-4afc-874c-ddd865de4b89`, requestId `255a3143-11a1-4122-9de0-8e142715e346`, Critic Turn `plain_turn_50ab97db-a27b-4e76-84c1-db5edd235d4a`를 보존한다.

독립 Run `plain_72c9b116-bbe3-4776-8d04-c103389a1d41`은 VERIFIED이며 두 역할의 RESPONSE_SAVED와 ACK_CONFIRMED를 확인했다. [Critic 원문](H05-F02-CRITIC-plain_72c9b116-bbe3-4776-8d04-c103389a1d41-plain_turn_853c3dab-26a6-4014-920e-32c0a7993948-response.txt) · [Judge 원문](H05-F02-JUDGE-plain_72c9b116-bbe3-4776-8d04-c103389a1d41-plain_turn_6d097d02-4e8a-409b-82f3-f66f36544b03-response.txt)

첫 독립 Run은 Worker 체크아웃 전에 PLAIN_WORKER_FAILED로 끝났다. 역할 전송과 Worker 원장 생성은 없었다. 동일 길이 경로의 격리 체크아웃에서 Windows Filename too long을 재현했다. 운영 서버의 원래 stderr는 확보하지 못해 원인 일치는 추정이다. 저장소 로컬 core.longpaths를 일시 적용해 성공한 체크아웃 뒤 원래 미설정 상태로 돌렸다.

교차 Critic의 첫 시도는 DOCUMENT_NOT_FOCUSED로 전송 전 종료됐다. 공식 resume에서 ROOT_INPUT_NOT_EMPTY가 발생했다. 전송 전 실패 증거와 편집 이력·본문 지문을 확인한 동일 Turn의 미전송 작성창만 공식 재결속 경로로 이어갔다. UI_SEND_ATTEMPT_CONFIRMED는 1회다. 이후 QUERY_PROMPT_REVIEW_REQUIRED 및 PLAIN_PROMPT_MISMATCH로 보류됐다. Judge는 NOT_STARTED다. 응답 저장·ACK 및 RUN_COMPLETED는 확인되지 않았다.

[본문 대조](H05-F02-0138-prompt-review.json)에서 wire 66,467B와 관측 66,411B의 SHA-256이 다르다. 1,449줄 중 27줄에서 U+0060 56개가 빠졌으며 나머지 문자는 일치한다. 이는 진단 결과이며 승인 근거를 자동 부여하지 않는다. 공식 PENDING 자료에 대한 명시적 검토·승인이 필요하다. 추가 전송, 재승인, 강제 ACK는 수행하지 않았다.

독립 답변은 조기 거절의 내부 상태 보존 효과와 후기 거절의 캡처 차단 효과를 공통으로 지적했다. 실제 교차 질문에 대한 답변은 확보되지 않아 반증 검토와 최종 구조 판정은 보류한다.
