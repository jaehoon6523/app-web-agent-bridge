# 문서와 계약 검사

저장소 루트에서 작업한다. 의존성 설치 후 아래 명령을 실행한다.

~~~powershell
node docs/bridge-implementation/check-docs.cjs
npm install --prefix .bridge-doc-tools --no-audit --no-fund @asyncapi/parser@3.4.0 @stoplight/spectral-cli@6.15.0
& .bridge-doc-tools/node_modules/.bin/spectral.cmd lint -r docs/bridge-implementation/spectral.yaml --fail-severity error docs/contracts/openapi.yaml
$asyncApiParser = node -p 'require("node:url").pathToFileURL(require.resolve("./.bridge-doc-tools/node_modules/@asyncapi/parser")).href'
node docs/bridge-implementation/check-asyncapi.mjs $asyncApiParser
npx --yes @redocly/cli@1.34.5 bundle docs/contracts/openapi.yaml --output .bridge-openapi.bundle.json
npx --yes @redocly/cli@1.34.5 build-docs docs/contracts/openapi.yaml --output docs/contracts/http.html
python -m pip install -r docs/bridge-implementation/requirements.txt
python -m mkdocs build -f mkdocs.bridge.yml
~~~

문서 검사는 저장소 파일과 앵커, 413개 모듈의 소스, 함수 집계, JSON Schema 컴파일을 검사한다. 등록 경로의 조건과 실제 HTTP·ACK 실행은 [검증 원장](../reference/verification.md#verification-ledger)을 확인한다.

[OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0.html) · [AsyncAPI 2.6](https://www.asyncapi.com/docs/reference/specification/v2.6.0) · [Diátaxis](https://diataxis.fr/) · [arc42](https://arc42.org/overview).
