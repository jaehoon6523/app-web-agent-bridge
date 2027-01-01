# H03-F05 독립·교차 검토 대조

[증명](H03-F05-proof.json)에서 독립·교차 네 응답의 저장과 ACK, 교차 RUN_COMPLETED를 확인했다. 두 독립 응답은 상대 답변 없이 제출됐다. 교차 Critic·Judge의 공식 복사값은 각각 wire와 일치했고 DOM에서는 백틱 36개씩만 누락됐다. 해당 Turn을 개별 검토·승인하고 기존 Run을 복구했다.

Critic의 요청 지문·연결 종료 지적은 TODO 전용 requestId 경로에 한정된다. `plain-routes.js:269–280,319–331`의 지문에 expectedDiff·coverageContract·startTabs·provider는 없다. 다른 입력 검증을 통과하는 경우의 충돌 위험이며 중복 시작 경합은 재현하지 못했다. `388–394`의 binding 비교는 같은 값을 대입하므로 항상 통과한다. 후속 실제 탭·소유권 검증은 유지한다.

Judge와 교차 검토가 제안한 완료 저장 실패를 [격리 재현](H03-F05-save-failure.mjs)했다. 고정 소스의 실제 then 콜백에 최종 저장 실패를 주입하면 메모리는 COMPLETED/VERIFIED, 저장 모형은 RUNNING이며 Promise가 reject된다. 완료 이벤트는 발생하지 않는다. 운영 장애를 관측한 결과는 아니다. 최종 저장 실패를 별도 처리하고 재시작 판정을 저장 증거에 연결하는 방향을 권고한다.

`plain-role-loop.js:616–641,242–244`에서 ACK 확인 후 기록 실패 시 정리 맵 등록에 도달하지 못한다. 다른 복구 경로의 실제 탭 정리는 미확정이다. 독립 입력 분리, 첨부 해시와 소유자 ACK는 유지한다. 공급자 동작과 외부 프로세스 종료는 합성 시험으로 확정하지 않는다.
