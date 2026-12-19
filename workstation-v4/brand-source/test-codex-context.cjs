'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {Worker}=require('node:worker_threads');
const {spawn}=require('node:child_process');
const {clean,patchesForLine}=require('./electron/codex-context.cjs');
const out=path.join(__dirname,'../test-output');
const root=fs.mkdtempSync(path.join(out,'codex-cleanup-'));
const block='# Collaboration Mode: Default\nYou are now in Default mode\nrequest_user_input availability\nUse the request_user_input tool only when it is listed\nNever use the request_user_input tool for permission requests\nNever write a multiple choice question as a textual assistant message';
const meta={type:'turn_context',payload:{cwd:'中文目录',developer_instructions:block},extra:'保持原样'};
const dev={type:'response_item',payload:{type:'message',role:'developer',content:[{type:'input_text',text:block}]}};
const user={type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:block}]}};
const normal={type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text:'用户正文\nkeep'}]}};
function setup(name) {
  const home=path.join(root,name);
  fs.mkdirSync(path.join(home,'sessions/2026'),{recursive:true});
  fs.mkdirSync(path.join(home,'archived_sessions'),{recursive:true});
  fs.mkdirSync(path.join(home,'thread-writer-locks/nested'),{recursive:true});
  fs.writeFileSync(path.join(home,'thread-writer-locks/active.lock'),'fixture');
  fs.writeFileSync(path.join(home,'thread-writer-locks/nested/another.lock'),'fixture');
  return home;
}
function write(home,records,partial='') {
  const file=path.join(home,'sessions/2026/test.jsonl');
  fs.writeFileSync(file,records.map(x=>JSON.stringify(x)+'\r\n').join('')+partial);
  return file;
}
function unchangedOutside(before,after,patches) {
  assert.equal(before.length,after.length);
  const expected=Buffer.from(before);
  for(const p of patches)p.replacement.copy(expected,p.offset);
  assert(expected.equals(after),'Only intended byte ranges changed');
}
(async()=>{
  const home=setup('normal');
  const partial=JSON.stringify(meta);
  const file=write(home,[meta,dev,user,normal],partial);
  const archive=path.join(home,'archived_sessions/old.jsonl');
  fs.writeFileSync(archive,JSON.stringify(meta)+'\n');
  const before=fs.readFileSync(file);
  const expected=[];let offset=0;
  for(const line of before.toString().split('\n').slice(0,-1)) {
    expected.push(...patchesForLine(Buffer.from(line),offset));offset+=Buffer.byteLength(line)+1;
  }
  const result=clean(home,{beforeWrite:()=>assert.equal(fs.readdirSync(path.join(home,'thread-writer-locks/nested')).length,0,'Locks removed before edits')});
  assert.equal(result.ok,true);
  assert.equal(result.locksRemoved,2);
  assert.equal(result.recordsCleared,3);
  assert.equal(result.filesChanged,2);
  assert.equal(result.liveModelReset,false);
  assert.equal(result.locksStatus,'completed');
  assert.equal(result.sessionsStatus,'completed');
  unchangedOutside(before,fs.readFileSync(file),expected);
  assert(fs.readFileSync(file,'utf8').endsWith(partial),'Incomplete tail unchanged');
  assert.equal(clean(home).recordsCleared,0,'Idempotent');

  const appendHome=setup('append'); const appended=write(appendHome,[meta]);
  const extra=JSON.stringify(normal)+'\n';
  assert.equal(clean(appendHome,{beforeWrite:()=>fs.appendFileSync(appended,extra)}).ok,true);
  assert(fs.readFileSync(appended,'utf8').endsWith(extra),'Concurrent append kept');

  const conflictHome=setup('conflict'); const conflict=write(conflictHome,[meta]);
  const unaffected=path.join(conflictHome,'archived_sessions/unaffected.jsonl');
  fs.writeFileSync(unaffected,JSON.stringify(meta)+'\n');
  const changed=JSON.stringify({...meta,payload:{developer_instructions:'changed'}})+'\n';
  const conflictResult=clean(conflictHome,{beforeWrite:file=>{if(file===conflict)fs.writeFileSync(conflict,changed);}});
  assert.equal(conflictResult.ok,false);
  assert.equal(conflictResult.sessionsStatus,'failed');
  assert.equal(conflictResult.recordsCleared,1,'One conflicting session does not block another');
  assert.equal(fs.readFileSync(conflict,'utf8'),changed,'Concurrent edit not clobbered');

  const deniedHome=setup('access-denied');write(deniedHome,[meta,user,normal]);
  const deniedLock=path.join(deniedHome,'thread-writer-locks/active.lock');
  const originalUnlink=fs.unlinkSync;
  let deniedResult;
  try {
    fs.unlinkSync=file=>{if(file===deniedLock)throw Object.assign(Error('EPERM: fixture access denied'),{code:'EPERM'});return originalUnlink(file);};
    deniedResult=clean(deniedHome);
  } finally {fs.unlinkSync=originalUnlink;}
  assert.equal(deniedResult.locksStatus,'failed');
  assert.equal(deniedResult.sessionsStatus,'completed');
  assert.equal(deniedResult.recordsCleared,1,'Access-denied lock does not gate writable sessions');
  assert.equal(deniedResult.failures[0].code,'EPERM');

  const locked=setup('locked-root');
  const external=path.join(root,'external');fs.mkdirSync(external);fs.writeFileSync(path.join(external,'keep.lock'),'keep');
  fs.renameSync(path.join(locked,'thread-writer-locks'),path.join(locked,'original-locks'));
  fs.symlinkSync(external,path.join(locked,'thread-writer-locks'),'junction');
  const linkSession=write(locked,[meta]);
  const stopped=clean(locked);
  assert.equal(stopped.ok,false);
  assert.equal(stopped.locksStatus,'failed');
  assert.equal(stopped.sessionsStatus,'completed');
  assert.equal(stopped.failures[0].stage,'locks');
  assert.equal(stopped.recordsCleared,1,'Lock-root failure does not block independent session cleanup');
  assert.equal(JSON.parse(fs.readFileSync(linkSession,'utf8')).payload.developer_instructions,null);
  assert(fs.existsSync(path.join(external,'keep.lock')),'External link target untouched');

  let nativeLock='NOT_RUN: Windows required';
  if(process.platform==='win32') {
    const heldHome=setup('native-held-lock'),heldFile=write(heldHome,[meta,user,normal]);
    const beforeHeld=fs.readFileSync(heldFile);
    const owner=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "$f=[IO.File]::Open($env:CC_UNLOCK_LOCK_FIXTURE,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::ReadWrite);try{[Console]::WriteLine('READY');[Console]::ReadLine()|Out-Null}finally{$f.Dispose()}"],
      {windowsHide:true,env:{...process.env,CC_UNLOCK_LOCK_FIXTURE:path.join(heldHome,'thread-writer-locks/active.lock')},stdio:['pipe','pipe','pipe']});
    const exited=new Promise((resolve,reject)=>{owner.once('error',reject);owner.once('exit',resolve);});
    try {
      await new Promise((resolve,reject)=>{
        let output='',err='';const timer=setTimeout(()=>reject(Error('Fixture lock owner did not start')),10000);
        owner.stdout.on('data',b=>{output+=b;if(output.includes('READY')){clearTimeout(timer);resolve();}});
        owner.stderr.on('data',b=>{err+=b;});
        owner.once('exit',code=>{clearTimeout(timer);if(!output.includes('READY'))reject(Error('Fixture lock owner exited: '+code+' '+err));});
        owner.once('error',e=>{clearTimeout(timer);reject(e);});
      });
      const blocked=clean(heldHome);
      assert.equal(blocked.ok,false);
      assert.equal(blocked.locksStatus,'failed');
      assert.equal(blocked.sessionsStatus,'completed');
      assert.equal(blocked.locksRemoved,1,'Other lock deletions still succeed');
      assert.equal(blocked.filesScanned,1);
      assert.equal(blocked.recordsCleared,1);
      assert(blocked.failures.some(f=>f.stage==='locks'&&['EPERM','EACCES','EBUSY'].includes(f.code)));
      unchangedOutside(beforeHeld,fs.readFileSync(heldFile),patchesForLine(Buffer.from(JSON.stringify(meta)+'\r'),0));
      assert(fs.existsSync(path.join(heldHome,'thread-writer-locks/active.lock')),'Held lock remains, without gating session cleanup');
      nativeLock={execution:'completed',code:blocked.failures[0].code,sessionStatus:blocked.sessionsStatus,recordsCleared:blocked.recordsCleared};
    } finally {owner.stdin.end('\n');await exited;}
    const released=clean(heldHome);
    assert.equal(released.ok,true);
    assert.equal(released.locksRemoved,1,'Retry deletes the remaining lock after its owner releases it');
    assert.equal(released.recordsCleared,0,'Retry leaves already-cleared session and message text intact');
  }

  const workerHome=setup('worker');write(workerHome,[meta]);
  const workerResult=await new Promise((resolve,reject)=>{
    const worker=new Worker(path.join(__dirname,'electron/codex-context.cjs'),{workerData:{home:workerHome}});
    worker.once('message',resolve);worker.once('error',reject);
  });
  assert.equal(workerResult.recordsCleared,1);
  const report={execution:'completed',verdict:'passed',fixtureRoot:root,checks:['locks attempted first','current and archived sessions','Unicode and CRLF byte preservation','user and assistant text preserved','unfinished tail preserved','idempotence','concurrent append','conflicting write does not block another session','EPERM does not block writable sessions','no symlink traversal','native Windows held lock does not block session cleanup','remaining lock removed on retry','worker execution'],nativeLock,realSessionsModified:false};
  fs.writeFileSync(path.join(out,'codex-context-test.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1;});
