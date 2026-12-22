import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createBridgeServer} from '../../src/server.js';
import {loadConfig} from '../../src/config.js';
import {conversationRoot,readConversation,folderId} from '../../src/conversation-store.js';
import {conversationView} from '../../src/conversation-library.js';
const browser=await chromium.launch({channel:'chrome',headless:true});
const result={opened:0,empty:0,widths:[]};
let server,temp;
try {
  const snapshot=JSON.parse(execFileSync(process.execPath,[path.join(import.meta.dirname,'prepare-isolated.mjs')],{env:{...process.env,BRIDGE_CONVERSATION_TEMP_ROOT:os.tmpdir()}}));
  assert.equal(path.dirname(snapshot.temp),path.resolve(os.tmpdir()));
  assert.match(path.basename(snapshot.temp),/^bridge-conversation-library-[a-f0-9-]{36}$/);
  temp=snapshot.temp;
  const cwd=path.join(temp,'workspace'),root=path.join(temp,'store');
  const runtimeConfig=loadConfig({cwd,env:{WORKSPACE:cwd,HOST:'127.0.0.1',CONTROLLER_DATA_DIR:'.agent-controller',BRIDGE_OUTCOME_MODE:'OFF'}});
  assert.equal(conversationRoot(path.dirname(runtimeConfig.persistence.databasePath)),root);
  server=createBridgeServer({runtimeConfig,port:0});
  await server.listen();
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>console.log('pageerror',e.name));
  page.on('response',r=>{if(r.status()>=400) console.log(r.status(),new URL(r.url()).pathname)});
  const ready=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state' && r.ok(),{timeout:30000});
  await page.goto('http://127.0.0.1:'+server.server.address().port+'/');
  await ready;
  const ids=[...new Set(Object.keys(JSON.parse(await fs.readFile(path.join(temp,'private.json'))).sourceHashes)
    .map(file=>folderId(path.basename(path.dirname(file)))))];
  assert.equal(ids.length,snapshot.records);
  assert.equal(snapshot.manifestMissing,0);
  result.inventory={total:ids.length,manifest:snapshot.manifestRecords,additional:snapshot.supplemental};
  const open=page.locator('#openConversationLibrary');
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:850});
    if(!await open.isVisible()) await page.click('#toggleProjectNavigation');
    await open.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.library-item',{state:'attached',timeout:35000}).catch(async e=>{
      console.log(await page.locator('#conversationLibrary').isVisible(),await page.locator('#libraryStatus').textContent());throw e;
    });
    const actual=await page.locator('.library-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.runId));
    assert.equal(actual.length,ids.length);
    assert.equal(new Set(actual).size,actual.length);
    assert.ok(ids.every(id=>actual.includes(id)));
    for(const id of width===1440?ids:ids.slice(0,1)){
      const item=page.locator('[data-run-id="'+id+'"].library-item');
      if(!await item.isVisible()) await item.locator('..').locator('summary').click();
      await item.click();
      await page.locator('#libraryReader code').filter({hasText:id}).waitFor();
      const expected=conversationView(await readConversation(root,id)).messages;
      const bodies=await page.locator('#libraryReader article pre').allTextContents();
      assert.ok(expected.length===bodies.length && expected.every((m,i)=>m.body===bodies[i]),'BODY_MISMATCH');
      if(width===1440){result.opened++;if(!expected.length)result.empty++;}
      else {
        assert.ok(await page.locator('#libraryReader').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
        await page.click('.library-back');
      }
    }
    assert.ok(await page.locator('#conversationLibrary').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    if(width===1440){
      await page.fill('#libraryQuery',ids[0]);
      await page.press('#libraryQuery','Enter');
      await page.waitForFunction(id=>document.querySelectorAll('.library-item').length===1 &&
        document.querySelector('.library-item').dataset.runId===id,ids[0]);
      result.search=true;
      const downloading=page.waitForEvent('download');
      await page.click('#libraryExport');
      const archive=await downloading;
      const bytes=await fs.readFile(await archive.path());
      assert.equal(bytes.readUInt32LE(0),0x04034b50);
      assert.ok(bytes.includes(Buffer.from(ids[0])));
      assert.ok(!bytes.includes(Buffer.from('==== '+ids[1]+' ====')));
      await archive.delete();
      result.filteredDownload=true;
      await page.focus('#libraryQuery');
    }
    await page.keyboard.press('Escape');
    if(width===1440 && await page.locator('#conversationLibrary').isVisible()){
      assert.equal(await page.inputValue('#libraryQuery'),'');
      result.escapeClearsSearch=true;
      await page.keyboard.press('Escape');
    }
    await page.waitForSelector('#openConversationLibrary:focus');
    result.widths.push(width);
    console.log(result);
  }
  await fs.writeFile(path.join(import.meta.dirname,'reader-browser.json'),JSON.stringify(result));
} finally {
  console.log(result);
  try {await browser.close();await server?.close();}
  finally {if(temp) await fs.rm(temp,{recursive:true,force:true,maxRetries:5});}
}
