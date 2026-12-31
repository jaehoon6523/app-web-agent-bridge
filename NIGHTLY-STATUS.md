# 야간 구조 검토 현황

기준 `1171dec10f3e9a9265f42f59d7eb1923b95b416b`, 인계 `4c8310c`, Bridge 0.2.144, CHATGPT_WEB. [진행 트리](workflow-evidence/hierarchy-1171dec/INDEX.md)

| 플로우 | 상태 | 다음 작업 |
|---|---|---|
| F04 | [로컬 검증](workflow-evidence/hierarchy-1171dec/H03-F04.md), 독립·교차 저장·ACK 및 RUN_COMPLETED 완료 | F01 진행 |
| F01 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F01.md), 표준 시험 84/84, 독립·교차 ACK 완료 | F13 진행 |
| F13 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F13.md), 회귀 10/10, 독립·교차 ACK 완료 | F05 진행 |
| F05 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F05.md), 회귀 33/33, 저장 실패 재현, 독립·교차 ACK 완료 | F06 진행 |
| F06 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F06.md), 독립·교차 ACK 완료 | F07 진행 |
| F07 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F07.md), 독립·교차 ACK 완료 | F08 진행 |
| F08 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F08.md), 독립·교차 ACK 완료 | F09 진행 |
| F09 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F09.md), 독립·교차 ACK 완료 | F16 진행 |
| F16 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F16.md), 독립·교차 ACK 완료 | F14 진행 |
| F14 | [최종 판정](workflow-evidence/hierarchy-1171dec/H03-F14.md), 독립·교차 ACK 완료 | F15 진행 |
| F15 | [로컬 추적](workflow-evidence/hierarchy-1171dec/H03-F15.md), 전용 회귀 20/20 | Bridge 대기 |
| F17 | [로컬 추적](workflow-evidence/hierarchy-1171dec/H03-F17.md), 회귀 15/15 | Bridge 대기 |
| F10 | [로컬 추적](workflow-evidence/hierarchy-1171dec/H03-F10.md), 전용 회귀 2/2 | Bridge 대기 |
| F11 | [로컬 추적](workflow-evidence/hierarchy-1171dec/H03-F11.md), 전용 회귀 1/1 및 실패 주입 | Bridge 대기 |
| F12 | [로컬 추적](workflow-evidence/hierarchy-1171dec/H03-F12.md), 회귀 8/8 | Bridge 대기 |

F04·F01·F13·F05 종단 간 완료. 나머지 11개는 고정 소스 검토와 검토 입력 준비를 마쳤다. 독립·교차 답변은 실제 Bridge 검토 전이므로 최종 판정으로 집계하지 않는다. 기존 미확정 전달과 충돌하는 새 Run은 만들지 않았다.

F04는 저장된 후보의 무결성과 명령 중복 차단을 유지해야 한다. 격리 실험에서 적용 직전 무관한 외부 파일 쓰기가 남을 수 있고, 적용 후 영수증 실패 시 Run과 명령 영수증의 상태가 달라짐을 확인했다. 실제 운영 중단과 외부 작성자 계약은 미확정이다. [판정](workflow-evidence/hierarchy-1171dec/H03-F04.md)

F11은 worktree 정리 후 DB 삭제 실패에서 Run만 남는 경계를 격리 재현했다. F01은 프로젝트 설정 저장 후 Run 시작 실패의 부작용 가능성을 검토 후보로 기록했다. 실제 공급자 계약은 여전히 미확정이다. 중복·통합 후보와 유지할 권한·무결성 보호는 각 보고서에 구분했다.

교차 Critic·Judge는 공식 복사값과 wire가 일치하고 DOM에서 백틱만 각각 14개·16개 누락됐다. Judge는 위임된 개별 판단으로 승인 후 동일 Run에서 복구했다. [승인 기준](AGENTS.md#h03-야간-검토의-turn-승인-위임)을 적용한다. 보호 Delivery 4건 소유권은 마지막 사전 점검에서 일치했다.

F01 초기 시험은 HTTP 기동·응답 제한과 운영 모드 상속으로 실패했다. 공식 시험 환경으로 재실행해 84/84 통과했다. 운영 장애의 근거로 해석하지 않는다. [테스트 요약](workflow-evidence/hierarchy-1171dec/H03-F01-tests.json)

## 커밋과 재개

F04 완료 커밋은 `7243254`다. [F04 증명](workflow-evidence/hierarchy-1171dec/H03-F04-proof.json)을 참조한다. F01 완료 커밋은 `b5b5fe7`이다. F13도 독립·교차 저장·ACK 및 RUN_COMPLETED를 확인했다. F13 커밋은 이 문서와 함께 생성한다. F05는 완료했다. 다음은 F15이다. 제품 코드 수정과 원격 push는 하지 않는다.
