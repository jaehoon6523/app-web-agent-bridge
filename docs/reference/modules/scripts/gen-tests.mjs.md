---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# scripts/gen-tests.mjs

[모듈 색인](../README.md) · [소스](../../../../scripts/gen-tests.mjs)


[구현](../../../../scripts/gen-tests.mjs) · <code>SHA-256 e49cbcaea6c89b797e98ec975fda76ac7c86d7e295827ec0ea8936db72d97044</code>


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 2 | <code>node:fs</code> | <code>import { readFileSync, writeFileSync }</code> | <code>readFileSync → module L1 · 열 1</code><br><code>writeFileSync → module L1 · 열 1</code> |
| 3 | <code>node:path</code> | <code>import { resolve, basename }</code> | <code>resolve → module L1 · 열 1</code><br><code>basename → module L1 · 열 1</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [gen-tests.mjs:1](../../../../scripts/gen-tests.mjs#L1) · 열 1 <code>module</code> | <code>7 console.error("Usage: node scripts/gen-tests.mjs &lt;spec.json&gt; &lt;setups.js&gt; &lt;out.test.js&gt;")</code><br><code>8 process.exit(1)</code><br><code>11 spec ← JSON.parse(readFileSync(resolve(specPath), "utf8"))</code><br><code>11 readFileSync(resolve(specPath), "utf8")</code><br><code>11 resolve(specPath)</code><br><code>12 setupsFilename ← basename(setupsPath)</code><br><code>13 outFile ← resolve(outPath)</code><br><code>16 outFile.endsWith(".discovery.js")</code><br><code>17 outFile.replace(/(?:\.(?:gen\.)?test)?\.js$/, "")</code><br><code>19 console.log(("Discovery mode: output -&gt; " + finalOutPath))</code><br><code>23 basename(specPath)</code><br><code>29 JSON.stringify(spec, null, 2)</code><br><code>75 JSON.stringify(testId)</code><br><code>76 JSON.stringify(t.transitionId)</code><br><code>77 JSON.stringify(testId)</code><br><code>80 JSON.stringify(setupId)</code><br><code>82 JSON.stringify(testId)</code><br><code>85 JSON.stringify(testId)</code><br><code>92 JSON.stringify(testId)</code><br><code>93 JSON.stringify(t.transitionId)</code><br><code>94 JSON.stringify(testId)</code><br><code>94 JSON.stringify(setupId)</code><br><code>99 (spec.retiredTransitions ?? &#91;&#93;).map(L99 · 열 59).join("\n")</code><br><code>100 writeFileSync(finalOutPath, (((header + body) + footer).trimEnd() + "\n"))</code><br><code>100 ((header + body) + footer).trimEnd()</code><br><code>101 console.log("Generated:", finalOutPath)</code><br><code>102 console.log("Transitions:", spec.transitions.length, "(retired:", (spec.retiredTransitions ?? &#91;&#93;).length, ")")</code> | — | <code>&#91;, , specPath, setupsPath, outPath&#93; = process.argv</code><br><code>spec = JSON.parse(readFileSync(resolve(specPath), "utf8"))</code><br><code>setupsFilename = basename(setupsPath)</code><br><code>outFile = resolve(outPath)</code><br><code>finalOutPath = outFile</code><br><code>17 finalOutPath = (outFile.replace(/(?:\.(?:gen\.)?test)?\.js$/, "") + ".discovery.js")</code><br><code>header = TemplateLiteral@22(basename(specPath), setupsFilename, JSON.stringify(spec, null, 2))</code><br><code>body = "\n// ── generated tests ──\n"</code><br><code>testId = &#96;T-${spec.boundaryId}-${t.transitionId}&#96;</code><br><code>setupId = (t.setupId ?? t.transitionId)</code><br><code>isDiscovery = (t.expected.discovery &amp;&amp; ((t.expected.errorMessage === undefined) &#124;&#124; (t.expected.errorMessage === null)))</code><br><code>74 body += TemplateLiteral@74(JSON.stringify(testId), JSON.stringify(t.transitionId), JSON.stringify(testId), JSON.stringify(setupId), JSON.stringify(testId), JSON.stringify(testId))</code><br><code>91 body += &#96; test(${JSON.stringify(testId)}, async (t) =&gt; { const spec = specOf(${JSON.stringify(t.transitionId)}); return checkTransition(t, spec, ${JSON.stringify(testId)}, async () =&gt; await setups&#91;${JSON.stringify(setupId)}&#93;(t, spec)); }); &#96;</code><br><code>footer = (("\n" + (spec.retiredTransitions ?? &#91;&#93;).map(L99 · 열 59).join("\n")) + "\n")</code> | <code>6 if ((!specPath &#124;&#124; !setupsPath) &#124;&#124; !outPath)</code><br><code>15 if (spec.status === "DISCOVERY")</code><br><code>16 if !outFile.endsWith(".discovery.js")</code><br><code>69 ForOf const t of spec.transitions</code><br><code>73 if isDiscovery</code> |
| [gen-tests.mjs:99](../../../../scripts/gen-tests.mjs#L99) · 열 59 <code>&#91;0&#93;(rt)</code> | — | <code>&#96;// RETIRED: ${rt.transitionId} — ${rt.reason}&#96;</code> | — | — |
