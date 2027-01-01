---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/e2e/fixtures/worker.mjs

[모듈 색인](../../../README.md) · [소스](../../../../../../scripts/e2e/fixtures/worker.mjs)


[구현](../../../../../../scripts/e2e/fixtures/worker.mjs) · <code>SHA-256 c641404acb1c7888b43cf157b208f334fae3b68282b039f0c51351b8376424e8</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 2 | <code>node:readline</code> | <code>import readline</code> | <code>readline → module L1 · 열 1</code> |
| 3 | <code>node:fs</code> | <code>import fs</code> | <code>fs → readline.createInterface&#91;1&#93;@6.62</code> |
| 4 | <code>node:path</code> | <code>import path</code> | <code>path → readline.createInterface&#91;1&#93;@6.62</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [worker.mjs:1](../../../../../../scripts/e2e/fixtures/worker.mjs#L1) · 열 1 <code>module</code> | <code>6 readline.createInterface({input: process.stdin}).on('line', L6 · 열 62)</code> | — | <code>output = process.argv&#91;2&#93;</code> | — |
| [worker.mjs:6](../../../../../../scripts/e2e/fixtures/worker.mjs#L6) · 열 62 <code>readline.createInterface&#91;1&#93;(line)</code><br><code>message.type</code><br><code>message.text.slice</code><br><code>message.text.indexOf</code><br><code>message.workspaceRoot</code><br><code>message.turnId</code><br><code>message.sessionId</code> | <code>7 message ← JSON.parse(line)</code><br><code>9 brief ← JSON.parse(message.text.slice((message.text.indexOf('\n') + 1)))</code><br><code>9 message.text.slice((message.text.indexOf('\n') + 1))</code><br><code>9 message.text.indexOf('\n')</code><br><code>10 fs.writeFileSync(path.join(message.workspaceRoot, 'clock.txt'), ((brief.iteration === 1) ? 'Controlled worker candidate: hours minutes seconds\n' : 'Controlled worker candidate: hours minutes seconds revision 2\n'))</code><br><code>10 path.join(message.workspaceRoot, 'clock.txt')</code><br><code>11 fs.writeFileSync(output, JSON.stringify({pid: process.pid, turnId: message.turnId, sessionId: message.sessionId, workspaceRoot: message.workspaceRoot, requirementIds: brief.requirements.items.map(L11 · 열 195)}))</code><br><code>11 JSON.stringify({pid: process.pid, turnId: message.turnId, sessionId: message.sessionId, workspaceRoot: message.workspaceRoot, requirementIds: brief.requirements.items.map(L11 · 열 195)})</code><br><code>11 brief.requirements.items.map(L11 · 열 195)</code><br><code>12 historyPath ← path.join(path.dirname(output), 'worker-history.json')</code><br><code>12 path.dirname(output)</code><br><code>13 fs.existsSync(historyPath)</code><br><code>13 JSON.parse(fs.readFileSync(historyPath))</code><br><code>13 fs.readFileSync(historyPath)</code><br><code>14 history.push({...message, brief})</code><br><code>14 fs.writeFileSync(historyPath, JSON.stringify(history))</code><br><code>14 JSON.stringify(history)</code><br><code>15 brief.requirements.items.map(L15 · 열 115)</code><br><code>15 brief.unresolvedFindings.map(L15 · 열 248)</code><br><code>16 process.stdout.write((JSON.stringify({type: 'completion', turnId: message.turnId, sessionId: message.sessionId, status: 'completed', text: JSON.stringify(report)}) + '\n'))</code><br><code>16 JSON.stringify({type: 'completion', turnId: message.turnId, sessionId: message.sessionId, status: 'completed', text: JSON.stringify(report)})</code><br><code>16 JSON.stringify(report)</code> | <code>8 undefined</code> | <code>13 history = (fs.existsSync(historyPath) ? JSON.parse(fs.readFileSync(historyPath)) : &#91;&#93;)</code><br><code>15 report = {summary: 'Controlled executable implementation', requirementClaims: brief.requirements.items.map(L15 · 열 115), findingResponses: brief.unresolvedFindings.map(L15 · 열 248), unverified: &#91;'Actual model implementation and independent review'&#93;}</code> | <code>8 if (message.type !== 'turn') → Return</code> |
| [worker.mjs:11](../../../../../../scripts/e2e/fixtures/worker.mjs#L11) · 열 195 <code>brief.requirements.items.map&#91;0&#93;(item)</code><br>↳ <code>readline.createInterface&#91;1&#93;@6.62</code> | — | <code>item.requirementId</code> | — | — |
| [worker.mjs:15](../../../../../../scripts/e2e/fixtures/worker.mjs#L15) · 열 115 <code>brief.requirements.items.map&#91;0&#93;(item)</code><br>↳ <code>readline.createInterface&#91;1&#93;@6.62</code> | — | <code>{requirementId: item.requirementId, claim: 'Controlled candidate written'}</code> | — | — |
| [worker.mjs:15](../../../../../../scripts/e2e/fixtures/worker.mjs#L15) · 열 248 <code>brief.unresolvedFindings.map&#91;0&#93;(f)</code><br>↳ <code>readline.createInterface&#91;1&#93;@6.62</code> | — | <code>{findingId: f.findingId, explanation: 'Controlled revision 2 submitted'}</code> | — | — |
