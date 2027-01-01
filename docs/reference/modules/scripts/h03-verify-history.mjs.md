---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/h03-verify-history.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/h03-verify-history.mjs)


[구현](../../../../scripts/h03-verify-history.mjs) · <code>SHA-256 f2d1b4fabaad79bcbbcc9f0f0a791d2cee294258d725b098d809c3aa9535c2f3</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:child_process</code> | <code>import {spawnSync}</code> | <code>spawnSync → module L1 · 열 1</code> |
| 2 | <code>node:url</code> | <code>import {fileURLToPath}</code> | <code>fileURLToPath → module L1 · 열 1</code> |
| 3 | <code>node:fs</code> | <code>import fs</code> | <code>fs → module L1 · 열 1</code> |
| 4 | <code>node:path</code> | <code>import path</code> | <code>path → module L1 · 열 1</code> |
| 5 | <code>node:os</code> | <code>import os</code> | <code>os → module L1 · 열 1</code> |
| 6 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [h03-verify-history.mjs:1](../../../../scripts/h03-verify-history.mjs#L1) · 열 1 <code>module</code> | <code>7 &#91;root,repo&#93; ← process.argv.slice(2)</code><br><code>8 tmp ← fs.mkdtempSync(path.join(os.tmpdir(), 'h03-verify-'))</code><br><code>8 path.join(os.tmpdir(), 'h03-verify-')</code><br><code>8 os.tmpdir()</code><br><code>11 action ← path.join(tmp, 'verify.json')</code><br><code>12 proof ← path.join(repo, 'workflow-evidence/hierarchy-1171dec', (flow + '-proof.json'))</code><br><code>13 input ← path.join(repo, '.agent-controller/nightly', flow, 'review-input.txt')</code><br><code>14 fs.writeFileSync(action, JSON.stringify({op: 'verify', proof, input}))</code><br><code>14 JSON.stringify({op: 'verify', proof, input})</code><br><code>15 x ← spawnSync(process.execPath, &#91;'--experimental-sqlite', fileURLToPath(new URL('./h03-review.mjs', import.meta.url)), action, root&#93;, {encoding: 'utf8'})</code><br><code>15 fileURLToPath(new URL('./h03-review.mjs', import.meta.url))</code><br><code>15 new URL('./h03-review.mjs', import.meta.url)</code><br><code>16 assert.equal(x.status, 0, x.stderr)</code><br><code>17 r ← JSON.parse(x.stdout)</code><br><code>18 assert.equal(r.turns.length, 4)</code><br><code>19 assert.equal(r.mode, 'HISTORICAL_ONLY')</code><br><code>20 console.log(JSON.stringify({flow, ...r}))</code><br><code>20 JSON.stringify({flow, ...r})</code><br><code>22 fs.rmSync(tmp, {recursive: true, force: true})</code> | — | <code>&#91;root,repo&#93; = process.argv.slice(2)</code><br><code>tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'h03-verify-'))</code><br><code>action = path.join(tmp, 'verify.json')</code><br><code>proof = path.join(repo, 'workflow-evidence/hierarchy-1171dec', (flow + '-proof.json'))</code><br><code>input = path.join(repo, '.agent-controller/nightly', flow, 'review-input.txt')</code><br><code>x = spawnSync(process.execPath, &#91;'--experimental-sqlite', fileURLToPath(new URL('./h03-review.mjs', import.meta.url)), action, root&#93;, {encoding: 'utf8'})</code><br><code>r = JSON.parse(x.stdout)</code> | <code>10 ForOf const flow of &#91;'H03-F04', 'H03-F05', 'H03-F06', 'H03-F07', 'H03-F08'&#93;</code> |
