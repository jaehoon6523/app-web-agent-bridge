---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/test-completion-reporter.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/test-completion-reporter.mjs)


[구현](../../../../scripts/test-completion-reporter.mjs) · <code>SHA-256 6ea3a6e6751d6e4230eb782c19e7d54816ddae860b2d28acc5b6dc586f369691</code>

**외부 공개 이름** <code>reporter</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → reporter L9 · 열 16</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → observe L13 · 열 3</code> |
| 3 | <code>node:test/reporters</code> | <code>import {tap}</code> | <code>tap → reporter L9 · 열 16</code> |
| 4 | [scripts/spec-validation.mjs](spec-validation.mjs.md) | <code>import {schemaErrors}</code> | <code>schemaErrors → observe L13 · 열 3</code> |
| 5 | [scripts/test-failure-details.mjs](test-failure-details.mjs.md) | <code>import {failureCollector}</code> | <code>failureCollector → reporter L9 · 열 16</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [test-completion-reporter.mjs:1](../../../../scripts/test-completion-reporter.mjs#L1) · 열 1 <code>module</code> | — | — | — | — |
| [test-completion-reporter.mjs:9](../../../../scripts/test-completion-reporter.mjs#L9) · 열 16 <code>async *reporter(source)</code><br><code>process.env.BRIDGE_TEST_RECEIPT_FD</code><br><code>process.env.BRIDGE_TEST_RECEIPT</code> | <code>12 collectFailure ← failureCollector(result)</code><br><code>38 tap(observe())</code><br><code>38 observe()</code><br><code>41 descriptor ← Number(process.env.BRIDGE_TEST_RECEIPT_FD)</code><br><code>42 Number.isSafeInteger(descriptor)</code><br><code>42 Error('INVALID_COMPLETION_DESCRIPTOR')</code><br><code>45 fs.writeFileSync(descriptor, (JSON.stringify(result) + '\n'))</code><br><code>45 JSON.stringify(result)</code><br><code>47 fs.writeFileSync(process.env.BRIDGE_TEST_RECEIPT, (JSON.stringify(result) + '\n'), {flag: 'wx'})</code><br><code>47 JSON.stringify(result)</code> | <code>throw 42 Error('INVALID_COMPLETION_DESCRIPTOR')</code> | <code>10 result = {completed: false, plan: null, topLevel: 0, passed: 0, failed: 0, skipped: &#91;&#93;, todo: &#91;&#93;, synthetic: 0, boundaryReceiptSchemaVersion: 1, boundaryReceipts: &#91;&#93;, boundaryReceiptErrors: &#91;&#93;}</code><br><code>39 result.completed = (((result.plan &gt; 0) &amp;&amp; (result.plan === result.topLevel)) &amp;&amp; (result.synthetic === 0))</code> | <code>40 if (process.env.BRIDGE_TEST_RECEIPT_FD !== undefined)</code><br><code>42 if (!Number.isSafeInteger(descriptor) &#124;&#124; (descriptor &lt; 3)) → Throw</code><br><code>46 if process.env.BRIDGE_TEST_RECEIPT</code> |
| [test-completion-reporter.mjs:13](../../../../scripts/test-completion-reporter.mjs#L13) · 열 3 <code>async *observe()</code><br>↳ <code>reporter L9 · 열 16</code><br><code>process.env.BRIDGE_TEST_FILE</code> | <code>16 data.message.startsWith('__RECEIPT__:')</code><br><code>18 receipt ← JSON.parse(data.message.slice('__RECEIPT__:'.length))</code><br><code>18 data.message.slice('__RECEIPT__:'.length)</code><br><code>19 errors ← schemaErrors('boundary-receipt', receipt)</code><br><code>20 result.boundaryReceiptErrors.push({code: 'BOUNDARY_RECEIPT_SCHEMA_INVALID', details: errors})</code><br><code>21 result.boundaryReceipts.push(receipt)</code><br><code>23 result.boundaryReceiptErrors.push({code: 'BOUNDARY_RECEIPT_JSON_INVALID', message: error.message})</code><br><code>29 path.resolve(data.name)</code><br><code>29 path.resolve(((process.env.BRIDGE_TEST_FILE ?? data.file) ?? '.'))</code><br><code>30 collectFailure(data)</code><br><code>31 result.skipped.push(data.name)</code><br><code>32 result.todo.push(data.name)</code> | — | <code>15 {type, data} = event</code><br><code>26 result.plan = data.count</code><br><code>28 result.topLevel++</code><br><code>29 result.synthetic++</code><br><code>33 result.passed++</code> | <code>14 ForOf const event of source</code><br><code>16 if ((type === 'test:diagnostic') &amp;&amp; data.message.startsWith('__RECEIPT__:'))</code><br><code>20 if errors.length</code><br><code>22 Catch error</code><br><code>26 if ((type === 'test:plan') &amp;&amp; (data.nesting === 0))</code><br><code>27 if ((type === 'test:pass') &#124;&#124; (type === 'test:fail'))</code><br><code>28 if (data.nesting === 0)</code><br><code>29 if (path.resolve(data.name) === path.resolve(((process.env.BRIDGE_TEST_FILE ?? data.file) ?? '.')))</code><br><code>30 if (type === 'test:fail')</code><br><code>31 if data.skip</code><br><code>32 if data.todo</code><br><code>33 if (data.details?.type !== 'suite')</code> |
