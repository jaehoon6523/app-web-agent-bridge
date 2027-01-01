# H03-F15 독립·교차 검토 대조

[증명](H03-F15-proof.json)에서 독립·교차 응답 저장·ACK와 RUN_COMPLETED를 확인했다.

교차 검토가 지적한 상태 조회의 쓰기 가능성을 [고정 project 시험](H03-F15-state-projection.mjs)으로 확인했다. `/api/state`는 `dashboard-routes.js:552–554`에서 project를 호출한다. 예약 Run이 발견되면 기존 준비 상태와 PROCESSING 영수증을 저장한다. 순차 반복은 추가 저장 0회였고, 두 동시 호출에서는 준비 버전이 1에서 3으로 증가했다. 합성 findRun·저장 경계이며 실제 운영 DB 갱신을 관측한 결과는 아니다.

Critic의 undefined 시작 조건은 [투영 시험](H03-F15-start-projection.mjs)에서 허용됐다. 실제 UI는 `dashboard-render.js:102–111`에서 Boolean을 전달한다. `sqlite-store.js:306–312`의 없는 Run은 null이므로 코드 Run 선택의 선행 조회 자체는 정상 경로에서 안전하다. 목록·상세의 중복 투영은 남는다.

조회에서 복구 쓰기를 수행하는 책임을 명시하고 동시 복구의 버전 변경을 멱등화하도록 권고한다. 실행 시 권한 재검증은 유지한다. 손상된 review 상태의 도달 가능성과 운영 부하 지연은 E다.
