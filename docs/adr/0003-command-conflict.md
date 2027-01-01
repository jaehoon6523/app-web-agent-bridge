---
status: documented
---

# 명령 충돌의 409 응답

## 맥락

메모리 영수증은 동일 ID의 본문을 대조하고 명령 컨트롤러는 저장 버전과 작업 점유를 확인한다.

## 결정

RUN_VERSION_CONFLICT와 RUN_BUSY의 명령 오류는 409로 반환한다. 메모리 본문 충돌의 409 응답은 error 필드를 갖는다.

## 결과

같은 409라도 발생 경계와 응답 형식에 따라 대조할 영수증이 달라진다.

[구현](../../src/dashboard-routes.js#L487) · [관련 계약](../reference/commands.md#command-responses).
