# F04 적용 영수증 검증

기준 작업 트리 6091a40. [계약 v2](contract-f04-apply-receipt-v2.md).

동일 적용 요청에서 영수증이 INTENT로 남은 경우, Run과 승인 근거의 결속 및 실제 대상 관측이 모두 확인될 때 제한된 복구 진단을 반환한다. Git 재적용과 영수증 쓰기는 발생하지 않는다. 결속 또는 관측이 불충분하면 기존 일반 오류를 반환한다.

최초 최종 검토는 Git `write-tree`의 인덱스 캐시 갱신을 지적했다. 격리 재현에서 인덱스 변경을 확인했고, 기존 인덱스의 복사본에 `write-tree`를 실행하도록 변경했다. 상태 조회는 선택적 잠금을 사용하지 않는다. 후속 검토에서 요구한 원본 인덱스 바이트, 파일 수정 시각만 변경한 경우, 실제 Git 판정, HEAD·Run·영수증 불변 및 추가 apply 0회를 시험했다.

| 검증 | 결과 |
| --- | --- |
| 전체 파일 격리 시험 | 326/332 통과. 첫 280개와 후속 52개를 합산했다. 두 실행의 제품·시험·스크립트·확장·패키지 지문은 일치했다. 문서 생성 파일이 바뀌어 후속 실행은 SOURCE_CHANGED를 별도로 기록했다. |
| 보강 후 격리 재검증 | 4/4 파일 통과. F04 2/2, 종료 9/9, ACK 6/6, 런타임 정리 32/32. |
| 실제 Git 상태 비교 | 후보 일치, 깨끗한 기준, 미추적 파일, 스테이징, HEAD 변경의 다섯 상태에서 기준선과 판정이 같고 수정본의 인덱스 바이트가 유지됐다. |
| 남은 전체 시험 실패 | Lyra와 웹 공급자 레지스트리는 기준선에서도 재현됐다. Selector CLI 현재본과 8254634 기준선 비교는 각각 4/6 통과로 같은 두 실패가 재현됐다: REPAIR_PREFLIGHT 검증 실패 및 후속 failure-evidence 테스트의 undefined exitCode. 두 게이트 모두 FAIL이며 통과로 간주하지 않는다. |

기존 Bridge는 게시 7173879를 별도 실행 경로에서 검증하여 보존 모드로 복구했다. 서버와 확장 0.2.144, 게시 빌드 및 보호 Delivery 4/4를 확인했다. F04 변경은 로컬 작업 트리에 있다.

## 최종 판정

F04 최종 검토 Run `query_f735c36d-b04b-4ab1-85f1-87d192379dad`는 `COMPLETED`다. Critic Turn `plain_turn_89a0872c-36a6-45f2-a350-264a19d3740e`와 Judge Turn `plain_turn_62cd7252-1b9c-4706-81a2-64f0a3412b6d` 모두 `ACK_CONFIRMED` 및 `PERSISTED`. 두 역할의 마지막 줄 판정은 `최종 통과`다. 먼저 반려된 Run `query_9ca63c4a-fd56-4c07-9cdf-81eefa3ec044`는 시험 diff에 최신 테스트가 빠졌다는 이유였고, 다음 Run에는 실제 전체 diff를 제출해 해소했다.

최신 신규 시험 `tests/f04-apply-receipt.test.js`는 실행 전후 7,602바이트 SHA-256 `850f2d34d7cda43ae68ee839e1c779c17e50c6d8fe3230b13d501f6a920bef86`으로 고정됐다. 공식 `node scripts/run-tests.mjs tests/f04-apply-receipt.test.js`는 2/2 PASS, 종료 코드 0이다. 실행 로그 SHA-256은 `e2040e220b32db1b29010131818eebb0701a5f3ba20fa4638f36917061881d9d`. 이 파일 전체가 최종 검토 diff에 들어 있고 정규화된 diff 본문과 테스트 내용의 일치도 검사했다.

현재본과 8254634 기준선 Selector CLI는 각각 4/6이며 같은 두 하위 시험이 실패했다. `REPAIR_PREFLIGHT`에서 `REPAIR_VERIFICATION_FAILED`가 발생하고, 후속 실패 증거 시험이 undefined `exitCode`를 읽는다. 기준선 실패를 해결한 것으로 기록하지 않으며 F04 회귀로도 분류하지 않는다. 더 넓은 전체 시험은 기존 결과 326/332이며 전체 통과가 아니다. 별도 사후 격리 회귀 게이트는 4/4 파일 PASS(F04 2/2, graceful shutdown 9/9, ACK gap 6/6, runtime cleanup 32/32)다.

게시 커밋 7173879의 0.2.144 관리 런처를 기존 DB와 보존 모드로 복구했다. 일반 로컬 권한 인증 health 200, 서버 PID 41064, 게시 빌드 `build-f6636ac9016ee887818142ca454f60d4e1e61e67db1854141b4a80d8a993f823`, `release.runtimeReady=true`, `webConnected=true`, 보호 Delivery 4/4와 로컬 대시보드 응답을 확인했다. 두 승인 모두 official `reverifyCopy`의 wire/provider copy 길이·SHA 일치와 DOM 백틱 제거 차이를 확인한 뒤 해당 TURN 하나에만 적용했다. 재전송·PAIR·강제 ACK는 없었다.

최종 판정과 재현 지문은 [F04 proof](../workflow-evidence/f04-apply-receipt-v2-proof.json)에 기록한다. 미배포 변경은 로컬에만 남아 있고 운영 적용은 수행하지 않았다. 별도 사용자 Apply 승인은 이 검토의 범위에 포함하지 않는다.
