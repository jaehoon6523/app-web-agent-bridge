---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/batch07-cross-review-policy.test.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/batch07-cross-review-policy.test.mjs)


[구현](../../../../scripts/batch07-cross-review-policy.test.mjs) · <code>SHA-256 9722308b19e5cf76e596c7b0dce3633e1e4c2676cbcb241481b46f71cbea491c</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:test</code> | <code>import test</code> | <code>test → module L1 · 열 1</code> |
| 2 | <code>node:assert/strict</code> | <code>import assert</code> | <code>assert → test&#91;1&#93;@6.53, test&#91;1&#93;@10.63, test&#91;1&#93;@16.59, test&#91;1&#93;@27.67, test&#91;1&#93;@36.67</code> |
| 3 | <code>node:fs/promises</code> | <code>import { readFile }</code> | <code>readFile → test&#91;1&#93;@16.59</code> |
| 4 | [scripts/batch07-cross-review-policy.js](batch07-cross-review-policy.js.md) | <code>import { crossReviewAction }</code> | <code>crossReviewAction → test&#91;1&#93;@6.53, test&#91;1&#93;@10.63, test&#91;1&#93;@16.59, test&#91;1&#93;@27.67, test&#91;1&#93;@36.67</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [batch07-cross-review-policy.test.mjs:1](../../../../scripts/batch07-cross-review-policy.test.mjs#L1) · 열 1 <code>module</code> | <code>6 test("an existing same-source review is read only", L6 · 열 53)</code><br><code>10 test("ambiguous or submitted attempts can only be looked up", L10 · 열 63)</code><br><code>16 test("candidate API readiness gates any submit decision", L16 · 열 59)</code><br><code>27 test("a sent attempt with an unknown result is never sent twice", L27 · 열 67)</code><br><code>36 test("failed preflight or unavailable API blocks a fresh submit", L36 · 열 67)</code> | — | — | — |
| [batch07-cross-review-policy.test.mjs:6](../../../../scripts/batch07-cross-review-policy.test.mjs#L6) · 열 53 <code>test&#91;1&#93;()</code> | <code>7 assert.equal(crossReviewAction({existingRun: {runId: "plain_existing"}, preflightPassed: true, apiReady: true}), "READ_EXISTING")</code><br><code>7 crossReviewAction({existingRun: {runId: "plain_existing"}, preflightPassed: true, apiReady: true})</code> | — | — | — |
| [batch07-cross-review-policy.test.mjs:10](../../../../scripts/batch07-cross-review-policy.test.mjs#L10) · 열 63 <code>test&#91;1&#93;()</code> | <code>12 assert.equal(crossReviewAction({requestState, preflightPassed: true, apiReady: true}), "LOOKUP_ONLY")</code><br><code>12 crossReviewAction({requestState, preflightPassed: true, apiReady: true})</code> | — | — | <code>11 ForOf const requestState of &#91;"SENT", "UNKNOWN", "ACK_PENDING"&#93;</code> |
| [batch07-cross-review-policy.test.mjs:16](../../../../scripts/batch07-cross-review-policy.test.mjs#L16) · 열 59 <code>async test&#91;1&#93;()</code><br><code>process.env.B07_CANDIDATE_ROOT</code> | <code>18 assert.ok(candidateRoot, "test must inspect the isolated candidate copy")</code><br><code>19 server ← await readFile(&#96;${candidateRoot}/src/server.js&#96;, "utf8")</code><br><code>20 server.includes('app.post("/api/plain-worker-loop/tab-preflight"')</code><br><code>21 server.includes('app.post("/api/plain-worker-loop/:runId/cross-review"')</code><br><code>22 server.includes('app.get("/api/plain-worker-loop/:runId/cross-review-source"')</code><br><code>23 server.includes("readPlainCrossReviewSource")</code><br><code>24 assert.equal(crossReviewAction({preflightPassed: true, apiReady}), (apiReady ? "SUBMIT_ONCE" : "BLOCK_API_NOT_READY"))</code><br><code>24 crossReviewAction({preflightPassed: true, apiReady})</code> | — | <code>17 candidateRoot = process.env.B07_CANDIDATE_ROOT</code><br><code>20 apiReady = (((server.includes('app.post("/api/plain-worker-loop/tab-preflight"') &amp;&amp; server.includes('app.post("/api/plain-worker-loop/:runId/cross-review"')) &amp;&amp; server.includes('app.get("/api/plain-worker-loop/:runId/cross-review-source"')) &amp;&amp; server.includes("readPlainCrossReviewSource"))</code> | — |
| [batch07-cross-review-policy.test.mjs:27](../../../../scripts/batch07-cross-review-policy.test.mjs#L27) · 열 67 <code>test&#91;1&#93;()</code> | <code>29 first ← crossReviewAction({requestState: "NOT_SENT", preflightPassed: true, apiReady: true})</code><br><code>31 afterUnknown ← crossReviewAction({requestState: "UNKNOWN", preflightPassed: true, apiReady: true})</code><br><code>32 assert.equal(afterUnknown, "LOOKUP_ONLY")</code><br><code>33 assert.equal(sends, 1)</code> | — | <code>28 sends = 0</code><br><code>30 sends++</code> | <code>30 if (first === "SUBMIT_ONCE")</code> |
| [batch07-cross-review-policy.test.mjs:36](../../../../scripts/batch07-cross-review-policy.test.mjs#L36) · 열 67 <code>test&#91;1&#93;()</code> | <code>37 assert.equal(crossReviewAction({preflightPassed: false, apiReady: true}), "BLOCK_PREFLIGHT")</code><br><code>37 crossReviewAction({preflightPassed: false, apiReady: true})</code><br><code>38 assert.equal(crossReviewAction({preflightPassed: true, apiReady: false}), "BLOCK_API_NOT_READY")</code><br><code>38 crossReviewAction({preflightPassed: true, apiReady: false})</code> | — | — | — |
