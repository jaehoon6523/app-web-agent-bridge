# 아키텍처 결정 기록

현재 코드와 검증에서 추적한 동작을 MADR 형식으로 기록한다. 결정 작성 당시의 조직적 논의는 이 문서의 근거 범위에 포함되지 않는다.

- [저장 응답과 ACK의 귀속](0001-ack-unconfirmed.md)
- [격리 모드의 선행 POST 처리기](0002-isolated-plain-worker.md)
- [명령 충돌의 409 응답](0003-command-conflict.md)
- [적용 완료와 영수증 미완료](0004-applied-intent.md)
- [독립 검토 입력의 바이트 일치](0005-blind-input-mismatch.md)
