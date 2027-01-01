---
status: documented
---

# 격리 모드의 선행 POST 처리기

## 맥락

격리 프로세스와 일반 Bridge가 같은 라우트 등록 함수를 사용한다.

## 결정

BRIDGE_ISOLATED_PLAIN_WORKER=1일 때 명령과 준비 변경 경로에 선행 처리기를 등록한다. 인증을 통과하면 409 ISOLATED_PLAIN_WORKER_ONLY가 반환된다.

## 결과

일반 명령과 준비 처리기보다 먼저 종료된다. tab-focus와 개별 Plain 경로는 별도 등록 규칙을 따른다.

[구현](../../src/dashboard-routes.js#L447) · [관련 계약](../reference/security.md#route-gates).
