# H09-F02 독립·교차 검토 대조

## 운영 영수증

CHATGPT_WEB, Bridge 0.2.144. 독립 검토는 `plain_40096a05-0f1d-4032-a20a-26903c9e51b9`에서 VERIFIED로 완료됐다. 첫 Run `plain_567386b7-07da-4fc9-ab9e-d4c586f0c74b`은 Critic 포커스 검사에서 전송 전에 실패했다. 저장된 Worker diff를 공식 sourceRunId 경로로 재사용했다. 첫 Run의 실패 Turn을 재전송하지 않았다.

교차 Run `query_53f78ad3-1a34-44de-872a-682a76a65985`는 Critic ACK 이후 Judge를 시작했고 양쪽 PERSISTED·ACK_CONFIRMED와 RUN_COMPLETED를 기록했다. 각 교차 역할의 브라우저 발신 요청 수락은 1회다. 독립 두 역할도 각각 응답 저장·ACK 1건이다. [지문과 이벤트](H09-F02-proof.json)

교차 양쪽에서 DOM 본문은 백틱 42개가 빠졌다. [Critic 복사 대조](H09-F02-held-diagnostic.json) · [Judge 복사 대조](H09-F02-judge-held-diagnostic.json). 공식 reverifyCopy에서 공급자 복사값은 각 wire와 일치했다. 사용자 결정에 따라 각 Turn에만 TURN 승인을 기록하고 같은 Run을 재개했다. PAIR 승인, 재전송, 강제 ACK는 수행하지 않았다.

## 구조 판정

독립 Critic·Judge는 직접 어댑터와 등록 서비스의 시작 순서 차이, 직접 자식과 후손 종료의 차이, REWORK 후보 권한 분리를 공통으로 확인했다. 교차 Critic은 다른 pending의 영향에 식별값 생략 조건이 필요함을 지적했다. [동시 대조](H09-F02-overlap.json)에서 원본의 T2 생략 시 S2 fallback과 명시 S1 시 복귀, 그 사이 T3의 S2 송신을 확인했다. pinned는 T1만 거절했다.

교차 Judge는 pinned null 결과와 내부 상태의 해석을 재검토하도록 했다. [6개 재검증](H09-F02-null-recheck.json)에서 제출 당시 null, 시작 후 세션, 실제 완료 메시지, 내부 상태와 T2 송신을 구분했다. submit → start → completion에서 식별값 생략은 결과와 내부 세션을 null로 만들었다. 현재 세션과 다른 세션을 명시하면 거절되고 시작 세션은 남았다. 이전 요약의 결과값과 내부 상태는 같은 측정값으로 해석할 수 없다.

교차 Judge가 제안한 후손 쓰기와 후보 혼입은 [합성 서비스 재작업](H09-F02-rework-descendant.json)으로 추가 검증했다. 첫 후보 저장 후 분리 자식을 해제하자 두 번째 후보에 late.txt가 포함됐다. 이전 후보 승인 적용은 거절됐다. 이 실험은 실제 공급자가 후손을 생성한다거나 운영 후보가 오염됐음을 입증하지 않는다.

## 유지할 책임과 미확정

어댑터의 제출별 세션 검증은 캡처 전에 필요하다. 등록 계층은 시작·세션 저장·캡처 순서를, 서비스는 Run·보고서·후보·감사·승인 권한을 관리한다. Codex 래퍼의 식별값 검사는 Generic 경로에 자동 적용되지 않는다. 종료 관측은 직접 자식과 관측 가능한 자원을 다루며, 모든 파일 작성자의 종료를 보장하지 않는다. Git tree 검사와 저장 patch 적용은 시점별 무결성을 보호한다.

실제 공급자 CLI의 세션 계약, 운영 파일 쓰기 격리, 외부 작성자와 실제 후손 수명은 미확정이다. 교차 답변은 합성 관측에 대한 검토이며 실제 공급자 실행 증거의 범위를 확장하지 않는다. 추가 격리 시험은 교차 답변 이후 수행했다.
