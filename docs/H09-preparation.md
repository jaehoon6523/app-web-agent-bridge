# H09 준비 범위

H08 이후의 질문만 준비한다. H09 Run과 공급자 전송은 시작하지 않았다.

## 질문

1. 세션 충돌 후 외부 프로세스가 종료되지 않은 경우, 기존 worktree에 대한 쓰기 권한과 종료 확인은 어디서 보장되는가?
2. 직접 어댑터의 start 이전 제출과 null 제출 세션을 어느 경계에서 거절해야 하는가?
3. 감사 REWORK의 동일 workspace 재사용에서 이전 후보의 승인 범위와 새 변경의 출처는 어떻게 구분되는가?

## 코드 범위

- `src/runtime/workers/generic-jsonl-worker.js`, `contract.js`, `registry.js`
- `src/runtime/code-change-worker.js`, 자식 종료 관측 코드
- `src/orchestration/code-change-service.js`, `code-change-runtime-policy.js`
- `src/repository/git-change-workspace.js`와 관련 회귀 테스트

[H08 판정](../workflow-evidence/hierarchy-1171dec/H08-F02.md)의 확인 범위와 미확정 항목을 출발점으로 한다.
