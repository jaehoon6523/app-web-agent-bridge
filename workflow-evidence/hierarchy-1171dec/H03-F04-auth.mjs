import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const {createBridgeServer}=await import(pathToFileURL(path.join(src,'src/server.js')).href);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-auth-'));let bridge,starts=0;
try{
 const token='fixture-token-01234567890123456789',origin='http://127.0.0.1:0';
 bridge=createBridgeServer({runtimeConfig:{host:'127.0.0.1',port:0,baseUrl:origin,workspace:tmp,demoMode:false,
  persistence:{databasePath:path.join(tmp,'controller.sqlite')},codex:{executablePath:process.execPath},dashboard:{token},
  webExtension:{enabled:true,sharedSecret:'fixture-secret-01234567890123456789',expectedExtensionIdentity:'fixture'},relay:{webResponseTimeoutMs:1000}},
  createLiveRuntime:async()=>{starts++;throw Error('Unexpected runtime access');}});
 await bridge.listen();const base='http://127.0.0.1:'+bridge.server.address().port;
 const post=async headers=>(await fetch(base+'/api/commands',{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:'{}'})).status;
 const missing=await post({}),wrong=await post({authorization:'Bearer wrong'}),foreign=await post({authorization:'Bearer '+token,origin:'https://example.invalid'});
 assert.equal(missing,401);assert.equal(wrong,401);assert.equal(foreign,403);assert.equal(starts,0);
 const result={scope:'Disposable HTTP server; invalid authentication and foreign origin on the actual command route.',missing,wrong,foreign,runtimeStarts:starts};
 const output=path.join(dir,'H03-F04-auth.json'),bytes=JSON.stringify(result,null,2)+'\n';
 if(fs.existsSync(output))assert.equal(fs.readFileSync(output,'utf8'),bytes);else fs.writeFileSync(output,bytes,{flag:'wx'});console.log(JSON.stringify(result));
}finally{await bridge?.close();fs.rmSync(tmp,{recursive:true,force:true});}
