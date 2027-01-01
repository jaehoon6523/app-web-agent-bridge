---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/runtime/web/tab-focus-request.js

[모듈 색인](../../../README.md) · [소스](../../../../../../src/runtime/web/tab-focus-request.js)


[구현](../../../../../../src/runtime/web/tab-focus-request.js) · <code>SHA-256 c7349cc6dc9e268c64696356273bffc11e959823402a67199607cc0655e4218e</code>

**외부 공개 이름** <code>webMessageError</code><br><code>traceTabFocus</code><br><code>requestCandidateFocus</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [src/runtime/web/protocol.js](protocol.js.md) | <code>import { WebProtocolError }</code> | <code>WebProtocolError → webMessageError L3 · 열 8, requestCandidateFocus L13 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/runtime/web/session-adapter.js](session-adapter.js.md) | 1 | <code>import { requestCandidateFocus, traceTabFocus, webMessageError }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [tab-focus-request.js:1](../../../../../../src/runtime/web/tab-focus-request.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [tab-focus-request.js:3](../../../../../../src/runtime/web/tab-focus-request.js#L3) · 열 8 <code>webMessageError(message)</code><br><code>message.payload?.message</code><br><code>message.payload?.code</code><br><code>message.payload?.details</code> | <code>4 new WebProtocolError((message.payload?.message &#124;&#124; 'ChatGPT Web extension operation failed'), (message.payload?.code &#124;&#124; 'WEB_EXTENSION_ERROR'), (message.payload?.details ?? null))</code> | <code>4 new WebProtocolError((message.payload?.message &#124;&#124; 'ChatGPT Web extension operation failed'), (message.payload?.code &#124;&#124; 'WEB_EXTENSION_ERROR'), (message.payload?.details ?? null))</code> | — | — |
| [tab-focus-request.js:8](../../../../../../src/runtime/web/tab-focus-request.js#L8) · 열 8 <code>traceTabFocus(message, requestId, phase)</code><br><code>message.type</code><br><code>message.payload?.tabId</code> | <code>10 console.info('&#91;bridge:tab-focus&#93;', JSON.stringify({phase, requestId, tabId: (message.payload?.tabId ?? null)}))</code><br><code>10 JSON.stringify({phase, requestId, tabId: (message.payload?.tabId ?? null)})</code> | <code>9 undefined</code> | — | <code>9 if (message.type !== 'web.tab.focus') → Return</code> |
| [tab-focus-request.js:13](../../../../../../src/runtime/web/tab-focus-request.js#L13) · 열 8 <code>async requestCandidateFocus(expected, busy, request)</code><br><code>message.type</code><br><code>message.payload?.opened</code><br><code>message.payload?.tabId</code><br><code>message.payload</code> | <code>14 new WebProtocolError('Web 작업이 진행 중입니다. 상태를 다시 확인하세요.', 'WEB_SESSION_BUSY')</code><br><code>15 message ← await request({type: 'web.tab.focus', payload: {...expected, expiresAt: (Date.now() + 10_000)}}, new Set(&#91;'web.tab.focused', 'web.session.error'&#93;), 10_000)</code><br><code>15 Date.now()</code><br><code>15 new Set(&#91;'web.tab.focused', 'web.session.error'&#93;)</code><br><code>16 webMessageError(message)</code><br><code>18 new WebProtocolError('탭 이동 응답의 대상 또는 결과를 확인하지 못했습니다.', 'TAB_FOCUS_UNCONFIRMED')</code> | <code>20 message.payload</code><br><code>throw 14 new WebProtocolError('Web 작업이 진행 중입니다. 상태를 다시 확인하세요.', 'WEB_SESSION_BUSY')</code><br><code>throw 16 webMessageError(message)</code><br><code>throw 18 new WebProtocolError('탭 이동 응답의 대상 또는 결과를 확인하지 못했습니다.', 'TAB_FOCUS_UNCONFIRMED')</code> | — | <code>14 if busy → Throw</code><br><code>16 if (message.type === 'web.session.error') → Throw</code><br><code>17 if ((message.payload?.opened !== true) &#124;&#124; (message.payload?.tabId !== expected.tabId)) → Throw</code> |
