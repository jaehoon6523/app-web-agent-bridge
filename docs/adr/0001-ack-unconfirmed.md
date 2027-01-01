---
status: documented
---

# 저장 응답과 ACK의 귀속

## 맥락

역할의 응답을 저장한 뒤 전송 확인이 실패할 수 있다.

## 결정

역할 사유 ACK_UNCONFIRMED와 Run 상태 RECOVERY_REQUIRED를 각각 저장한다. 기존 ACK가 같은 전달과 세션·대화에 속하면 복구 이벤트를 기록한다.

## 결과

이미 저장한 응답을 보존한 채 다음 역할을 중단하고, 정확히 일치한 ACK에 한해 이어간다.

[구현](../../src/orchestration/plain-sequential-query.js#L1072) · [관련 계약](../reference/delivery.md#query-ack).
