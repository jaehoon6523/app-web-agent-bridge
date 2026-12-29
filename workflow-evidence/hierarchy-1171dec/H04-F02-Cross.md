# H04-F02 교차 검토

**운영 완료 · 2026-12-29** [사전 대조](H04-F02-0138-live-before.json) 후 관리 런처 VERIFIED. 기존 대화 URL을 재확인해 열었다. [첫 복구](H04-F02-0138-live-recovery.jsonl)는 TAB_CHANGED로 중단됐다. 세부 원인은 미확정이다. 승인 당시 DOM 지문과 현재 본문, 최초 사용자와 인접 응답의 실물 기록을 대조했다. attachReviewAnchor로 동일 TURN 승인에 별도 근거를 연결하고 [공식 검사](H04-F02-0138-verified-anchor.json)에서 APPROVED_TURN_DOM을 확인했다. [두 번째 복구](H04-F02-0138-anchored-recovery.jsonl)에서 추가 복사 없이 승인 적용, 응답 복구, 저장, ACK 및 RUN_COMPLETED를 확인했다. [사후 대조](H04-F02-0138-live-completed.json)에서 응답 7,420바이트와 영수증이 일치했다. 원래 승인 파일과 Critic 지문, 보호 소유권 4건 유지. 누적 전송 각 1회. 탭 정리는 TAB_NOT_BRIDGE_OWNED로 건너뛰었다. 이전 recovery 필드는 과거 오류다.

### 이전 기록

[배포 전 전체 경로 시험](H04-F02-0137-dom-ack.md)에서 기존 Judge 페이지의 완료 표식과 사용자 복사 버튼 위치를 확인했다. 응답 저장·ACK는 격리 시험에서만 검증했다.

0.2.137에서 기존 Judge 승인과 Critic ACK를 유지했다. 추가 제출·복구 호출 0건. [재개 조건](H04-F02-0137-resume.md)

**Judge 입력 승인 완료, 응답 귀속 미확정**. 기존 H04-F02 교차 Judge Turn에만 approve-prompt 1회로 APPROVED를 기록했다. 이번 승인에서 원문을 다시 복사하지 않았다. 기존 사용자 ID와 대화 지문은 일치하지만 NO_ADJACENT_ASSISTANT_IN_DOM이며 anchor가 없다. Critic ACK 및 보호 4건 유지. Judge 누적 전송 1회, 추가 전송·resume·저장·ACK 0건. 동일 상태에서 재시도하지 않는다. 기존 응답의 인접 관계와 귀속이 입증된 경우만 복구한다. H05 미진입. [승인 영수증](H04-F02-0136-judge-approved.json)

**이전 상태 기록**

**H04-F02 교차 Judge 원문 승인 대기, 응답 귀속 미확정**. 0.2.136 PID 12432에서 기존 Judge 대화 경로와 전송 사용자 ID가 일치했다. 이전 9,500B와 달리 140,263B가 관측됐다. 인접 assistant ID는 확인되지 않았다. 공식 inspect-prompt 1회가 HTTP 200으로 PENDING을 생성했다. Critic ACK와 보호 소유권 4/4 유지, 양쪽 전송 누적 각 1회. 이번 승인·resume·재전송·ACK 호출 0건. Q1~Q3 확정 및 H05 진입 보류. [검증 기록](H04-F02-0136-judge-pending.json)

Judge wire.txt 143,232B와 observed.txt 156,421B를 직접 읽었다. 양쪽 3,022줄 중 2,637줄이 달랐다. 줄 첫 공백 2,587개가 HTML 문자 참조로 바뀌어 12,935B, 역슬래시 230개로 230B, URL 링크화 1건으로 24B 증가했다. 기존 Critic 가설의 순방향 변환 결과와 관측 파일이 바이트 단위로 일치했다. 이 비교는 자동 승인 기준이 아니다. 응답 연결 근거인 anchor가 없다. 사용자 승인과 인접 응답 확인은 각각 필요하다.

### 이전 실행 이력

**2026-12-29 운영 0.2.136 전환 완료**. 관리 런처 VERIFIED, 서버 PID 12432, 인증 확장과 게시 빌드 일치. Critic ACK, 기존 Judge Turn, 원장 지문 및 보호 4건 유지. Judge 전송 누적 1회, 추가 복구·전송 0건. H04-F02는 Judge 응답 저장과 ACK 대기 중이다. [인계](H04-F02-0136-handoff.jsonl) · [사후 대조](H04-F02-0136-after.json) · [재개 지시](H04-F02-0136-resume.md)

### 이전 전환 기록

**0.2.136 운영 전환은 확인되지 않았다.** 카탈로그에는 0.2.136 게시 build가 있지만 인증 health는 0.2.135, server PID 17712, 이전 extensionBootId다. 이 값은 `PARKED_DELIVERIES_UNVERIFIED` 보류 기록과 일치한다. 기존 Judge Turn은 `SUBMITTING / NEEDS_REBIND`, UI send 1회, 저장·ACK 0건이다. 현재 원장 hash는 보류 전후 기록과 일치했고 보호 Delivery 4/4가 전체 owner 필드로 `MATCHED`다. 새 복구 호출 없이 중단했다. [실측](H04-F02-0136-runtime-check.json) · [보류 기록](H04-F02-0136-deferred.json)

0.2.136이 실제 적용되기 전에 기존 Judge 대화 검사나 응답 복구는 실행할 수 없다. 따라서 독립 답변·기존 교차 Critic 답변·격리 14건은 보존하되 Judge 교차 답변이 없고 Q1~Q3 최종 구조 판정은 미확정이다. 운영 적용과 보호 인계 검증 이후 기존 메시지 ID와 인접 응답을 확인하고 같은 Judge Turn 응답만 복구한다.

**0.2.135 실제 Judge 전송은 1회, 응답 미확정.** [운영 결과](H04-F02-0135-outcome.json)를 확인한다. 기존 Critic은 저장·ACK 보존, Judge는 같은 Turn의 UI 전송 1회 뒤 `PLAIN_PROMPT_MISMATCH`; 같은 Turn 응답 복구 조회는 `RESPONSE_RECHECK_UNAVAILABLE`로 끝났다. 응답 저장·ACK와 RUN_COMPLETED가 없어 교차 검토 및 H04-F02는 미완료다. 재전송하지 않는다.

### 0.2.135 Judge 전송 및 응답 복구 장애

게시 파일, 디스크, 서버와 확장이 0.2.135 빌드 `build-cc1765eaa821acc580aa4616c74973dc21e5f6940a1f8a7832001144be6fa45b`에 일치했고 runtimeReady·webConnected가 참이었다. 기존 Run·requestId·Critic Turn·Judge Turn을 유지했다. `ROLE_WINDOW_SELECTED`는 `ACKNOWLEDGED_CRITIC`, Judge 문서 결속과 전송 직전 검사는 통과했다. 첫 공식 resume HTTP 202 뒤 Judge UI 전송 1회와 관측 사용자 메시지 ID가 원장에 기록됐다. 그 직후 실패 경계는 `SUBMISSION_CONFIRMATION / PLAIN_PROMPT_MISMATCH / STARTED_UNCONFIRMED`였다.

원장 바인딩은 `https://chatgpt.com/` root 및 conversationId null이었다. 진단 시 확장 탭 132560201은 대화 route에서 READY·유휴·빈 composer·무첨부였고 delivery owner는 같은 Judge Turn이었다. 그러나 same-turn 응답 recovery resume(HTTP 202)는 `RESPONSE_RECHECK_UNAVAILABLE`을 남겼고, 공식 read-only message DOM inspection은 HTTP 503 `TAB_NOT_FOUND`, extension `tab_query / NO_MATCHING_CONVERSATION_TAB`을 반환했다. 사용자 메시지 ID는 존재하지만 동일 메시지와 인접 응답의 검증 가능한 영수증은 확보하지 못했다. 본문을 로컬로 재구성하거나 화면 텍스트만으로 귀속하지 않는다. 복구 호출 중 Judge 추가 전송은 0회다.

공식 Delivery Review는 보호 소유자 4/4와 `MATCHED`를 확인했다. 서버는 유지됐고 0.2.135 build도 유지됐다. 이 관측으로 prompt 문자열 자체가 잘못됐다거나 외부 ChatGPT 응답이 생성되지 않았다고 단정하지 않는다. 확인된 사실은 제출 시점 mismatch, 복구 계층의 탭 조회 불일치, 응답 저장·ACK 부재다. 추가 같은 요청은 중단한다. 다음 작업은 지원되는 API/확장 경로로 이 기존 사용자 메시지와 인접 응답 또는 완료 영수증을 식별할 수 있는 새로운 관측이 마련된 뒤 같은 Judge Turn의 응답 복구만 수행한다. 기존 독립 답변 및 Q1~Q3 로컬 분석은 보존하지만 최종 판정은 보류한다.

[첫 호출·전송 기록](H04-F02-0135-live.jsonl) · [동일 Turn 복구 호출 기록](H04-F02-0135-response-recovery.jsonl) · [상세 결과](H04-F02-0135-outcome.json)

### 0.2.134 실제 교차 복구

공식 inspect-prompt가 APPROVED_TURN_DOM과 기존 reviewId, 130852B 지문을 확인했다. 공식 resume 1회 후 QUERY_PROMPT_APPROVAL_APPLIED → RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED가 기존 Critic Turn에 기록됐다. Critic 전송 총 1회, 추가 전송 0회다. [응답 원문](H04-F02-Cross-CRITIC-query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff-plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724-response.txt)의 SHA-256과 9527B를 원장 영수증과 대조했다.

Judge Turn은 PREPARING까지 생성됐으나 BROWSER_SCOPE_UNCONFIRMED로 Run이 RECOVERY_REQUIRED에 남았다. Judge UI 전송·저장·ACK는 0건이고 RUN_COMPLETED는 없다. 기존 preferredWindowId 132559268과 현재 관측한 대화 창 132560137이 다르다. 서버는 저장된 창을 Judge 준비에 전달하며 확장은 Chrome 창 범위를 검증한다. 실제 확장 오류 세부 조건은 원장에 남지 않아 창 불일치를 유일 원인으로 확정하지 않는다.

보호 4건은 Run·세션·Delivery·탭·문서·프레임까지 일치했다. 선택 기준 Delivery의 extension.exact는 false였다. [호출 기록](H04-F02-0134-live.jsonl) · [사후 대조](H04-F02-0134-postflight.json) · [실패 경계](H04-F02-0134-outcome.json)

### 확보한 답변의 비교 범위

교차 Critic은 T02의 내부 S1/S2 불일치와 후보 생성, T10/T10b의 threadId 미소비, T09c의 Generic 내부 start 개별 제거를 지지한다. 외부 shim 계약 위반과 전체 공통 계약의 제거 안전성은 보류했다. T10b의 치환 전 계측값은 S3 저장 증거가 아니며 T04는 Codex 대역이다. 교차 Judge 답변이 없어 최종 판정은 보류한다.

**이전 사전검사 기록** 기존 Critic 승인으로 [현재 문서의 본문·메시지 쌍 검증](H04-F02-0134-verify.json)이 통과했다. 기존 추가 전송 0건, 복구·저장·ACK 미실행, Judge 미시작. [0.2.134 재개 지시문](H04-F02-0134-resume.md)을 따른다. 아래는 이전 버전의 기록이다.

### 0.2.133 승인 Turn 복구 결과

기존 Run에 공식 resume을 1회 요청했다. HTTP 202 이후에도 Critic은 SUBMITTING, Judge는 NOT_STARTED이며 저장과 ACK는 없다. 확장 응답은 QUERY_PROMPT_COPY_UNCONFIRMED다. 기존 Critic UI 전송은 총 1회이고 이번 추가 전송은 0회다.

서버 코드로 산출한 wire는 133741B이며 승인 조회 결과는 기존 TURN의 146930B 지문과 일치했다. 이 값이 실제 확장 요청에 실린 내용은 별도로 계측되지 않았다. 승인 적용 이벤트는 없다. 복사 호출 여부와 이번 복사값은 오류 응답으로 확인할 수 없다. 확장 코드에서 witness 누락과 복사 상태 또는 지문 불일치가 같은 오류로 합쳐진다.

Chrome 재기동 후 기존 대화가 새 탭·문서에서 열렸다. 공식 복구의 ROOT_READY 경로는 고유 대화를 찾고 기존 사용자 ID와 인접 응답을 검증할 수 있다. 읽기 전용 조회에서 사용자 ID와 인접 응답을 재확인했지만 응답 귀속·저장은 확정되지 않았다. 보호 4건의 Run·세션·Delivery·탭·문서·프레임은 일치했다. 동일 복구 요청은 반복하지 않는다.

[호출 기록](H04-F02-0133-continue.jsonl) · [사후 진단](H04-F02-0133-postflight.json)

**0.2.133 기준 H04-F02 교차 Critic은 [이번 Turn 승인 완료](H04-F02-0133-approval.json) 상태다.** [확장 실측](H04-F02-0133-inspection.json)에서 전송 기준 133,741B와 복사값 146,930B를 대조했다. 2,912줄 중 2,637줄의 차이는 첫 공백 2,587개 표현 변경과 이스케이프 230개, 링크 1개로 전부 설명된다. 이번 입력은 같은 메시지로 판단한다. 기존 Run·Turn과 보호 4건 유지, 추가 전송·응답 저장·ACK 없음. [과거 재개 지시문](H04-F02-0133-resume.md)은 실행 완료된 이력이다. Judge와 H05 미시작. 아래 0.2.132 기록은 당시 상태다.

상태는 `RECOVERY_REQUIRED`다. 독립 응답 두 건 저장·ACK 후 공식 순차 교차 Run을 시작했다. Critic의 UI 전송 시도와 사용자 메시지 ID는 관측됐지만 본문 일치 검증이 실패했다. 응답 저장·ACK는 확인되지 않았다. Judge는 시작하지 않았다.

- Run `query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff`
- requestId `ac4a324b-a64e-41f8-bd00-e212c9c4e3d6`
- Critic Turn `plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724`
- 관측 사용자 `e29e3170-5a2c-49a1-821e-dfa7209a7de7`
- [교차 입력](H04-F02-cross-request.json) · [진단](H04-F02-cross-diagnostics.json) · [진행 기록](H04-F02-live-state.json)

동일 탭과 대화의 인접 응답 존재를 확인하고 같은 Run의 공식 복구를 한 번 요청했다. 확장 `web.delivery.inspect`가 `QUERY_RECOVERY_BODY_MISMATCH`를 반환했다. 예상 135051바이트와 DOM 투영 130852바이트의 지문이 달랐다. CRLF 및 백틱 변환만으로는 차이를 설명하지 못했다. 인접 응답을 해당 요청의 확정 응답으로 집계하지 않았다.

추가 Critic 전송과 강제 ACK를 하지 않았다. 0.2.132의 공식 복구 경로가 한 차례 실행됐다. 자세한 결과는 아래에 기록했다.

### 0.2.132 배포 후

[전환 전](H04-F02-0132-before.json)과 [전환 후](H04-F02-0132-after.json)의 Run·transcript 지문이 일치한다. 배포 확인 당시 기존 Critic Turn은 SUBMITTING이고 Judge는 NOT_STARTED였다. 실제 복구는 아래 실행 기록에 별도로 남겼다.

원장의 135,051바이트 원문은 유지된다. 당시 ChatGPT 작성창 기준은 LF 변환 후 133,741바이트이며 SHA-256은 `9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38`이다. [실제 원문을 사용한 격리 대조](H04-F02-0132-golden.json)에서는 화면 표현과 복사 결과를 모의했다. 실제 제공자 복사 결과는 미확정이다. 재개 시 기존 Run의 공식 복구만 사용하고, 복사 지문이 다르면 원본을 보존한다.

### 0.2.132 실제 복구 시도

[사전검사](H04-F02-0132-resume-live.jsonl)에서 관리 서버·확장 build-d78933e320ca81de37397107218740d95762f4885949254c73589632f610297b, 대상 탭 유휴 상태, 기존 Run·Critic Turn·사용자 메시지 ID, 보호 전달 4건을 확인했다. 저장 원문은 135051바이트, SHA-256 `69929b8066245da05ec418cd848a88d3e072bb77e0285609c6de12f9f24d507c`다. 0.2.132 코드의 ChatGPT wire 변환 결과는 133741바이트, SHA-256 `9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38`다. 이전 DOM textContent 결과 130852바이트는 공급자 원문 복사 결과로 간주하지 않았다.

기존 Run에 POST 한 번을 호출했고 HTTP 202를 받았다. 원장에는 Critic Turn의 UI 전송 시도 한 건만 남아 있다. 추가 전송은 없었다. 확장 `web.delivery.inspect`가 반환한 최종 오류는 `QUERY_PROMPT_COPY_UNCONFIRMED`다. Run은 `RECOVERY_REQUIRED`, Critic은 `SUBMITTING`, Judge는 `NOT_STARTED`로 남았으며 응답 저장·ACK는 없다.

서버 코드가 계산해 recovery payload에 쓰도록 한 fingerprint는 wire 기준 133741바이트다. 응답 귀속 점검은 기존 사용자 메시지 ID와 인접 assistant를 다시 찾았다. 그러나 지원되는 영수증은 이 요청에서 QUERY_PROMPT_COPY_REQUIRED가 발생한 내부 응답, `captureQueryPrompt` 실제 호출 여부, 공급자 복사 결과 지문을 보존하지 않는다. 오류 코드는 witness 부재와 탭·문서·복사 대조 실패를 구별하지 못한다. 따라서 실제 clipboard copy의 성공·실패와 복사 결과 지문은 미확정이다. [계층별 진단](H04-F02-0132-diagnostics.json)과 [사후 확인](H04-F02-0132-postflight.json)에 근거를 남겼다.

사후에도 기존 Run·Turn·사용자 ID는 그대로이며 Critic 추가 전송 0건, Judge 시작 0건이다. 별도 읽기 전용 Delivery Review의 `otherActiveDeliveries`에서 보호 4건의 run·session·delivery·tab·document 지문·frame이 모두 기준과 일치했다. 이 조회의 선택된 기준 Delivery에 대한 `extension.exact`는 false였으므로 이를 전체 응답의 exact 판정으로 확대하지 않는다. [복구 기록](H04-F02-0132-resume-live.jsonl) · [사후 대조](H04-F02-0132-postflight.json) · [전체 소유권 지문 비교](H04-F02-0132-protected-owner-compare.json). 현재 귀속 가능한 Critic 응답이 없으므로 Judge를 시작하지 않았고 교차 Run 완료로 집계하지 않는다.
### 0.2.136 Judge 기존 응답 확인 결과

기존 Judge route는 저장된 SHA-256과 일치했고 대화는 로드됐다. 공식 message DOM inspection에서 기존 사용자 ID `1a14221f-a81d-4b75-bff5-3b9ae71ea15e`가 확인됐으나 인접 assistant는 관측되지 않았다. 이 결과는 응답 귀속 근거가 아니다. Judge 전용 prompt inspection은 `TAB_CHANGED`로 종료되어 원문 비교 경로와 expected/observed 파일을 얻지 못했다. 따라서 사용자 본문 차이와 응답 부재를 구분할 수 없고, 재승인 또는 복구 resume은 실행하지 않았다. Critic의 저장 원문·ACK는 보존됐다. Judge 저장·ACK 및 RUN_COMPLETED 전까지 교차 응답 2/2와 구조 판정 완료를 주장하지 않는다. [진단 증거](H04-F02-0136-judge-inspection.json).
### 0.2.137 현행 Judge 응답 관측

기존 승인과 Judge Turn은 보존됐다. 기존 route의 현재 receiver tab은 준비 상태였지만 공식 DOM 결과는 `USER_IDENTITY_UNCONFIRMED`였고 인접 답변 유무와 완료 여부는 미확정이다. 누적 Judge 전송은 1회 그대로이며 신규 복구·전송·ACK는 없다. 0137 재개 지시의 명시된 정지 조건에 따라 기존 답변을 만들거나 다시 검사하지 않았다. 교차 Judge 답변이 없어 최종 Q1–Q3 판정을 완료하지 않는다. [관측 증거](H04-F02-0137-observation.json).
