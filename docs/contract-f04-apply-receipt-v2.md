# F04 적용 영수증 불일치 계약 v2

## 근거와 범위

H03-F04 격리 실험에서 Run APPLIED, 영수증 INTENT, 동일 요청 RECOVERY_REQUIRED가 관측됐다. 중복 적용은 차단된다. 확인된 문제는 관측 정보의 부재다. v1 Critic과 Judge는 결속과 공개 범위의 명시 부족으로 반려했다. 변조나 정보 노출이 실제로 발생했다는 근거는 없다.

## 변경 계약

DashboardController.executeDurable의 기존 해시 충돌 검사와 진행 중 Promise 반환 뒤, 기존 INTENT이며 code.apply인 경우에만 상세 진단을 시도한다. 영수증 run_id와 payload.runId, 조회한 run.runId가 모두 같은 유효한 값이어야 한다. Run stage와 application.status는 APPLIED여야 한다. 요청 candidateId는 run.candidate.candidateId와 application.candidateId, reviewId는 run.reviews의 마지막 reviewId와 application.reviewId, artifactHash는 run.capture.artifact.sha256 및 run.candidate.patchHash, baseCommit은 run.baseCommit, run.capture.baseCommit, run.candidate.baseCommit 및 application.baseCommit과 일치해야 한다. 후보 runId도 일치해야 한다. 필수 값 누락이나 불일치, 조회 예외는 기존 일반 RECOVERY_REQUIRED로 복귀한다.

기존 reconcile(run)의 반환 runId와 readOnly를 확인한다. target 관측이 정확히 하나이고 유효한 head와 clean 값이 있으며 UNAVAILABLE이 아니어야 한다. application 관측도 정확히 하나이며 APPLIED, NOT_APPLIED, AMBIGUOUS 중 하나여야 한다. 전체 classification으로 관측값을 추정하지 않는다. 관측 실패는 일반 오류로 복귀한다. 메시지에는 Run APPLIED, 영수증 INTENT, 대상 적용 관측값만 허용한다. 경로, Git 상태 원문, 예외 사유, allowedActions는 공개하지 않는다. 관측 시점의 상태이며 해당 명령이 적용의 원인이라는 주장을 하지 않는다.

reconcile의 기존 Git 관측은 임시 인덱스를 사용하며 Git 객체를 생성할 수 있다. 대상 파일·사용자 인덱스·HEAD, Run 및 영수증은 변경하지 않는다. code.apply 실행, 재적용, 영수증 합성, 새 API와 복구 상태는 금지한다. 기존 인증·권한, 해시 충돌, 진행 중 동일 요청 및 완료 영수증 처리를 유지한다.

## 시험

격리 저장소에서 실제 적용 후 finishCommand 쓰기 실패를 주입하고 재개한다. 동일 요청에서 추가 Git apply 0회, 대상 파일·사용자 인덱스·HEAD 및 Run·영수증 변경 0회, RECOVERY_REQUIRED 및 허용된 세 상태만 확인한다. 영수증 run_id, Run, 후보, 최신 검토, artifact, baseCommit, application 결속 각각의 불일치와 누락을 시험한다. 대상 조회 실패, UNAVAILABLE, 중복 관측, NOT_APPLIED, AMBIGUOUS 및 외부 미추적 파일 경합을 확인한다. 해시 충돌, 진행 중 Promise 공유, 완료 영수증 재사용은 기존 동작을 유지한다.

Critic은 실제 결함과 가설을 구분하고 더 작은 변경 가능성을 검토한다. 마지막 줄에 계약 통과 또는 계약 반려를 명시한다.
