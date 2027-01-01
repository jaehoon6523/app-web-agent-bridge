---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/helpers/browser.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/helpers/browser.mjs)


[구현](../../../../../../scripts/e2e/helpers/browser.mjs) · <code>SHA-256 aaa857dd1f1a34db97352a399557ad904fa6a242f2a98047c793b65e2f797c3c</code>

**외부 공개 이름** <code>launchBrowser</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>playwright-core</code> | <code>import { chromium }</code> | <code>chromium → launchBrowser L2 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/browser-extension-suite.mjs](../../browser-extension-suite.mjs.md) | 159 | <code>import { launchBrowser }</code> |
| [scripts/e2e/helpers/dashboard.mjs](dashboard.mjs.md) | 5 | <code>import { launchBrowser }</code> |
| [scripts/e2e/startup.mjs](../startup.mjs.md) | 5 | <code>import { launchBrowser }</code> |
| [tests/helpers/dashboard-first-load-browser.mjs](../../../tests/helpers/dashboard-first-load-browser.mjs.md) | 4 | <code>import { launchBrowser }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [browser.mjs:1](../../../../../../scripts/e2e/helpers/browser.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [browser.mjs:2](../../../../../../scripts/e2e/helpers/browser.mjs#L2) · 열 8 <code>launchBrowser()</code><br><code>process.env.UI_BROWSER_EXECUTABLE</code><br><code>process.env.UI_BROWSER_CHANNEL</code> | <code>3 chromium.launch({...(process.env.UI_BROWSER_EXECUTABLE ? {executablePath: process.env.UI_BROWSER_EXECUTABLE} : {channel: (process.env.UI_BROWSER_CHANNEL &#124;&#124; 'chrome')}), headless: true})</code> | <code>3 chromium.launch({...(process.env.UI_BROWSER_EXECUTABLE ? {executablePath: process.env.UI_BROWSER_EXECUTABLE} : {channel: (process.env.UI_BROWSER_CHANNEL &#124;&#124; 'chrome')}), headless: true})</code> | — | — |
