---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/domain/query-recovery-proof.js

[모듈 색인](../../README.md) · [소스](../../../../../src/domain/query-recovery-proof.js)


[구현](../../../../../src/domain/query-recovery-proof.js) · <code>SHA-256 b9c970a2ec2e2455f82fe54e5601a46b3625e6f787461aa7d403382afd187abe</code>

**외부 공개 이름** <code>sentPrefix</code><br><code>matchesQueryRecovery</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → approvals.some&#91;0&#93;@22.33</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [src/orchestration/plain-sequential-query.js](../orchestration/plain-sequential-query.js.md) | 11 | <code>import { sentPrefix }</code> |
| [src/orchestration/query-response-receipt.js](../orchestration/query-response-receipt.js.md) | 1 | <code>import { matchesQueryRecovery }</code> |
| [src/runtime/web/delivery-inspection.js](../runtime/web/delivery-inspection.js.md) | 1 | <code>import { matchesQueryRecovery }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [query-recovery-proof.js:1](../../../../../src/domain/query-recovery-proof.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [query-recovery-proof.js:4](../../../../../src/domain/query-recovery-proof.js#L4) · 열 8 <code>sentPrefix(wire)</code> | <code>7 Buffer.byteLength((prefix + ch))</code> | <code>10 prefix</code> | <code>5 prefix = ""</code><br><code>8 prefix += ch</code> | <code>6 ForOf const ch of wire</code><br><code>7 if (Buffer.byteLength((prefix + ch)) &gt; 64) → Break</code> |
| [query-recovery-proof.js:14](../../../../../src/domain/query-recovery-proof.js#L14) · 열 8 <code>matchesQueryRecovery(response, submitted, sha256, bytes, approvals = &#91;&#93;)</code> | <code>22 approvals.some(L22 · 열 33)</code><br><code>28 approvals.some(L28 · 열 75)</code> | <code>17 false</code><br><code>26 false</code><br><code>34 false</code><br><code>36 ((observed.id === submitted.id) &amp;&amp; (proof.identityVerifiedBy === "PROVIDER_STABLE_ID_AND_PROMPT"))</code><br><code>38 false</code><br><code>39 ((submitted.contentScriptInstanceId === documentId) ? ((observed.id === submitted.id) &amp;&amp; (proof.identityVerifiedBy === "SAME_DOCUMENT_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT")) : (proof.identityVerifiedBy === "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT"))</code> | <code>15 proof = response?.evidence</code><br><code>18 observed = proof?.userMessageIdentity</code><br><code>19 documentId = response?.binding?.documentId</code><br><code>20 fp = proof?.promptFingerprint</code><br><code>21 reused = (proof?.promptBodySource === "APPROVED_TURN_DOM")</code><br><code>27 approved = (reused &#124;&#124; ((((submitted?.provider === "CHATGPT_WEB") &amp;&amp; (submitted.kind === "PROVIDER_STABLE")) &amp;&amp; (proof?.promptBodySource === "PROVIDER_USER_COPY")) &amp;&amp; approvals.some(L28 · 열 75)))</code> | <code>17 if (proof?.promptBodySource === "USER_MESSAGE_PREFIX") → Return</code><br><code>22 if (reused &amp;&amp; !approvals.some(a=&gt;a.anchor &amp;&amp; a.reviewId===proof.promptApproval?.reviewId &amp;&amp; a.scope===proof.promptApproval.scope &amp;&amp; submitted?.kind==="PROVIDER_STABLE" &amp;&amp; submitted.provider==="CHATGPT_WEB" &amp;&amp; a.anchor.userId===submitted.id &amp;&amp; a.anchor.assistantId===proof.assistantMessageId &amp;&amp; a.anchor.route===createHash("sha256").update(response.binding?.conversationUrl ?? "").digest("hex") &amp;&amp; a.anchor.body.sha256===fp?.sha256 &amp;&amp; a.anchor.body.utf8Bytes===fp?.utf8Bytes)) → Return</code><br><code>30 if ((((((((((!submitted?.provider &#124;&#124; !submitted.id) &#124;&#124; !documentId) &#124;&#124; !observed?.id) &#124;&#124; (observed.provider !== submitted.provider)) &#124;&#124; (observed.kind !== submitted.kind)) &#124;&#124; (observed.contentScriptInstanceId !== documentId)) &#124;&#124; (observed.id !== proof.userMessageId)) &#124;&#124; !proof.assistantMessageId) &#124;&#124; (proof.assistantMessageId === observed.id)) &#124;&#124; (!approved &amp;&amp; ((fp?.sha256 !== sha256) &#124;&#124; (fp?.utf8Bytes !== bytes)))) → Return</code><br><code>35 if (submitted.kind === "PROVIDER_STABLE") → Return</code><br><code>38 if ((submitted.kind !== "DOCUMENT_LOCAL") &#124;&#124; (submitted.matchPolicy !== "EXACT_PROMPT_UNIQUE_PAIR")) → Return</code> |
| [query-recovery-proof.js:22](../../../../../src/domain/query-recovery-proof.js#L22) · 열 33 <code>approvals.some&#91;0&#93;(a)</code><br>↳ <code>matchesQueryRecovery L14 · 열 8</code> | <code>25 createHash("sha256").update((response.binding?.conversationUrl ?? "")).digest("hex")</code> | <code>(((((((((a.anchor &amp;&amp; (a.reviewId === proof.promptApproval?.reviewId)) &amp;&amp; (a.scope === proof.promptApproval.scope)) &amp;&amp; (submitted?.kind === "PROVIDER_STABLE")) &amp;&amp; (submitted.provider === "CHATGPT_WEB")) &amp;&amp; (a.anchor.userId === submitted.id)) &amp;&amp; (a.anchor.assistantId === proof.assistantMessageId)) &amp;&amp; (a.anchor.route === createHash("sha256").update((response.binding?.conversationUrl ?? "")).digest("hex"))) &amp;&amp; (a.anchor.body.sha256 === fp?.sha256)) &amp;&amp; (a.anchor.body.utf8Bytes === fp?.utf8Bytes))</code> | — | — |
| [query-recovery-proof.js:28](../../../../../src/domain/query-recovery-proof.js#L28) · 열 75 <code>approvals.some&#91;0&#93;(a)</code><br>↳ <code>matchesQueryRecovery L14 · 열 8</code> | — | <code>(((a.reviewId === proof.promptApproval?.reviewId) &amp;&amp; (a.sha256 === fp?.sha256)) &amp;&amp; (a.utf8Bytes === fp?.utf8Bytes))</code> | — | — |
