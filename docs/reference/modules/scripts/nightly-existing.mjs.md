---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/nightly-existing.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/nightly-existing.mjs)


[구현](../../../../scripts/nightly-existing.mjs) · <code>SHA-256 c97801ae8b140e293d03db642a08c69645e71c399998d389f15ecec8ac0427a7</code>

**외부 공개 이름** <code>existingNightlyRuns</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → existingNightlyRuns L6 · 열 8</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → existingNightlyRuns L6 · 열 8</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [nightly-existing.mjs:1](../../../../scripts/nightly-existing.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [nightly-existing.mjs:6](../../../../scripts/nightly-existing.mjs#L6) · 열 8 <code>existingNightlyRuns(root, flow)</code> | <code>8 fs.readdirSync(root, {withFileTypes: true})</code><br><code>9 entry.isDirectory()</code><br><code>9 /^plain-(worker&#124;query)-/u.test(entry.name)</code><br><code>10 file ← path.join(root, entry.name, 'run.json')</code><br><code>11 fs.existsSync(file)</code><br><code>12 run ← JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''))</code><br><code>12 fs.readFileSync(file, 'utf8').replace(/^\uFEFF/u, '')</code><br><code>13 entry.name.startsWith('plain-worker-')</code><br><code>16 owner?.toUpperCase()</code><br><code>16 hits.push(entry.name)</code> | <code>18 hits</code> | <code>7 hits = &#91;&#93;</code><br><code>13 owner = (entry.name.startsWith('plain-worker-') ? /(?:^&#124;&#91;\\/&#93;)nightly&#91;\\/&#93;(H03-F\d{2})&#91;\\/&#93;review-input\.txt(?=$&#124;&#91;\s."'&#93;)/iu.exec(run.objective)?.&#91;1&#93; : /^(H03-F\d{2})(?=\s&#124;$)/iu.exec(run.question)?.&#91;1&#93;)</code> | <code>8 ForOf const entry of fs.readdirSync(root, {withFileTypes: true})</code><br><code>9 if (!entry.isDirectory() &#124;&#124; !/^plain-(worker&#124;query)-/u.test(entry.name)) → Continue</code><br><code>11 if !fs.existsSync(file) → Continue</code><br><code>16 if (owner?.toUpperCase() === flow)</code> |
