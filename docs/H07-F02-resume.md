로컬 app-web-agent-bridge의 기존 H07-F02 교차 Run을 재개해라. 이 지시문은 승인이나 배포 권한을 부여하지 않는다.
AGENTS.md, BRIDGE_RUNBOOK.md, BRIDGE_TROUBLESHOOTING.md와 workflow-evidence/hierarchy-1171dec/H07-F02-resume.md 및 거기 지정된 근거를 먼저 읽고 실제로 수행해라. 아래 재검증 절차를 기존 지시문 2단계에 추가한다.

Run query_46469ff8-e991-4766-b6db-3bf80122aa9e
requestId b6cb4db4-436f-4dae-8436-077bae887595
Critic plain_turn_7208cc2a-4912-4a7b-9376-0df53c86f9c8
reviewId b6bc1b3e4a09004255f206130fdf38862c43df5eec03664e673bd446fb8bd5f3

1. 실제 Run·transcript·영수증과 독립 답변, 보호 Delivery 4건을 먼저 읽어라. 완료됐으면 호출 없이 대조하고 진행 중이면 관측해라. 저장 후 ACK만 남은 경우 공식 ACK 조정만 사용해라. 기존 Critic 전송 1회와 HELD 응답을 보존한다.
2. PENDING이면 원래 문서·Turn·사용자와 인접 응답·captureId·URL 지문·소유권을 재개 문서대로 확인해라. wire 116182B와 DOM 116104B의 전체 지문 및 백틱 70개와 json 표식 두 번 차이를 파일로 대조해라. 동일 reviewId·captureId의 QUERY_PENDING_COPY_REVERIFIED가 이미 있으면 지문과 결과를 확인하고 반복하지 마라.
3. 새 검사가 필요하면 운영 서버와 인증 확장 양쪽에 reverifyCopy와 heldPrompt 변경이 반영된 빌드인지 확인해라. 디스크의 diff 또는 버전 번호만으로 판단하지 마라. 미적용이면 기존 API의 cached 응답을 재검증으로 인정하지 말고 실제 배포 상태와 보류 근거만 보고해라. 임의 배포·재로드 금지.
4. 적용 및 소유권 확인 시 POST /api/plain-sequential-query/query_46469ff8-e991-4766-b6db-3bf80122aa9e/inspect-prompt 에 아래 JSON으로 1회 요청해라.
{"requestId":"b6cb4db4-436f-4dae-8436-077bae887595","role":"CRITIC","turnId":"plain_turn_7208cc2a-4912-4a7b-9376-0df53c86f9c8","reviewId":"b6bc1b3e4a09004255f206130fdf38862c43df5eec03664e673bd446fb8bd5f3","reverifyCopy":true}
cached=false, reviewStatus=PENDING, source=PROVIDER_USER_COPY와 transcript의 QUERY_PENDING_COPY_REVERIFIED를 대조해라. expected·observed의 SHA-256과 길이, exact, reviewId, captureId를 보고해라. 실패·불일치·소유권 변경 시 반복 금지. exact=true도 승인이 아니다.
5. 기존 응답과 PENDING 유지 여부를 확인해라. 이번 Critic의 DOM 관측값 116104B에 대한 별도 명시적 TURN 승인이 없으면 차이와 근거를 제시하고 승인 요청에서 멈춰라. 새 승인 지시가 있고 검증이 일치할 때만 기존 문서 3단계로 승인한다. 이미 동일 APPROVED 영수증이 유효하면 재검증·재승인은 생략한다.
6. 승인 확인 후 문서 4~5단계를 실제 수행해라. 동일 Critic Turn의 복구 전용 resume만 1회 허용한다. Critic 재전송·재결속·신규 Run 금지. Critic 저장과 ACK 이후에만 미전송 Judge의 최초 전송을 허용한다. Judge에 Critic 승인을 전용하지 마라. 양쪽 누적 제출 각 1회·응답 저장·ACK·RUN_COMPLETED 및 보호 소유권을 대조하고 결과를 기록해라. H08은 준비만 해라. 제품 수정·강제 ACK·원장 직접 변경 금지.
