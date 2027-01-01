# H04-F02 Judge 사용자 확인 실패 대조

2026-12-29, [기존 관측](H04-F02-0137-observation.json)과 동일한 route·문서·사용자 ID. 운영 0.2.137의 공식 GET은 전후 모두 140,263바이트, 동일 본문 지문, USER_IDENTITY_UNCONFIRMED를 반환했다. Chrome 요소 패널에서 어댑터의 메시지 선택자 합집합은 사용자와 응답 순서로 2건이었다. 원본 대화와 HTML은 저장하지 않았다.

- 사용자 버블 안에 data-search-result-target이 3개였다. 첫 번째는 본문 DIV이고 두 번째는 내부 링크였다. 세 번째 태그는 별도 확인하지 못했다.
- 응답 단위에는 H4.sr-only와 data-response-body가 있었고 assistant-message 본문 1개가 보였다. 아래 XPath는 1건이었다. 응답 ID 두 토큰이 모두 같은 본문 ID다.

```xpath
//*[@data-final-response and @data-chatgpt-search-message-ids=concat(./*/@data-response-body,' ',./*/@data-response-body)]
```

운영 확장은 중간 목록을 노출하지 않는다. 아래는 관측 구조를 축약한 합성 DOM에 실제 어댑터와 직렬화된 inspectPlainPromptDom을 실행한 결과다. 기존 운영 호출의 내부 예외를 직접 수집한 기록은 아니다.

| 입력 | 수정 전 | 수정 후 |
|---|---|---|
| 단일 본문·단일 ID | ADJACENT_ASSISTANT | 동일 |
| 본문 안 검색 링크 | userSearchMessageBody가 1개만 허용해 UI_CONTRACT_CHANGED | 외부 본문 1개, 인접 응답 확인 |
| 한 응답 노드의 동일 ID 반복 | readMessages는 중복 제거, identifyMessage는 DOCUMENT_LOCAL, raw 대조 실패 | 양쪽 PROVIDER_STABLE, 인접 응답 확인 |
| 두 조건 결합 | 사용자 검사에서 먼저 예외 | 인접 응답 확인 |

종전에는 예외와 목록 불일치가 모두 빈 목록으로 바뀌어 sameUser가 성립하지 않았다. 수정본은 실패 원인을 identityFailure 허용 목록으로만 노출한다. 형제 본문·서로 다른 ID·별도 노드 ID 중복·응답 본문 ID 충돌은 거절한다.

```sh
node --test tests/chatgpt-search-identity.test.mjs tests/aud14-role-provenance.test.js tests/message-dom-inspection.test.js tests/content-lifecycle.test.js tests/extension-query-response-recovery.test.js tests/plain-sequential-query-response-recovery.test.js tests/web-conversation-recovery-identity.test.js tests/query-recovery-target.test.js tests/response-recovery-boundaries.test.mjs
```

일반 권한 166/166 통과. 운영은 미배포 상태다. 브라우저 메뉴 단축키가 빈 작성창에 한 글자를 입력해 해당 글자만 원복하고 공식 진단에서 composerEmpty=true를 확인했다. 추가 전송·승인·inspect-prompt·resume 0회. 보호 소유권 4/4, Critic 응답 지문과 ACK_CONFIRMED 및 Judge 승인 유지. Run RECOVERY_REQUIRED, Judge SUBMITTING. 전후 SHA-256은 다음과 같다.

- run.json `65f8bfe8c08ab3965cf36b6057a4a6d8b1e4aca8175adabbed6b22c10240cda3`
- transcript.jsonl `d538c69abcd323ededa92558f959d7eff5098bcc0ef4e1858e5e84a405d9c7f1`
