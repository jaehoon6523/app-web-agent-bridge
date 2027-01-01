---
status: documented
---

# 독립 검토 입력의 바이트 일치

## 맥락

독립 검토에 첨부하는 입력은 로컬 Worker 결과와 별도로 결속한다.

## 결정

blindInput의 역할 순서 및 Worker 조건, 입력 길이, SHA-256 일치를 요구한다. 충돌하거나 값이 일치하지 않으면 BLIND_INPUT_MISMATCH를 던진다.

## 결과

선택한 입력의 매니페스트와 검토에 전달할 바이트를 연결한다.

[구현](../../src/orchestration/plain-role-loop.js) · [관련 계약](../reference/preparation.md).
