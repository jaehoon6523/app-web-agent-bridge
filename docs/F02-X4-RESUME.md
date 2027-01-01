# F02 교차 검토 완료 기록

**X4는 RUN_COMPLETED로 종료됐다. 재개 API를 호출하거나 재전송하지 않는다.** Critic과 Judge 모두 실제 전송 1회, 저장 1회, ACK 1회다. [완료 영수증](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-resume-completed.json) · [진행 트리](../workflow-evidence/hierarchy-1171dec/INDEX.md) · [H04-F02 실행 대기](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-resume.md#다음-단계-h04-f02)

<details>
<summary>완료 전 사용한 복구 절차와 당시 기준 (이력 전용)</summary>

**X4 Critic은 이미 전송됐다.** [전송 및 복구 기록](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129-resume-final.json)의 기존 미전송 1건과 후속 실제 전송 1건을 구분한다. 새 탭 준비, 작성창 수정, reuseUnsent, 재전송, X5 생성, 강제 ACK를 금지한다.

## 전송 후 복구 기준

먼저 [X4 골든셋](F02-X4-GOLDEN.md)의 관측 근거와 반례를 확인한다.

운영 0.2.131 `build-bc8089eb1f67647836e05070c10acfb9251dc69b5cbbdc73d2c622a94e6d97d7`의 [배포 후 대조](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0131-final.json)를 확인한다. 0.2.130에서는 재기동 뒤 서버 바인딩이 없어 확장 요청 전에 차단됐다. 0.2.131은 동일 Turn의 원장·확장 소유권 대조를 복구 검사 안에서 수행한다. 사전 수동 바인딩, 별도 배포, X4 탭 닫기, 강제 재로드를 하지 않는다. 수신기 UUID는 변경됐고 원래 소유권 지문과 메시지 ID 쌍은 일치했다. 별도 liveQueryProof는 미확보다. 응답 완료 여부를 다시 확인한다.

실제 재개를 지시받고 아래 조건이 충족될 때만 기존 Run의 `POST /api/plain-sequential-query/:runId/resume`에 `{"provider":"CHATGPT_WEB"}`를 사용한다. rebind를 넣지 않는다. HTTP 202 이후 원장과 확장 요청 진단을 추적한다. 상태가 이미 진행됐으면 완료한 단계를 반복하지 않는다.

재개를 지시받으면 AGENTS.md와 런북을 읽고 `npm.cmd run verify:x4` 및 `node scripts/sync-provider-catalog.mjs --check-published`를 확인한다. 운영 버전·게시 빌드·인증 확장·대상 수신기를 각각 확인한다. 현재 소유 탭을 보존한다. 같은 실패 상태에서 배포나 복구 요청을 반복하지 않는다.

공식 query 진단에서 전체 본문이 일치하거나, 새 빌드에서 `inlineCode.projectionMatches=true`이고 동일 사용자 ID와 유일한 완료 응답이 확인되면 아래 조건으로 기존 Run의 공식 응답 복구를 한 번 진행한다. 후자의 경우 `bodyMatch=false`여도 복구 안에서 원문을 독립적으로 검사한다. 투영 일치만으로 승인하지 않는다. 공식 복구가 동일 메시지의 복사 결과를 캡처하고 원장 SHA-256과 길이를 검증해야 한다. `QUERY_PROMPT_COPY_UNCONFIRMED` 또는 문서·본문 변경 시 그대로 보존하고 중단한다. Critic의 실제 저장·ACK를 확인한 뒤 기존 Judge까지 추적하고 두 독립 답변과 대조해 F02를 판정한다. H04는 준비만 한다.

X4의 관측 지문은 원문에서 한 줄 안의 백틱 9쌍만 제거한 결과와 정확히 일치한다. 줄바꿈 1,048개는 그대로다. 제출 문자열과 렌더링 중 어디에서 달라졌는지 확인하기 전까지 백틱 제거 비교로 귀속을 승인하지 않는다. 문단 경계 합성 시험은 이 사례를 검증하지 않는다.

1. 현재 X4 소유권과 별도 보호 Delivery 4건, 기존 사용자 메시지와 인접 응답을 유지한다. 현재 소유 탭이 살아 있어 보존 배포가 차단되면 탭 닫기나 강제 reload로 우회하지 않는다.
2. 공식 복구 전 서버·게시 빌드·인증 확장과 대상 문서의 수신기가 변경된 복구 경로를 지원하는지 확인한다. 아래 0.2.129는 전송 당시 이력이다. 로컬 수정만으로 운영 적용을 가정하지 않는다.
3. 같은 Run과 Critic Turn의 SUBMITTING 상태, 실제 전송 1건, 안정 사용자 메시지 ID, 원장 본문 지문, 해당 대화의 유일한 완료 응답을 확인한다. 원문과 정확히 일치하는 전체 본문 또는 위의 복사 검증을 반드시 요구한다. 18바이트 차이를 허용 오차로 처리하지 않는다.
4. 실제 재개를 지시받은 뒤에만 같은 Turn의 응답 복구를 진행한다. 일반 resume은 Critic ACK 후 Judge 전송으로 이어질 수 있다. 재개 직전 상태가 달라졌다면 최신 원장부터 대조한다. 두 역할의 저장·ACK가 끝나기 전 F02 완료나 H04 진입을 선언하지 않는다.

## 고정할 대상

- 분석 기준은 `1171dec10f3e9a9265f42f59d7eb1923b95b416b`이다. 실제 전송 당시 버전은 0.2.129다. 재개 기준은 위의 운영 0.2.131이다.
- Run은 `query_7d926164-bed7-43f3-983b-cbd85a93393d`, 요청은 `0758c348-5851-4dad-910b-33d32d61901a`, Critic Turn은 `plain_turn_f44a8410-0bd4-48cc-86d4-49f790d1f32e`다. 공급자는 CHATGPT_WEB으로 유지한다.
- 기존 교차 입력 SHA-256은 `6b830c8643e39a596972a03bc9963b3cd6dcd54d50702f38d458bd3adb27f1fc`이다. 이 값은 작성창 본문 지문과 구분한다.
- Critic 본문은 UTF-8 71,089바이트이며 SHA-256은 `ef27d3029df1c18aae2e48ad886a7adc664d6fa4791a8825d9e2c6fd75604e91`이다. 원장과 제출된 사용자 메시지의 전체 본문을 대조한다. 배포 당시 transcript 지문은 [배포 후 기록](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129-final.json)에서 확인한다. 이력이 추가됐으면 변경분부터 판정해 중복 전송을 막는다.

</details>

## 교차 판정 기준

F02의 Worker 생성부터 후보 고정까지 호출 순서대로 의존 코드를 함께 검토한다. 다른 흐름과 중복되는 파일도 포함한다. 레거시 잔재, 단순 전달, 중복 조회·검사 후보마다 생략 시 달라지는 상태·소유권·실패 처리를 확인한다. 실제로 제거 가능한 작업과 유지해야 하는 책임, 반증된 후보, 미확정 항목을 구분하고 1171dec 파일·행과 두 역할의 근거를 연결한다.
