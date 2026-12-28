# H04-F02 교차 검토

상태는 `RECOVERY_REQUIRED`다. 독립 응답 두 건 저장·ACK 후 공식 순차 교차 Run을 시작했다. Critic의 UI 전송 시도와 사용자 메시지 ID는 관측됐지만 본문 일치 검증이 실패했다. 응답 저장·ACK는 확인되지 않았다. Judge는 시작하지 않았다.

- Run `query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff`
- requestId `ac4a324b-a64e-41f8-bd00-e212c9c4e3d6`
- Critic Turn `plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724`
- 관측 사용자 `e29e3170-5a2c-49a1-821e-dfa7209a7de7`
- [교차 입력](H04-F02-cross-request.json) · [진단](H04-F02-cross-diagnostics.json) · [진행 기록](H04-F02-live-state.json)

동일 탭과 대화의 인접 응답 존재를 확인하고 같은 Run의 공식 복구를 한 번 요청했다. 확장 `web.delivery.inspect`가 `QUERY_RECOVERY_BODY_MISMATCH`를 반환했다. 예상 135051바이트와 DOM 투영 130852바이트의 지문이 달랐다. CRLF 및 백틱 변환만으로는 차이를 설명하지 못했다. 인접 응답을 해당 요청의 확정 응답으로 집계하지 않았다.

추가 전송과 강제 ACK를 하지 않았다. 복구 가능한 정확한 본문 대조 근거가 확보되기 전에는 같은 요청을 다시 보내지 않는다.

### 0.2.132 배포 후

[전환 전](H04-F02-0132-before.json)과 [전환 후](H04-F02-0132-after.json)의 Run·transcript 지문이 일치한다. 기존 Critic Turn은 SUBMITTING이고 Judge는 NOT_STARTED다. 0.2.132에서 복구 요청은 보내지 않았다.

원장의 135,051바이트 원문은 유지된다. 당시 ChatGPT 작성창 기준은 LF 변환 후 133,741바이트이며 SHA-256은 `9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38`이다. [실제 원문을 사용한 격리 대조](H04-F02-0132-golden.json)에서는 화면 표현과 복사 결과를 모의했다. 실제 제공자 복사 결과는 미확정이다. 재개 시 기존 Run의 공식 복구만 사용하고, 복사 지문이 다르면 원본을 보존한다.
