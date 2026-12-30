# 구조 검토 진행 트리

### H08-F02 완료

독립·교차 각 2건 저장·ACK, 교차 RUN_COMPLETED, 보호 4/4 유지. 원본 세션 변경과 pinned의 명시적 충돌 차단을 확인했다. 직접 start 이전 제출의 null 반례와 정상 서비스의 시작 순서를 구분한다. [판정](H08-F02.md) · [교차](H08-F02-Cross.md) · [증명](H08-F02-proof.json) · [H09 질문](../../docs/H09-preparation.md) · [H09 실행 지시문](../../docs/H09-F02-start.md). H09 미착수.

H07-F02 완료. 기존 Run에서 Critic과 Judge 각각 TURN 승인 후 기존 응답을 복구했다. 각 누적 제출 1회, PERSISTED·ACK_CONFIRMED 및 RUN_COMPLETED 확인. 보호 Delivery 4/4 유지. 운영 0.2.144 VERIFIED. [완료 영수증](H07-F02-0144-completed.json) · [판정](H07-F02.md) · [교차 기록](H07-F02-Cross.md). H08 미착수.

**H06-F02 교차 검토 완료 · 근거 범위 제한** — 기존 Run에서 Critic 21,019B와 Judge 5,567B를 저장하고 양쪽 ACK와 RUN_COMPLETED를 확인했다. 각 제출 호출 1회, 재전송 0회, 보호 소유권 4/4. [완료 영수증](H06-F02-0142-completed.json) · [입력 정정](H06-F02-input-correction.md). [판정](H06-F02.md)

**H05-F02 완료** · 교차 Critic·Judge 각 UI 제출 1회, 양쪽 저장·ACK와 RUN_COMPLETED 확인. [판정](H05-F02.md) · [완료 영수증](H05-F02-0138-completed.json).

**H04-F02 완료 · 2026-12-29 07:57:44 UTC**  기존 교차 Run에서 양쪽 저장·ACK와 RUN_COMPLETED를 확인했다. [최종 판정](H04-F02.md) · [운영 영수증](H04-F02-0138-live-completed.json). 재개 지시문은 종료됐다.

### 이전 기록

**다음 담당자** — [H04-F02 교차 Judge 인수인계](H04-F02-HANDOFF.md)에서 2026-12-29 10:45 KST 운영 상태와 미배포 변경, 재개 조건을 먼저 확인한다.

**H04-F02 배포 전 검증** [Judge 응답 저장·ACK 격리 회귀](H04-F02-0137-dom-ack.md) 통과. 운영은 0.2.137, Judge SUBMITTING 유지. 운영 재개와 H05 진입은 하지 않았다.

**H04-F02 추가 확인** 기존 Judge 문서에 응답 노드가 보였다. 0.2.137에서 사용자 확인을 막는 두 조건을 격리 재현하고 로컬 수정했다. 운영 반영과 응답 귀속·저장·ACK는 대기 중이다. [DOM 대조](H04-F02-0137-same-user.md)

**H04-F02 대기 중** 0.2.137 운영 적용 및 승인 보존을 확인했다. 현행 공식 DOM은 recorded Judge user ID를 보였지만 `USER_IDENTITY_UNCONFIRMED`, 인접 답변 유무는 미확정이다. 0137 중단 조건에 따라 추가 inspect-prompt·resume·전송은 0회. [현행 관측](H04-F02-0137-observation.json) · [재개 지시문](H04-F02-0137-resume.md)

**Judge 입력 승인 완료, 응답 귀속 미확정**. 기존 H04-F02 교차 Judge Turn에만 approve-prompt 1회로 APPROVED를 기록했다. 이번 승인에서 원문을 다시 복사하지 않았다. 기존 사용자 ID와 대화 지문은 일치하지만 NO_ADJACENT_ASSISTANT_IN_DOM이며 anchor가 없다. Critic ACK 및 보호 4건 유지. Judge 누적 전송 1회, 추가 전송·resume·저장·ACK 0건. 동일 상태에서 재시도하지 않는다. 기존 응답의 인접 관계와 귀속이 입증된 경우만 복구한다. H05 미진입. [승인 영수증](H04-F02-0136-judge-approved.json)

**이전 상태 기록**

**H04-F02 교차 Judge 원문 승인 대기, 응답 귀속 미확정**. 0.2.136 PID 12432에서 기존 Judge 대화 경로와 전송 사용자 ID가 일치했다. 이전 9,500B와 달리 140,263B가 관측됐다. 인접 assistant ID는 확인되지 않았다. 공식 inspect-prompt 1회가 HTTP 200으로 PENDING을 생성했다. Critic ACK와 보호 소유권 4/4 유지, 양쪽 전송 누적 각 1회. 이번 승인·resume·재전송·ACK 호출 0건. Q1~Q3 확정 및 H05 진입 보류. [검증 기록](H04-F02-0136-judge-pending.json)

### 이전 실행 이력

**2026-12-28 UTC 운영 0.2.136 전환 확인, Judge 응답 복구 차단**. 공식 message DOM 조회에서 기존 Judge user ID는 일치했지만 인접 assistant가 없었다. Judge 전용 inspect-prompt는 올바른 same-origin 요청에서 `TAB_CHANGED`로 종료됐다. Run은 `RECOVERY_REQUIRED`, Critic ACK 유지, Judge `SUBMITTING`; 전송 누적 1회, resume 0회. 보호 Delivery 4/4 일치. H04-F02 미완료, H05-F02 미진입. [실행 관측](H04-F02-0136-judge-inspection.json) · [재개 지시](H04-F02-0136-resume.md)

### 이전 전환 기록

**0.2.136 게시 후 운영 전환 보류**. PARKED_DELIVERIES_UNVERIFIED로 운영 0.2.135 유지. Critic ACK와 Judge 미결 Turn, 보호 4건 및 원장 지문 일치. 추가 resume·전송 없음. [대조](H04-F02-0136-deferred.json) · [전환 후 재개 지시](H04-F02-0136-resume.md)

**0.2.136 게시, 운영 전환 보류.** 현재 인증 health는 서버·확장 0.2.135이며 0136 기록과 같은 PID·부팅 ID다. Judge는 기존 Turn `SUBMITTING / NEEDS_REBIND`, 전송 1회, 응답 저장·ACK 없음이다. 배포 전·보류 시점과 현재 원장 지문이 일치하고 보호 Delivery 4/4 `MATCHED`. 재개 API는 호출하지 않았다. [운영 대조](H04-F02-0136-runtime-check.json) · [보류 기록](H04-F02-0136-deferred.json). H04-F02 미완료, H05-F02 미진입.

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
| H04-F02 | H03-F02-X4 | 독립 완료 · 기존 Judge 응답 미관측 | 독립 2 / 2 / 2, 교차 Critic 저장·ACK 1, 기존 Judge Turn 전송 1·응답 저장/ACK 0, 추가 호출 0 | [검토 결과](H04-F02.md) · [교차 진단](H04-F02-Cross.md) · [0137 관측](H04-F02-0137-observation.json) · [증명](H04-F02-proof.json) |
| H06-F02 | H05-F02 | COMPLETED_WITH_INPUT_CAVEAT | 독립 2건·교차 2건 저장 및 ACK | [판정](H06-F02.md) · [증명](H06-F02-proof.json) |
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
| F02 | 코드 변경 실행 | [독립 완료](H03-F02.md) · [교차 완료](H03-F02-X4-0131-resume.md) | [H04-F02 독립 완료·운영 전환 보류](H04-F02.md) · [증명](H04-F02-proof.json) |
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

### H06-F02 evidence persistence investigation

- [0.2.139 운영 적용](H06-F02-0139.md) · 교차 Critic 제출 근거 부족. 기존 RECOVERY_REQUIRED 유지, Judge 미시작.

- [기동 후 실측](H06-F02-live-check.md) · [관측값](H06-F02-live-check.json) — 현재 194개, 본문 WAL 일치. 기존 RECOVERY_REQUIRED 유지.

- [Root-cause and evidence boundary](H06-F02-evidence-root-cause.md)
- [Validation matrix](H06-F02-evidence-validation-matrix.json)
- [bodyHtml measurement](H06-F02-bodyhtml-measurement.json)
- [Response identity](H06-F02-response-identity.json)
- [Recovery path](H06-F02-recovery-path.md)
- [Recovery design](H06-F02-recovery-design.md)

Read-only investigation complete; live DOM counts and the first invalid upload predicate remain explicitly unconfirmed.

### H07-F02 완료

H07-F02 완료. 기존 Run에서 Critic과 Judge 각각 TURN 승인 후 기존 응답을 복구했다. 각 누적 제출 1회, PERSISTED·ACK_CONFIRMED 및 RUN_COMPLETED 확인. 보호 Delivery 4/4 유지. 운영 0.2.144 VERIFIED. [완료 영수증](H07-F02-0144-completed.json) · [판정](H07-F02.md) · [교차 기록](H07-F02-Cross.md). H08 미착수.

[H08 질문 준비](H08-preparation.md) · [H08 실행 지시문](../../docs/H08-F02-start.md). 기존 Run 재개 금지.
