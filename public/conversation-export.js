const utf8=new TextEncoder();
export const documentLimit=100000;

// Keep short conversations whole. Concatenating numbered parts restores the text.
export function* splitText(bytes) {
  let start=0;
  while(start<bytes.length){
    let end=Math.min(bytes.length,start+documentLimit);
    if(end<bytes.length){
      while((bytes[end]&192)===128) end--;
      const newline=bytes.subarray(start,end).lastIndexOf(10);
      if(newline>=documentLimit*0.8) end=start+newline+1;
    }
    yield bytes.subarray(start,end);
    start=end;
  }
}

function format(data){
  const lines=['==== '+data.runId+' ====',
    [data.startedAt,data.provider,data.status,data.archived?'보관':'현재'].filter(Boolean).join(' · ')];
  if(!data.messages.length) lines.push('저장된 대화 본문 없음 · 실행 이벤트 '+data.events.length+'건');
  for(const m of data.messages){
    lines.push('', '['+[m.role,m.kind,m.at,m.turnId].filter(Boolean).join(' · ')+']',m.body);
  }
  return utf8.encode(lines.join('\n')+'\n\n');
}

export async function exportDocuments(rows,read,progress=()=>{}){
  const groups=new Map(),files=[];
  for(const row of rows){
    if(!groups.has(row.project)) groups.set(row.project,[]);
    groups.get(row.project).push(row);
  }
  let folder=0,done=0;
  for(const [project,items] of groups){
    const name=(project.split(/[\\/]/u).filter(Boolean).at(-1)||'미분류')
      .replace(/[<>:"|?*\p{Cc}]/gu,'_');
    const dir=String(++folder).padStart(3,'0')+'-'+Array.from(name).slice(0,48).join('').replace(/[. ]+$/u,'');
    let part=0,size=0,chunks=[];
    function flush(){
      if(!size) return;
      const bytes=new Uint8Array(size);
      let offset=0;
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      files.push({name:dir+'/'+String(++part).padStart(5,'0')+'.txt',bytes});
      size=0;chunks=[];
    }
    for(const row of items){
      const data=await read(row.runId);
      if(data.runId!==row.runId) throw new Error('EXPORT_ID_MISMATCH');
      const record=format(data);
      if(size+record.length>documentLimit) flush();
      for(const chunk of splitText(record)){
        if(size+chunk.length>documentLimit) flush();
        chunks.push(chunk);size+=chunk.length;
      }
      progress(++done);
    }
    flush();
  }
  return files;
}

// ZIP STORE with UTF-8 names. No third-party scripts or external upload.
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
function fields(...numbers){
  const bytes=new Uint8Array(numbers.length*2),view=new DataView(bytes.buffer);
  numbers.forEach((n,i)=>view.setUint16(i*2,n,true));
  return bytes;
}
export function zipDocuments(files){
  if(!files.length||files.length>=65535) throw new Error('INVALID_ARCHIVE_SIZE');
  const local=[],directory=[];
  let offset=0,length=0;
  for(const file of files){
    const name=utf8.encode(file.name),size=file.bytes.length;
    let crc=0xffffffff;
    for(const byte of file.bytes) crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc=~crc;
    const common=fields(20,2048,0,0,33,crc,crc>>>16,size,size>>>16,size,size>>>16,name.length,0);
    local.push(fields(0x4b50,0x0403),common,name,file.bytes);
    directory.push(fields(0x4b50,0x0201,20),common,fields(0,0,0,0,0,offset,offset>>>16),name);
    offset+=30+name.length+size;
    length+=46+name.length;
    if(offset+length>=0xffffffff) throw new Error('ARCHIVE_TOO_LARGE');
  }
  return new Blob([...local,...directory,fields(0x4b50,0x0605,0,0,files.length,files.length,
    length,length>>>16,offset,offset>>>16,0)],{type:'application/zip'});
}
