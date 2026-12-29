# H06-F02 입력 근거 정정

## 확인된 오류

`H06-F02-Critic-input.txt`와 `H06-F02-Judge-input.txt`는 SHA-256 `ce52cf9e5a57e772b82e4d35ac172c6cadf96adfe84be4bb28a826c93a15017f`, UTF-8 136,259바이트이며 서로 동일하다. 두 파일의 끝부분에 “No provider shim was used.”라고 적혀 있다.

고정 소스에서 실행된 실험 코드를 다시 확인한 결과 이 문장은 사실과 다르다. `H06-F02-replay.mjs`는 임시 서비스와 직접 어댑터 실험에 `process.execPath`로 자식 프로세스를 띄우고, 인라인 Node 프로그램으로 JSONL 입력을 읽고 완료 메시지를 돌려주는 synthetic shim을 전달한다. 실제 Qwen 또는 다른 vendor CLI는 쓰지 않았다.

따라서 정확한 설명은 다음과 같다.

> The probes used a synthetic Node JSONL worker shim in isolated temporary service and adapter runs. They did not use a vendor CLI or establish any vendor’s session-rotation contract.

## 영향 및 보존

- 독립 Critic과 Judge 실제 응답은 저장·ACK됐지만, 두 입력 모두 위의 잘못된 설명을 포함했다. 독립 판단은 실험 구현 출처에 대한 설명 오류 때문에 증거 범위가 제한된다.
- 이미 제출된 입력과 응답 원문은 바꾸거나 다시 보내지 않았다. 원래 입력 지문은 전송 영수증과 대조 가능한 상태로 보존한다.
- H06 교차 입력에도 원래 근거가 들어갔지만 Critic 교차 Turn은 `WEB_TURN_AMBIGUOUS`로 끝났고 UI 전송·응답 저장·ACK가 확인되지 않았다. 같은 Turn을 재전송하거나 교차 Judge를 시작하지 않았다.
- 관측된 로컬 코드 동작과 probe 결과는 유지되지만, “실제 공급자 계약” 또는 입력이 완전히 정확했던 독립·교차 검증으로 표현하지 않는다.

## 재개 조건

별도 대화에서 수정된 근거 입력의 지문과 역할 구성을 먼저 검토해야 한다. 기존 H06 Run·Turn은 재전송하지 않는다. 추가 독립 검증이 필요하면 별도 지시로 새 실행의 허용 여부와 소유권 영향부터 정해야 한다.
