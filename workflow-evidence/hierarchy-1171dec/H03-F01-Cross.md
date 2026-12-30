# H03-F01 독립·교차 검토 대조

독립 Critic·Judge 및 교차 Critic → Judge의 저장·ACK와 RUN_COMPLETED를 확인했다. [증명](H03-F01-proof.json)에 응답 지문과 순서가 있다. 원문은 로컬에 보존한다.

독립 검토는 승인·Run 생성·영수증 저장의 경계를 구분했다. 교차 검토는 승인 직후 저장 실패를 우선 반례로 선정했다. [격리 시험](H03-F01-approval-failure.json)에서 콜백 0회, 재시작 후 RECOVERY_REQUIRED·APPROVED·FAILED 영수증을 확인했다. 같은 요청은 실패 영수증을 재생했다. 영구 복구 불능과 중복 Run 생성은 입증되지 않았다.

기존 Run 재사용, 버전 검사와 요청 영수증은 각기 다른 위험을 방어한다. 프로젝트 설정 저장 뒤 시작 실패와 탭 종료 재시도의 전체 경로는 별도 검증 대상이다. 실제 공급자 동작과 전원 차단 결과는 미확정이다. [최종 판정](H03-F01.md)

두 교차 Turn의 직접 복사값이 각각 공식 재검증 지문과 일치했다. [Critic](H03-F01-copy-proof.json)과 [Judge](H03-F01-judge-copy-proof.json)의 링크·공백 엔티티·이스케이프를 가역 변환하면 wire 전체 바이트와 일치한다. 개별 LLM 판단 후 공식 TURN 승인과 동일 Run resume을 사용했다. 재전송과 강제 ACK는 하지 않았다.
