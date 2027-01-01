---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# src/evidence/artifact-store.js

[모듈 색인](../../README.md) · [소스](../../../../../src/evidence/artifact-store.js)


[구현](../../../../../src/evidence/artifact-store.js) · <code>SHA-256 5279c59baa06c6680a005af571f98daef3d61834715bf9d2e8852015e489bf8b</code>

**외부 공개 이름** <code>ArtifactStoreError</code><br><code>ArtifactStore</code>


| 행 | 클래스 | 상위 타입 | 멤버 |
|---|---|---|---|
| 6 | <code>ArtifactStoreError</code> | <code>Error</code> | <code>constructor</code> |
| 25 | <code>ArtifactStore</code> | <code>—</code> | <code>constructor</code><br><code>put</code><br><code>read</code><br><code>verify</code><br><code>putPrivateResponse</code><br><code>readPrivateResponse</code><br><code>removePrivateResponseIfUnreferenced</code><br><code>removeIfUnreferenced</code> |


| 행 | 대상 | 참조 선언 | 로컬 이름 → 참조 범위 |
|---|---|---|---|
| 1 | <code>node:fs</code> | <code>import fs</code> | <code>fs → ArtifactStore.constructor L26 · 열 14, ArtifactStore.put L34 · 열 6, ArtifactStore.read L64 · 열 7, ArtifactStore.removeIfUnreferenced L96 · 열 23</code> |
| 2 | <code>node:path</code> | <code>import path</code> | <code>path → ArtifactStore.constructor L26 · 열 14, ArtifactStore.put L34 · 열 6, ArtifactStore.read L64 · 열 7, ArtifactStore.removeIfUnreferenced L96 · 열 23</code> |
| 3 | <code>node:crypto</code> | <code>import { createHash }</code> | <code>createHash → digest L21 · 열 1</code> |
| 4 | [src/evidence/private-response-store.js](private-response-store.js.md) | <code>import { putPrivateResponse, readPrivateResponse, removePrivateResponseIfUnreferenced }</code> | <code>putPrivateResponse → module L1 · 열 1, ArtifactStore.putPrivateResponse L89 · 열 21</code><br><code>readPrivateResponse → module L1 · 열 1, ArtifactStore.readPrivateResponse L90 · 열 22</code><br><code>removePrivateResponseIfUnreferenced → module L1 · 열 1, ArtifactStore.removePrivateResponseIfUnreferenced L91 · 열 38</code> |


| 참조 모듈 | 행 | 결합 방식 |
|---|---|---|
| [scripts/e2e/helpers/review.mjs](../../scripts/e2e/helpers/review.mjs.md) | 9 | <code>import { ArtifactStore }</code> |
| [scripts/plain-role-loop.mjs](../../scripts/plain-role-loop.mjs.md) | 7 | <code>import { ArtifactStore }</code> |
| [src/orchestration/plain-worker-loop.js](../orchestration/plain-worker-loop.js.md) | 4 | <code>import { ArtifactStore }</code> |
| [src/orchestration/selector-repair.js](../orchestration/selector-repair.js.md) | 5 | <code>import { ArtifactStore }</code> |
| [src/runtime/live-discussion-runtime.js](../runtime/live-discussion-runtime.js.md) | 5 | <code>import { ArtifactStore }</code> |
| [tests/helpers/async-boundary-regressions.js](../../tests/helpers/async-boundary-regressions.js.md) | 10 | <code>import {ArtifactStore}</code> |
| [tests/helpers/audit-fixtures.js](../../tests/helpers/audit-fixtures.js.md) | 5 | <code>import { ArtifactStore }</code> |


| 선언 위치 · 입력 · 상위 범위 · 참조 필드 | 호출 · 인수 · 결과 바인딩 | 반환 · 예외 | 초기값 · 대입 · 갱신 | 분기 · 반복 · 포착 |
|---|---|---|---|---|
| [artifact-store.js:1](../../../../../src/evidence/artifact-store.js#L1) · 열 1 <code>module</code> | — | — | — | — |
| [artifact-store.js:7](../../../../../src/evidence/artifact-store.js#L7) · 열 14 <code>ArtifactStoreError.constructor(message, code = "ARTIFACT_STORE_ERROR")</code> | <code>8 super(message)</code> | — | <code>9 this.name = "ArtifactStoreError"</code><br><code>10 this.code = code</code> | — |
| [artifact-store.js:14](../../../../../src/evidence/artifact-store.js#L14) · 열 1 <code>contentBuffer(content)</code> | <code>15 Buffer.isBuffer(content)</code><br><code>16 Buffer.from(content, "utf8")</code><br><code>17 Buffer.from(content)</code><br><code>18 new TypeError("Artifact content must be a string, Buffer, or Uint8Array.")</code> | <code>15 content</code><br><code>16 Buffer.from(content, "utf8")</code><br><code>17 Buffer.from(content)</code><br><code>throw 18 new TypeError("Artifact content must be a string, Buffer, or Uint8Array.")</code> | — | <code>15 if Buffer.isBuffer(content) → Return</code><br><code>16 if (typeof content === "string") → Return</code><br><code>17 if (content instanceof Uint8Array) → Return</code> |
| [artifact-store.js:21](../../../../../src/evidence/artifact-store.js#L21) · 열 1 <code>digest(buffer)</code> | <code>22 createHash("sha256").update(buffer).digest("hex")</code> | <code>22 createHash("sha256").update(buffer).digest("hex")</code> | — | — |
| [artifact-store.js:26](../../../../../src/evidence/artifact-store.js#L26) · 열 14 <code>ArtifactStore.constructor(rootDirectory)</code> | <code>27 rootDirectory.trim()</code><br><code>28 new TypeError("ArtifactStore rootDirectory must be a non-empty string.")</code><br><code>30 path.resolve(rootDirectory)</code><br><code>31 fs.mkdirSync(this.rootDirectory, {recursive: true})</code> | <code>throw 28 new TypeError("ArtifactStore rootDirectory must be a non-empty string.")</code> | <code>30 this.rootDirectory = path.resolve(rootDirectory)</code> | <code>27 if ((typeof rootDirectory !== "string") &#124;&#124; (rootDirectory.trim() === "")) → Throw</code> |
| [artifact-store.js:34](../../../../../src/evidence/artifact-store.js#L34) · 열 6 <code>ArtifactStore.put(content, { mimeType = "application/octet-stream", redacted = false } = {})</code> | <code>35 mimeType.trim()</code><br><code>36 new TypeError("mimeType must be a non-empty string.")</code><br><code>38 new TypeError("redacted must be a boolean.")</code><br><code>39 buffer ← contentBuffer(content)</code><br><code>40 sha256 ← digest(buffer)</code><br><code>41 artifactPath ← path.join(this.rootDirectory, sha256)</code><br><code>44 fs.writeFileSync(artifactPath, buffer, {flag: "wx"})</code><br><code>47 existing ← fs.readFileSync(artifactPath)</code><br><code>48 digest(existing)</code><br><code>48 existing.equals(buffer)</code><br><code>49 new ArtifactStoreError(&#96;Existing artifact ${sha256} does not match its content address.&#96;, "ARTIFACT_HASH_MISMATCH")</code><br><code>56 Object.freeze({sha256: &#96;sha256:${sha256}&#96;, size: buffer.byteLength, mimeType, redacted})</code> | <code>56 Object.freeze({sha256: &#96;sha256:${sha256}&#96;, size: buffer.byteLength, mimeType, redacted})</code><br><code>throw 36 new TypeError("mimeType must be a non-empty string.")</code><br><code>throw 38 new TypeError("redacted must be a boolean.")</code><br><code>throw 46 error</code><br><code>throw 49 new ArtifactStoreError(&#96;Existing artifact ${sha256} does not match its content address.&#96;, "ARTIFACT_HASH_MISMATCH")</code> | — | <code>35 if ((typeof mimeType !== "string") &#124;&#124; (mimeType.trim() === "")) → Throw</code><br><code>38 if (typeof redacted !== "boolean") → Throw</code><br><code>45 Catch error</code><br><code>46 if (error?.code !== "EEXIST") → Throw</code><br><code>48 if ((digest(existing) !== sha256) &#124;&#124; !existing.equals(buffer)) → Throw</code> |
| [artifact-store.js:64](../../../../../src/evidence/artifact-store.js#L64) · 열 7 <code>ArtifactStore.read(sha256)</code> | <code>65 match ← /^sha256:(&#91;0-9a-f&#93;{64})$/u.exec(sha256)</code><br><code>66 new TypeError("sha256 must be a sha256:&lt;64 lowercase hex&gt; digest.")</code><br><code>67 artifactPath ← path.join(this.rootDirectory, match&#91;1&#93;)</code><br><code>70 fs.readFileSync(artifactPath)</code><br><code>73 new ArtifactStoreError(&#96;Artifact ${sha256} does not exist.&#96;, "ARTIFACT_NOT_FOUND")</code><br><code>77 digest(content)</code><br><code>78 new ArtifactStoreError(&#96;Artifact ${sha256} failed verification.&#96;, "ARTIFACT_HASH_MISMATCH")</code> | <code>80 content</code><br><code>throw 66 new TypeError("sha256 must be a sha256:&lt;64 lowercase hex&gt; digest.")</code><br><code>throw 73 new ArtifactStoreError(&#96;Artifact ${sha256} does not exist.&#96;, "ARTIFACT_NOT_FOUND")</code><br><code>throw 75 error</code><br><code>throw 78 new ArtifactStoreError(&#96;Artifact ${sha256} failed verification.&#96;, "ARTIFACT_HASH_MISMATCH")</code> | <code>70 content = fs.readFileSync(artifactPath)</code> | <code>66 if !match → Throw</code><br><code>71 Catch error</code><br><code>72 if (error?.code === "ENOENT") → Throw</code><br><code>77 if (digest(content) !== match&#91;1&#93;) → Throw</code> |
| [artifact-store.js:83](../../../../../src/evidence/artifact-store.js#L83) · 열 9 <code>ArtifactStore.verify(sha256)</code> | <code>84 this.read(sha256)</code> | <code>85 true</code> | — | — |
| [artifact-store.js:89](../../../../../src/evidence/artifact-store.js#L89) · 열 21 <code>ArtifactStore.putPrivateResponse(record)</code> | <code>89 putPrivateResponse(this.rootDirectory, record)</code> | <code>89 putPrivateResponse(this.rootDirectory, record)</code> | — | — |
| [artifact-store.js:90](../../../../../src/evidence/artifact-store.js#L90) · 열 22 <code>ArtifactStore.readPrivateResponse(ref)</code> | <code>90 readPrivateResponse(this.rootDirectory, ref)</code> | <code>90 readPrivateResponse(this.rootDirectory, ref)</code> | — | — |
| [artifact-store.js:91](../../../../../src/evidence/artifact-store.js#L91) · 열 38 <code>ArtifactStore.removePrivateResponseIfUnreferenced(sha256, referenced = new Set())</code> | <code>91 new Set()</code><br><code>92 removePrivateResponseIfUnreferenced(this.rootDirectory, sha256, referenced)</code> | <code>92 removePrivateResponseIfUnreferenced(this.rootDirectory, sha256, referenced)</code> | — | — |
| [artifact-store.js:96](../../../../../src/evidence/artifact-store.js#L96) · 열 23 <code>ArtifactStore.removeIfUnreferenced(sha256, referenced = new Set())</code> | <code>96 new Set()</code><br><code>97 /^sha256:&#91;0-9a-f&#93;{64}$/u.test(sha256)</code><br><code>97 new TypeError("sha256 must be a sha256:&lt;64 lowercase hex&gt; digest.")</code><br><code>98 referenced.has(sha256)</code><br><code>99 artifactPath ← path.join(this.rootDirectory, sha256.slice("sha256:".length))</code><br><code>99 sha256.slice("sha256:".length)</code><br><code>101 fs.unlinkSync(artifactPath)</code> | <code>98 false</code><br><code>102 true</code><br><code>104 false</code><br><code>throw 97 new TypeError("sha256 must be a sha256:&lt;64 lowercase hex&gt; digest.")</code><br><code>throw 105 error</code> | — | <code>97 if !/^sha256:&#91;0-9a-f&#93;{64}$/u.test(sha256) → Throw</code><br><code>98 if referenced.has(sha256) → Return</code><br><code>103 Catch error</code><br><code>104 if (error?.code === "ENOENT") → Return</code> |
