# H06-F02 실제 Bridge 교차 검토

**H06-F02 교차 검토 완료 · 근거 범위 제한** — 기존 Run에서 Critic 21,019B와 Judge 5,567B를 저장하고 양쪽 ACK와 RUN_COMPLETED를 확인했다. 각 제출 호출 1회, 재전송 0회, 보호 소유권 4/4. [완료 영수증](H06-F02-0142-completed.json) · [입력 정정](H06-F02-input-correction.md). H07 미착수.

## 교차 판정 · 1171dec

- Q1. 원본은 완료 값 검증 전에 내부 세션을 갱신한다. 조기 검사는 threadId 단독 불일치와 두 필드 간 충돌을 놓치고, 후기 검사는 앞선 부작용을 되돌릴 수 없다. 제출 시 Turn별 세션을 고정하고 명시된 식별값 전부를 상태 변경 전에 검사하는 변형이 시험한 충돌을 막았다. 누락값의 기본 처리와 실제 공급자 계약까지 보장하지 않는다.
- Q2. registry의 capture와 저장 콜백, 서비스의 최종 후보 등록은 별도 단계다. 콜백은 threadId를 소비하지 않는다. 잘못된 JSON이 capture 후 거절됐으므로 후보 미등록을 저장 부작용 부재로 해석할 수 없다.
- Q3. 직접 어댑터 병렬 실험의 pending 소진만으로 서비스 동시성 안전성을 입증할 수 없다. 독립 입력과 교차 답변의 shim 미사용 전제는 실행 코드와 다르므로 배제했다. synthetic Node JSONL shim으로 관찰한 범위에 한정한다.
- H07 질문만 준비했다. generic-jsonl-worker.js의 pending 처리와 후속 submit, contract.js 정규화, registry.js capture 콜백에서 한 Turn의 충돌 거절 직후 다른 pending이 유지되고 다음 제출의 실제 세션이 보존되는지 검증한다.

## 초기 조사 기록 · 아래 상태는 복구 전 기준

### 초기 상태: 미완료

### 제출과 이후 조사 구분

[시각·지문 대조](H06-F02-critic-chronology.json). 2026-12-29 UTC H05는 12:07:18.398 종료했다. H06 교차 Critic의 제출 호출은 13:19:32.494 한 번이다. WAL 205049의 예약, 205057–58의 응답·사용자 ID, 205059의 trace.requestId와 제출 스냅샷 151,530B가 기존 Turn·라이브 ID 쌍·원장 입력 지문과 일치했다. 서버 UI 확인 이벤트 0건은 미전송 증명이 아니다. 조사 중 신규 제출은 0건이다.

13:24:47.529 서버 미확정 이후 205056의 observedAt은 13:26:24.172다. 이후 205059에 완료 기록이 쓰였고 선행 조사 시점에는 이미 존재했다. 인접 진단의 tabInspectionAt은 오래된 값이다. 공급자 응답 생성·클릭·WAL 쓰기의 정확한 시각은 이 자료로 확정하지 않는다.

현재 대화 외곽의 [data-final-response] [class*="markdown"] 검색은 194건이다. 실제 시작 노드는 chatgpt-page.js:546–551,599의 evidence.content다. 외곽 검색 수를 과거 bodyHtml 길이로 대체하지 않는다. 증거 거절과 완료 캐시 기록은 별개이며 영수증 없는 응답은 최종 채택하지 않는다.

## 교차 Critic 완료 레코드 대조 · 2026-12-29 UTC

[지문 및 조건별 대조](H06-F02-critic-wal-check.json). Chrome Bridge 전용 WAL 001253.log seq 205059에서 해당 Turn의 completedDelivery 1건을 읽었다. 응답 21,019B, 안정 사용자 ID와 서로 다른 응답 ID가 존재한다. 14:16:07 UTC 인증 selector-diagnostics도 동일 Run·세션·Turn·탭·문서 및 responseObserved=true다. 14:14:36 집계 진단은 해당 Turn을 가리키지 않아 직접 진단과 구분했다. 서버 transcript의 UI 제출 확인 이벤트는 여전히 0건이다.

- 서버 접수에서 미확정까지 315.019초다. session-adapter.js:381,815–823의 기본 300초+15초와 맞지만 951–963 연결 종료 분기와 구별할 transport reason은 transcript에 없다.
- extension/runtime/assistant-response.js:375–402는 증거 저장 실패도 결과에 실어 보낸다. extension/background.js:875–884는 완료 레코드를 남겼다. 실제 decisionEvidence는 COMPLETED / FAILED / EVIDENCE_INVALID_RECORD다.
- 실제 레코드에 src/orchestration/query-response-receipt.js:18–25,32–44를 적용했다. Turn·Run·세션·BOUND·확신도·직접 인접·본문 조건은 통과했다. pendingPrompt가 없고 receipt가 null이라 validResponse=false다. plain-sequential-query.js:859–886은 cached=true이면 새 캡처 분기를 건너뛰고 SAME_TURN_RESPONSE_INVALID를 남긴다. 추가 resume·승인·전송·ACK는 0회다.
- src/evidence/decision-evidence-store.js:192–212의 여러 조건이 같은 코드를 반환한다. COMPLETED라서 TURN_TIMELINE 전용 조건은 제외한다. ChatGPT의 decisionNodes는 선택자별 결과를 합치며 content.js:543–557에서 bodyHtml로 전달한다. 128개 상한 초과는 후보이며 거절 당시 업로드 원본이나 필드별 실패 로그 없이는 단정하지 않는다.

독립 답변 두 건 모두 지정된 결과를 내는 JSONL 자식 프로세스를 시험 장치로 인식했고 실공급자 근거를 한정했다. 입력 생성 문구는 잘못됐으나 실제 공급자를 시험했다고 오인했다는 근거는 없다. 정정은 유지하며 미저장 교차 응답을 판정 근거로 사용하지 않는다.

독립 Critic과 Judge는 공통 입력에 대해 실제 응답 저장·ACK까지 완료했다. 그러나 해당 입력에는 실험에 대한 잘못된 한 문장(“No provider shim was used.”)이 포함되어 있다. 실제 replay는 temporary service/adapter probe에 synthetic Node JSONL shim을 사용했다. 이 provenance 오류는 두 답변이 실행 근거를 평가하는 데 영향을 줄 수 있어, 이 상태를 정정하기 전에 유효한 최종 교차 검토로 집계하지 않는다. 원본 입력과 응답은 변경하지 않았다. [정정](H06-F02-input-correction.md).

## 교차 Run 증거

- Run: `query_69967ed8-0c21-42f6-95a4-db35c8b5fd51`
- requestId: `83ced268-179b-43f4-951d-bd5d82e9ef9e`
- Critic Turn: `plain_turn_6e9667d0-b3bb-4a85-9e53-4eec4c6d0553`
- Judge: `NOT_STARTED`; Judge Turn을 생성하거나 전송하지 않았다.
- 교차 입력 기록: [H06-F02-cross-request.json](H06-F02-cross-request.json), JSON bytes SHA-256 `daabe89ada40bcdc19a3049fe0650b5e34971c10a0da899035cfbda88e136381`.
- Run 상태: `RECOVERY_REQUIRED`; Critic `SUBMITTING`; Critic 응답 저장·ACK 없음.

## 실패 계층과 확인

Critic 준비, 창 선택, 문서 결속, tab preflight, `TURN_CALL_STARTED`와 `BROWSER_PROMPT_REQUEST_ACCEPTED`까지 통과했다. 다음 완료/전송 관측 단계에서 `WEB_TURN_AMBIGUOUS`가 발생해 `TURN_OUTCOME_UNCERTAIN`으로 기록됐다. `UI_SEND_ATTEMPT_CONFIRMED`와 안정 사용자 메시지 ID가 없으므로 전송이나 귀속을 성공으로 세지 않았다.

공식 message DOM 검사 API는 저장 원장의 단일 전송 확인 근거가 없어 `QUERY_OBSERVATION_UNAVAILABLE`로 종료됐다. 공식 delivery review는 server 원장 record를 해당 Run·Critic Turn·session으로 `MATCHED`했고 state는 `UNRESOLVED`, responseStored=false였다. Extension은 같은 currentDeliveryId·session·run을 보였지만 conversationUrl이 Run의 기대 URL과 달라 `exact=false`였다. 보호 Delivery 네 건은 별도 소유권 슬롯으로 유지됐다.

고정 소스의 resume 경로에서 SUBMITTING role은 기존 delivery/response를 inspect·recover하고, 새로운 `web.submitTurn()`은 READY_TO_SUBMIT branch에서만 호출됨을 확인했다. 기존 Run에 공식 resume을 한 번 실행한 결과 HTTP 202 뒤에도 `RECOVERY_REQUIRED`, `SAME_TURN_RESPONSE_INVALID`, responseStored=false였다. 새 UI send event는 기록되지 않았다. 추가 resume·재전송은 하지 않았다.

## 역할 응답과 결과

H06 독립 Critic·Judge 원문은 각각의 role response file에 보존되어 있고 원장 `RESPONSE_SAVED` 및 `ACK_CONFIRMED`와 지문이 일치한다. 교차 Critic·Judge 원문은 없다. 다수결이나 로컬 분석으로 교차 답변을 대체하지 않는다. `RUN_COMPLETED`가 없으므로 H06-F02 완료 조건은 미충족이다.

## 다음 조치

현재 Run/Turn과 protected ownership을 보존한다. 모호한 Critic을 재전송하지 않고 Judge를 시작하지 않는다. 정정된 probe provenance를 포함한 새 검토가 필요하면 별도 승인된 지시와 신규 실행 허용 범위를 정한다. 본 기록 자체는 현재 H06 Run의 복구 증거이며 재전송 지시가 아니다.
