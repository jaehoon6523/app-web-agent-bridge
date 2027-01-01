# 대시보드 명령의 계약을 갱신하기

## 1. 진입점 확정

`POST /api/commands`의 본문과 `executeDurable`의 호출을 확인한다. `DashboardController.execute`가 Discussion과 Code Change를 선택하는 위치까지 추적한다. [HTTP 처리기](../../src/dashboard-routes.js#L477) · [명령 컨트롤러](../../src/orchestration/dashboard-controller.js#L258).

## 2. 입력·권한·응답 연결

1. 명령 유형과 실제 사용 필드를 [명령 참조](../reference/commands.md)에 기록한다.
2. [OpenAPI](../contracts/openapi.yaml)의 해당 operation에 확인된 입력 스키마와 응답을 연결한다.
3. Origin과 Bearer 검사, 모드별 선행 차단, 충돌의 반환 형식이 [인증·등록 계약](../reference/security.md)과 일치하는지 확인한다.
4. 저장을 동반하면 `requestId`, `expectedVersion`, 영수증 및 오류가 기록되는 순서를 연결한다.

## 3. 대조

해당 명령의 성공·거절·중단 분기마다 검증식을 기록한다. 기존 [격리 검증과 재현 명령](../reference/verification.md#verification-ledger)을 기준으로 Run 판정과 명령 영수증 판정을 각각 확인한다. [문서 검사](validate.md).
