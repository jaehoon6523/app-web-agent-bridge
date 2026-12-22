import {exportDocuments,zipDocuments} from './conversation-export.js';

function element(tag,value='',style='') {
  const el=document.createElement(tag);
  el.textContent=value;
  if(style) el.className=style;
  return el;
}
function button(label,action) {
  const el=element('button',label);
  el.type='button';
  el.addEventListener('click',action);
  return el;
}
function dateLabel(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'short'});
}
const labels={sent:'보낸 요청',received:'받은 응답',answer:'답변',question:'질문·작업 요청',evidence:'제공 자료'};
const kind=id=>id.startsWith('query_')?'질의':'Worker';
const describe=row=>[kind(row.runId),row.archived?'보관':'현재',row.provider,row.status,dateLabel(row.startedAt)].filter(Boolean).join(' · ');
const post=body=>({method:'POST',body:JSON.stringify(body)});

export function bindConversationLibrary({$,request}) {
  const dialog=$('conversationLibrary'),open=$('openConversationLibrary');
  if(!dialog || !open) return;
  const tree=$('libraryTree'),reader=$('libraryReader'),status=$('libraryStatus');
  const query=$('libraryQuery'),scope=$('libraryScope'),type=$('libraryKind');
  let rows=[],selection='',search='',listVersion=0,detailVersion=0;
  const expanded=new Set();
  const download=$('libraryExport');
  let visible=[],exporting=false;
  function updateDownload(items){
    visible=items;
    if(!download) return;
    download.disabled=exporting||!items.length;
    if(!exporting) download.textContent='내보내기 ('+items.length+')';
  }
  download?.addEventListener('click',async()=>{
    const items=visible;
    const version=listVersion;
    exporting=true;
    download.disabled=true;
    download.textContent='준비 중…';
    try {
      const files=await exportDocuments(items,async id=>{
        const result=await request('/api/conversations?view=reader&runId='+encodeURIComponent(id));
        if(version!==listVersion) throw new Error('EXPORT_CANCELLED');
        return result;
      },n=>{download.textContent=n+' / '+items.length;});
      const url=URL.createObjectURL(zipDocuments(files));
      const link=element('a');
      link.href=url;
      link.download='conversations-'+new Date().toISOString().slice(0,10)+'.zip';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      status.textContent=items.length+'개 대화 · TXT '+files.length+'개 · 각 100KB 이하';
    } catch {
      if(version===listVersion) status.textContent='내보내기 실패 · 대화 읽기 오류 또는 연결 상태를 확인하세요.';
    } finally {exporting=false;updateDownload(visible);}
  });
  function clear() {
    detailVersion++;
    selection='';
    dialog.removeAttribute('data-reading');
    reader.replaceChildren(element('h3','프로젝트에서 대화를 선택하세요.'),element('p','폴더를 펼치면 최근 대화부터 표시됩니다.','library-meta'));
  }
  function render() {
    const filtered=rows.filter(row=>row.matched && (scope.value==='all'||row.archived===(scope.value==='archive'))
      && (type.value==='all'||row.runId.startsWith(type.value)));
    updateDownload(filtered);
    if(!filtered.some(row=>row.runId===selection)) clear();
    const unreadable=rows.filter(row=>row.unreadable).length;
    status.textContent=filtered.length+' / '+rows.length+'개'+(unreadable?' · 읽기 오류 '+unreadable+'개':'');
    const groups=new Map();
    for(const row of filtered) {
      if(!groups.has(row.project)) groups.set(row.project,[]);
      groups.get(row.project).push(row);
    }
    const previous=tree.scrollTop;
    tree.replaceChildren();
    if(!filtered.length) tree.append(element('p',rows.length?'검색 결과가 없습니다.':'저장된 대화가 없습니다.'));
    for(const [project,items] of groups) {
      const group=element('details'),summary=element('summary');
      const name=project.split(/[\\/]/u).filter(Boolean).at(-1)||project||'미분류';
      summary.append(element('strong',name),element('small',String(items.length)));
      summary.title=project||'프로젝트 근거 없음';
      group.open=expanded.has(project)||!!search||items.some(r=>r.runId===selection)||groups.size===1;
      group.addEventListener('toggle',()=>{
        if(group.isConnected && !search) group.open?expanded.add(project):expanded.delete(project);
      });
      group.append(summary);
      if(project && name!==project) group.append(element('p',project,'library-path'));
      for(const row of items) {
        const item=button('',()=>select(row,item));
        item.className='library-item';
        item.dataset.runId=row.runId;
        item.setAttribute('aria-current',String(row.runId===selection));
        item.append(element('strong',row.title),element('small',row.unreadable?'읽기 오류':describe(row)));
        if(row.preview) item.append(element('span',row.preview));
        group.append(item);
      }
      tree.append(group);
    }
    tree.scrollTop=previous;
  }
  async function load(keep=false) {
    const version=++listVersion;
    detailVersion++;
    const saved=keep?selection:'';
    search=query.value.trim();
    updateDownload([]);
    clear();
    rows=[];
    tree.replaceChildren();
    status.textContent='대화 원장 읽는 중…';
    try {
      const data=await request('/api/conversations/search',post({query:search}));
      if(version!==listVersion) return;
      rows=data.runs;
      $('libraryProjects').replaceChildren(...Array.from(new Set(rows.map(r=>r.project).filter(Boolean)),p=>new Option(p,p)));
      selection=saved;
      render();
      if(selection) {
        const item=tree.querySelector('[aria-current="true"]');
        if(item) await select(rows.find(row=>row.runId===selection),item);
      }
    } catch {
      if(version===listVersion) status.textContent='목록을 불러오지 못했습니다. 서버 연결과 인증을 확인한 뒤 새로고침하세요.';
    }
  }
  function folderForm(row,version) {
    const form=element('form','','library-folder'),input=element('input');
    input.value=row.project;
    input.setAttribute('list','libraryProjects');
    input.setAttribute('aria-label','프로젝트 폴더 이름');
    input.placeholder='폴더명 입력 또는 선택 · 비우면 미분류';
    input.maxLength=1024;
    const submit=element('button','폴더 저장');
    submit.type='submit';
    form.append(input,submit);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      submit.disabled=true;
      try {
        await request('/api/conversations/project',post({runId:row.runId,project:input.value}));
        if(version!==detailVersion) return;
        query.value='';
        await load(true);
      } catch {
        if(version===detailVersion) status.textContent='폴더 저장 실패 · 연결과 작업 진행 상태를 확인하세요.';
      } finally { submit.disabled=false; }
    });
    return form;
  }
  async function select(row,item) {
    selection=row.runId;
    const version=++detailVersion;
    tree.querySelector('[aria-current="true"]')?.setAttribute('aria-current','false');
    item.setAttribute('aria-current','true');
    dialog.dataset.reading='true';
    const back=button('← 목록',()=>{ dialog.removeAttribute('data-reading');item.focus(); });
    back.className='library-back';
    reader.replaceChildren(back,element('p','대화 불러오는 중…'));
    reader.scrollTop=0;
    reader.focus({preventScroll:true});
    try {
      const data=await request('/api/conversations?view=reader&runId='+encodeURIComponent(selection));
      if(version!==detailVersion) return;
      if(data.runId!==selection) throw Error('RUN_ID_MISMATCH');
      reader.replaceChildren(back,element('h3',data.title),element('p',describe(data),'library-meta'),
        element('code',selection),folderForm(row,version));
      const basis={MANUAL:'직접 지정',TARGET:'작업 대상 경로',GIT_WORKTREE:'Git 작업 경로',SOURCE_RUN:'연결된 Run에서 추정'};
      reader.append(element('p','폴더 분류 근거 · '+(basis[row.basis]||'근거 없음'),'library-meta'));
      if(data.legacy?.source) reader.append(element('p','구형 기록 · '+data.legacy.source,'library-meta'));
      if(!data.hasRun) reader.append(element('p','Run 메타데이터 없음 · 전송 기록만 표시합니다.'));
      if(!data.hasTranscript) reader.append(element('p','전송 기록 없음 · 저장된 Run 내용만 표시합니다.'));
      if(!data.messages.length) {
        const reason=data.events.length?'실행 이벤트 '+data.events.length+'건만 남아 있습니다.':
          data.status==='FAILED'?'실패 상태만 남아 있습니다.':'실행 정보만 남아 있습니다.';
        reader.append(element('p','저장된 대화 본문이 없습니다. '+reason));
      }
      for(const m of data.messages) {
        const card=element('article','','library-message');
        card.dataset.kind=m.kind;
        card.append(element('strong',[m.role,labels[m.kind],dateLabel(m.at)].filter(Boolean).join(' · ')),
          element('pre',m.body));
        reader.append(card);
      }
      if(data.events.length) {
        const events=element('details');
        events.append(element('summary','실행 이벤트 '+data.events.length+'건'));
        for(const e of data.events) events.append(element('p',[dateLabel(e.at),e.role,e.event,e.status,e.code,e.turnId].filter(Boolean).join(' · ')));
        reader.append(events);
      }
    } catch {
      if(version===detailVersion) reader.replaceChildren(back,element('p','이 대화를 불러올 수 없습니다. 목록에서 다시 선택하세요.'));
    }
  }
  open.addEventListener('click',()=>{ dialog.showModal();void load(); });
  $('libraryClose').addEventListener('click',()=>dialog.close());
  $('libraryReload').addEventListener('click',()=>void load(true));
  $('librarySearch').addEventListener('submit',event=>{event.preventDefault();void load();});
  $('librarySearch').addEventListener('reset',event=>{
    event.preventDefault();query.value='';scope.value=type.value='all';void load();
  });
  for(const filter of [scope,type]) filter.addEventListener('change',()=>{ if(rows.length) render(); });
  dialog.addEventListener('close',()=>{
    listVersion++;clear();tree.replaceChildren();rows=[];query.value='';scope.value=type.value='all';
    updateDownload([]);
    $('libraryProjects').replaceChildren();open.focus();
  });
}
