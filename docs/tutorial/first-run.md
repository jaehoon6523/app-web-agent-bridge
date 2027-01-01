# 격리 데모에서 상태 조회하기

데모 서버를 띄우고 연결 상태와 실행 준비 상태를 구분한다. PowerShell과 Node.js 22.5 이상을 사용한다. 저장소 루트에서 실행한다.

## 1. 데모 서버 시작

~~~powershell
$demoData = Join-Path ([System.IO.Path]::GetTempPath()) ("bridge-demo-" + [guid]::NewGuid().ToString("N"))
$env:CONTROLLER_DATA_DIR = $demoData
$env:HOST = '127.0.0.1'
$env:PORT = '18787'
$env:DEMO_MODE = 'true'
npm run start
~~~

## 2. 응답 확인

다른 PowerShell에서 실행한다.

~~~powershell
Invoke-RestMethod 'http://127.0.0.1:18787/api/health' | Select-Object ok,demoMode,webConnected
Invoke-RestMethod 'http://127.0.0.1:18787/api/preflight' | ConvertTo-Json -Depth 5
~~~

health의 `ok`와 `demoMode`가 참이고 `webConnected`가 거짓이면 이 단계가 완료된다. `preflight`는 사용 가능한 실행 경계에 관한 결괏값을 보여준다. 대시보드 주소는 `http://127.0.0.1:18787/`이다. 확인을 마치면 처음 터미널에서 Ctrl+C를 누른다.

## 3. 첫 Run의 저장과 완료 관찰

외부 CLI와 웹 세션은 기존 검증 픽스처로 대체한다. 같은 저장소에서 두 Actor가 교대로 응답하고 결과를 저장하는 시험을 실행한다.

~~~powershell
node --experimental-sqlite --test --test-name-pattern='dashboard runs both actors' tests/dashboard-controller.test.js
~~~

TAP의 선택 시험이 통과하면 Run의 양측 Actor, 저장 응답, Web ACK의 귀속을 확인한 것이다. [Discussion 실행 흐름](../explanation/runtime.md) · [검증 원장](../reference/verification.md).
