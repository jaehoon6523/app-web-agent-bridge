# Bridge 서버 대화 저장 설계와 이관 결과

## 서버 경로

`src/config.js`에서 WORKSPACE 및 CONTROLLER_DATA_DIR로 controller.sqlite 위치를 정한다. `src/server.js`의 createBridgeServer는 서버 구성 전에 `conversationRoot()`를 호출한다. 컨트롤러 폴더의 `conversation-store.json`에 기록한 절대 경로와 영구 저장소 `migration.json`의 storeId를 대조한다. 설정된 저장소가 없거나 일치하지 않으면 시작을 거부한다. 포인터가 없는 기존 서버와 테스트는 원래 컨트롤러 폴더를 쓴다.

Plain Worker는 `src/plain-run-history.js`의 savePlainRun과 plainRunDirectory, Plain Query는 `src/plain-routes.js`에서 같은 루트로 생성하는 createPlainSequentialQuery를 통해 저장한다. 기존 run.json과 transcript.jsonl의 형식과 전송 순서는 유지한다. 대화 루트에 새 Run을 쓴다. 이전 사본의 기록은 history 하위에 두므로 기존 루트 직속 Run을 대상으로 하는 운영 복구와 분리된다.

`src/dashboard-routes.js`에서 기존 requireDashboardRead 인증을 적용한다. GET /api/conversations는 runId와 archived를 반환한다. GET /api/conversations?runId=... 는 run, transcript, legacy를 반환한다. 없는 원문은 null로 표시한다. 이 API는 별도 GUI 변경 없이 사용할 수 있다. 기존 작업 선택 화면은 운영 Run만 다룬다. 읽기 중인 활성 Run의 두 파일은 서로 다른 시점일 수 있다.

## 이관

서버를 정지한 상태에서 UTF-8 경로 목록을 한 줄에 하나씩 준비한다. 첫 줄은 현재 서버의 컨트롤러 폴더, 나머지는 과거 데이터 폴더다. 아래의 DEST는 사용자 전용 절대 경로로 바꾼다. 기존 운영 폴더나 버전 관리 대상에 저장하지 않는다.

```powershell
npm run conversations:migrate -- sources.txt DEST
npm run conversations:migrate -- sources.txt DEST --execute
npm run conversations:migrate -- sources.txt DEST --execute --activate
npm run conversations:migrate -- other-paths.txt DEST --transcripts --execute
node --experimental-sqlite --test tests/conversation-store.test.js
```

이관기는 Run ID를 키로 사용하고 같은 상대 파일 이름의 SHA-256이 다르면 중단한다. 임시 폴더에서 원본과 사본의 해시가 일치해야 영구 경로로 공개한다. 활성화 직전 원본을 한 번 더 확인하고 기존 포인터는 덮어쓰지 않는다. 같은 입력은 재검증만 한다. 운영 쓰기 이후 변경된 저장소는 초기 이관 명령으로 덮어쓸 수 없다. 새 원장 병합이나 여러 서버의 동시 쓰기를 위한 기능은 없다.

구형 transcript.jsonl은 별도 목록으로 읽고 Run ID가 같으며 기존 기록과 동일하거나 그 앞부분이면 재삽입하지 않는다. 다른 내용은 중단한다. 과거 원본을 삭제하지 않는다. 오류 발생 시 원본을 유지하고 staging 사본과 충돌 파일을 비교한다. 활성화 후 쓰기 전에는 서버를 멈추고 포인터를 백업한 뒤 분리하면 원래 위치를 쓴다. 새 쓰기가 있으면 먼저 신규 Run과 변경 파일을 별도 보전하고 대조한다.

## 2026-12-22 결과

Windows Node 22. 로컬 증거는 workflow-evidence/conversation-migration에 있다. 11개 데이터 폴더에서 297개 사본을 읽어 181개 고유 Run, 693개 파일을 확인했다. 재실행 삽입은 0개였다. 추가 전사본 18개 중 동일 9개, 앞부분 일치 2개, 추가 7개다. 추가분은 구형 전사본 6개와 합성 기록 1개다. 실제 대화 수 지표로 사용할 때 합성·테스트 출처를 따로 검토한다.

최종 Worker 158개와 Query 30개 중 기존 서버 루트 14개, 보관 174개다. transcript 172개에 이벤트 1,216개가 있으며 원본에 없던 transcript 16개와 구형 run.json 6개는 복원하지 않았다. 임시 createBridgeServer에서 무인증 401과 인증 상세 조회 188건을 확인했다. 신규 운영 전송은 실행하지 않았다.

범위는 Plain Worker·Query의 대화 기록, diff, 작업 메타데이터 및 TODO 원장이다. 이전 Git worktree와 artifacts 캐시, controller.sqlite의 코드 변경 이력, 별도 준비·인증 데이터와 브라우저 프로필은 옮기지 않았다. 원본 빌드별 이력과 Git 작업 사본은 복구에 필요할 수 있으므로 삭제하지 않는다. 대화는 로컬 평문이므로 저장 폴더와 백업에 대한 접근을 계정 소유자로 제한한다.
