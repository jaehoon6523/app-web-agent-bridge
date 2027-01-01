---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# provider-sdk/conformance-tests/nova/nova-web/index.js

[모듈 색인](../../../../README.md) · [소스](../../../../../../../provider-sdk/conformance-tests/nova/nova-web/index.js)


[구현](../../../../../../../provider-sdk/conformance-tests/nova/nova-web/index.js) · <code>SHA-256 d3da575bba29f8348d3a933ea716fe8c950bac33f8e561625144eaab7cc4a3bb</code>


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [index.js:1](../../../../../../../provider-sdk/conformance-tests/nova/nova-web/index.js#L1) · 열 1 <code>module</code> | <code>2 L2 · 열 2(globalThis)</code> | — | — | — |
| [index.js:2](../../../../../../../provider-sdk/conformance-tests/nova/nova-web/index.js#L2) · 열 2 <code>&#91;-1&#93;(root)</code> | <code>4 new Error("Build the provider before loading it")</code><br><code>5 page ← root.buildProviderPage(spec, root.document)</code><br><code>6 root.ProviderSDK.register(spec, page, root.WebBridgeResponseText, root.WebBridgePageProviders)</code> | <code>throw 4 new Error("Build the provider before loading it")</code> | <code>3 spec = null</code> | <code>4 if !spec → Throw</code> |
