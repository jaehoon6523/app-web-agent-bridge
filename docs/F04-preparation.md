# H03-F04 사용자 적용 · 준비

[진행 트리](../workflow-evidence/hierarchy-1171dec/INDEX.md)에서 정한 다음 플로우다. 아직 Run 생성·실험·전송을 시작하지 않았다. 기준은 1171dec이다.

1. 사용자 적용 요청에서 candidateId·reviewId·artifactHash·baseCommit이 어떤 기록에 결속되는지 추적한다. 이전 후보 권한이 새 후보에 통하지 않는 H09 반례를 대조군으로 사용한다.
2. 후보 저장 뒤 Worker 파일 변경, 저장 artifact 변조, 적용 대상 HEAD·작업 트리 변경을 구분한다. 기존 tests/git-change-workspace.test.js의 저장 바이트 적용·오염 대상 거절 사례부터 확인한다.
3. 적용 시작과 실제 Git 반영, 완료 기록 사이에 중단됐을 때 기존 권한과 적용 영수증으로 중복 적용을 방지할 수 있는지 확인한다. 재작업·복구 검사는 보호하는 시점과 실패 결과를 비교한다.

출발점은 src/orchestration/code-change-service.js의 code.apply 분기와 src/repository/git-change-workspace.js의 assertCandidate 및 apply다. 저장소·정책·복구 호출자는 실제 호출 경로를 따라 확장한다. 실험은 격리된 임시 Git 대상에서만 수행한다. 기존 Run과 사용자 저장소에 적용하지 않는다.

[F02 통합 판정](../workflow-evidence/hierarchy-1171dec/F02-conclusion.md)을 재사용한다. Generic 세션 실험과 후손 쓰기 재현을 반복하지 않는다. 별도 실행 지시 전에는 준비 상태를 유지한다.
