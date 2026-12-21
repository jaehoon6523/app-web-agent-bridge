# 작업 시작과 종료

- 시작 전 [Bridge 런북](./BRIDGE_RUNBOOK.md)의 작업 기준과 해당 절차를 읽는다. [LYRA 합성 검증](./BRIDGE_RUNBOOK.md#lyra)처럼 기존 절차가 있으면 현재 코드·환경과 달라진 부분부터 확인한다. 장애가 반복되면 [복구 이력](./BRIDGE_TROUBLESHOOTING.md)을 참조한다.
- 종료 전 새로 검증한 절차·시행착오·해결 결과를 런북의 기존 항목에 병합한다. 적용 버전, 재현 명령, 성공 기준, 근거와 미확정 사항을 남긴다. 긴 사건 경과는 복구 이력에 두고 링크한다. 새 지식이 없으면 중복 기록하지 않는다. 비밀값과 사용자 대화는 기록하지 않는다.

# Browser workflow

- For browser-related work in this project, use the Codex app's in-app browser by default. Treat “the browser” as the in-app browser unless the user explicitly says otherwise.
- Do not switch to Windows Chrome or Computer Use by default. Use native Chrome only when the task specifically requires its profile, extension runtime, or DevTools, or when the user explicitly requests it.
- For the local dashboard, open `http://127.0.0.1:8787/` in the in-app browser. Do not infer that the server is running; check the page response in that browser.
