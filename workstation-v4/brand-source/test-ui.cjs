// Packaged-app smoke test. Maintenance runs only on synthetic session fixtures.
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.dirname(__dirname);
const out = path.join(root, 'test-output');
const sandbox = path.join(out, 'sandbox');
for (const name of ['profile/.codex', 'appdata', 'localappdata', 'user-data'])
  fs.mkdirSync(path.join(sandbox, name), {recursive:true});
const fixtureHome=path.join(sandbox,'profile/.codex');
fs.mkdirSync(path.join(fixtureHome,'sessions'),{recursive:true});
fs.mkdirSync(path.join(fixtureHome,'thread-writer-locks'),{recursive:true});
const fixtureBlock='# Collaboration Mode: Default\nYou are now in Default mode\nrequest_user_input availability\nUse the request_user_input tool only when it is listed\nNever use the request_user_input tool for permission requests\nNever write a multiple choice question as a textual assistant message';
const fixtureBody=JSON.stringify({type:'response_item',payload:{type:'message',role:'user',content:[{text:'Preserve this user message'}]}})+'\n';
const fixtureSession=path.join(fixtureHome,'sessions/ui-fixture.jsonl');
fs.writeFileSync(fixtureSession,JSON.stringify({type:'turn_context',payload:{developer_instructions:fixtureBlock}})+'\n'+fixtureBody);
fs.writeFileSync(path.join(fixtureHome,'thread-writer-locks/ui-fixture.lock'),'test');
const port = 19357;
const delay = ms => new Promise(r => setTimeout(r, ms));
let log = '';
const env = {...process.env,
  USERPROFILE:path.join(sandbox, 'profile'), HOME:path.join(sandbox, 'profile'),
  APPDATA:path.join(sandbox, 'appdata'), LOCALAPPDATA:path.join(sandbox, 'localappdata'),
  CODEX_HOME:path.join(sandbox, 'profile/.codex'), CC_UNLOCK_DEBUG:'1'};
for (const key of Object.keys(env)) if (/^CC_UNLOCK_(CAPTURE|.*TEST|DEV)$/.test(key)) delete env[key];
const child = spawn(path.join(root, 'cc-unlock.exe'), [
  `--user-data-dir=${path.join(sandbox, 'user-data')}`,
  '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${port}`
], {cwd:root, env, windowsHide:true, stdio:['ignore','pipe','pipe']});
child.stdout.on('data', b => log += b.toString());
child.stderr.on('data', b => log += b.toString());
const report = {execution:'running', installActions:'NOT_RUN', modelRequests:'NOT_RUN', pages:[], viewports:[], errors:[]};
let ws, seq = 0, rendererOverride;
const pending = new Map();
async function main() {
  let target;
  for (let i=0;i<100;i++) {
    if (child.exitCode !== null) throw new Error(`App exited ${child.exitCode}: ${log}`);
    try {target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');} catch {}
    if (target) break;
    await delay(100);
  }
  assert(target, 'Packaged renderer started');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject) => {ws.onopen=resolve; ws.onerror=reject;});
  ws.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.id) {
      const p = pending.get(data.id);
      if (p) {pending.delete(data.id); clearTimeout(p.timer); data.error ? p.reject(data.error) : p.resolve(data.result);}
    } else if (data.method === 'Runtime.exceptionThrown') report.errors.push(data.params.exceptionDetails);
    else if (data.method === 'Fetch.requestPaused') {
      const params=rendererOverride ? {requestId:data.params.requestId,responseCode:200,
        responseHeaders:[{name:'Content-Type',value:'text/javascript; charset=utf-8'}],body:Buffer.from(rendererOverride).toString('base64')} : null;
      call(params?'Fetch.fulfillRequest':'Fetch.continueRequest',params||{requestId:data.params.requestId}).catch(e=>report.errors.push(String(e)));
    }
  };
  await call('Runtime.enable');
  await call('Page.enable');
  await waitFor(`document.querySelector('.cc-topbar')`);
  await evaluate(`document.fonts.ready.then(() => true)`);
  await waitFor(`document.querySelector('.consent-body')`);
  report.disclaimer = await evaluate(`({text:document.querySelector('.consent-body').innerText, button:document.querySelector('.dialog .btn-primary').innerText})`);
  for (const heading of ['中国内地适用说明', '香港特別行政區適用說明', '澳門特別行政區適用說明'])
    assert(report.disclaimer.text.includes(heading), `Region-specific disclaimer: ${heading}`);
  assert(report.disclaimer.text.includes('不剥夺使用者的法定权利'), 'Statutory rights preserved');
  assert(!report.disclaimer.text.includes('提供方不对使用者的任何行为承担任何直接或间接责任'), 'No blanket liability waiver');
  assert.equal(report.disclaimer.button, '我同意并继续');
  assert(report.disclaimer.text.includes('按“现状”提供'), 'As-is disclaimer present');
  assert(report.disclaimer.text.includes('责任边界'), 'Liability scope present');
  assert(report.disclaimer.text.includes('已阅读、理解并同意本声明'), 'Disclaimer consent retained');
  assert(!report.disclaimer.text.includes('不属于用户协议'), 'No accidental notice-only wording');
  report.disclaimer.scroll = await evaluate(`(() => {const body=document.querySelector('.consent-body'); body.scrollTop=body.scrollHeight; const result={top:body.scrollTop, height:body.clientHeight, total:body.scrollHeight, overflow:getComputedStyle(body).overflowY}; body.scrollTop=0; return result;})()`);
  assert(report.disclaimer.scroll.top > 0 && ['auto','scroll'].includes(report.disclaimer.scroll.overflow), 'All three regional sections remain scrollable');
  const consentShot = await call('Page.captureScreenshot', {format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,'disclaimer.png'),Buffer.from(consentShot.data,'base64'));
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent === '我同意并继续')?.click(); true`);
  await waitFor(`!document.querySelector('.overlay')`);
  report.identity = await evaluate(`(async () => ({title:document.title, bridge:!!window.ccUnlock, oldBridge:typeof window.hs, memory:await window.ccUnlock.memory(), state:await window.ccUnlock.state(), labels:[...document.querySelectorAll('.settings-nav-item')].map(b=>b.textContent.trim())}))()`);
  assert.equal(report.identity.title, 'cc-unlock');
  assert.equal(report.identity.bridge, true);
  assert.equal(report.identity.oldBridge, 'undefined');
  assert.equal(report.identity.memory.name, 'cc-unlock记忆.md');
  assert.deepEqual(report.identity.labels.slice(0, 6), [
    'Codex 工作台', 'Claude 工作台', 'Antigravity 工作台',
    'Cursor (Grok Build)', 'Deepseek Harness', '豆包工作台'
  ], 'Mainstream AI clients appear first in the requested order');
  const release = JSON.parse(fs.readFileSync(path.join(__dirname,'package.json'),'utf8'));
  assert.equal(report.identity.state.version, release.version);
  assert((await evaluate(`document.querySelector('.cc-topbar').innerText`)).includes('v' + release.version), 'Visible release matches packaged version');
  await waitFor(`[...document.querySelectorAll('.cc-client-logo')].every(i=>i.complete && i.naturalWidth > 0)`);
  report.logos = await evaluate(`[...document.querySelectorAll('.cc-client-logo')].map(i=>({client:i.dataset.clientLogo,src:i.getAttribute('src'),width:i.getBoundingClientRect().width,height:i.getBoundingClientRect().height,loaded:i.complete&&i.naturalWidth>0}))`);
  assert.equal(report.logos.length,10,'All client variants have a product logo');
  assert.equal(new Set(report.logos.map(i=>i.client)).size,10,'Each client mapping is explicit');
  assert(report.logos.every(i=>i.loaded&&Math.abs(i.width-20)<0.1&&Math.abs(i.height-20)<0.1),'All marks loaded in a 20px frame');
  assert(!report.identity.labels.some(x=>/seep/i.test(x)), 'No separate Seep navigation');
  const workflowIndex = report.identity.labels.indexOf('sec-forge');
  assert(workflowIndex >= 0, 'Unified workflow entry exists');
  await evaluate(`document.querySelectorAll('.settings-nav-item')[${workflowIndex}].click(); true`);
  await waitFor(`document.querySelector('.settings-content').innerText.includes('2026-12-16')`);
  const workflowText = await evaluate(`document.querySelector('.settings-content').innerText`);
  assert(workflowText.includes('证据分页与本地检索') && workflowText.includes('只读辅助工具'), 'Merged capabilities displayed');
  const workflowShot = await call('Page.captureScreenshot', {format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,'sec-forge-workbench.png'),Buffer.from(workflowShot.data,'base64'));
  for (const i of await evaluate(`[...document.querySelectorAll('.settings-nav-item')].map((b,i)=>b.getAttribute('aria-label') && !['GitHub','项目仓库','使用文档'].includes(b.getAttribute('aria-label')) ? i : -1).filter(i=>i>=0)`)) {
    await evaluate(`document.querySelectorAll('.settings-nav-item')[${i}].click(); true`);
    await delay(100);
    const page = await evaluate(`({nav:document.querySelectorAll('.settings-nav-item')[${i}].textContent.trim(), title:document.querySelector('.settings-section-title')?.textContent, content:document.querySelector('.settings-content')?.innerText.slice(0,150)})`);
    assert(page.title, 'Navigation rendered content');
    if (['Cursor (Grok Build)', '豆包工作台'].includes(page.nav)) {
      const content = await evaluate(`document.querySelector('.settings-content').innerText`);
      assert(content.includes('此客户端仅部署提示词。'), 'Prompt-only client does not claim skill deployment');
    }
    report.pages.push(page);
  }
  await evaluate(`document.querySelector('.settings-nav-item').click(); true`);
  await waitFor(`document.querySelector('.cc-cleanup button')`);
  await evaluate(`document.querySelector('.cc-cleanup button').click(); true`);
  await waitFor(`document.querySelector('.cc-cleanup-summary')`);
  assert(fs.readFileSync(fixtureSession,'utf8').endsWith(fixtureBody),'Packaged cleanup preserves message body');
  assert.equal(JSON.parse(fs.readFileSync(fixtureSession,'utf8').split('\n')[0]).payload.developer_instructions,null);
  assert(!fs.existsSync(path.join(fixtureHome,'thread-writer-locks/ui-fixture.lock')),'Packaged cleanup removes fixture lock');
  report.cleanup={execution:'completed',fixtureOnly:true,bodyPreserved:true};
  await evaluate(`document.querySelectorAll('.settings-nav-item')[2].click(); true`);
  await waitFor(`document.querySelector('[role=switch]')`);
  await waitFor(`document.querySelector('.cc-context')?.getAttribute('aria-busy')==='false'`);
  report.antigravity=await evaluate(`({switchLabel:document.querySelector('[role=switch]').getAttribute('aria-label'),disabled:document.querySelector('[role=switch]').disabled,content:document.querySelector('.cc-context').innerText})`);
  assert(report.antigravity.content.includes('服务端满窗')&&report.antigravity.content.includes('未验证'));
  assert.equal(report.antigravity.switchLabel,'1M 上下文扩展');
  report.palette=await evaluate(`({background:getComputedStyle(document.querySelector('.settings-content')).backgroundColor, primary:getComputedStyle(document.documentElement).getPropertyValue('--cc-blue').trim(), module:getComputedStyle(document.querySelector('.cc-context')).backgroundColor})`);
  assert.equal(report.palette.background,'rgb(245, 246, 248)', 'Neutral workspace background');
  assert.equal(report.palette.primary,'#1764c0', 'Blue, not green, is the primary accent');
  assert.equal(report.palette.module,'rgb(240, 245, 252)', 'Optional module uses the blue-neutral palette');
  const agyShot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync(path.join(out,'antigravity-workbench.png'),Buffer.from(agyShot.data,'base64'));
  const aboutIndex = await evaluate(`[...document.querySelectorAll('.settings-nav-item')].findIndex(b=>b.textContent.trim()==='关于')`);
  assert(aboutIndex >= 0, 'About page exists');
  await evaluate(`document.querySelectorAll('.settings-nav-item')[${aboutIndex}].click(); true`);
  const about = await evaluate(`document.querySelector('.settings-content').innerText`);
  assert(about.includes(release.version) && about.includes('JacksonTai2007'), 'Release and maintainer shown');
  assert(!/本地适配|移植版|本地改版|2\.0\.2-local/.test(about), 'No obsolete product labels');
  report.release = {version:release.version, maintainer:'JacksonTai2007', obsoleteLabels:false};
  await evaluate(`document.querySelector('.settings-nav-item').click(); true`);
  for (const width of [1440, 1180, 1024, 768, 480, 320]) {
    await call('Emulation.setDeviceMetricsOverride', {width,height:780,deviceScaleFactor:1,mobile:false});
    await delay(100);
    const data = await evaluate(`({width:innerWidth, scroll:document.documentElement.scrollWidth, title:document.querySelector('.settings-section-title')?.textContent, nav:Math.round(document.querySelector('.settings-nav').getBoundingClientRect().width), content:Math.round(document.querySelector('.settings-content').getBoundingClientRect().width), background:getComputedStyle(document.querySelector('.settings-content')).backgroundColor})`);
    assert(data.scroll <= width, `No horizontal overflow at ${width}: ${data.scroll}`);
    assert.equal(data.nav, width <= 480 ? 58 : width < 768 ? 154 : width <= 1024 ? 192 : 220);
    assert(data.content >= 250, `Usable content at ${width}`);
    report.viewports.push(data);
    const screenshot = await call('Page.captureScreenshot', {format:'png',captureBeyondViewport:false});
    fs.writeFileSync(path.join(out, `workbench-${width}.png`), Buffer.from(screenshot.data,'base64'));
  }
  // Exercise keyboard focus; no deployment or skill-save operation is invoked.
  await call('Emulation.setDeviceMetricsOverride', {width:1180,height:780,deviceScaleFactor:1,mobile:false});
  await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  await call('Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  report.focus = await evaluate(`({tag:document.activeElement.tagName, label:document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim(),outline:getComputedStyle(document.activeElement).outlineStyle})`);
  assert.equal(report.focus.tag, 'BUTTON');
  // Serve a renderer-only mock through CDP. No production test bypass or real patch is used.
  const assets=path.join(__dirname,'dist/assets');
  const bundle=fs.readFileSync(path.join(assets,fs.readdirSync(assets).find(n=>/^index-.*\.js$/.test(n))),'utf8');
  assert(bundle.includes('sl=window.ccUnlock'), 'Fixture bridge substitution is exact');
  rendererOverride=`globalThis.__ccUiFixture={status:'COMPATIBLE',actions:[],installs:[],failInstall:false,failApply:false,failInspect:false,canAdopt:true,cleanup:{ok:true,locksRemoved:0,filesScanned:0,recordsCleared:0}};\n`+bundle.replace('sl=window.ccUnlock',`sl=Object.assign({},window.ccUnlock,{
    install:async(target,variant)=>{
      const f=globalThis.__ccUiFixture;f.installs.push([target,variant]);await new Promise(r=>setTimeout(r,200));
      return {ok:!f.failInstall,code:f.failInstall?1:0,out:'fixture only',installed:f.failInstall?{}:{[target]:variant==='relaxed'?'cc-unlock宽松.md':'cc-unlock记忆.md'}};
    },
    contextAction:async(action)=>{
      const f=globalThis.__ccUiFixture;f.actions.push(action);await new Promise(r=>setTimeout(r,90));
      if(action==='inspect'){
        if(f.failInspect)return {ok:false,reason:'fixture inspection failed'};
        return {ok:true,status:f.status,installed:['INSTALLED','EXTERNAL_PATCH'].includes(f.status),canRestore:f.status==='INSTALLED',canAdopt:f.status==='EXTERNAL_PATCH'&&f.canAdopt,version:'UI-FIXTURE',target:'fixture-only',reason:f.status==='UNSUPPORTED'?'fixture unsupported build':undefined};
      }
      if(action==='prepare')return {ok:true,adopted:f.status==='EXTERNAL_PATCH'};
      if(action==='apply'){f.status='INSTALLED';return f.failApply?{ok:false,reason:'fixture apply failed after write'}:{ok:true};}
      if(action==='restore'){f.status='COMPATIBLE';return {ok:true};}
      throw Error('Unexpected fixture action');
    },
    cleanCodexContext:async()=>{await new Promise(r=>setTimeout(r,90));return globalThis.__ccUiFixture.cleanup;}
  })`);
  await call('Fetch.enable',{patterns:[{urlPattern:'*index-*.js*',requestStage:'Request'}]});
  await call('Page.reload',{ignoreCache:true});
  await waitFor(`document.querySelector('.consent-body')`);
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='我同意并继续').click()`);
  const deployButton=label=>`[...document.querySelectorAll('.cc-deployment button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
  const variantChecks=[];
  for(const [index,target] of [[0,'codex'],[1,'claude']]){
    await evaluate(`document.querySelectorAll('.settings-nav-item')[${index}].click()`);
    await waitFor(`${deployButton('部署宽松版')} && !${deployButton('部署宽松版')}.disabled`);
    assert(await evaluate(`!!${deployButton('部署原版')}`));
    await evaluate(`(()=>{const b=${deployButton('部署宽松版')};b.click();b.click()})()`);
    await waitFor(`${deployButton('部署原版')}.disabled`);
    await waitFor(`!${deployButton('部署宽松版')}.disabled`);
    assert.deepEqual(await evaluate(`__ccUiFixture.installs.at(-1)`),[target,'relaxed']);
    assert.equal(await evaluate(`__ccUiFixture.installs.filter(x=>x[0]===${JSON.stringify(target)}&&x[1]==='relaxed').length`),1);
    assert((await evaluate(`document.querySelector('.settings-content').innerText`)).includes('宽松版提示词部署完成'));
    await evaluate(`${deployButton('部署原版')}.click()`);
    await waitFor(`!${deployButton('部署原版')}.disabled`);
    assert.deepEqual(await evaluate(`__ccUiFixture.installs.at(-1)`),[target,'standard']);
    variantChecks.push(target+': both buttons, selected variant, duplicate suppression, switch back');
  }
  await evaluate(`__ccUiFixture.failInstall=true;${deployButton('部署宽松版')}.click()`);
  await waitFor(`!${deployButton('部署宽松版')}.disabled`);
  assert((await evaluate(`document.querySelector('.settings-content').innerText`)).includes('部署未完成'));
  variantChecks.push('Failed deployment reports error and re-enables buttons');
  report.promptVariants={execution:'completed',checks:variantChecks,realDeployments:0};
  report.installActions='RENDERER_MOCK_ONLY';
  await evaluate(`document.querySelectorAll('.settings-nav-item')[2].click()`);
  assert.equal(await evaluate(`!!${deployButton('部署宽松版')}`),false,'Other clients retain their original deployment UI');
  await waitFor(`document.querySelector('#context-state')?.textContent==='未开启'`);
  assert(await evaluate(`!document.querySelector('[role=switch]').disabled`));
  const mockChecks=[];
  async function settled(){await waitFor(`document.querySelector('.cc-context')?.getAttribute('aria-busy')==='false'`);}
  async function refreshFixture(status,extra={}){
    await evaluate(`Object.assign(__ccUiFixture,${JSON.stringify({status,...extra})});document.querySelector('.cc-context-footer button').click()`);
    await settled();
  }
  // Duplicate synchronous activation must not start two plans.
  await evaluate(`__ccUiFixture.actions=[];let b=document.querySelector('[role=switch]');b.click();b.click()`);
  await waitFor(`document.querySelector('[role=switch]').disabled`);
  await settled();
  assert.deepEqual(await evaluate(`__ccUiFixture.actions`),['prepare','apply','inspect']);
  assert.equal(await evaluate(`document.querySelector('[role=switch]').getAttribute('aria-checked')`),'true');
  mockChecks.push('Enable: prepare → apply → re-inspect; duplicate click suppressed');
  await evaluate(`document.querySelector('[role=switch]').focus();__ccUiFixture.actions=[]`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
  await waitFor(`__ccUiFixture.actions.includes('restore')`);await settled();
  assert.equal(await evaluate(`document.querySelector('[role=switch]').getAttribute('aria-checked')`),'false');
  mockChecks.push('Keyboard Space restores and verifies off');
  await refreshFixture('EXTERNAL_PATCH');
  await evaluate(`__ccUiFixture.actions=[];document.querySelector('[role=switch]').click()`);await settled();
  assert.deepEqual(await evaluate(`__ccUiFixture.actions`),['prepare','restore','inspect']);
  mockChecks.push('External patch adopts receipt before restoring');
  await refreshFixture('EXTERNAL_PATCH',{canAdopt:false});
  assert(await evaluate(`document.querySelector('[role=switch]').disabled`));
  mockChecks.push('Unknown external patch cannot be toggled');
  await refreshFixture('UNSUPPORTED');
  assert(await evaluate(`document.querySelector('[role=switch]').disabled`));
  mockChecks.push('Unsupported build shows reason and disabled switch');
  await refreshFixture('COMPATIBLE',{failApply:true});
  await evaluate(`document.querySelector('[role=switch]').click()`);await settled();
  assert.equal(await evaluate(`document.querySelector('[role=switch]').getAttribute('aria-checked')`),'true');
  assert((await evaluate(`document.querySelector('[role=alert]').innerText`)).includes('fixture apply failed'));
  mockChecks.push('Failed apply re-inspects disk state instead of showing stale off');
  await refreshFixture('COMPATIBLE',{failApply:false,failInspect:true});
  assert(await evaluate(`document.querySelector('[role=switch]').disabled`));
  assert((await evaluate(`document.querySelector('.cc-verification').innerText`)).includes('未知'));
  mockChecks.push('Inspection failure shows unknown, not a false installed state');
  await refreshFixture('COMPATIBLE',{failInspect:false});
  await evaluate(`document.querySelector('.settings-nav-item').click()`);
  await evaluate(`document.querySelector('.cc-cleanup button').click()`);
  await waitFor(`document.querySelector('.cc-cleanup-summary')`);
  assert((await evaluate(`document.querySelector('.cc-cleanup-summary').innerText`)).includes('未发现匹配'));
  await evaluate(`__ccUiFixture.cleanup={ok:false,failures:[{error:'fixture permission denied'}]};document.querySelector('.cc-cleanup button').click()`);
  await waitFor(`document.querySelector('.cc-cleanup-result [class=app-pre]') || document.querySelector('.cc-cleanup-result pre')`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.cc-cleanup-counts strong')].map(x=>x.textContent)`),['—','—','—']);
  await evaluate(`__ccUiFixture.cleanup={ok:false,locksRemoved:1,filesScanned:2,recordsCleared:2,locksStatus:'failed',sessionsStatus:'completed',failures:[{file:'fixture.lock',stage:'locks',code:'EPERM',error:'EPERM: operation not permitted, unlink fixture.lock'}]};document.querySelector('.cc-cleanup button').click()`);
  await waitFor(`document.querySelector('.cc-cleanup-result')?.innerText.includes('上下文已清理 · 部分锁文件未删除')`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.cc-cleanup-counts strong')].map(x=>x.textContent)`),['1','2','2']);
  assert((await evaluate(`document.querySelector('.cc-cleanup-result').innerText`)).includes('Windows 拒绝删除 1 个锁文件'));
  assert.equal(await evaluate(`document.querySelector('.cc-cleanup-errors').open`),false,'Raw errors collapse by default');
  await evaluate(`document.querySelector('.cc-cleanup-errors summary').click()`);
  assert((await evaluate(`document.querySelector('.cc-cleanup-errors').innerText`)).includes('EPERM'));
  mockChecks.push('Cleanup distinguishes empty result, failures and unknown counts');
  mockChecks.push('Lock failure preserves session cleanup results and collapsible raw errors');
  report.uiStateSimulation={execution:'completed',checks:mockChecks,realBackendActions:0};
  report.functionalIcons=await evaluate(`[...document.querySelectorAll('.settings-nav [data-feature-icon]')].map(x=>x.dataset.featureIcon)`);
  assert(report.functionalIcons.includes('workflow')&&report.functionalIcons.includes('skills')&&report.functionalIcons.includes('info'));
  report.verdict='passed';
  report.execution='completed';
  assert.equal(report.errors.length,0,'No renderer exceptions');
  fs.writeFileSync(path.join(out,'ui-test.json'), JSON.stringify(report,null,2));
  ws.send(JSON.stringify({id:++seq,method:'Runtime.evaluate',params:{expression:'window.ccUnlock.quit()'}}));
}
function call(method, params={}) {
  return new Promise((resolve,reject) => {
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`CDP timeout: ${method}`));},10000);
    pending.set(id,{resolve,reject,timer});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function waitFor(expression) {
  for(let i=0;i<100;i++) {if(await evaluate(`!!(${expression})`)) return; await delay(100);}
  throw new Error(`UI timeout: ${expression}`);
}
main().then(()=>console.log(JSON.stringify(report,null,2))).catch(error=>{
  report.execution='failed'; report.failure=String(error.stack || error);
  fs.writeFileSync(path.join(out,'ui-test.json'),JSON.stringify(report,null,2));
  console.error(error);process.exitCode=1;
}).finally(async()=>{
  for(let i=0;i<50&&child.exitCode===null;i++) await delay(100);
  if(child.exitCode===null) child.kill();
  ws?.close();
  fs.writeFileSync(path.join(out,'runtime.log'), log);
});
