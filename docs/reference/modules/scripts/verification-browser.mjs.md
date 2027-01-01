---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/verification-browser.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/verification-browser.mjs)


[구현](../../../../scripts/verification-browser.mjs) · <code>SHA-256 6bb8310a2eab71f725b90b8f401d26ae7795390012345e108528c8f476b80eba</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | [scripts/verification-identity.mjs](verification-identity.mjs.md) | <code>import {beginVerificationIdentity,finishVerificationIdentity}</code> | <code>beginVerificationIdentity → module L1 · 열 1</code><br><code>finishVerificationIdentity → module L1 · 열 1</code> |
| 2 | <code>node:fs</code> | <code>import fs</code> | <code>fs → module L1 · 열 1</code> |
| 3 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1</code> |
| 4 | <code>playwright-core</code> | <code>import {chromium}</code> | <code>chromium → module L1 · 열 1</code> |
| 5 | [scripts/e2e/platform/process.mjs](e2e/platform/process.mjs.md) | <code>import {runOwnedNode}</code> | <code>runOwnedNode → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [verification-browser.mjs:1](../../../../scripts/verification-browser.mjs#L1) · 열 1 <code>module</code><br><code>process.env.BRIDGE_VERIFICATION_OUTPUT</code><br><code>process.env.UI_BROWSER_EXECUTABLE</code> | <code>6 root ← process.cwd()</code><br><code>6 path.join(root, '.agent-controller')</code><br><code>7 identity ← beginVerificationIdentity(root)</code><br><code>8 chromium.executablePath()</code><br><code>11 fs.existsSync(executable)</code><br><code>12 result ← await runOwnedNode(installArgs, {cwd: root, budgetLabel: 'browser-install', timeoutMs: ((25 * 60) * 1000), onStdout: L13 · 열 75, onStderr: L13 · 열 111})</code><br><code>14 Error('BROWSER_INSTALL_FAILED')</code><br><code>19 await chromium.launch({executablePath: executable, headless: true})</code><br><code>20 browser.version()</code><br><code>23 browser?.close()</code><br><code>24 Object.assign(result, finishVerificationIdentity(root, identity))</code><br><code>24 finishVerificationIdentity(root, identity)</code><br><code>26 fs.mkdirSync(directory, {recursive: true})</code><br><code>27 fs.writeFileSync(path.join(directory, 'latest-browser-preparation.json'), (JSON.stringify(result, null, 2) + '\n'))</code><br><code>27 path.join(directory, 'latest-browser-preparation.json')</code><br><code>27 JSON.stringify(result, null, 2)</code> | <code>throw 14 Error('BROWSER_INSTALL_FAILED')</code> | <code>root = process.cwd()</code><br><code>directory = (process.env.BRIDGE_VERIFICATION_OUTPUT &#124;&#124; path.join(root, '.agent-controller'))</code><br><code>identity = beginVerificationIdentity(root)</code><br><code>executable = (process.env.UI_BROWSER_EXECUTABLE &#124;&#124; chromium.executablePath())</code><br><code>managedLinux = ((process.platform === 'linux') &amp;&amp; !process.env.UI_BROWSER_EXECUTABLE)</code><br><code>installArgs = &#91;'node_modules/playwright-core/cli.js', 'install', ...(managedLinux?&#91;'--with-deps'&#93;:&#91;&#93;), 'chromium'&#93;</code><br><code>result = await runOwnedNode(installArgs, {cwd: root, budgetLabel: 'browser-install', timeoutMs: ((25 * 60) * 1000), onStdout: L13 · 열 75, onStderr: L13 · 열 111})</code><br><code>result = {status: 'FAIL', executable, dependencyPreparation: (managedLinux ? 'MANAGED_WITH_DEPS' : (process.env.UI_BROWSER_EXECUTABLE ? 'EXTERNAL_EXECUTABLE_LAUNCH_ONLY' : 'MANAGED_BROWSER')), installArgs}</code><br><code>19 browser = await chromium.launch({executablePath: executable, headless: true})</code><br><code>20 result.version = browser.version()</code><br><code>20 result.status = 'PASS'</code><br><code>21 result.error = error.message</code><br><code>21 process.exitCode = 1</code><br><code>23 result.cleanupError = error.message</code><br><code>23 result.status = 'FAIL'</code><br><code>23 process.exitCode = 1</code><br><code>25 result.status = 'FAIL'</code><br><code>25 result.error = 'Source changed during browser preparation'</code><br><code>25 process.exitCode = 1</code> | <code>11 if (managedLinux &#124;&#124; !fs.existsSync(executable))</code><br><code>14 if (((result.code !== 0) &#124;&#124; result.signal) &#124;&#124; result.forced) → Throw</code><br><code>21 Catch error</code><br><code>23 Catch error</code><br><code>25 if !result.candidateUnchanged</code> |
| [verification-browser.mjs:13](../../../../scripts/verification-browser.mjs#L13) · 열 75 <code>onStdout(c)</code> | <code>13 process.stdout.write(c)</code> | <code>process.stdout.write(c)</code> | — | — |
| [verification-browser.mjs:13](../../../../scripts/verification-browser.mjs#L13) · 열 111 <code>onStderr(c)</code> | <code>13 process.stderr.write(c)</code> | <code>process.stderr.write(c)</code> | — | — |
