---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/latest-run.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/latest-run.mjs)


[구현](../../../../scripts/latest-run.mjs) · <code>SHA-256 8e79d262535eec34ebec32a4273387ca7e1a5218c22702141348bd4ee3075707</code>

**외부 공개 이름** <code>acquireLatestRun</code><br><code>beginDiagnostics</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → acquireLatestRun L6 · 열 8, release L24 · 열 40, beginDiagnostics L34 · 열 8</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → acquireLatestRun L6 · 열 8, beginDiagnostics L34 · 열 8</code> |
| 3 | <code>node:crypto</code> | <code>import {randomUUID}</code> | <code>randomUUID → acquireLatestRun L6 · 열 8</code> |
| 4 | <code>node:sqlite</code> | <code>import {DatabaseSync}</code> | <code>DatabaseSync → acquireLatestRun L6 · 열 8</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/direct-chromium-reload-compare.mjs](direct-chromium-reload-compare.mjs.md) | 7 | <code>import {beginDiagnostics}</code> |
| [scripts/run-tests.mjs](run-tests.mjs.md) | 2 | <code>import {acquireLatestRun}</code> |
| [scripts/verify-all.mjs](verify-all.mjs.md) | 6 | <code>import {acquireLatestRun}</code> |
| [scripts/windows-diagnostics.mjs](windows-diagnostics.mjs.md) | 7 | <code>import {beginDiagnostics}</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [latest-run.mjs:1](../../../../scripts/latest-run.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [latest-run.mjs:6](../../../../scripts/latest-run.mjs#L6) · 열 8 <code>acquireLatestRun(directory, name, runId = randomUUID())</code> | <code>6 randomUUID()</code><br><code>7 /^&#91;a-z0-9-&#93;+$/u.test(name)</code><br><code>7 /^&#91;a-zA-Z0-9_-&#93;{1,100}$/u.test(runId)</code><br><code>7 Error('INVALID_RUN_ID')</code><br><code>8 fs.mkdirSync(directory, {recursive: true})</code><br><code>9 lockFile ← path.join(directory, &#96;.${name}.owner.json&#96;)</code><br><code>9 token ← randomUUID()</code><br><code>12 database ← new DatabaseSync(path.join(directory, &#96;.${name}.lock.sqlite&#96;))</code><br><code>12 path.join(directory, &#96;.${name}.lock.sqlite&#96;)</code><br><code>14 database.exec('PRAGMA busy_timeout=0; CREATE TABLE IF NOT EXISTS lease (id INTEGER PRIMARY KEY); BEGIN IMMEDIATE;')</code><br><code>16 database.close()</code><br><code>17 /(?:locked&#124;busy)/iu.test(error.message)</code><br><code>18 Object.assign(Error(('LATEST_RUN_BUSY: ' + lockFile)), {code: 'LATEST_RUN_BUSY'})</code><br><code>18 Error(('LATEST_RUN_BUSY: ' + lockFile))</code><br><code>22 fs.writeFileSync(lockFile, JSON.stringify(owner))</code><br><code>22 JSON.stringify(owner)</code><br><code>23 database.exec('ROLLBACK')</code><br><code>23 database.close()</code> | <code>24 {runId, token, lockFile, release: L24 · 열 40}</code><br><code>throw 7 Error('INVALID_RUN_ID')</code><br><code>throw 18 Object.assign(Error(('LATEST_RUN_BUSY: ' + lockFile)), {code: 'LATEST_RUN_BUSY'})</code><br><code>throw 19 error</code><br><code>throw 23 error</code> | <code>21 owner = {runId, token, pid: process.pid, active: true}</code> | <code>7 if (!/^&#91;a-z0-9-&#93;+$/u.test(name) &#124;&#124; !/^&#91;a-zA-Z0-9_-&#93;{1,100}$/u.test(runId)) → Throw</code><br><code>15 Catch error</code><br><code>17 if (((error.errcode === 5) &#124;&#124; (error.errcode === 6)) &#124;&#124; /(?:locked&#124;busy)/iu.test(error.message)) → Throw</code><br><code>23 Catch error</code> |
| [latest-run.mjs:24](../../../../scripts/latest-run.mjs#L24) · 열 40 <code>release()</code><br>↳ <code>acquireLatestRun L6 · 열 8</code> | <code>26 fs.readFileSync(lockFile, 'utf8')</code><br><code>26 Error('LATEST_RUN_LOCK_CHANGED')</code><br><code>27 fs.writeFileSync(lockFile, JSON.stringify({...owner, active: false}))</code><br><code>27 JSON.stringify({...owner, active: false})</code><br><code>28 database.exec('ROLLBACK')</code><br><code>28 database.close()</code> | <code>throw 26 Error('LATEST_RUN_LOCK_CHANGED')</code> | — | <code>26 if (JSON.parse(fs.readFileSync(lockFile, 'utf8')).token !== token) → Throw</code> |
| [latest-run.mjs:34](../../../../scripts/latest-run.mjs#L34) · 열 8 <code>beginDiagnostics(directory, runId, parentToken)</code> | <code>35 lockFile ← path.join(directory, '.diagnostics.owner.json')</code><br><code>37 owner ← JSON.parse(fs.readFileSync(lockFile, 'utf8'))</code><br><code>37 fs.readFileSync(lockFile, 'utf8')</code><br><code>38 Error('DIAGNOSTIC_LEASE_MISMATCH')</code><br><code>41 lease ← acquireLatestRun(directory, 'diagnostics', runId)</code><br><code>43 fs.rmSync(path.join(directory, 'latest-diagnostics'), {recursive: true, force: true})</code><br><code>43 path.join(directory, 'latest-diagnostics')</code><br><code>44 fs.rmSync(path.join(directory, 'diagnostic-runs'), {recursive: true, force: true})</code><br><code>44 path.join(directory, 'diagnostic-runs')</code><br><code>47 fs.rmSync(path.join(directory, name), {force: true})</code><br><code>47 path.join(directory, name)</code><br><code>49 lease.release()</code> | <code>39 {token: parentToken, release: L39 · 열 39}</code><br><code>48 lease</code><br><code>throw 38 Error('DIAGNOSTIC_LEASE_MISMATCH')</code><br><code>throw 49 error</code> | — | <code>36 if parentToken</code><br><code>38 if ((!owner.active &#124;&#124; (owner.runId !== runId)) &#124;&#124; (owner.token !== parentToken)) → Throw</code><br><code>45 ForOf const name of &#91;'latest-windows-diagnostics.json', 'latest-windows-diagnostics.log', 'latest-direct-chromium-reload.json', 'latest-ack-windows-result.json', 'latest-diagnostic-regression.json'&#93;</code><br><code>49 Catch error</code> |
| [latest-run.mjs:39](../../../../scripts/latest-run.mjs#L39) · 열 39 <code>release()</code><br>↳ <code>beginDiagnostics L34 · 열 8</code> | — | — | — | — |
