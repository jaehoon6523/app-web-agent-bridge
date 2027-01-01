---
status: draft
version: 1.2.0
last_reviewed: "2027-01-01"
source_commit: "6091a40f78d739f07f35afb1952b21bdd92a9d1c"
kind: reference
---

# 확장 WebSocket 계약

[명세 홈](../bridge-implementation/README.md)

[AsyncAPI 2.6](../contracts/asyncapi.yaml) · [메시지별 소스 참조](../bridge-implementation/wire.md)

AsyncAPI는 Bridge 서버 관점에서 등록 유형 69개를 기술한다. 인증 4개는 필드 모델을 포함한다. 나머지는 유형과 공통 envelope에 대응하며 메시지별 인수는 구현 참조에서 확인한다. [공통 envelope 스키마](../contracts/schemas/web-envelope.json).

## 메시지 등록

[WebProtocolMessageType과 참조 지점](../bridge-implementation/wire.md)은 서버, 확장, 화면의 문자열별 처리 위치를 연결한다.

## Web 및 CLI

| 채널 | 입력 | 처리 | 반환·이벤트 |
|---|---|---|---|
| 확장 소켓 | `/ws/extension`, 쿼리 없음 | `WebExtensionTransport.attach` → `issueChallenge` → `verifyResponse` | `controller.auth.accepted` 또는 `controller.auth.rejected` |
| 프로토콜 | plain object, `protocolVersion:2`, `type:string` | `assertProtocolEnvelope`가 `WebProtocolMessageType` 등록 여부 검사 | 입력 객체 또는 `WebProtocolError(message,code,details)` |
| 세션 | `web.session.prepare`, `web.session.rebind`, `web.session.focus` | 탭 선택과 `WebSessionBinding` 검증 | `web.session.ready`, `web.session.error` 등 [메시지별 계약](../bridge-implementation/wire.md) |
| 프롬프트 | `WebSessionAdapter.submitTurn` | `plainText`에 따라 `web.prompt.plain` 또는 `web.prompt` | `web.prompt.progress`, `web.prompt.result`, `web.prompt.error`, `web.prompt.cancelled` |
| 응답 인수 확인 | `acknowledgeDelivery({turnId,expected})` | `web.delivery.ack` → `web.delivery.acknowledged` | `confirmDeliveryAcknowledgement({turnId,sessionId,runId,conversationUrl,conversationId})`가 확인하는 결속 |
| Codex | [src/runtime/codex/process-manager.js](modules/src/runtime/codex/process-manager.js.md) → [src/runtime/codex/jsonl-rpc-peer.js](modules/src/runtime/codex/jsonl-rpc-peer.js.md) | `initialize` → `initialized`. [src/runtime/codex/session-adapter.js](modules/src/runtime/codex/session-adapter.js.md)에서 `thread/start`, `thread/resume`, `turn/start` | `thread/read`, `turn/steer`, `turn/interrupt`, [src/runtime/codex/event-normalizer.js](modules/src/runtime/codex/event-normalizer.js.md)의 이벤트 |
| 일반 Worker | [src/runtime/workers/generic-jsonl-worker.js](modules/src/runtime/workers/generic-jsonl-worker.js.md) | 실행 경로, 인수, 모델, `workspaceRoot`로 자식 프로세스 생성 | JSONL 입출력, 종료 처리, [src/runtime/workers/contract.js](modules/src/runtime/workers/contract.js.md) |

## 4. 주요 데이터 모델
