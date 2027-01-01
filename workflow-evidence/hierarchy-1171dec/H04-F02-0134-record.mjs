import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const post=JSON.parse(fs.readFileSync(path.join(dir,'H04-F02-0134-postflight.json'),'utf8'));
const outcome=JSON.parse(fs.readFileSync(path.join(dir,'H04-F02-0134-outcome.json'),'utf8'));
const root=path.resolve(dir,'../..');
function update(file,marker,heading,body,replace=[]){
 const p=path.join(root,file), s=fs.readFileSync(p,'utf8'), nl=s.includes('\r\n')?'\r\n':'\n';
 if(s.includes(marker))return;
 const i=s.indexOf(heading);if(i<0)throw Error('Missing heading '+file);
 const pos=i+heading.length;
 let result=s.slice(0,pos)+nl+nl+body.trim().replaceAll('\n',nl)+s.slice(pos);
 for(const [a,b] of replace){if(!result.includes(a))throw Error('Missing replacement '+file);result=result.replace(a,b);}
 fs.writeFileSync(p,result);
}
const base='workflow-evidence/hierarchy-1171dec/';
update(base+'H04-F02-Cross.md','### 0.2.134 실제 교차 복구','# H04-F02 교차 검토',`
### 0.2.134 실제 교차 복구

공식 inspect-prompt가 APPROVED_TURN_DOM과 기존 reviewId, 130852B 지문을 확인했다. 공식 resume 1회 후 QUERY_PROMPT_APPROVAL_APPLIED → RESPONSE_RECOVERED → PERSISTED → ACK_CONFIRMED가 기존 Critic Turn에 기록됐다. Critic 전송 총 1회, 추가 전송 0회다. [응답 원문](${post.criticResponse.file})의 SHA-256과 9527B를 원장 영수증과 대조했다.

Judge Turn은 PREPARING까지 생성됐으나 BROWSER_SCOPE_UNCONFIRMED로 Run이 RECOVERY_REQUIRED에 남았다. Judge UI 전송·저장·ACK는 0건이고 RUN_COMPLETED는 없다. 기존 preferredWindowId 132559268과 현재 관측한 대화 창 132560137이 다르다. 서버는 저장된 창을 Judge 준비에 전달하며 확장은 Chrome 창 범위를 검증한다. 실제 확장 오류 세부 조건은 원장에 남지 않아 창 불일치를 유일 원인으로 확정하지 않는다.

보호 4건은 Run·세션·Delivery·탭·문서·프레임까지 일치했다. 선택 기준 Delivery의 extension.exact는 false였다. [호출 기록](H04-F02-0134-live.jsonl) · [사후 대조](H04-F02-0134-postflight.json) · [실패 경계](H04-F02-0134-outcome.json)

### 확보한 답변의 비교 범위

교차 Critic은 T02의 내부 S1/S2 불일치와 후보 생성, T10/T10b의 threadId 미소비, T09c의 Generic 내부 start 개별 제거를 지지한다. 외부 shim 계약 위반과 전체 공통 계약의 제거 안전성은 보류했다. T10b의 치환 전 계측값은 S3 저장 증거가 아니며 T04는 Codex 대역이다. 교차 Judge 답변이 없어 최종 판정은 보류한다.
`,[['**0.2.134 운영 검증 완료, H04-F02 교차 응답 복구 대기.**','**이전 사전검사 기록**']]);
update(base+'H04-F02.md','### 0.2.134 교차 실행 결과','# H04-F02 · Generic Worker 세션·캡처·수명주기 심층 검증',`
### 0.2.134 교차 실행 결과

기존 Critic 응답의 승인 적용·귀속·저장·ACK를 확인했다. Judge는 PREPARING에서 BROWSER_SCOPE_UNCONFIRMED로 중단됐고 실제 전송은 0건이다. 보호 Delivery 4건은 문서·프레임까지 일치했다. [교차 기록](H04-F02-Cross.md) · [사후 대조](H04-F02-0134-postflight.json) · [실패 경계](H04-F02-0134-outcome.json)

교차 Judge 응답과 RUN_COMPLETED가 없어 Q1~Q3의 최종 판정은 보류한다. Critic의 판단은 고정 소스와 14/14 격리 결과에 대조한 잠정 근거로 보존한다. 세션 값 불일치와 외부 계약 위반, 인자 미소비와 전체 제거 안전성, 중복 호출과 보호 책임을 구분한다.

후속 검토 후보는 Codex의 persistThreadId 객체와 서비스의 workerThread 저장·fallback 소비의 타입 정합성이다. 고정 소스의 runtime/codex/session-adapter.js:273–278, runtime/workers/registry.js:12–19, orchestration/code-change-service.js:372,422–447에서 생성·저장·소비를 대조하고 실제 Codex 경로의 저장값을 검증해야 한다. 기존 Generic 시험만으로 확정할 수 없다. H05-F02 실행은 시작하지 않았다.
`,[['**0.2.134 운영 검증 완료, H04-F02 교차 응답 복구 대기.**','**이전 사전검사 기록**']]);
update(base+'INDEX.md','**0.2.134 교차 실행 결과**','# 구조 검토 진행 트리',`
**0.2.134 교차 실행 결과** — H04-F02 Critic은 기존 Turn 저장·ACK 완료, Judge는 PREPARING에서 BROWSER_SCOPE_UNCONFIRMED로 보류됐다. 추가 Critic 전송 0건, Judge 전송 0건, 보호 소유권 4/4 일치. [사후 대조](H04-F02-0134-postflight.json) · [실패 경계](H04-F02-0134-outcome.json). H04-F02 미완료이며 H05-F02 미진입이다.
`,[['| H04-F02 | H03-F02-X4 | 독립 완료 · 0.2.133 RECOVERY_REQUIRED | 독립 2 / 2 / 2, 교차 Critic UI 시도 1 / 저장 0 / ACK 0, 추가 전송 0 |',
 '| H04-F02 | H03-F02-X4 | 독립 완료 · 0.2.134 RECOVERY_REQUIRED | 독립 2 / 2 / 2, 교차 Critic 저장·ACK 1, Judge 전송 0 |'],
 ['**0.2.134 운영 검증 완료, H04-F02 교차 응답 복구 대기.**','**이전 사전검사 기록**']]);
update('BRIDGE_RUNBOOK.md','**0.2.134 H04-F02 실제 재개 결과**','#### ChatGPT 순차 Query의 본문 차이를 파일럿이 검토하는 절차',`
**0.2.134 H04-F02 실제 재개 결과** — 공식 resume 1회에서 기존 Critic의 승인 적용·귀속·저장·ACK가 확인됐다. Judge 준비는 BROWSER_SCOPE_UNCONFIRMED로 중단됐다. 기존 창 ID와 현재 대화 창 ID가 달랐으며 정확한 내부 실패 조건은 기록되지 않았다. [실행](workflow-evidence/hierarchy-1171dec/H04-F02-0134-live.jsonl) · [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0134-postflight.json) · [실패 경계](workflow-evidence/hierarchy-1171dec/H04-F02-0134-outcome.json). resume은 반복하지 않는다. 읽기 전용 상태 조회는 node workflow-evidence/hierarchy-1171dec/H04-F02-0134-live.mjs poll 로 한다.
`);
update('BRIDGE_TROUBLESHOOTING.md','#### 0.2.134 H04-F02 재개 후 Judge 준비 실패','### 0.2.134 승인된 동일 Turn 복구',`
#### 0.2.134 H04-F02 재개 후 Judge 준비 실패

APPROVED_TURN_DOM 검증 후 공식 resume 1회로 Critic 저장·ACK를 확인했다. Judge ROLE_PREPARING 다음 RUN_RECOVERY_REQUIRED의 코드는 BROWSER_SCOPE_UNCONFIRMED다. UI 전송 기록은 없다. 기존 preferredWindowId와 현재 관측 창이 달랐다. 서버는 저장된 창을 prepareRoleRoot에 전달하고 확장 conversation-bootstrap.js는 창 열거·대상 검사를 수행한다. 원장에는 확장 오류 세부 조건이 없어 최초 내부 분기는 미확정이다. 이전 QUERY_PROMPT_COPY_UNCONFIRMED는 0.2.133 이력이다. [사후 대조](workflow-evidence/hierarchy-1171dec/H04-F02-0134-postflight.json) · [실패 경계](workflow-evidence/hierarchy-1171dec/H04-F02-0134-outcome.json). 같은 resume은 반복하지 않는다.
`);
const proof=path.join(dir,'H04-F02-proof.json'), p=JSON.parse(fs.readFileSync(proof,'utf8'));
if(!p.resume0134){
 p.status='CRITIC_ACK_0134_JUDGE_PREPARING';
 p.operatingBridgeVersionExpected='0.2.134';
 p.roles.cross={...p.roles.cross,status:'RECOVERY_REQUIRED_BROWSER_SCOPE_UNCONFIRMED',
  criticResponseSaved:true,criticAckConfirmed:true,criticResponseFile:post.criticResponse.file,
  criticResponseSha256:post.criticResponse.sha256,judgeStarted:true,judgeTurnId:outcome.judge.turnId,
  previousRecoveryError:p.roles.cross.recoveryError,recoveryError:outcome.error,
  judgeStatus:'PREPARING',responseSaved:false,ackConfirmed:false};
 p.resume0134={evidence:'H04-F02-0134-live.jsonl',postflight:'H04-F02-0134-postflight.json',
  outcome:'H04-F02-0134-outcome.json',resumePosts:1,httpStatus:202,approvalApplied:1,criticRecovered:1,
  criticPersisted:1,criticAck:1,criticTotalSendAttempts:1,criticAdditionalSends:0,judgeSendAttempts:0,
  judgePersisted:0,judgeAck:0,runCompleted:false,error:outcome.error,protectedFullOwnersMatched:4};
 fs.writeFileSync(proof,JSON.stringify(p,null,2)+'\n');
}
