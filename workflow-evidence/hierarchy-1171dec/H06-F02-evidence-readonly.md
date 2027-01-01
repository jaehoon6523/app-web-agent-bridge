# H06-F02 교차 Critic 증거 저장 및 재확보 검토

2026-12-30 KST · 운영 0.2.138 · 읽기 전용 조사

대상은 `query_69967ed8-0c21-42f6-95a4-db35c8b5fd51`의 `plain_turn_6e9667d0-b3bb-4a85-9e53-4eec4c6d0553`이다. [WAL 대조](H06-F02-critic-wal-check.json)와 [시각·지문 대조](H06-F02-critic-chronology.json)를 사용했다. 이번 조사에서 제품·운영 원장 변경, Chrome·서버 기동, 승인, resume, 재전송, ACK, 배포는 하지 않았다.

**판정** 21,019B 응답을 확장이 보존했으나 저장 영수증 검증은 실패했다. 서버의 cached 조건만 바꿔도 이 Turn은 제출 식별자가 없어 재캡처에 도달하지 못한다. 조사 재개 시 Chrome 프로세스가 없고 로컬 8787 연결이 거부됐다. 종료 전 관측한 외곽 194건과 현재 본문 배열 길이, WAL 본문과 현재 DOM 지문을 구분한다.

## 1. 거절 조건 전체

**확정** [decision-evidence-store.js:191–216](../../src/evidence/decision-evidence-store.js#L191)의 세 반환점 197·203·212는 모두 `EVIDENCE_INVALID_RECORD`다. 153–157행은 FAILED와 captureId, code를 반환하며 이 세 호출에는 필드별 메시지가 없다. JSON.parse 예외는 아래 catch 경로다. 203행은 다른 phase 전용이다.

**근거** WAL 001253.log seq 205059의 실패 영수증과 [릴레이 147–174행](../../extension/runtime/decision-evidence.js#L147), [캡처 527–560행](../../extension/content.js#L527)을 대조했다. 아래의 ‘통과’는 명시된 자료에서의 판정이다. 송신 측 관측과 서버가 파싱한 당시 필드를 동일시하지 않았다.

| 서버 조건 | 판정 | 확인 범위와 남은 공백 |
|---|---|---|
| 191–193 JSON 파싱, record 존재 | 파싱 통과 / 존재 미확인 | 파싱 오류는 다른 코드다. 파싱값 자체는 남지 않았다. 릴레이는 객체를 직렬화한다. |
| 193 captureId === requestId | 미확인 | WAL captureId 형식은 통과. 릴레이 58–73,168–170은 같은 ID를 사용하지만 서버 수신 두 값의 직접 대조는 불가하다. |
| 193 deliveryId 문자열 | 미확인 | WAL turnId는 문자열이며 기존 Turn과 일치한다. 직렬화된 deliveryId 필드는 미보존이다. |
| 194 documentId 문자열 | 미확인 | 실패 문맥의 documentId는 문자열이며 응답 문서와 일치한다. 업로드 원본은 없다. |
| 194–195 capturedAt 안전 정수, 0 이상 | 미확인 | content.js:546–549에서 Date.now()로 생성한다. 당시 수치는 없다. WAL 인접 시각으로 대신하지 않았다. |
| 195–197 receivedDiff가 null 또는 양수 안전 정수 utf8Bytes와 64자리 소문자 hex sha256 | 미확인 | response-text.js:36–49는 구획이 없으면 null, 있으면 UTF-8 지문을 만든다. 실제 전송 필드 유무와 두 값은 남지 않았다. |
| 198–203 TURN_TIMELINE events 배열, 마지막 OBSERVATION_END, snapshots 배열·최대 2056개, html/raw/extracted 문자열 | 비대상 | 이 실패 영수증의 phase는 COMPLETED다. |
| 204 허용 phase | 통과(실패 문맥) | COMPLETED가 허용 목록에 있다. |
| 205 timeline == null | 미확인 | 일반 COMPLETED 생성 경로에는 최상위 timeline이 없다. 당시 파싱값은 미보존이다. |
| 205 extracted 문자열 | 미확인 | WAL rawText는 문자열이다. 서버가 받은 extracted를 따로 저장하지 않았다. |
| 206–211 RESPONSE_ONLY의 pageHtml 부재, bodyHtml 길이 0, 완료 본문·대화·양쪽 ID 비어 있지 않음 | 비대상(운영 코드) | ChatGPT는 decisionNodes를 제공하므로 content.js:531–542의 간이 경로를 타지 않는다. |
| 211 전체 모드 pageHtml 문자열 | 미확인 | document.documentElement.outerHTML을 사용한다. 당시 문자열은 미보존이다. |
| 212 bodyHtml 배열 | 미확인 | bodies.map(html)로 생성한다. 서버 수신 배열은 없다. |
| 212 bodyHtml.length ≤ 128 | 미확인 | 현재 또는 당시 실제 배열을 외곽 194건으로 추정하지 않는다. |
| 세 검증 블록 종합 | 실패 | WAL decisionEvidence.phase=COMPLETED, status=FAILED, code=EVIDENCE_INVALID_RECORD. 영수증 검사와 validResponse 모두 false다. |

**미확정** 197행과 212행 중 최초 반환점. 저장은 213행부터 시작된다. 릴레이 173행의 발신 보관함은 plain_ 전용이며 이 Run은 query_다. 대상 WAL에서 해당 Turn과 bodyHtml 또는 pageHtml이 함께 든 항목도 발견되지 않았다. 개별 미확인 조건은 실패 후보로 유지한다.

**다음 분기** 원본 요청과 연결되는 서버의 필드별 검증 기록이 있으면 197행과 212행을 구분한다. 현재 DOM은 당시 요청의 시각·식별자·receivedDiff를 증명하지 못한다.

## 2. 본문 노드와 중복

**확정** [chatgpt-page.js:546–551](../../extension/runtime/providers/chatgpt-page.js#L546)의 messageEvidence가 roleNode 아래에서 다음 합집합 중 문서 순서상 첫 요소를 찾는다. headingRole 검사에 통과한 content가 대상이다. 후보가 없으면 roleNode 자체가 선택될 수 있다.

```css
[data-markdown-text-tone='user-message'], [data-markdown-text-style='assistant-message'],
[data-testid='collapsible-user-message-content'], [data-message-content], .markdown
```

**근거** readMessages 582–599의 검색 ID와 data-response-body 관계 검사 → evidence.content → assistant-response.js:267,189–193의 assistantElement → content.js:527–557 → [decisionNodes 365–372](../../extension/runtime/providers/chatgpt-page.js#L365). 각 선택자에서 루트 자체가 일치하면 루트 하나만, 아니면 그 내부의 querySelectorAll 전체를 쓴다. 네 목록을 flatMap으로 연결한다. HTML 변환에서 연결이 끊긴 노드는 null이어도 배열 길이에 포함된다.

| [선택자 순서](../../extension/selectors/message-selectors.js#L16) | 대상 교차 Critic | 독립 대조 171a3b12 | 독립 대조 288773c0 |
|---|---:|---:|---:|
| [data-testid='collapsible-user-message-content'] | 미측정 | 0 | 0 |
| [data-message-content] | 미측정 | 0 | 0 |
| .markdown | 미측정 | 0 | 0 |
| [class*='markdown'] | 외곽 194, 내부 미측정 | 40 | 29 |
| 연결 전 개수 합 / 노드 중복 제거 후 | 미측정 / 미측정 | 40 / 40 | 29 / 29 |

대조군은 같은 H06 독립 Run의 실제 저장 파일이다. .agent-controller/decision-evidence-QnLQAn 아래 두 capture의 assistant-raw.html과 body-*.html을 decision.json 해시로 검증하고 태그 위치로 중복을 계산했다. 두 루트는 div[data-markdown-text-style='assistant-message']였다. 두 사례의 개수를 실패 Turn에 대입하지 않는다.

**미확정** 대상의 실제 루트와 배열 길이. 이전 DevTools의 단일 CSS 검색 [data-final-response] [class*="markdown"] 194건에는 네 선택자를 결합하는 과정이 없다. 따라서 194 자체가 flatMap 중복에서 생겼다는 가설은 기각한다. WAL의 selectorsUsed.messageContent는 네 번째 선택자다. response-text.js:8–18은 첫 일치만 기록하고 chatgpt-page.js:14,140의 공유 Map은 덮어쓸 수 있어 당시 네 개수를 알려주지 않는다.

**다음 분기** 같은 사용자·응답 ID의 roleNode에서 위 절차로 실제 루트를 특정한 후 네 목록을 같은 관측 시점에 비교한다. 단일 목록이 129개 이상이면 노드 중복 제거로는 상한을 만족하지 못한다.

## 3. 응답 동일성

**확정** 2026-12-29 21:19:22 UTC WAL을 재검증했다. 레코드 SHA-256은 a18408deb3a35bf6c1f1d232a819c75760485c4e85a0de5291f9c95f8ed6c6d1이다.

| 자료 | UTF-8 바이트 | SHA-256 |
|---|---:|---|
| WAL rawText | 21,019 | 93b7095c7bfa784920a949ddc7279a972ba2df7d966dd0752c2999e684a1f48f |
| 현재 동일 응답 DOM | 미측정 | 미측정 |

**근거** WAL은 DOM_TEXT_ONLY / OBSERVED_BODY다. [content.js:107–134](../../extension/content.js#L107)와 chatgpt-page.js:465–471은 실제 content의 innerText가 문자열이면 그대로 사용한다. 복사 버튼 문자열, HTML, 공백 정규화 결과를 대입할 수 없다. [bootstrap-recovery.js:647–663](../../extension/runtime/bootstrap-recovery.js#L647)는 동일 Turn 보존본이 있으면 rawText와 capture.extracted의 직접 일치, 양쪽 ID 일치를 요구하고 불일치는 DELIVERY_RECOVERY_MISMATCH로 차단한다. 664–696행에서 문서·탭을 재검증하고 새 captureId의 저장 영수증을 요구한다.

**미확정** 현재 DOM과의 일치 여부. Chrome 창·프로세스가 없고 127.0.0.1:8787은 제한 셸 밖에서도 연결 거부였다. H06 대화 원장 폴더에는 run.json과 transcript.jsonl만 있었다. 이전 라이브 ID 일치는 본문 일치로 집계하지 않았다.

**다음 분기** 같은 노드의 원문과 ID 쌍을 비교한다. 같더라도 새 페이지 증거는 재확보 시점으로 표시해야 한다. query-response-receipt.js:18–25는 저장 영수증과 응답 바이트·지문을 검증하며, 기존 재확보 경로가 있으므로 최초 시점만 허용하는 설계로 볼 수 없다. 임의의 후속 증거를 받아들이는 것도 허용되지 않는다.

## 4. 상한의 목적과 방향

**확정** decision-evidence-store.js:212에 리터럴 128이 있다. 128까지 허용되고 129부터 FAILED / EVIDENCE_INVALID_RECORD다. 별도의 128 초과 메시지는 없다.

**근거** 46–52,62–65,87–96행은 문자열 조각마다 body-N.html 및 지문을 생성한다. 별도로 assistant-raw.html, page-raw.html, response-extracted.txt를 다룬다. 개수 제한은 파일 수를 제한하는 효과가 있다. 빈 배열은 이 조건을 통과하지만 배열 자체의 생략은 거절된다.

**미확정** 128을 정한 설계자의 의도와 대상의 초과 여부. 상한 인상은 파일 수를 늘리며 동일 노드 중복만 제거해도 서로 다른 하위 요소의 개수는 줄지 않는다.

**다음 분기** 고유 노드 수가 128 이하면 동일 노드 중복을 먼저 검토한다. 고유 노드도 초과하면 조각이 전체 응답 HTML에 추가로 제공하는 증거와 소비자를 먼저 확인한다. 조각 필드 생략이나 임의 절단, 상한 인상은 현재 증거로 정당화되지 않는다.

## 5. 복구 진입 A와 저장 성공 B

**확정** A에서 cached 조건 하나만 변경해도 이 Run에는 충분하지 않다. B만 해결해도 기존 캐시는 그대로 남는다.

**근거** [plain-sequential-query.js:859–886](../../src/orchestration/plain-sequential-query.js#L859)은 같은 turnId를 cached로 보고 재캡처를 건너뛴다. 이 건은 HELD도 아니고 isRecoveredQuery도 false다. 서버 UI_SEND_ATTEMPT_CONFIRMED는 0건이다. 캐시 검사를 통과시키더라도 sent.length === 1이 성립하지 않아 userMessageIdentity가 없다. [inspect-query-recovery.js:94–126](../../src/orchestration/inspect-query-recovery.js#L94)은 userMessageId가 없으면 refreshCompleted를 요청한다. extension/background.js:478–485와 bootstrap-recovery.js:339–357에서 이 경로는 prep_ 또는 plain_만 허용하므로 query_는 RESPONSE_RECHECK_UNAVAILABLE 대상이다. 이는 코드 대조이며 호출하지 않았다. src/domain/query-recovery-proof.js:3–6은 제출 ID 출처를 Turn 원장으로 제한한다.

**미확정** B에서 새로 만든 레코드가 같은 조건으로 실패할지 여부. 현재 배열과 다른 입력 필드를 실측하지 못했다. bootstrap-recovery.js:678–696은 완료 레코드를 갱신한 뒤 영수증을 저장하므로 기존 실패 증거의 보존도 별도 검토 대상이다.

**다음 분기** B의 실측과 A의 제출 증거 출처 검토를 병행하되, 실제 재확보 전 두 조건 모두 확인한다. 이 시점에는 응답 송신·복구·승인을 반복하지 않는다.
