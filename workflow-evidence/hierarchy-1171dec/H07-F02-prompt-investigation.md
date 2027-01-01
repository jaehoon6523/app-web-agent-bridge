# H07-F02 교차 Critic 본문 대조

## 판정

기존 PENDING은 작성창 제출 실패의 증거가 아니다. 당시 작성창 지문은 wire와 일치했고, 저장된 비교값은 `USER_MESSAGE_TEXT`였다. 현재 같은 대화에서 사용자 메시지의 복사 버튼으로 얻은 값을 새 로컬 메모장에 붙여넣어 대조했다. 메모장의 CRLF를 LF로 되돌린 값은 wire와 바이트 및 SHA-256 전체가 일치했다. 이 결과는 공급자가 현재 복사하는 텍스트에 백틱과 펜스가 남아 있음을 뒷받침한다. 공급자 내부 모델 입력 바이트는 직접 관측하지 못했다.

현재 PENDING은 DOM 표현 지문을 대상으로 한다. 그 값을 그대로 승인하면 문법이 달라진 코드 표현을 승인하게 된다. **현재 PENDING의 승인은 권고하지 않는다.** 공급자 복사와 wire의 일치가 공식 경로에서 동일 Turn에 결속되어 입증된다면 본문 차이에 대한 별도 승인이 필요할 근거는 없다. 현재 저장된 승인 대상과 이 수동 복사 증거는 서로 다르다. 수동 측정만으로 공식 복구가 성공한다고 판정할 수 없다.

## 지문 및 출처

| 자료 | UTF-8 바이트 | SHA-256 |
|---|---:|---|
| 원래 wire 및 작성창 제출 지문 | 116182 | `f6cf5a4c0f9f59458e5731d35f563d088ca60fac02d29938a5ce9be86fccb7b8` |
| 당시 저장된 DOM 관측 | 116104 | `74180600a13a7589fc1658f680112e23fd83cb6b3cba405972e1486d2f4a7a4d` |
| 현재 DOM textContent | 116100 | `159bf2c0cb1cbd09afb4d0f311196d9bf022953226194d20acc67df7254117dd` |
| 수동 복사 후 메모장 UTF-8 저장 | 117002 | `55f1c3ea0abc46b098f855c46e19ed0d279044cb6bd147a420b8c70576b8e4e2` |
| 메모장 CRLF 820개를 LF로 되돌린 비교값 | 116182 | wire와 전체 일치 |

[작성창 당시 진단](H07-F02-composer-evidence.json)의 `composerBodyMatches=true`이며 expected/observed composer SHA가 같다. 원장 `role.text`로 산출한 wire도 기대 파일과 일치했다. [원장 출처](H07-F02-prompt-provenance.json)의 `source=USER_MESSAGE_TEXT`와 [기존 비교](H07-F02-cross-prompt-diagnostic.json)를 확인했다.

`extension/content.js`의 `plainMismatchEvidence`는 `innerText ?? textContent ?? message.text`를 사용한다. 같은 파일의 `pendingUser`와 `domReview`도 `innerText`를 우선한다. 진단의 `messageSnapshotDomExact=true`는 스냅샷과 textContent 간 일치이고, innerText와 wire의 일치를 뜻하지 않는다. 공급자 복사 성공 지문은 당시 PENDING에 저장되지 않았다. `src/orchestration/query-prompt-review.js`가 이 값을 `USER_MESSAGE_TEXT`로 보존한다.

현재 공식 DOM 진단은 사용자 `d609635e…`와 인접 assistant `311e8bd9…`를 같은 대화에서 확인했다. [현재 DOM 측정](H07-F02-dom-structure.json)의 인라인 CODE 범위는 29개다. `response-text.js`의 `inlineText`는 PRE 밖 CODE의 textContent를 백틱으로 감싼 후보를 만든다. 이 투영은 116158B이며 wire 지문과 다르다. 코드 경계 복원만으로 블록·개행 표현까지 재현된다고 볼 수 없다. DOM 진단은 노드 전체 HTML을 보관하지 않으므로 각 요소의 전체 속성은 미확인이다.

수동 복사는 해당 대화의 사용자 메시지 복사 버튼을 사용했다. 메모장 저장이 개행을 바꿀 수 있어 원시 클립보드 바이트 자체는 미확인이다. CRLF 역변환은 편집기 저장 효과를 구분하는 대조에만 사용했으며 승인 지문 계산에는 적용하지 않았다. 임시 원문 파일은 지문 측정 후 제거했다.

## 위치별 차이

[전체 위치 목록](H07-F02-prompt-position-audit.json)은 원본 기준 1부터 시작하는 줄·열과 0부터 시작하는 UTF-16 및 UTF-8 오프셋을 담는다. 821줄 중 32줄이 다르고 백틱 70개와 JSON 펜스의 `json` 레이블 2개가 관측 표현에서 빠졌다. Generic 소스 20개, contract 소스 2개, 문서 32개, 서비스 발췌 16개다. 문서 32개에는 JSON 펜스의 백틱 6개가 포함된다. 설명되지 않는 줄은 없었다. 반복 백틱의 동등한 정렬 가능성이 있어 위치는 왼쪽 우선 정렬이다.

Generic의 기대 발췌는 `1171dec` 원본과 일치한다. 저장된 DOM 발췌는 구문 검사에서 18행에 실패하고 원본은 통과한다. 반면 공급자 복사 비교값은 wire 전체와 일치하므로 해당 20개가 현재 복사 가능한 원문에서 사라졌다는 근거는 없다. 특수문자 제거 결과를 동일성 증명으로 사용하지 않았다.

## 이전 사례

* H04의 [수동 복사](H04-F02-0132-manual-copy.json)는 wire 133741B, DOM 130852B, 복사 146930B로 서로 달랐다. [0133 승인](H04-F02-0133-approval.json)은 해당 Turn의 별도 검토였고 변환 규칙의 일반적 가역성을 증명하지 않는다.
* H05의 [비교](H05-F02-0138-prompt-review.json)는 `USER_MESSAGE_TEXT`에서 백틱 56개 차이를 기록했다. [Critic 승인](H05-F02-0138-critic-turn-approved.json)은 TURN 범위였고 [완료](H05-F02-0138-completed.json)는 저장·ACK를 확인한다. 그 승인으로 H07의 DOM 지문을 승인할 수 없다.
* H06의 [완료 영수증](H06-F02-0142-completed.json)과 [당시 교차 상태](H06-F02-live-state.json)는 별도 Run이다. 당시 기록된 해당 Critic의 reviewId는 null이다. H07 복사 결과를 대신 증명하지 않는다.

## 보존 및 한계

기존 Run `query_46469ff8-e991-4766-b6db-3bf80122aa9e`와 Critic Turn `plain_turn_7208cc2a-4912-4a7b-9376-0df53c86f9c8`는 조회 당시 RECOVERY_REQUIRED / SUBMITTING, PENDING이었다. 이번 조사에서 승인, resume, 재전송, 제품 코드 수정은 하지 않았다. Judge도 시작하지 않았다. 현재 DOM 및 수동 복사는 읽기 전용 진단이며 응답 저장·ACK나 Run 완료를 뜻하지 않는다.
