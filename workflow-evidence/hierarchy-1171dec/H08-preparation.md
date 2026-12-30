# H08-F02 준비

[실행 지시문](../../docs/H08-F02-start.md)

H07 완료 후 준비만 수행. generic-jsonl-worker.js의 start 전 제출과 완료 시점 세션, registry.js와 code-change-service.js의 시작 순서, contract.js의 누락값 처리, 거절된 변경의 공유 worktree capture 귀속을 구분한다. H08은 미착수다.


## 검증 질문

1. 서로 다른 제출 세션이 동시에 존재할 수 있는 호출 경로는 어디인가? 서비스의 순차 실행과 직접 어댑터 동시 제출을 구분한다.
2. 동일 worktree에서 capture가 겹칠 때 각 Turn의 변경분과 저장 영수증을 누가 격리하는가?
3. 세션 충돌이나 지연 완료가 다른 Turn의 capture·저장·후속 제출에 영향을 주는가? 합성 시험의 관측 범위와 실제 공급자 계약을 구분한다.

## 파일 범위

- `src/runtime/workers/generic-jsonl-worker.js`
- `src/runtime/workers/registry.js`
- `src/runtime/workers/contract.js`
- `src/orchestration/code-change-service.js`
- Git workspace capture 구현과 관련 테스트
