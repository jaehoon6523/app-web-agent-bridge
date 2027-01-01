# 용어집

HTTP·메시지 계약에서 필수(MUST) 필드는 스키마의 `required` 및 처리기의 필수 검사를 가리킨다. 선택 필드는 처리기가 정의한 기본값이나 생략 분기를 따른다.

| 용어 | 구현에서 가리키는 값 |
|---|---|
| Run | 하나의 작업 식별 범위. `runId`로 조회한다. |
| Discussion | `RunService`와 Outbox를 쓰는 토론 Run 유형. |
| Code Change | 후보·검토·Git 적용 상태를 `CodeChangeStore`에 기록하는 작업. |
| Preparation | 명령 승인 전에 목표·대화·프로젝트를 연결하는 준비 문맥. |
| Plain Worker | 역할별 응답과 Diff를 파일에 보존하는 작업 루프. |
| Plain Query | CRITIC과 JUDGE를 순차 수행하는 질의. |
| Actor | Discussion 라우팅 값 `CODEX_AGENT` 또는 `CHATGPT_WEB_AGENT`. |
| Role | 검토·질의 문맥의 `CRITIC`, `JUDGE` 또는 `WORKER`. |
| Session | Actor 또는 역할과 외부 세션·대화의 연결. |
| Binding | Run·세션·탭·문서·프레임·대화 식별자가 결속된 값. |
| Turn | 세션 안에서 제출한 하나의 요청. `turnId`로 결속한다. |
| Delivery | 전달 시도 또는 확장이 보존하는 전달 슬롯. 문맥별 `deliveryId`와 `currentDeliveryId` 사용. |
| Outbox | 저장 대기 전달을 `claimNext`로 가져오는 Discussion 경계. |
| ACK | 사용 중인 전달에 대한 인수 확인. |
| Browser receipt | 원문·캡처·매니페스트의 비교 지문을 포함하는 응답 증거. |
| Command receipt | `requestId`와 요청 해시 및 결과를 저장하는 영수증. |
| INTENT | 명령 저장소의 실행 의도 상태. |
| COMPLETED | 명령 영수증 또는 순차 질의 Run의 완료 필드 값. |
| APPLIED | Git 반영 결과가 저장된 Code Change 단계. |
| APPLYING | 승인 식별자와 적용 작업이 저장된 단계. |
| UNCERTAIN | 적용 또는 결과 저장 예외 후의 `application.status`. |
| RESPONSE_SAVED | 역할 응답을 저장한 Plain Query 상태. |
| PERSISTED | 응답 저장 후 transcript에 추가하는 이벤트. |
| ACK_CONFIRMED | 역할 응답의 ACK가 확인된 상태 및 기록 이벤트. |
| ACK_UNCONFIRMED | 반환 ACK가 기대한 슬롯·Run·세션·대화와 다른 경우의 역할 복구 사유. |
| RECOVERY_REQUIRED | 재개 근거를 확인해야 하는 Run 단계 또는 명령 오류 코드. |
| Candidate | Git 후보 트리, 패치 지문과 검토 대상의 조합. |
| Capture | 후보 변경의 저장 레코드. `baseCommit`, `candidateTree`, `artifact`를 포함한다. |
| Projection | 저장과 런타임 관측에서 계산한 대시보드 반환값. |

[데이터 모델](models.md) · [순차 질의 ACK](delivery.md) · [명령과 Git 적용](commands.md).
