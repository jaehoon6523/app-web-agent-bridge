# H07-F02 재개 전 운영 대조

## 결과

2026-12-30 KST 호스트 인증 조회에서 기존 Run은 `RECOVERY_REQUIRED`, Critic은 `SUBMITTING / HELD / PENDING`, Judge는 `NOT_STARTED`였다. 기존 Critic Turn의 `UI_SEND_ATTEMPT_CONFIRMED`와 `QUERY_RESPONSE_OBSERVED`는 각각 1건이다. 저장·ACK·RUN_COMPLETED와 동일 reviewId/captureId의 `QUERY_PENDING_COPY_REVERIFIED`는 0건이다. 독립 Run은 COMPLETED/VERIFIED이고 두 답변의 저장·ACK 및 파일 지문이 기존 증명과 일치했다.

운영 서버 PID 18952, 서버·인증 확장 0.2.142, 확장 빌드 `build-c1dcd7028174731e8ca7d1bd25e7a71bf1ea93b1dee37e2850f4c22b2e05b879`, 부팅 ID `742de45a-e62f-4af0-b7a9-0a770235f6fa`였다. runtimeReady, webConnected, preservePendingDeliveries가 true였다. 인증 빌드는 `git show 22cb474:extension/build-id.js`와 일치한다. 해당 서버 소스의 PENDING 분기는 cached=true를 반환하며 확장 복구 소스에 heldPrompt가 없다. 작업 트리의 reverifyCopy·heldPrompt 변경은 이 운영 빌드에 적용되지 않았다. 디스크 게시 목표 0.2.143과 운영을 구분한다. 현재 `node scripts/sync-provider-catalog.mjs --check-published`는 build-id.js와 변경된 빌드 입력의 불일치로 실패한다.

기존 Run의 binding과 실제 대화 URL 지문을 대조한 뒤 `/api/delivery-review`를 재조회했다. exact=true, hasCompletedDelivery=true, extensionBusy=false, overlappingActiveOwner=false였다. Run·session·delivery·tab·document·frame은 동일했고 보호 소유자 4/4가 일치했다. 실제 URL SHA-256은 `d3e977841047ec9ad14a24c826bb77222f6f30b315b793d6a737f6fdc6f07252`였다. pageIdentityConfirmed=false와 responseFingerprint=null이므로 이 조회만으로 현재 DOM의 인접 답변이나 응답 원문 지문을 새로 입증하지 못했다. 기존 HELD 캡처를 유지했다.

## 파일 대조

| 출처 | UTF-8 바이트 | SHA-256 |
|---|---:|---|
| wire.txt | 116182 | `f6cf5a4c0f9f59458e5731d35f563d088ca60fac02d29938a5ce9be86fccb7b8` |
| observed.txt (기존 DOM) | 116104 | `74180600a13a7589fc1658f680112e23fd83cb6b3cba405972e1486d2f4a7a4d` |

파일의 실제 바이트를 순서대로 대조해 백틱 70개와 json 표식 2개 삭제만으로 전체 차이가 설명됨을 재확인했다. 이는 기존 DOM 비교다. 새 공급자 복사값은 확보하지 못했다. [이전 수동 복사 조사](H07-F02-prompt-investigation.md)는 공식 재검증 영수증을 대신하지 않는다.

## 보류와 재개 기준

미적용 빌드에 inspect-prompt를 보내면 기존 캐시가 반환될 수 있어 호출하지 않았다. 재검증·승인·resume·재전송·ACK 호출은 모두 0회다. 배포·재로드·원장 변경도 하지 않았다. 새 기능의 운영 적용과 소유권을 확인한 뒤 인계 지침의 공식 재검증 1회를 수행한다. 결과를 보고 별도 TURN 승인 여부를 결정한다. 현재는 그 승인 단계에 도달하지 않았다.
