# 0.2.132 미완료 건 대조

운영 서버와 인증 확장 모두 0.2.132였다. 조회 시점에 busy 또는 generating인 탭은 0개였다. 현재 저장소 원장 53개 중 완료 23개, 실패 24개, 복구 대기 6개다. 복구 대기 6개와 확장 소유 Delivery 5개를 Run으로 합치면 9개다. 일반 실패 24개 중 현재 Delivery가 있는 1개만 이 표에 포함했다. 과거 실패에 대한 자동 폐기 판정은 하지 않았다.

| Run 접두어 | 확인한 사실 | 판정 |
|---|---|---|
| query_749b39a9 | H04-F02 교차 Critic. UI 전송 근거 1회. 기존 메시지 쌍, 대화 경로, 수신 문서와 DOM 지문이 이전 관측과 같다. 서버 UNRESOLVED. 확장 exact=true, pageIdentityConfirmed=false. | 본문 차이 건. 수동 복사 지문은 재현되지만 확장 비교 파일이 없다. 실제 파일 확보 후 판단한다. Judge 미시작. |
| query_43a7a51b | routing. 호출 시작 및 브라우저 요청 접수까지 기록. UI 전송 확인 이벤트 0개. QUERY_RESPONSE_UNCONFIRMED. 보호 Delivery, 서버 MISSING. | 전송 여부 미확정. 재전송하거나 본문 승인으로 통과시키지 않는다. |
| query_975644b6 | PLAIN_START_TAB_OWNERSHIP_UNKNOWN. 준비 시작만 기록. 완료 원장 중 같은 Critic 입력 없음. | 전송 전 차단. 아직 필요한 작업인 경우 준비 탭 소유권부터 확인한다. |
| query_c9216d7f | H03-F02-X, WEB_DOCUMENT_CHANGED | 전송 호출 0회. X4로 검토 완료. 이력 보존. |
| query_ee7a5703 | H03-F02-X2, COMPOSER_EDITOR_CHANGED | 전송 호출 0회. X4로 검토 완료. 이력 보존. |
| query_fbb4ea4c | H03-F02-X3, WEB_DOCUMENT_CHANGED | 전송 호출 0회. X4로 검토 완료. 이력 보존. |
| plain_e1cd7b1a | H03-F03b. 제출 본문 3556바이트 지문과 diff 일치. 응답 기록 존재. EVIDENCE_INVALID_RECORD, PLAIN_BROWSER_RECEIPT_INVALID. 보호 Delivery, 서버 ACK_PENDING. | 영수증 실패. 강제 ACK 금지. 분석은 기존 H03-F03d 결과 유지. |
| plain_2dee66ac | 과거 블라인드 검토. WEB_TURN_AMBIGUOUS 및 blindAudit manifest 누락. 보호 Delivery, 서버 MISSING. | 응답 귀속 및 독립성 미확인. 독립 결과에 포함하지 않는다. |
| query_d80ec52f | Claude. 과거 화면 완성 응답 관측, 당시 응답 선택자 누락. 보호 Delivery, 서버 MISSING. | ChatGPT 복사 승인 대상이 아니다. 현재 서버에서 저장과 ACK를 입증할 수 없다. |

보호 4개는 기준의 Run·세션·Delivery·탭·문서 지문·frame과 일치했다. 이들에 대한 extension.exact=false는 현재 선택된 바인딩과의 비교다. 현재 및 보호 5개 모두 canAcknowledge, canRecoverPlainEvidence, canRestoreParkedResponse가 false였다. MISSING은 조회한 서버에서 레코드를 찾지 못했다는 의미다.

H04의 원장 기반 wire는 133741바이트다. DOM 130852바이트와 다르다. 과거 수동 복사 146930바이트의 지문 전체를 기존 규칙으로 재현했다. [이전 측정](H04-F02-0132-manual-copy.json)과 [복구 진단](H04-F02-0132-diagnostics.json)을 구분한다. 과거 버튼 복사값을 새 승인 파일에 대입하지 않았다. 여섯 Query 모두 promptReview가 없다.

참고 자료는 [진행 트리](INDEX.md), [X4 영수증](H03-F02-X4-0131-resume-completed.json), [Claude 관측](../claude-e2e/cycle-20261219T190000Z-recovery/actual-dom-and-failure-boundary.md), [보호 기준](H03-F02-X4-0128-preflight.json)이다.
