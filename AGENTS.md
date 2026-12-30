# 작업 시작과 종료

- 운영 작업은 git rev-parse --show-toplevel, git rev-parse HEAD, git status --short -uno로 로컬 작업 위치와 변경을 확인한다. 최신 INDEX와 실제 Run·영수증을 우선한다. GitHub 기본 브랜치나 과거 인계만으로 운영 상태를 판단하지 않는다.
- 제한 셸에서 localhost 연결 거부·시간 초과가 발생하면 동일 호스트의 일반 로컬 권한으로 인증 GET을 재확인한다. 실행 환경이 다르거나 권한이 없으면 그 한계를 명시한다. 재사용할 인계는 docs/에 두며 로컬 전용 .agent-controller/에만 남기지 않는다.

- 시작 전 [Bridge 런북](./BRIDGE_RUNBOOK.md)의 작업 기준과 해당 절차를 읽는다. [LYRA 합성 검증](./BRIDGE_RUNBOOK.md#lyra)처럼 기존 절차가 있으면 현재 코드·환경과 달라진 부분부터 확인한다. 장애가 반복되면 [복구 이력](./BRIDGE_TROUBLESHOOTING.md)을 참조한다.
- 종료 전 새로 검증한 절차·시행착오·해결 결과를 런북의 기존 항목에 병합한다. 적용 버전, 재현 명령, 성공 기준, 근거와 미확정 사항을 남긴다. 긴 사건 경과는 복구 이력에 두고 링크한다. 새 지식이 없으면 중복 기록하지 않는다. 비밀값과 사용자 대화는 기록하지 않는다.

## 부분 장애와 작업 지속

- 전제조건은 그 조건이 필요한 작업에만 적용한다. 연결 거부나 미추적 파일만으로 전체 작업을 중단하지 않는다. 서버가 응답하지 않으면 [공식 기동·복구 절차](./BRIDGE_RUNBOOK.md#server-recovery)에 따라 대상과 영향부터 확인하고, 허용된 기동·복구와 재확인을 직접 수행한다.
- 그동안 고정 커밋 비교, 의존성 추적, 격리 검증, 산출물 작성 등 독립 작업을 계속한다. 블라인드 시험에서는 사전 조사와 역할별 독립 결과를 분리한다. 로컬 작업을 실제 Bridge 실행으로 집계하지 않는다.
- 복구 뒤 막혔던 단계부터 재개한다. 직접 해결할 수 없는 경우에만 실패 원문과 근거, 영향받는 작업, 이미 수행한 독립 작업과 복구 시도, 필요한 최소 조치를 남긴다. 기존 Run·Delivery를 변경하거나 보호를 우회해 기동하지 않는다.

## H03 야간 검토의 TURN 승인 위임

- 지정된 H03 플로우의 CHATGPT_WEB 독립·교차 검토에 한해 LLM이 각 PENDING Turn의 wire, DOM, 공식 `reverifyCopy` 결과와 실제 차이를 검토한 뒤 적합하다고 판단하면 공식 TURN 승인을 할 수 있다.
- 공식 공급자 복사값과 wire의 바이트 길이·SHA-256을 대조한다. 원문 지문이 다르면 동일 메시지의 직접 복사값이 공식 지문과 일치하고, 링크·공백 엔티티·Markdown 이스케이프의 가역 변환만 되돌려 wire 전체의 바이트와 SHA-256이 일치하는 경우에도 개별 승인할 수 있다. DOM 차이도 확인한다. 의미 변경, 설명되지 않는 차이, 소유권 불일치 또는 전송 불확실성이 있으면 사용자 결정을 요청한다.
- Run·request·role·Turn·review ID와 지문을 결속해 개별 승인 근거를 기록한다. PAIR 승인, 재전송, 강제 ACK, 보호 Delivery 변경은 허용하지 않는다. 승인 후 동일 Run의 공식 resume만 사용하고 저장·ACK를 확인한다.

# Browser workflow

- For browser-related work in this project, use the Codex app's in-app browser by default. Treat “the browser” as the in-app browser unless the user explicitly says otherwise.
- Do not switch to Windows Chrome or Computer Use by default. Use native Chrome only when the task specifically requires its profile, extension runtime, or DevTools, or when the user explicitly requests it.
- For the local dashboard, open `http://127.0.0.1:8787/` in the in-app browser. Do not infer that the server is running; check the page response in that browser.
