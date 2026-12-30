# H10-F02 보류 · 질문 이관

H09에서 F02 심층 분석을 종료했다. 이 문서는 과거 질문 기록이며 실행 지시가 아니다. [F02 판정](../workflow-evidence/hierarchy-1171dec/F02-conclusion.md)과 [H03-F04 준비](F04-preparation.md)를 우선한다.

- 질문 1의 후손 쓰기와 작성자 격리는 F02 설계 과제로 남긴다. 저장된 후보의 적용 무결성은 F04로 이관한다.
- 질문 2와 3의 승인·적용·복구 경계는 F04에서 추적한다. 기존 반례는 재사용한다.

## 질문

1. 직접 자식 종료 이후에도 작성자가 남을 수 있을 때 후보의 불변성을 어느 경계에서 보장할 수 있는가?
2. 후보 생성과 승인 사이의 변경을 저장 artifact, worktree 재검사, 대상 적용 검사 중 어디서 감지하는가?
3. 재작업과 복구에서 유지해야 할 권한 결속과 중복 검사는 무엇인가?

## 코드 범위

- `src/runtime/child-close.js`, `src/runtime/workers/generic-jsonl-worker.js`
- `src/runtime/workers/registry.js`, `src/runtime/code-change-worker.js`
- `src/orchestration/code-change-service.js`, `code-change-runtime-policy.js`
- `src/repository/git-change-workspace.js`와 관련 회귀 테스트

[H09 구조 검증](../workflow-evidence/hierarchy-1171dec/H09-F02.md)의 미확정 항목을 출발점으로 한다.
