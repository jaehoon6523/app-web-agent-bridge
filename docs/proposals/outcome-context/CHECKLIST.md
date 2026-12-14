# 적용 체크리스트와 골든셋 사용법

[구현 순서](TODO.md) · [골든셋 34건](golden.jsonl) · [비교기](verify.mjs)

## 구현 전

- [ ] 현재 HEAD와 dirty 파일 목록을 기록한다. Plain 모듈이 누락된 checkout은 먼저 기준을 맞춘다. 저장소의 Node >=22.5 환경을 사용한다.
- [ ] tests/plain-role-loop.test.js, plain-run-history.test.js, diagnostic-safety.test.js 및 아래 ACK 복구 테스트의 실패를 개별 기록한다. 기준선 실패가 있으면 관련 경로 출시를 보류한다.
- [ ] 가짜 web/worker와 임시 원장만 연결한다. 실제 계정·확장·운영 DB·네트워크·Apply 호출은 0이다. 오류 주입은 가짜 서비스 내부로 한정한다.

## 단계별 합격 조건

- [ ] P01~P08. 초기 195바이트를 실제 Buffer로 만들고 hash와 길이를 계산한다. 저장 실패 전후 spy 순서, 세션·대화 귀속, 교정 횟수, receipt 유무를 비교한다. P07의 선택 영수증 경고는 도입 제안이다.
- [ ] A01~A06. 독립 Judge/Critic 응답과 candidateId·auditManifestHash·phase를 검증한다. ACK 전 세 참조(responseRef, packetRef, privateResponseRef)의 존재를 원장에서 확인한다. 형식 거부 기록과 ACK 성공은 공존할 수 있다. A05는 단일 turn까지만 실행한다.
- [ ] R01~R03. 기존 ACK 후 서비스 재개, 이미 복원한 대상 재호출, 사용자 중단·다른 소유자·변경된 manifest를 각각 검사한다. 이전 ProcessReport의 직렬화 결과를 전후 비교한다. 재복원으로 산출물이 중복되지 않아야 한다.
- [ ] D01~D03. producer 필드를 실제로 변경하고 소비자가 검사한 expected=string, actual=undefined, dependency=result.rawText를 확인한다. D01의 RELEASE는 지문·저장·Judge·루트 ERROR 4줄, journal에는 앞선 성공값도 있어야 한다. D02와 D03은 오염된 모사 스냅샷을 읽어 검출한다. 정상 거부인 P04·R03에는 ERROR가 없어야 한다.
- [ ] C01~C09. 각 자식과 루트의 self/state/failureKind, 실제 원인 링크, 실행 상태와 미해결 의무 ID를 별도로 비교한다. C03·C05의 DOMAIN은 명시적 WARN 사건이다. 루트 종료를 두 번 출력하지 않는다.
- [ ] C10~C12. 이벤트 수 및 UTF-8 바이트 한도 직전·동일·초과·단일 초대형 이벤트를 구분한다. 버퍼 초과 외에는 FAIL 중간 INFO/DEBUG가 없어야 한다. journal write/flush 실패 시 재귀 0, 최종 요약 시도 1회, 원래 예외 보존을 확인한다.
- [ ] C13~C14. barrier로 두 process의 형제들을 교차 실행하고 각 process에서 LEFT 다음 RIGHT가 완료되도록 한다. seq·부모·process·trace를 원본에서 검증한다. 콘솔과 journal 모두 합성 비밀 문자열 0건, getter 실행 0회, 개행으로 분리된 이벤트 0건이어야 한다.
- [ ] 별도 코어 테스트로 T01~T15·T19~T24를 추적한다. 종료 후 호출, 미합류 자식, 증거 없는 해소, 중복 확정, correlation 덮어쓰기, 잘못된 설정, describeResult 오류도 포함한다. T17·T18은 Bridge 시나리오로 검증한다. T16 결제는 제품 적용 범위에서 제외한다.

## 비교기의 입력 계약

한 줄에 한 JSON 객체를 둔다. golden.jsonl의 scenario는 주입 조건, expect는 독립적인 기대값이다. 실제 파일은 id와 관측 필드를 같은 깊이에 둔다. 아래는 P02의 형식 예시다.

```json
{"id":"P02","state":"PENDING","level":"WARN","open":1,"release":"DETAIL","events":["I:DIFF","W:REMOTE_UNKNOWN"],"ack":0,"submit":1,"worker":1,"critic":0,"runStatus":"FAILED","bytes":195,"apply":0,"summaryCount":1,"missingDetail":0}
```

- 실제 관측 변환기는 향후 구현한다. 기대 파일을 읽어 실제값을 채우지 않는다. 같은 입력을 DEBUG와 RELEASE로 각각 실행한다. 식별자·시간만 정규화하고 raw journal에서 순번·참조·중복을 먼저 검사한다.
- events는 루트 요약과 자동 시작·종료를 제외한 사건의 순서다. I/W/E는 INFO/WARN/ERROR다. 시나리오별 ordered는 필수 부분순서다. 모든 중간 ERROR를 포함하고 알 수 없는 ERROR도 OTHER로 남긴다. C11은 저널에 쓸 수 없는 종료 진단을 콘솔에서 보충한다.
- state, level, open은 루트 집계, 종료 레벨, 열린 의무 수다. release는 실제 출력으로 판별한다. ONE은 요약만, DETAIL은 TRACE 외 전체, FILTER는 WARN/ERROR와 요약, STREAM은 버퍼 초과다. releaseLines는 요약 포함 줄 수, releaseInfoDebug는 중간 INFO/DEBUG 수, missingDetail은 상세 출력 누락 수다.
- ack는 ACK 시도, confirmed는 확인 기록, saved는 응답 저장 완료, submit은 웹 submitTurn, worker는 Worker turn, critic은 Critic 제출, links는 직접 원인을 올바르게 참조한 부모 수다. runStatus·stage·receipt·validation·recovery는 원장 조회값이다. C13은 두 실행을 각각 검사한 뒤 동일 결과 한 행으로 제출한다.
- 비교기는 34개 ID와 지정 필드, 공통 apply=0 및 summaryCount=1, 필수 순서와 ERROR 목록을 비교한다. 원본 로그의 안전성·상태 트리·추가 WARN·호출 인자·저널 무결성은 별도 assertion으로 확인한다.

## 실행 및 출시

저장소 루트에서 실행한다. ZIP만 풀었을 때도 첫 두 명령을 실행할 수 있다.

```powershell
node docs/proposals/outcome-context/verify.mjs
node docs/proposals/outcome-context/verify.mjs --self-test
node --test tests/plain-role-loop.test.js tests/diagnostic-safety.test.js
node --experimental-sqlite --test tests/plain-run-history.test.js tests/audit-ack-recovery.test.js tests/audit-ack-crash-recovery.test.js tests/audit-ack-private-recovery.test.js tests/audit-ack-private-recovery-wire.test.js tests/delivery-terminal-reconciliation.test.js tests/delivery-recovery-audit.test.js
```

구현 후 실제 결과를 생성한 다음 아래 명령을 실행한다.

```powershell
node docs/proposals/outcome-context/verify.mjs artifacts/outcome-actual.jsonl
npm run check
```

- [ ] 실제 34건 비교 통과, skipped/todo 0, 기존 회귀 통과, 오류 주입 시 비교 실패를 확인한다.
- [ ] OFF와 활성 모드의 원장·호출 순서·반환·예외가 같다. 로그만으로 ACK, 복구, Apply를 허용하는 경로가 없다.
- [ ] 리뷰 증거에 기준 커밋, 작업 트리 차이, 실행 버전, 명령, 통과/실패 건수, 미검증 범위를 첨부한다. 실제 민감 데이터와 로컬 경로는 제외한다.
