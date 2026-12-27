# F02 교차 검토 재개 지시문

실제 Bridge에서 H03-F02-X4를 이어서 진행해라. 기존 ChatGPT Critic·Judge 교차 검토의 전송, 응답 귀속, 저장, ACK까지 수행한다. 제품 코드 변경, X5 생성, 독립 질의 재실행, 공급자 변경은 하지 않는다. H04-F02 실행은 별도 지시까지 보류한다.

## 고정할 대상

- 분석 기준은 `1171dec10f3e9a9265f42f59d7eb1923b95b416b`이다. 운영은 d694c20의 재사용 경로를 포함한 0.2.129이며 빌드는 `build-238d8657e6052b5d481a02b607d2c1ad0fd6251caf2597a2283057a9061e3c27`이다. `node scripts/sync-provider-catalog.mjs --check-published`와 인증 확장의 전체 빌드를 대조한다. 이전 인계의 0.2.128 빌드 불일치 판정은 당시 기록이다.
- Run은 `query_7d926164-bed7-43f3-983b-cbd85a93393d`, 요청은 `0758c348-5851-4dad-910b-33d32d61901a`, Critic Turn은 `plain_turn_f44a8410-0bd4-48cc-86d4-49f790d1f32e`다. 공급자는 CHATGPT_WEB으로 유지한다.
- 기존 교차 입력 SHA-256은 `6b830c8643e39a596972a03bc9963b3cd6dcd54d50702f38d458bd3adb27f1fc`이다. 이 값은 작성창 본문 지문과 구분한다.
- Critic 본문은 UTF-8 71,089바이트이며 SHA-256은 `ef27d3029df1c18aae2e48ad886a7adc664d6fa4791a8825d9e2c6fd75604e91`이다. 현재 원장의 본문과 실제 문서의 editable을 각각 대조한다. 배포 당시 transcript 지문은 [배포 후 기록](../workflow-evidence/hierarchy-1171dec/H03-F02-X4-0129-final.json)에서 확인한다. 이력이 추가됐으면 변경분부터 판정해 중복 전송을 막는다.

## 진행 순서

배포는 완료됐다. 현재 상태가 일치하면 시작·배포·버전 갱신을 반복하지 않는다. 보호 소유권은 로컬 H03-F02-X4-0128-preflight.json의 protected와 대조한다. selector-diagnostics에서 문서·프레임이 빠졌으면 인증된 delivery-review의 extension.otherActiveDeliveries로 보완한다.

1. AGENTS.md, BRIDGE_RUNBOOK.md의 공식 기동·복구 및 작성창 복구 절차, BRIDGE_TROUBLESHOOTING.md, 로컬 workflow-evidence/hierarchy-1171dec/ 아래 INDEX.md, H03-F02-X4-proof.json, H03-F02-X4-0129.md, H03-F02-X4-0129-final.json, H03-F02-X4-0127.md와 해당 final.json을 읽는다. 이전 인계의 빈 문서 필수 조건은 0.2.127 기준이다. 이번에는 검증된 복원 입력을 사용한다.
2. 실제 원장과 보호 Delivery 4건의 소유자를 먼저 대조한다. 공식 관리 런처로 필요할 때만 배포·복구하고 서버 프로세스, 디스크 및 인증 확장 버전과 전체 빌드, 보호 소유권을 재확인한다. 서버 MISSING은 해제 근거가 아니다. 기존 탭·초안·미확정 전달을 닫거나 삭제하거나 수동 ACK하지 않는다.
3. 원본 발췌와 두 독립 답변의 저장·ACK, 교차 입력 지문 및 기존 Turn을 검증한다. 기존 호출 1회는 SEND_CONTROL / DOCUMENT_NOT_FOCUSED, TURN_NOT_DISPATCHED, browserDispatchStarted=false, sendAttempted=false였다. 현재 상태를 다시 읽어 currentAttempt로 이력을 검증한다. 이미 진행됐다면 확인된 단계부터 이어가고 전송 여부가 모호하면 조회·응답 복구만 한다.
4. 원래 창에서 새 빌드가 생성 시점부터 관리한 동일 역할의 다른 문서를 찾는다. 필요할 때만 공식 POST /api/plain-worker-loop/prepare-review-tab으로 ChatGPT CRITIC, freshOnly:true를 한 번 준비한다. 409 ROOT_INPUT_NOT_EMPTY가 나와도 해당 관리 문서를 진단한다. 같은 탭을 계속 만들거나 새로고침하지 않는다.
5. 현재 탭·창·최상위 문서, 등록 소유자, 유휴·무첨부·전달 충돌 없음, reuseSupported=true 및 편집 감시 연속성을 확인한다. editGuard, changedAt, reason은 null이어야 한다. editable의 SHA-256과 UTF-8 길이가 원장에 저장된 Critic 본문 71,089바이트와 정확히 일치하고 hidden과 nonEditable은 각각 0바이트여야 한다. 비었거나 검증에 실패하면 보존하고 중단한다. 삭제, 재입력, DOM 조작, 원장 수정, 예전 탭 ID 재사용은 금지한다.
6. 위 조건과 서버 재개 자격이 모두 충족될 때만 아래 인증 요청을 1회 실행한다. target은 방금 확인한 실제 값으로 치환한다. tabId는 정수다. 이 호출은 실제 전송으로 이어진다.

```http
POST /api/plain-sequential-query/query_7d926164-bed7-43f3-983b-cbd85a93393d/resume
Content-Type: application/json

{
  "rebind": {
    "reuseUnsent": true,
    "requestId": "0758c348-5851-4dad-910b-33d32d61901a",
    "role": "CRITIC",
    "turnId": "plain_turn_f44a8410-0bd4-48cc-86d4-49f790d1f32e",
    "target": { "tabId": <현재 정수 ID>, "documentId": "<현재 문서 ID>" }
  }
}
```

7. HTTP 202 또는 타임아웃 뒤에는 재호출하지 말고 기존 Run을 추적한다. UNSENT_QUERY_DOCUMENT_REVERIFIED, 같은 Turn의 TURN_CALL_STARTED.reusedDraft=true, 실제 UI 전송과 응답 귀속·저장·ACK를 각각 확인한다. Critic ACK 이후 기존 순차 경로의 Judge를 추적한다. Judge에 Critic 재사용 증명을 넘기지 않는다.
8. 두 역할의 교차 답변과 저장·ACK가 모두 확인되면 독립 답변과 비교해 F02의 합의·이견·코드 근거·미확정 사항과 H04-F02의 다음 질문을 정리한다. 미완료면 최초 실패 단계, 오류 원문, 실제 전송 여부와 최소 재개 조건을 남긴다. 로컬 검증을 Bridge 실적으로 세지 않는다. 기존 증거는 보존하고 새 증거와 인계를 별도 0129-resume 파일에 기록한다. INDEX.md와 런북을 갱신하고 비밀값·대화 원문은 남기지 않는다.

## 교차 판정 기준

F02의 Worker 생성부터 후보 고정까지 호출 순서대로 의존 코드를 함께 검토한다. 다른 흐름과 중복되는 파일도 포함한다. 레거시 잔재, 단순 전달, 중복 조회·검사 후보마다 생략 시 달라지는 상태·소유권·실패 처리를 확인한다. 실제로 제거 가능한 작업과 유지해야 하는 책임, 반증된 후보, 미확정 항목을 구분하고 1171dec 파일·행과 두 역할의 근거를 연결한다.
