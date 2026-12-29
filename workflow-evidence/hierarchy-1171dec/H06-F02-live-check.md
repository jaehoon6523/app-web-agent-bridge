# H06-F02 교차 Critic 실측 · 2026-12-30 KST

## 1. 현재 응답과 보존 응답

Chrome에서 기존 대화의 검색 단위가 2개였다. WAL 사용자 ID와 응답 ID가 순서대로 일치하고 응답의 유일한 data-response-body가 본문을 포함했다. DevTools에서 제품 선택식과 동일한 방식으로 본문을 읽었다. 확장 캡처나 서버 업로드를 호출하지 않았다.

| 출처 | UTF-8 | SHA-256 |
|---|---:|---|
| WAL 205059 보존 지문 | 21,019 | 93b7095c7bfa784920a949ddc7279a972ba2df7d966dd0752c2999e684a1f48f |
| 현재 본문 innerText | 21,019 | 93b7095c7bfa784920a949ddc7279a972ba2df7d966dd0752c2999e684a1f48f |

본문 동일성은 확인했다. 과거 HTML과 현재 HTML의 동일성은 확인할 수 없다. 새 관측은 별도 시각과 문서로 기록해야 한다. 기동 후 기존 대화 URL은 한 탭에서 확인됐다. 기존 Run 바인딩과 frame은 같지만 창·탭·문서는 바뀌었다. 확장 소유 Run·세션·Turn 일치, responseObserved=true, 보호 4건의 run/session/delivery/tab/document 지문/frame 일치. Run과 transcript 파일 해시는 기동 전후 동일하다.

## 2. 실제 배열

extension/runtime/providers/chatgpt-page.js:546–551,597–599의 evidence.content는 이 응답의 div[data-markdown-text-style="assistant-message"]다. :465–471은 innerText를 반환한다. extension/selectors/message-selectors.js:16–21 순서로 chatgpt-page.js:365–372의 본인 일치 또는 자손 조회를 적용하고 extension/content.js:543–557처럼 연결된 노드의 outerHTML을 모았다.

| 선택자 | 본인 일치 | 자손 수 |
|---|---|---:|
| [data-testid='collapsible-user-message-content'] | 없음 | 0 |
| [data-message-content] | 없음 | 0 |
| .markdown | 없음 | 0 |
| [class*='markdown'] | 없음 | 194 |

P 116개와 LI 78개. 노드 중복 및 선택 노드 간 포함 관계가 없었다. 문자열 중복 제거 시 193개로 65개 초과한다. 반복된 문단을 문자열로 없애면 위치 정보를 잃는다. 배열 JSON은 53,746B, 본문 outerHTML은 118,143B, 문서 outerHTML은 915,909B다. 전체 업로드 바이트는 측정하지 않았다.

## 3. 거절 조건과 당시 증거의 한계

src/evidence/decision-evidence-store.js:192–212의 조건문만 분리해 captureId=requestId, 문자열 deliveryId·documentId, capturedAt=1, phase=COMPLETED, extracted='x', pageHtml='<html></html>', bodyHtml=Array(n).fill('<p/>')로 판정했다. 0·128은 검사 통과, 129·194는 EVIDENCE_INVALID_RECORD. 저장 함수와 운영 API는 실행하지 않았다.

| 조건 | 당시 판단 |
|---|---|
| captureId와 requestId 동일, deliveryId와 documentId 문자열, capturedAt 음이 아닌 안전 정수 | 각각 미확인 |
| receivedDiff 부재 또는 양수 안전 정수 바이트와 소문자 64자리 해시 | 미확인 |
| TURN_TIMELINE events 및 snapshots | WAL COMPLETED 기준 비대상 |
| phase 허용값 | WAL COMPLETED 부합 |
| timeline 부재, extracted 문자열, pageHtml 문자열 | 각각 업로드 원본 미확인 |
| RESPONSE_ONLY | ChatGPT는 decisionNodes 제공. content.js:531–543의 미제공 공급자 전용 분기는 통상 비대상 |
| bodyHtml 배열 및 길이 | 당시 미확인. 현재 전체 캡처 방식으로는 194개로 실패 |

상한은 212행의 리터럴이다. :46–52는 조각별 파일을 만든다. 128의 선정 이유는 확인되지 않았다. 당시 단독 원인은 미확정이다. 과거 조사 파일의 DOM 접근 불가 표기는 그 시점 기록이다.

## 4. 복구 설계 판단과 남은 관문

- B 먼저. 전체 본문과 페이지를 보존하면서 조각은 순서와 개수를 유지하는 묶음으로 저장하는 방식을 우선 검토한다. 파일 수와 용량 제한을 따로 검증한다. 단순 중복 제거로는 해결되지 않으며 무단 절단이나 RESPONSE_ONLY 전환은 피한다.
- C 병행. src/orchestration/plain-sequential-query.js:859–886의 제출 이벤트는 해당 Turn에 0건이다. src/orchestration/inspect-query-recovery.js:94–126에서 사용자 식별 근거가 없으면 refreshCompleted로 간다. extension/runtime/bootstrap-recovery.js:339–357의 Query 제한이 남는다. 응답에서 제출 이벤트를 역생성하지 않는다. 독립 제출 근거와 변경된 문서 귀속을 확인하기 전 복구 성공을 전제할 수 없다.
- A는 B·C 충족 후. 기존 캐시가 있으면 inspectQueryRecovery를 건너뛰고 실패 영수증이 거절된다. 캐시 조건만 바꿔도 증거 재획득은 보장되지 않는다. bootstrap-recovery.js:647–663에 기존 본문·ID 대조가 이미 있다. :678–696의 소유자 갱신과 저장 순서 때문에 새 영수증 확정 전까지 기존 실패본을 보존하고 동일 소유자일 때만 교체하는 설계가 필요하다.

기존 보호 절차를 유지했다. 공식 보존 기동과 읽기 전용 관측만 진행했다. 제품 변경·배포·resume·재전송·승인·ACK 없음. H06-F02 미완료.
