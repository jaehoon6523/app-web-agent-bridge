---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: index
---

# Bridge 구현 문서

Bridge는 로컬 CLI, 브라우저 확장, 검토 응답과 Git 후보를 Run에 연결한다.
아키텍처에서 호출 순서를 읽고 기술 참조에서 입력·반환·저장 계약을 찾는다.
처음이라면 데모 상태 조회 → 아키텍처 → 런타임 흐름 순서로 읽는다.

| 목적 | 시작 문서 |
|---|---|
| Tutorial · 처음 실행하기 | [격리 데모에서 상태 조회](../tutorial/first-run.md) |
| How-to · 명령 계약 갱신 | [대시보드 명령 문서 갱신](../how-to/document-command.md) |
| Explanation · 구조 이해 | [아키텍처](../explanation/architecture.md) · [실행 흐름](../explanation/runtime.md) · [결정 기록](../adr/README.md) |
| Reference · 계약 찾기 | [기술 참조](../reference/README.md) · [OpenAPI](../contracts/openapi.yaml) · [AsyncAPI](../contracts/asyncapi.yaml) |

<a id="flows"></a>

## 기능별 실행 흐름

목적에 맞는 기능을 선택하면 입력과 호출 순서, 조건별 처리, 저장·복구 시점을 한 문서에서 확인할 수 있다. 마지막 열은 해당 문서의 주요 분기로 바로 연결된다.

분기 표 301행과 오류 조건 421행에서 구현 위치로 이동할 수 있다. 시험 근거 57행은 기존 시험 정의와 단언을 가리킨다. 실행 결과와 환경은 [검증 원장](../reference/verification.md#verification-ledger)에서 확인한다.

| 흐름 | 호출 경계 | 바로가기 · 분기 수 |
|---|---|---|
| [F01 서버 기동과 대시보드](../flows/F01.md) | 설정 → 기동 → 세션 발급 → 인증 → 상태 투영 → 종료 | [/api/state](../flows/F01.md#f01-10) · 18개 |
| [F02 준비 대화와 합의 승인](../flows/F02.md) | 목표·대화·대상 폴더 → 준비 문맥 → 응답 → 승인·취소·폐기 → Run 귀속 | [preparation.approve](../flows/F02.md#f02-22) · 31개 |
| [F03 Discussion과 Actor 간 전달](../flows/F03.md) | Run → Actor별 세션 → Outbox → Turn → 응답 저장 → 합의·차단·재개 | [claimNext](../flows/F03.md#f03-05) · 19개 |
| [F04 Code Change와 Git 적용](../flows/F04.md) | 작업 공간 → Worker → 변경 캡처 → 검증 → 역할별 검토 → 사용자 결정 → 적용·대조 | [code.apply](../flows/F04.md#f04-19) · 28개 |
| [F05 Plain Worker와 TODO](../flows/F05.md) | 시작 탭 → Worker → Diff → 독립·순차·교차 검토 → 후속 처리·원장 | [TODO 판정](../flows/F05.md#f05-20) · 28개 |
| [F06 순차 질의와 역할별 ACK](../flows/F06.md) | 요청 중복 확인 → CRITIC → JUDGE → 역할별 저장·ACK → 완료·복구 | [Q01~Q08](../flows/F06.md#f06-21) · 32개 |
| [F07 확장 연결과 Web Turn](../flows/F07.md) | 페어링 → 인증 → 공급자 선택 → 탭·문서 결속 → 전송 → DOM 응답 수집 | [submitTurn](../flows/F07.md#f07-11) · 23개 |
| [F08 전달 소유권과 복구](../flows/F08.md) | 서버 소유권 → 확장 관측 → 저장 증거 → 확인·폐기·승격 | [전달 폐기](../flows/F08.md#f08-12) · 25개 |
| [F09 탭·작성창과 화면 진단](../flows/F09.md) | 탭 준비·정리, 작성창, 메시지 DOM, 선택자, 상태 표시, 진단 내보내기 | [작성창 검증](../flows/F09.md#f09-16) · 25개 |
| [F10 대화 이력과 증거 조회](../flows/F10.md) | 대화 검색·분류·조회·내보내기, 리뷰 평가, 산출물 조회·참조 해제 | [내보내기](../flows/F10.md#f10-19) · 21개 |
| [F11 저장소 초기화와 투영 복구](../flows/F11.md) | 초기화 → 스키마 → 저장·이력 → 이벤트 검증 → 투영 재구축 → 자원 해제 | [투영 비교](../flows/F11.md#f11-10) · 25개 |
| [F12 운영 명령과 공급자 SDK](../flows/F12.md) | 실행 명령 → 인수·환경 → 자식 프로세스 → 결과 파일·종료 코드, 공급자 생성·적합성 검사 | [SDK 빌드](../flows/F12.md#f12-19) · 26개 |

## 검증 기준

| 기준 | 값 |
|---|---|
| 런타임 | Node.js ≥22.5 · Chrome ≥116 · Manifest V3 0.2.144 |
| 구현 범위 | 413개 모듈 · 8,528개 함수 · 1,646개 모듈 참조 |
| 기준 소스 | 6091a40f78d739f07f35afb1952b21bdd92a9d1c 작업 트리 · [파일별 해시](sources.md) |
| 실행 근거 | [V01~V07 검증 원장](../reference/verification.md#verification-ledger) · [보완 TODO](TODO.md) |

## 기존 절 링크

- <a id="feature-map"></a>[feature-map](../explanation/architecture.md#feature-map)
- <a id="runtime-dispatch"></a>[runtime-dispatch](../explanation/architecture.md#runtime-dispatch)
- <a id="command-responses"></a>[command-responses](../reference/commands.md#command-responses)
- <a id="command-fields"></a>[command-fields](../reference/commands.md#command-fields)
- <a id="apply-trace"></a>[apply-trace](../reference/commands.md#apply-trace)
- <a id="apply-recovery"></a>[apply-recovery](../reference/commands.md#apply-recovery)
- <a id="command-replay"></a>[command-replay](../reference/commands.md#command-replay)
- <a id="approval-flow"></a>[approval-flow](../reference/preparation.md#approval-flow)
- <a id="query-ack"></a>[query-ack](../reference/delivery.md#query-ack)
- <a id="route-gates"></a>[route-gates](../reference/security.md#route-gates)
- <a id="verification-ledger"></a>[verification-ledger](../reference/verification.md#verification-ledger)
- <a id="scope-check"></a>[scope-check](../reference/verification.md#scope-check)
