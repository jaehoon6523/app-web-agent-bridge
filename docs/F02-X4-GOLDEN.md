# X4 제출·복구 검토 기준

운영 0.2.129 (`7f0c068`)의 전송 기록과 미게시 `build-4da93171…`의 판독 코드를 비교한 뒤 `build-b644c871…`에서 회귀 검증했다. 분석 대상 소스는 여전히 `1171dec`다. 이 검토로 F02의 교차 답변이나 ACK가 생기지 않는다.

## 수정 후 판정

2026-12-28 [운영 0.2.130 전환](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0130-handoff.jsonl) 후 같은 X4 메시지의 실제 DOM에서 71,071바이트, `bodyMatch=false`, `inlineCode.projectionMatches=true`를 확인했다. 0.2.131에서 [두 역할의 응답 귀속·저장·ACK와 RUN_COMPLETED](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-resume-completed.json)를 확인했다. 복사 중간값은 별도로 수집하지 않았다. 아래 후보 기록은 당시 시험 이력이며 X4를 다시 실행하지 않는다.

### 원문을 확인하는 후속 후보

미게시 `build-e92f56d5…`에서 원문 전체 비교를 먼저 실행한다. ChatGPT 질의가 안정 사용자 ID를 갖고 한 줄짜리 CODE 요소의 경계로 구성한 본문이 원장과 일치할 때만 해당 사용자 메시지의 복사 버튼을 한 번 사용한다. 페이지의 clipboard.writeText 또는 write 호출에서 본문을 가로채며 시스템 클립보드를 읽지 않는다. 원문은 페이지 안에서만 해시하고 줄바꿈이나 공백은 변환하지 않는다. 복사 결과와 투영 양쪽 모두 원장 SHA-256·UTF-8 길이와 일치해야 `PROVIDER_USER_COPY`로 확인한다.

신규 제출은 작성창 일치·빈 baseline·무첨부를 요구한다. 복구는 해당 Turn의 소유권을 확인한 뒤 `QUERY_PROMPT_COPY_REQUIRED`일 때만 진행한다. 복사 직후 같은 수신기에서 사용자와 응답의 인접 관계를 다시 읽고 캡처 전후에 본문을 검증한다. 진단용 GET은 복사하지 않는다. 버튼이 없거나 둘 이상이면 승인하지 않는다.

`npm.cmd run verify:x4`에서 실제 입력과 가상 DOM, 모의 복사 버튼을 사용했다. 정확한 사본은 제출과 복구 양쪽에서 성공했다. 누락·공백 추가·줄바꿈 변경·경계 이동은 거절됐다. 운영 X4에서 실제 복사 버튼의 반환값과 DOM은 아직 미확인이다.

- `npm.cmd run verify:x4`는 원장에 남은 본문을 메모리에서만 사용한다. 가상 CODE 9개의 UTF-16 경계에서 백틱을 복원한 지문은 원문과 일치했다. 첫 경계를 한 글자 이동하면 평문은 같아도 복원 지문은 달라졌다. 새 진단의 `inlineCode.ranges`는 평문 기준 시작과 끝(제외)이고 `projectionMatches`는 진단 전용이다. `bodyMatch`에 합산하지 않는다.
- [귀속 검증](../src/domain/query-recovery-proof.js)은 원장의 제출 신원과 본문 지문을 신규·캐시 경로에서 대조한다. 두 경로의 응답 저장과 기록을 하나로 합쳤다. [캐시 회귀](../tests/plain-sequential-query-response-recovery.test.js)에서 공급자 변경, 사용자 ID 동시 변경, 제출 이벤트 누락, 복구 증거 누락은 모두 저장·ACK 전에 차단했다.
- 운영 API에서는 71,071바이트와 동일한 관측 지문, 인접 응답, 보호 4건을 재확인했다. 운영 수신기는 인라인 범위를 제공하지 않고 이 세션의 브라우저 DOM 접근도 불가능했다. 가상 CODE 경계와 실제 경계의 일치 여부, 공급자 저장 원문은 미확정이다.

## 실제 관측과 가설

원래 장비에서 `node scripts/verify-x4-prompt.mjs`를 실행한다. 로컬 원장과 고정된 관측 지문을 사용하며 원문은 출력하지 않는다. [전송 인계](F02-X4-RESUME.md)에 고정한 Run과 Critic Turn의 UI 전송 확인은 1건이다. 원장 71,089바이트에서 같은 줄의 백틱 9쌍만 제거하면 71,071바이트, SHA-256 `4f1d5fa282f70f2c15d0d89b859eecf6d3c9f0e32075f22c7291825887322389`가 된다. 여러 줄에 걸친 나머지 백틱 2개와 LF 1,048개는 유지된다.

동일한 관측 텍스트는 백틱이 실제로 사라진 평문과 인라인 CODE 요소가 있는 DOM 양쪽에서 나올 수 있다. 원본 DOM, 제출 페이로드, 공급자가 저장한 원문을 확보하지 못했다. 인라인 CODE 요소 9개는 가설이다. 입력에서 백틱을 제거해 일치시키거나 응답을 승인하지 않는다.

## 실행 흐름과 직전 변경 판정

| 단계 | 근거와 판정 |
|---|---|
| 작성창 | [submitPrompt](../extension/runtime/providers/chatgpt-page.js#L763)는 재사용할 문서의 편집 상태와 본문을 검사하고 클릭 직전에 다시 읽는다. 해당 검사 이후 비동기 대기와 포커스 변화가 있어 마지막 검사를 유지한다. 작성창 일치는 공급자 저장 원문까지 입증하지 않는다. |
| 제출 확인 | [readMessages](../extension/runtime/providers/chatgpt-page.js#L562)에서 사용자 snapshot은 [elementText](../extension/runtime/response-text.js#L8)의 textContent다. 같은 노드의 snapshot과 textContent가 일치해도 독립적인 두 증거가 되지 않는다. [matchedPlainUserText](../extension/content.js#L303)는 전체 일치를 요구한다. |
| 진단 | [조회 대상 생성](../src/orchestration/plain-sequential-query.js#L66)에서 기대 지문 배열을 전달한 수정은 유지한다. 운영 당시 bodyMatch가 null인 원인을 설명한다. 이 수정은 제출 본문 손실을 해결하지 않는다. |
| 본문 판독 | [promptBodies](../extension/runtime/response-text.js#L53)는 문단 경계는 복원하지만 인라인 요소의 경계는 버린다. [기존 합성 시험](../tests/content-lifecycle.test.js#L548)은 문단 18개만 검증한다. 실제 입력과 가상 CODE 요소로 제출 확인을 격리 실행해 최초 오프셋 28437, 코드 96→101, 관측 해시와 PLAIN_PROMPT_MISMATCH를 재현했다. 복구 판독도 QUERY_RECOVERY_BODY_MISMATCH로 거절했다. |
| 응답 복구 | [복구 요청](../extension/runtime/bootstrap-recovery.js#L478)과 [수신기](../extension/content.js#L911)에서 같은 종류의 문서 ID, 안정 사용자 ID, 유일한 인접 완료 응답과 본문을 대조하는 변경은 유지한다. 이 검사는 본문 증거가 없으면 성공할 수 없다. |
| 캐시 응답 | [같은 Turn의 완료 응답](../src/orchestration/plain-sequential-query.js#L874)은 [validResponse](../src/orchestration/query-response-receipt.js#L15)만 거친다. 공급자와 사용자 ID를 기존 제출 기록에서 가져와 대조하는 [새 복구 검사](../src/runtime/web/delivery-inspection.js#L72)와 차이가 있다. 아래 반례는 격리 검증 결과이며 운영 X4에 캐시 오귀속이 있었다는 증거는 없다. |
| 배포 | 관리 런처와 X4 입력 재사용은 실제 제출까지 진행했다. 소유 탭이 있는 동안 보존 갱신이 차단되는 것은 후속 제약이다. 갱신 성공을 본문 수정의 성공 기준으로 사용하지 않는다. |

## 다음 검토의 반례와 통과 조건

1. 실제 메시지에서 가능한 읽기 전용 근거를 먼저 구분한다. 현재 query 진단은 복사·편집을 허용하지 않는다. 새 진단이 필요하면 본문을 저장하지 않고 사용자 메시지 ID, 인라인 요소의 개수와 경계, 원문을 독립적으로 읽을 수 있는지, 각 표현의 길이·지문만 비교한다. 구조만으로 공급자 원문을 단정하지 않는다.
2. 동일 원문은 통과하고 백틱이 실제로 없는 일반 텍스트, 위치가 바뀐 백틱, 코드 안 한 글자 변조는 거절해야 한다. 동일한 평문 지문만으로 가상 CODE와 일반 텍스트를 구분할 수 없다. 독립적인 원문 근거가 없을 때는 미확정을 유지한다. 제출 확인, 진단, 복구가 같은 근거를 비교해야 한다.
3. [복구 fixture](../tests/extension-query-response-recovery.test.js#L127)의 정상 응답을 복제해 한 번은 userMessageIdentity.provider만 다른 값으로, 한 번은 userMessageId와 userMessageIdentity.id를 함께 다른 UUID로 바꾼다. 수정 전에는 새 복구만 거절했다. 현재 두 경로 모두 거절해야 한다.
4. 소유 탭, 별도 Delivery 4건, 기존 X4와 독립 답변은 유지한다. 이 골든셋은 로컬 검토 전용이며 전송·재개·ACK를 수행하지 않는다.
