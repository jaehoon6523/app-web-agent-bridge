# 루나 작업 지시 — 대화 보관함 회귀

기존 GUI에서 이관한 대화 188건이 누락이나 중복 없이 검색되고, 프로젝트 폴더별로 본문을 읽고 분류할 수 있는지 실제 서버와 GUI로 검증하라. AGENTS.md와 BRIDGE_RUNBOOK.md의 서버 대화 영구 저장소 절차를 먼저 읽어라. 이번 범위는 회귀 테스트 추가와 실행, 실패 원인 보고까지다. 제품 수정, 커밋, 푸시, 실제 웹 전송, Delivery 변경은 하지 마라.

## 격리

1. 현재 SHA와 dirty 상태를 남겨라. 운영 controller의 conversation-store.json은 읽기만 한다. 별도 임시 저장소에 migration.json, conversation-origins.json, 존재하는 conversation-labels.json과 대상 Run 폴더의 run.json, transcript.jsonl, legacy-source.json만 상대 경로를 유지해 복사한다. 없는 파일을 만들어 채우지 마라. 사용자 데이터는 저장소나 제출물에 포함하지 마라.
2. 별도 임시 controller에 복사본의 절대 root와 migration.json의 storeId로 새 포인터를 만든다. 운영 포인터 복사 금지. createBridgeServer를 임시 WORKSPACE, CONTROLLER_DATA_DIR, 별도 DASHBOARD_TOKEN으로 실행한다. 실제 읽기·쓰기 대상이 복사본인지 확인한 후에만 변경 시험을 한다. 인앱 브라우저에서 격리 서버를 사용하고 기존 8787 서버가 있으면 종료하지 말고 별도 루프백 포트를 사용한다.

## 수용 조건

- 원본 디렉터리와 이관 목록으로 기대 ID 집합을 독립 산출한다. GET /api/conversations, POST /api/conversations/search 빈 검색에서 matched=true인 목록, GUI의 폴더별 data-run-id 집합을 비교한다. 기준은 Worker 158 + 질의 30, 현재 14 + 보관 174다. 이후 추가된 Run은 별도로 집계한다. 총수만 맞고 ID가 다르면 실패다.
- 초기 자동 분류는 Git 경로 96 + 연결 Run 30, 프로젝트 5개와 미분류 62건이다. 직접 지정한 기존 라벨은 분리한다. 한 건을 새 폴더로 이동하고 다른 건을 기존 폴더로 이동한 뒤 재시작해 유지되는지 확인한다. 빈 값 저장으로 미분류 복귀, 동시 저장 누락, 동일한 마지막 폴더명과 다른 전체 경로도 확인한다. 원본 Run 및 전송 기록의 전후 해시는 동일해야 한다.
- 188건 모두 GET /api/conversations?view=reader&runId=... 및 GUI 선택으로 열고 원본의 질문, 요청, 응답, 답변과 역할·순서·개행을 대조한다. 같은 Turn의 중복 표시와 서로 다른 Turn의 동일 답변 유실을 검사한다. transcript 없는 16건과 Run 없는 6건은 남은 자료 및 안내 문구를 검증한다. 본문이 없으면 복원 성공으로 집계하지 마라.
- 본문에만 있는 문자열로 현재 및 보관 기록을 각각 검색한다. 프로젝트, Run ID, 한글, 영문 대소문자, 역할, 결과 없음, 초기화, 위치와 종류 필터 조합을 확인한다. 실제 검색어와 본문은 로그에 출력하지 마라. 검색·상세 응답 순서를 뒤집어 마지막 선택이 유지되는지 확인한다.
- 320·390·1440px에서 폴더 펼침, 긴 본문 줄바꿈, 목록 복귀, 키보드 닫기와 포커스 복귀를 검증한다. 합성 레코드로 HTML 문자열 비실행, 손상된 한 건의 격리, 미인증 읽기·저장 거부, 알 수 없는 ID 및 경로 입력 거부를 검사한다. 기존 작업 선택과 신규 Worker의 targetRoot 저장도 격리 검증한다.

## 실행 및 보고

기존 테스트 구조에 맞게 재현 가능한 합성 회귀를 추가한다. 아래 명령과 추가한 GUI·API 테스트를 실행하고 독립 검사는 실패 후에도 계속한다.

~~~sh
node --experimental-sqlite --test tests/conversation-store.test.js
npm run lint
npm run architecture:check
npm run typecheck
~~~

workflow-evidence/conversation-library-regression/에 익명화한 결과와 재현 명령만 남긴다. 임시 사본은 경로를 확인한 후 정리한다. 실패마다 기대값, 관측값, 최초 실패 위치, 로그 참조를 기록한다. 실행하지 못한 검사는 별도 집계한다.

최종 보고는 ID 일치 N/188, 상세 대조 N/188, 본문 없는 건수, 검색·필터, 폴더 영속성, 모바일·키보드, 인증·원본 보존, 기존 회귀, 실패 근거 및 결과 파일 경로 순으로 짧게 제출하라.
