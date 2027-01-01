# H03-F17 독립·교차 검토 대조

[증명](H03-F17-proof.json)에서 네 응답 저장·ACK와 RUN_COMPLETED를 확인했다. 교차 공식 복사값은 wire와 일치했고 DOM은 백틱 14개·16개를 누락했다. 개별 TURN 승인 후 기존 Run을 복구했다.

[고정 reconcile 시험](H03-F17-missing-capture.mjs)에서 capture 없는 AWAITING_APPLY는 RECOVERABLE, APPLYING은 CONSISTENT였다. 합성 target·workspace 조건이다. 권한 검사 스텁은 false로 두었고 code.apply는 노출되지 않았다. 분류의 낙관성은 D이며 실제 적용 권한 우회는 입증되지 않았다. 필수 단계의 capture 부재를 RECOVERY_REQUIRED로 분류하도록 권고한다.

`recover()`의 별도 승인·artifact 검사는 유지한다. ACK 확인과 폐기 의도 전후 소유권 검사는 서로 다른 시점의 위험을 방어한다. 실제 공급자 ACK·폐기 계약은 E다. 보호 Delivery는 변경하지 않았다.
