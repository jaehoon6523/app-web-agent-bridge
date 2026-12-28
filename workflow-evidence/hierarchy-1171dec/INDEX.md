# 구조 검토 진행 트리

**0.2.136 게시 후 운영 전환 보류**. PARKED_DELIVERIES_UNVERIFIED로 운영 0.2.135 유지. Critic ACK와 Judge 미결 Turn, 보호 4건 및 원장 지문 일치. 추가 resume·전송 없음. [대조](H04-F02-0136-deferred.json) · [전환 후 재개 지시](H04-F02-0136-resume.md)

**0.2.135 Judge 전송 후 응답 복구 미완료.** 기존 Critic 응답·ACK와 Judge Turn 유지. Judge 전송 1회, `PLAIN_PROMPT_MISMATCH`; same-turn recovery `RESPONSE_RECHECK_UNAVAILABLE`; 응답 저장·ACK 없음. 보호 Delivery 4/4 MATCHED. [운영 결과](H04-F02-0135-outcome.json) · [실행 기록](H04-F02-0135-live.jsonl) · [복구 조회](H04-F02-0135-response-recovery.jsonl). H04-F02 미완료, H05-F02 미진입.

**0.2.134 교차 실행 결과** — H04-F02 Critic은 기존 Turn 저장·ACK 완료, Judge는 PREPARING에서 BROWSER_SCOPE_UNCONFIRMED로 보류됐다. 추가 Critic 전송 0건, Judge 전송 0건, 보호 소유권 4/4 일치. [사후 대조](H04-F02-0134-postflight.json) · [실패 경계](H04-F02-0134-outcome.json). H04-F02 미완료이며 H05-F02 미진입이다.

**이전 사전검사 기록** 기존 Critic 승인으로 [현재 문서의 본문·메시지 쌍 검증](H04-F02-0134-verify.json)이 통과했다. 기존 추가 전송 0건, 복구·저장·ACK 미실행, Judge 미시작. [0.2.134 재개 지시문](H04-F02-0134-resume.md)을 따른다. 아래는 이전 버전의 기록이다.

**0.2.133 기준 H04-F02 교차 Critic은 [이번 Turn 승인 완료](H04-F02-0133-approval.json) 상태다.** [확장 실측](H04-F02-0133-inspection.json)에서 전송 기준 133,741B와 복사값 146,930B를 대조했다. 2,912줄 중 2,637줄의 차이는 첫 공백 2,587개 표현 변경과 이스케이프 230개, 링크 1개로 전부 설명된다. 이번 입력은 같은 메시지로 판단한다. 기존 Run·Turn과 보호 4건 유지, 추가 전송·응답 저장·ACK 없음. [과거 재개 지시문](H04-F02-0133-resume.md)은 실행 완료된 이력이다. Judge와 H05 미시작. 아래 0.2.132 기록은 당시 상태다.

**H04-F02 독립 2건 저장·ACK. 기존 Critic 복구 1회가 0.2.132에서 QUERY_PROMPT_COPY_UNCONFIRMED로 끝났다. Judge 미시작.** [H04-F02 근거](H04-F02.md) · [복구 영수증](H04-F02-0132-resume-live.jsonl) · [X4 완료 영수증](H03-F02-X4-0131-resume-completed.json). H04-F02는 미완료다.

[0.2.132 운영 전환 확인](H04-F02-0132-after.json)과 [복구 사후 대조](H04-F02-0132-postflight.json). 기존 Critic 메시지 전송은 1건, 추가 전송은 0건이다. 응답 저장·ACK는 미확인이다.

기준 커밋 `1171dec10f3e9a9265f42f59d7eb1923b95b416b` · [H01 전체 지도](H01.md) → [H02 기능별 경계·검토 순서](H02r.md).

전송 대기 기록, 응답 저장, ACK 순으로 역할 차례 수를 표시한다. X4는 UI 전송이 확인된 역할 수를 첫 칸에 표시한다. H03-F02 원본 Run의 실패와 X~X3의 보류 상태는 이력이다. 독립 답변 두 건은 원본에서, 교차 답변 두 건은 X4에서 확인했다.

| 분석 | 상위 | 실행 상태 | 전송 대기 / 저장 / ACK | 기록 |
|---|---|---|---|---|
| H02 | H01 | FAILED PLAIN_START_TAB_NOT_FOCUSED | 0 / 0 / 0 | [접수](H02.json) |
| H02r | H01 | COMPLETED VERIFIED | 3 / 3 / 3 | [인계](H02r.md) · [증거](H02r-proof.json) |
| H03-F02 | H02r | FAILED PLAIN_START_TAB_NOT_VERIFIED | 2 / 2 / 2 | [접수](H03-F02.json) |
| H03-F02b | H02r | FAILED DOCUMENT_NOT_FOCUSED | 1 / 0 / 0 | [접수](H03-F02b.json) |
| H03-F02d | H02r | FAILED DOCUMENT_NOT_FOCUSED | 2 / 1 / 1 | [접수](H03-F02d.json) |
| H03-F02e | H02r | FAILED DOCUMENT_NOT_FOCUSED | 1 / 0 / 0 | [접수](H03-F02e.json) |
| H03-F02-X | H03-F02 | RECOVERY_REQUIRED WEB_DOCUMENT_CHANGED | 0 / 0 / 0 | [기존 질의](H03-F02-X.json) |
| H03-F02-X2 | H03-F02 | RECOVERY_REQUIRED COMPOSER_EDITOR_CHANGED | 0 / 0 / 0 | [인계](H03-F02-X2.md) |
| H03-F02-X3 | H03-F02 | RECOVERY_REQUIRED WEB_DOCUMENT_CHANGED | 0 / 0 / 0 | [배포](H03-F02-X3-before.json) · [정리 영수증](H03-F02-X3-CRITIC-cleared.json) |
| H03-F02-X4 | H03-F02 | COMPLETED VERIFIED · RUN_COMPLETED | 2 / 2 / 2 | [0.2.131 판정](H03-F02-X4-0131-resume.md) · [완료 영수증](H03-F02-X4-0131-resume-completed.json) |
| H04-F02 | H03-F02-X4 | 독립 완료 · 0.2.135 Judge 응답 복구 필요 | 독립 2 / 2 / 2, 교차 Critic 저장·ACK 1, Judge 전송 1·응답 저장/ACK 0 | [검토 결과](H04-F02.md) · [교차 진단](H04-F02-Cross.md) · [0.2.135 결과](H04-F02-0135-outcome.json) · [증명](H04-F02-proof.json) |
| H03-F03 | H02r | FAILED CODEX_TURN_FAILED | 0 / 0 / 0 | [접수](H03-F03.json) |
| H03-F03b | H02r | FAILED PLAIN_BROWSER_RECEIPT_INVALID | 1 / 1 / 0 | [접수](H03-F03b.json) |
| H03-F03c | H02r | FAILED ROOT_NOT_READY | 0 / 0 / 0 | [접수](H03-F03c.json) |
| H03-F03d | H02r | COMPLETED VERIFIED | 3 / 3 / 3 | [인계](H03-F03d.md) · [증거](H03-F03d-proof.json) |
| H04-F03 | H03-F03d | COMPLETED VERIFIED | 3 / 3 / 3 | [인계](H04-F03.md) · [증거](H04-F03-proof.json) |

## H02에서 인계된 순서

1. F03 감사 판정과 상태 전이
2. F02 Worker 생성·후보 고정
3. F04 사용자 적용
4. F01 준비 승인·직접 시작 비교
5. F13 보류 복구
6. F05–F07 평문 실행·TODO·계속 실행
7. F08 순차 질의
8. F09·F16 확장 연결·업데이트
9. F14·F15·F17 서버 수명주기·상태·복구
10. F10–F12 기록 관리

## 플로우별 원장

| ID | 목적 | 실행 경로 | 심층 검토 |
|---|---|---|---|
| F01 | 실행 준비·요구 합의 | 대기 | 대기 |
| F02 | 코드 변경 실행 | [독립 완료](H03-F02.md) · [교차 완료](H03-F02-X4-0131-resume.md) | [H04-F02 독립 완료·Judge 응답 복구 필요](H04-F02.md) · [증명](H04-F02-proof.json) |
| F03 | 후보 감사 | [H03-F03d](H03-F03d-Cross.md) | [H04-F03](H04-F03-Cross.md) |
| F04 | 사용자 적용 | 대기 | 대기 |
| F05 | 평문 Worker·검토 | 대기 | 대기 |
| F06 | 평문 TODO 반복 | 대기 | 대기 |
| F07 | 평문 검토 계속 | 대기 | 대기 |
| F08 | 순차 질의 | 대기 | 대기 |
| F09 | 확장 연결·재접속 | 대기 | 대기 |
| F10 | 보관·복원 | 대기 | 대기 |
| F11 | 종료 Run 삭제 | 대기 | 대기 |
| F12 | 기록 조회·분류 | 대기 | 대기 |
| F13 | 감사 보류 복구 | 대기 | 대기 |
| F14 | 서버 수명주기 | 대기 | 대기 |
| F15 | 상태 조회 | 대기 | 대기 |
| F16 | 확장 업데이트 | 대기 | 대기 |
| F17 | 전달·실행 복구 | 대기 | 대기 |

## 보류 및 보호

X4의 Critic 호출 2회 중 1회는 확정 미전송이고 실제 전송은 1회다. Critic ACK 후 Judge가 1회 전송됐다. 두 역할 모두 기존 응답을 복구해 저장·ACK했다. 보호 Delivery 4건은 유지됐다. 아래 X4 기록은 완료 전 이력이다.

[0.2.130 바인딩 실패](H03-F02-X4-0130-resume.md) · [0.2.129 실제 재개](H03-F02-X4-0129-resume.md) · [0.2.129 배포](H03-F02-X4-0129.md) · [0.2.128 재대조](H03-F02-X4-0128.md#동일-버전-재대조) · [0.2.127 재개](H03-F02-X4-0127.md) · [0.2.126 복구 이력](H03-F02-X4.md)

H03-F03b는 Critic 응답 저장 후 영수증 검증 실패. 동일 응답 공식 확인 요청에서 409 EVIDENCE_INVALID_RECORD. 세션별 보존 원장에 소유자를 유지하며 해당 응답은 독립 검토 입력에서 제외한다. H03-F03c는 세션 연결에서 전송 전 종료했다. H03-F03d의 소스 해시·새 대화·저장 및 ACK를 기준으로 한다.

플로우 간 대조, 누락 영역 분류, 최종 반증과 통합은 해당 선행 검토가 끝난 뒤 진행한다.
