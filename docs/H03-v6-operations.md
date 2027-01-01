# H03 V6 재실행 제한

이 실행기는 명시적으로 시작해야 한다. 기존 야간 실행기와 원장을 공유하거나 기존 작업과 동시에 운영하지 않는다. 기존 원장의 마이그레이션은 검증하지 않았다.

## 상태 처리

- `--release`는 사용자 근거와 대상 확인을 거쳐 로컬 노드를 `ABANDONED`로 닫는다. 원격 Run을 취소하지 않는다. 살아 있는 Run으로 확인되면 거절한다. 조회 불가 시 강제 종료해도 재실행 권한은 생기지 않는다.
- `reattempt`는 미확정 전송과 완료된 검토가 없고 Query가 접수되지 않은 노드에서만 검토한다. 직전 Worker의 실패 기록 또는 강제 종료 없이 확인한 `FAILED` 상태가 필요하다. 사용자 근거와 직전 requestId를 확인한 뒤 노드와 깊이를 유지하고 새 requestId를 발급한다. 자동 실행은 꺼진다.
- 재실행 시 탭 준비, Worker, Query의 각 POST 직전에 같은 노드에서 앞서 시도한 모든 Worker를 다시 조회한다. 조회 실패, ID 불일치, FAILED 이외 상태에서는 전송을 막는다. 이전 요청을 보고 있던 프로세스가 새 요청에 intent를 쓰지 않도록 원장 트랜잭션에서 requestId를 확인한다.
- `reattempt` 기록 전과 각 POST의 intent 기록 전에 모든 이전 Worker의 `transcript.jsonl`을 확인한다. CRITIC·JUDGE 중 하나라도 전송 대기, 응답 저장, ACK 또는 불확실한 실패 기록이 있으면 차단한다. 역할 실패는 `TURN_FAILED`에 `NOT_DISPATCHED`, `sendAttempted=false`, `browserDispatchStarted=false`가 모두 기록된 경우에만 허용한다. 앞선 전송 기록은 이후 미전송 기록으로 무효화되지 않는다.
- 접수된 Run이 있는 노드가 `retry`로 실행권을 다시 얻을 때 다른 노드가 실행 중이면 `OTHER_BRANCH_ACTIVE`로 거절하고 `REJECTED`를 유지한다. 먼저 시작한 노드가 실행권을 놓은 뒤 다시 `retry`한다. 기존 원장의 이벤트는 소급 변경하지 않는다.
- 이력이 없거나 비었거나 손상된 경우, 저장한 스냅샷과 앞부분이 다르거나 `turn-boundaries.jsonl`이 존재하는 경우에도 차단한다. `RECOVERY_REQUIRED`는 기존 Run의 복구 대상으로 남긴다. 조회와 POST 사이의 서버 상태 변경까지 원자적으로 차단하지는 않는다.

## 격리 회귀

저장소 루트에서 Node 22.14.0으로 실행한다.

    node --experimental-sqlite --test --test-timeout=240000 tests/h03-nightly.test.mjs tests/h03-review.test.mjs tests/h03-v6-contract.test.mjs tests/h03-duplicate.test.mjs

임시 SQLite와 모형 HTTP Bridge를 사용한다. 성공 기준은 강제 종료, 완료, 복구 대기, 중단 후 재실행 거절과 직전 Worker 상태가 바뀌었을 때 추가 POST 0건이다. 정상 실패 후 명시적 재실행은 새 요청 ID와 기존 깊이를 유지해야 한다. 운영 Chrome이나 실제 Bridge의 보장은 이 시험 범위 밖이다.
