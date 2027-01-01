---
status: documented
---

# 적용 완료와 영수증 미완료

## 맥락

Git 반영, Run 저장, 명령 영수증 완료는 순서가 있는 개별 작업이다.

## 결정

APPLIED Run과 INTENT 영수증이 함께 남으면 원명령과 후보를 대조한 뒤 reconcile 결과를 진단에 사용한다. 같은 요청의 재접수는 RECOVERY_REQUIRED로 거절한다.

## 결과

대상 상태를 진단할 수 있고 기존 Git 변경·인덱스 및 영수증은 읽기 전용 대조의 근거가 된다.

[구현](../../src/orchestration/dashboard-controller.js#L387) · [관련 계약](../reference/commands.md#apply-recovery).
