# H08-F02 교차 검토

독립·교차 응답 4건의 원문은 로컬에 보존한다. 파일명과 SHA-256은 증명 파일에 있다.

교차 Run `query_72cc249e-134c-4e6a-ba49-5d52dd95d40b`는 COMPLETED다. Critic ACK 이후 Judge 전송이 시작됐다. 각 역할의 UI_SEND_ATTEMPT_CONFIRMED, PERSISTED, ACK_CONFIRMED는 각각 1건이며 RUN_COMPLETED가 남았다. 보호 소유권 4/4 유지. 응답·입력 지문은 [증명](H08-F02-proof.json)에 있다.

## 채택과 제한

독립 두 답변과 교차 Critic은 원본의 세션 변경, pinned의 명시적 충돌 차단, 직접 호출의 null 반례, 등록 서비스의 선행 시작을 일치하게 판정했다. 교차 Judge는 세션 충돌 후 정상 복구 경로에서 같은 worktree로 다시 진입하는지 확인하도록 요청했다.

이후 [직접 동시 시험](H08-F02-overlap-observations.json)에서 T1 충돌·중복과 T2 완료 전후 T3 제출을 신호로 제어했다. 원본의 S2 전파는 T2 완료 전 제출에 한정됐다. pinned는 해당 충돌을 거절하고 T2·T3의 S1을 유지했다. [값 대조군](H08-F02-values-observations.json)은 0·false·빈 문자열과 별칭에 가려진 false가 수락될 수 있음을 확인했다. 숫자 42와 상충 문자열은 시작 선행 조건에서 거절됐다.

[정상 재시도 경계](H08-F02-retry-boundary.json)에서 pinned 충돌 후 worktree 파일은 남았고 capture·후보는 없었다. run.retry는 거절됐으며 Worker는 1개였다. [감사 재작업](H08-F02-rework-v2-observations.json)은 별도 경로로 같은 workspace를 재사용해 두 번째 후보에 첫 변경을 포함했다. 세션 충돌 후 재진입과 감사 거절 후 재작업은 구분한다.

추가 시험은 교차 입력에 없었다. 최종 판정은 교차 답변과 후속 실측을 함께 반영한다. 실제 공급자 계약과 외부 작성자의 지속 쓰기는 미확정이다. 강제 공유 조건에서의 파일 유입 가능성은 확인했으나 정상 세션 충돌 후 후보 오염은 입증되지 않았다.
