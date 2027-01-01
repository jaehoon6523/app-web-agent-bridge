# 웹 Provider 구현 가이드 · SDK 0.2

이 규격은 LLM이 사이트별 Page를 직접 작성할 때 쓰는 일반 텍스트 프로필이다. 기존 Bridge의 모든 동작을 기술하는 문서가 아니다. 계약의 기준은 provider-contract.ts, 등록 검사는 page-sdk.js, 행동 검사는 conformance-tests/run.mjs다. 브라우저에는 Page만 둔다. 서버에 DOM 객체를 전달하지 않는다.

## 1. 작성과 등록
provider-template을 복사한다. provider.spec.json에 고유한 대문자 ID(예 DEMO_WEB), HTTPS 시작 주소, 대화 경로 접두어와 기능을 선언한다. page-provider.js에서 buildProviderPage(spec, doc)를 구현한다. 결과는 provider와 rootUrl 및 열거 가능한 자체 메서드를 가진 객체다. 인스턴스의 prototype이나 this 바인딩에 의존하지 않는다.

build.mjs가 선언을 index.js에 삽입한다. 번들을 로드하면 ProviderSDK.register가 선언과 구현을 비교하고 공통 도구를 주입해 WebBridgePageProviders.register를 호출한다. 빌드만으로는 동작 검사를 하지 않는다.

신규 서버 Provider 연결은 별도 작업이다. 기존 ChatGPT·Claude Page는 `src/domain/approved-web-providers.js`를 선언 원장으로 사용한다. `npm run providers:sync`는 extension classic-script용 SDK와 provider definitions를 생성하며, manifest는 `page-sdk.js`와 `provider-definitions.js`를 registry와 실제 Page보다 먼저 로드한다. 두 Page는 `ProviderSDK.register`로 동일한 18개 필수 메서드·선택 capability·공통 `utf8Fingerprint`/`receivedDiff`를 검사한 뒤 registry에 등록한다. 일곱 workflow 전용 hook은 Page 고유 기능으로 별도 유지한다.

실제 ChatGPT·Claude 통합 검증은 `tests/web-page-provider-registry.test.js`가 합성 DOM 의존성과 함께 양쪽 실제 Page 소스를 SDK 경로로 실행한다. 이는 등록 계약을 검증하지만 라이브 사이트의 DOM 버전이나 운영 Delivery를 증명하지 않는다. 제품 URL 문법은 ChatGPT `/c/`와 `/uc/`, Claude `/new`와 `/chat/{id}`를 보존한다. `workflow-evidence/provider-sdk-validation/contract-comparison.json`은 기존 18개 method 대조 자료와 통합/검증 상태를 함께 기록한다.

## 2. 필수 행동 18개
정확한 객체 필드는 provider-contract.ts를 따른다. 빈 결과와 관측 실패를 구분한다. 아래 오류는 SDK의 권장 계약이며 기존 두 사이트가 모두 같은 코드를 반환한다고 가정하지 않는다.

|메서드와 입력|출력과 효과|거절·부재|
|---|---|---|
|matches(value)|지원 URL이면 boolean true|잘못된 값은 false|
|canonicalizeUrl(value)|정규 주소 문자열|범위 밖은 null|
|conversationIdFromUrl(value)|대화 ID 문자열|시작 페이지·오류는 null|
|assertContract()|정적 설정 검사 후 true|빈 설정 TEMPLATE_INCOMPLETE|
|identifyPage()|지원 문서의 Identity|다른 사이트는 null|
|readConversationIdentity()|현재 provider, 주소, ID, 제목을 다시 읽음|대화 미확정 필드는 null, 이전 값 재사용 금지|
|detectAuthentication()|로그인 필요 시 SESSION_AUTH_REQUIRED|로그인 요구 신호 없으면 null, 모호하면 UI_CONTRACT_CHANGED|
|detectComposer()|present, empty, element|없으면 false, null, null. 중복은 UI_CONTRACT_CHANGED|
|findSendControl()|state로 활성·비활성 구분|없으면 UNKNOWN, 중복 거부|
|submitPrompt(text, signal, context)|Promise<void>, 입력 후 전송 시도 1회|ABORTED, PAGE_NOT_READY, COMPOSER_UNAVAILABLE 또는 5절|
|readMessages()|시간순 Message 배열, index는 0부터|없으면 빈 배열, 불명확한 역할은 UI_CONTRACT_CHANGED|
|detectGeneration()|생성 중이면 true|판별 불가를 종료로 처리 금지|
|cancelGeneration()|중지 클릭 시 true|버튼 부재·비활성은 false, 중복 거부|
|extractAssistantResponse(element)|응답 본문 문자열|빈 문자열은 완료 근거가 아님, 다른 역할 입력 금지|
|inspectPageState(options?)|Inspection, 진단은 요청 시만|인증 요구나 UI 불일치를 READY로 보고 금지|
|evidence()|진단 레코드 사본|없으면 빈 객체, 비밀·본문 제외|
|resetEvidence()|void, 진단만 초기화|메시지 ID와 대화 유지|
|mutationRoot()|관찰할 Element|없으면 null, 무관한 문서 대체 금지|

## 3. 선택 기능 네 가지
- reviewAttachments는 supportsReviewAttachments가 정확히 true일 때만 켠다. 미지원 시 입력 전에 WEB_ATTACHMENT_PROVIDER_UNSUPPORTED. Bridge 검토 첨부에 한정한다.
- messageIdentity는 document-scoped 또는 provider-stable이면 identifyMessage(container, selectedId?) 필수다. 반환은 id, kind, source다. DOCUMENT_LOCAL은 문서 교체 시 폐기한다. PROVIDER_STABLE은 실제 서비스의 지속 ID 근거가 있어야 한다. fallback-allowed라면 훅을 생략할 수 있으며 복구 동일성을 추정하지 않는다.
- assistantCompletion이 required면 같은 이름의 훅이 필수다. optional이면 공통 완료 판정에 맡긴다. 이 fixture는 완료 응답에 GENERATION_ENDED 또는 COMPLETED만 받는다.
- responseAccess가 dom-only면 readResponseAccess를 생략한다. custom-or-dom-fallback은 훅이 없으면 DOM 본문을 사용한다. 구현 시 메시지와 요청 문맥을 받아 text와 accessMethod를 반환한다.

## 4. URL 규칙

선언형 ID 규칙을 쓰려면 provider.spec.json에 다음과 같은 필드를 추가한다.

```json
{"idGrammar":{"alphabet":"abc0123456789","first":"abc","minLength":2,"maxLength":12}}
```

alphabet과 first는 허용 문자 자체를 나열한다. 영문 대소문자, 숫자, 밑줄과 하이픈을 쓸 수 있다. first를 생략하면 모든 허용 문자로 시작할 수 있다. 길이는 1~2048 범위의 정수이며 양 끝값을 포함한다. query와 fragment는 제거하고 경로 끝 슬래시, 인코딩된 ID 및 다른 origin은 거절한다.

템플릿은 선언이 있으면 ProviderSDK.createConversationRoute(rootUrl, conversationPrefix, idGrammar)를 사용한다. 이 경로는 저장소의 SDK 빌드가 공통 Domain 함수를 번들에 포함한다. 제품 등록 시 같은 spec의 provider, rootUrl, conversationPrefix(등록 키 route), idGrammar를 사용하고 실행 권한과 복구 정책은 별도로 승인한다. 생성한 번들의 첫 줄에 있는 경로 선언과 승인된 Catalog가 다르면 동기화가 실패한다. 이 검사는 임의의 Page 구현이 규칙을 준수한다는 보증이 아니므로 실제 Page까지 대조한다.

이 템플릿은 단일 origin과 /chat/ 같은 단일 구간 접두어를 지원한다. URL 파서로 origin 전체를 비교하고 자격 정보, 추가 경로, 빈 ID를 거절한다. 질의·fragment를 제거한다. 시작 주소는 ID가 없다. 대화 주소는 영문·숫자·밑줄·하이픈 ID 하나만 허용한다. 서버와 확장 target의 canonicalize 및 conversationIdFromUrl 결과도 같아야 한다. 다른 URL 문법은 전용 검증 사례가 필요하다.

## 5. DOM 변경
사이트에 맞게 textarea 구현을 교체해도 된다. 연결·가시성·유일성을 확인한다. 기존 초안은 덮어쓰지 않는다. 입력 전과 클릭 직전에 signal 및 context.assertCanMutate()를 확인한다. guard 예외는 전파한다. 입력 이후 노드 교체, 값 변경, 버튼 비활성은 COMPOSER_OR_SEND_CONTROL_CHANGED로 거절한다. 클릭 직전 observe가 있으면 SEND_ATTEMPTED를 한 번 기록한다. 전송 여부 불명 시 자동 재클릭하지 않는다.

### 새 대화 순차 질의의 추가 조건

새 대화 준비 시 inspectPageState()는 빈 작성창 외에도 attachmentCount가 0이고 attachmentsPresent가 false임을 확인해야 한다. 첨부가 없는 서비스는 서비스 계약에 따라 이를 명시할 수 있다. 첨부 전송을 지원하지 않는다는 설정만으로 현재 화면의 첨부 부재를 추정하지 않는다. 확인할 수 없으면 null로 남기고 해당 경로 지원을 선언하지 않는다.

일부 서비스는 전송 후 작성창이 비면 전송 버튼을 비활성화한다. 작성창이 비어 있고 생성 중이 아님을 직접 확인한 경우 findSendControl()에서 CONFIRMED_EMPTY_COMPOSER를 반환한다. DISABLED와 UNKNOWN만으로는 공통 완료 검사를 통과하지 못한다. 이 상태는 assistantCompletion의 명시적 완료 근거를 대체하지 않는다. SDK 단일 후보 검사와 실제 순차 질의 통합 검사를 모두 실행한다.

## 6. 응답과 완료
제출 전 메시지 기준선을 확보한다. 역할별 본문에서 버튼·주변 UI를 제외한다. 공통 호출자는 이번 사용자 입력과 새 assistant의 순서 및 유일한 대응을 확인해야 한다. 단일 새 응답이나 로컬 attemptId만으로 귀속을 증명할 수 없다. 생성 종료와 본문 안정성, 필요한 완료 훅을 확인한다. 비동기 읽기 뒤 문서·공급자·대화·메시지를 다시 확인하고 불일치 시 결과를 버린다. 이 규칙 전체는 Page 단독 검사 범위를 넘는다. 저장·ACK는 Page 책임이 아니다.

## 7. 선언과 실제 소비
```json
{"reviewAttachments":false,"messageIdentity":"document-scoped","assistantCompletion":"optional","responseAccess":"dom-only"}
```
위 객체는 capabilities 값이다. extension/content.js의 일반 전송 경로(165–175), 직접 호출(273–275, 403–407)을 기준으로 등록 전에 WebBridgeResponseText.utf8Fingerprint와 receivedDiff를 모두 주입한다. 사이트별로 해시를 다시 작성하지 않는다. 반면 초안 정리·검사 경로(863–892)의 clearVerifiedComposerDraft, clearComposerDraft, inspectComposerFingerprint는 이 계약으로 보장되지 않는다. 별도 검증 전 해당 경로를 활성화하지 않는다.

## 8. 검증
저장소 루트에서 Node 22 이상으로 실행한다.
```sh
node provider-sdk/conformance-tests/run.mjs
node provider-sdk/conformance-tests/run.mjs provider-sdk/provider-template
node provider-sdk/conformance-tests/run.mjs demo-web
node provider-sdk/build.mjs demo-web demo-web.js
```
첫 명령은 검사기 자체의 정상·반례 검사다. 둘째는 TEMPLATE_INCOMPLETE로 종료 코드 1이어야 한다. 셋째는 후보가 종료 코드 0이어야 한다. 마지막은 새 파일만 생성한다. registry와 utilities가 Bridge인지 fixture인지 확인한다. 분리 배포본은 대역을 사용한다. Node vm은 보안 격리가 아니므로 신뢰하는 코드만 실행한다.

사이트별 DOM은 후보 경로 뒤에 별도 fixture 모듈 경로를 추가한다. export function fixture(spec)는 매번 독립 문서를 만들고 아래 항목을 제공한다. 검증기가 기대하는 값은 구현 결과를 읽어 만들지 말고 독립 명세에서 지정한다.

- expected는 conversationId, prompt, answer 문자열 객체다. URL은 origin + conversationPrefix + conversationId다. 서비스별 ID 문법을 적용한다.
- doc, input, context, state를 제공한다. state.clicks, attempts, guards는 실제 이벤트로 집계한다. 입력 시 state.onInput?.()을 호출한다.
- duplicateComposer()는 실제 선택자에 잡히는 두 번째 작성창을 추가한다. setGenerating(boolean)은 생성 중 신호를 켜고 끈다.
- seedHistory()는 이전 assistant 응답을 추가한다. 같은 문구여도 새 메시지는 새 ID여야 한다. documentKey()는 URL과 독립적인 문서별 비교 키를 반환한다.
- 선언과 같은 상태를 확인하려면 정상 후보 검사부터 먼저 통과시킨다. 별도 fixture 구현 예시는 conformance-tests/nova/scenario.mjs다. NOVA 원본 세 파일과 fixture.mjs는 독립 구현 제출물에서 복사했다.

```sh
node provider-sdk/conformance-tests/run.mjs provider-sdk/conformance-tests/nova/nova-web provider-sdk/conformance-tests/nova/scenario.mjs
node provider-sdk/conformance-tests/nova/mutations.mjs
```

검사 범위와 소유권

- submitPrompt의 이행은 클릭 시도까지다. 서비스 수락 여부와 실제 Turn 귀속은 호출자가 확인한다. inspectPageState는 현재 관측이며 SDK의 Inspection은 신규 구현용 최소 형태다. 기존 사이트의 모든 상태 필드를 대표하지 않는다.
- Page는 역할·본문·ID와 범위를 제공한다. 메시지에 provider를 생략할 수 있다. 명시하면 등록 ID와 같아야 한다. Runtime은 신뢰할 수 있는 문서와 Provider를 결합하고 비동기 읽기 뒤 다시 검증한다. 검사기의 합성 문서 키는 운영 보장이 아니다.
- assistantCompletion은 선택이어도 제공하면 함수여야 한다. 진단·초안·증거 수집용 clearVerifiedComposerDraft, clearComposerDraft, inspectComposerFingerprint, expandUserMessage, copyTarget, decisionNodes, responseDiagnostics는 별도 경로다. 사용처의 직접 호출과 fallback을 각각 확인하고 필요한 훅이 없으면 해당 경로 지원을 선언하지 않는다.

합격은 이 합성 사례에 한정한다. 첨부 성공, 실제 로그인, 복구, 지속 ID, 제품 E2E는 별도 검증한다.

## 9. 금지 패턴
공통 경로에 사이트 이름 분기를 추가하거나, 누락 메서드를 빈 함수로 채우거나, fixture 답을 반환하거나, 문서 내 순번을 영구 ID로 승격하지 않는다. 지원하지 않는 기능은 선언하지 않는다. 공통 Registry·guard·완료 검사를 우회하지 않는다.

## 10. 최소 실습
provider-template을 demo-web으로 복사한다. provider.spec.json의 provider만 DEMO_WEB으로 바꾼다. 가상 주소는 유지한다. page-provider.js의 selectors 선언을 아래로 교체한다.
```js
const selectors = {composer:"textarea",send:"button.send",stop:"button.stop",login:".login",messages:"[data-role]"};
```
8절의 후보 검사와 빌드를 실행한다. 이 실습은 가상 문서에서 동작한다. 실제 사이트에서는 본문 추출, 입력 이벤트, 종료 신호와 ID 출처를 직접 관측해 구현해야 한다.

### 기존 Page와 신규 후보의 공통 전송 검사

`node provider-sdk/conformance-tests/run.mjs --builtins`는 manifest 순서로 실제 Page를 로드한다.
후보 디렉터리와 fixture를 지정한 검사도 동일한 `exercise(spec,create)`를 실행한다.
DOM과 URL 표본은 fixture에 제공하고, 전송 함수나 메시지 판독 함수를 대체하지 않는다.
기존 답변이 있는 대화와 빈 대화에서 각각 한 번 전송하고 새 사용자·응답 쌍과 추출 본문을 검증한다.
입력 이벤트는 `state.onInput`에 연결한다. 취소·중복·guard 거절·미지원 첨부는 입력 전 차단하고,
입력 후 취소와 작성창 교체는 전송 시도 전에 차단한다. 첨부와 메시지 ID 검사는 선언한 기능에 따른다.
SDK 및 정의를 Registry보다 먼저 로드하고 직접 등록으로 우회하지 않는다.
