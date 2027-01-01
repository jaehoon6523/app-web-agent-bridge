import fs from 'node:fs';
import path from 'node:path';
const changes=[
 ['BRIDGE_RUNBOOK.md','#### ChatGPT 순차 Query의 본문 차이를 파일럿이 검토하는 절차',`
- 승인 이후 기존 H04-F02 Run의 공식 resume은 1회 실행됐다. HTTP 202 이후 확장은 QUERY_PROMPT_COPY_UNCONFIRMED를 반환했다. 보호 4건의 문서·프레임까지 일치했고 Critic 추가 전송은 없었다. [사후 진단](workflow-evidence/hierarchy-1171dec/H04-F02-0133-postflight.json)과 [실행 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.jsonl)을 참조한다. 동일 resume은 반복하지 않는다.
- 서버가 꺼진 경우 보존 모드의 공식 관리 런처를 기동하고 대시보드 상태 조회로 지연 초기화를 확인한다. 기존 Chrome 프로필에서 확장 인증 빌드를 대조한다. 이번에는 재기동으로 탭·문서가 바뀌었고 ROOT_READY 복구의 고유 대화 경로를 확인했다. 읽기 전용 사후 확인은 \`node workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.mjs poll\` 및 \`node workflow-evidence/hierarchy-1171dec/H04-F02-0133-receiver.mjs\`로 수행한다.
`],
 ['BRIDGE_TROUBLESHOOTING.md','### 0.2.133 H04-F02 인계와 복사 검사',`
#### 승인 이후 복구 결과

운영 서버와 기존 Chrome 프로필을 기동해 0.2.133 게시 빌드의 인증 연결을 확인했다. 기존 대화는 새 탭·문서에서 열렸고 읽기 전용 검사에서 기존 사용자 ID와 인접 응답을 찾았다. 공식 resume 1회는 HTTP 202 이후 확장 오류 QUERY_PROMPT_COPY_UNCONFIRMED로 끝났다. 기존 Critic 전송 총 1회, 추가 전송 0회, 저장·ACK 0회, Judge 미시작이다.

서버의 승인 조회 함수로 계산한 TURN 승인 지문과 wire 지문은 기존 영수증과 일치했다. 실제 확장 요청 본문은 별도로 기록되지 않았다. 확장 오류는 witness 누락과 복사 실패 또는 지문 불일치를 구별하지 않는다. 복사 호출 여부와 현재 복사 지문은 미확정이다. [사후 진단](workflow-evidence/hierarchy-1171dec/H04-F02-0133-postflight.json)과 [호출 기록](workflow-evidence/hierarchy-1171dec/H04-F02-0133-continue.jsonl)을 참조한다. 같은 resume을 반복하지 않는다.
`]
];
for(const [file,heading,addition] of changes){
 const source=fs.readFileSync(file,'utf8');
 if(source.includes('#### 승인 이후 복구 결과') || source.includes('- 승인 이후 기존 H04-F02 Run의 공식 resume')) continue;
 const index=source.indexOf(heading);
 if(index<0) throw Error('Missing heading in '+file);
 const end=index+heading.length, nl=source.includes('\r\n')?'\r\n':'\n';
 fs.writeFileSync(file,source.slice(0,end)+nl+addition.trim().replaceAll('\n',nl)+source.slice(end));
}
