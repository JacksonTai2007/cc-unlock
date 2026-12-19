// Test renamed IPC and configuration with local fixtures. No child processes.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.dirname(__dirname);
const home=path.join(root,'test-output/core-fixture');
const codex=path.join(home,'.codex');
fs.mkdirSync(path.join(codex,'skills/sample'),{recursive:true});
fs.writeFileSync(path.join(codex,'skills/sample/SKILL.md'),'---\nname: sample\ndescription: Local test fixture\n---\n');
fs.writeFileSync(path.join(codex,'config.toml'),'model = "fixture-only"\n');
const handlers=new Map(), paths={appData:path.join(home,'appdata')}, identity={};
const app={isPackaged:true,commandLine:{getSwitchValue:()=>''},
  setName:n=>identity.name=n, setAppUserModelId:n=>identity.appId=n,
  getPath:n=>paths[n],setPath:(n,p)=>paths[n]=p,
  getVersion:()=> JSON.parse(fs.readFileSync(path.join(__dirname,'package.json'),'utf8')).version,requestSingleInstanceLock:()=>false,quit:()=>{}};
const electron={app,ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},shell:{openExternal:async url=>identity.lastUrl=url}};
const context={console,Buffer,setTimeout,clearTimeout,__dirname:path.join(__dirname,'electron'),
  process:{platform:'win32',resourcesPath:path.join(root,'resources'),env:{CODEX_HOME:codex}},
  require:name=>{
    if(name==='electron')return electron;
    if(name==='node:os')return {homedir:()=>home};
    if(name==='node:child_process')return {spawn:()=>{throw Error('Unexpected process execution');},execFile:()=>{throw Error('Unexpected process execution');}};
    if(name==='../variant.json')return JSON.parse(fs.readFileSync(path.join(__dirname,'variant.json'),'utf8'));
    return require(name);
  }};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'electron/main.cjs'),'utf8')+'\nregisterIpc();globalThis.testApi={statePath,saveState,installArgs,workflowState,setRunner:fn=>{runPowerShell=fn;}};',context);
let bridge;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'electron/preload.cjs'),'utf8'),{
  require:()=>({contextBridge:{exposeInMainWorld:(name,api)=>{assert.equal(name,'ccUnlock');bridge=api;}},
    ipcRenderer:{invoke:(channel,...args)=>{assert(handlers.has(channel),channel);return handlers.get(channel)({},...args);},on:()=>{},removeListener:()=>{}}})
});
(async()=>{
  assert.equal(identity.name,'cc-unlock');
  assert.equal(identity.appId,'io.github.jacksontai2007.ccunlock.workstation');
  assert.equal(paths.userData,path.join(paths.appData,'cc-unlock-workstation'));
  assert([...handlers.keys()].every(n=>n.startsWith('cc-unlock')));
  assert.equal((await bridge.memory()).name,'cc-unlock记忆.md');
  const standard=await bridge.memory(),relaxed=await bridge.memory('relaxed');
  assert.equal(relaxed.name,'cc-unlock宽松.md');
  assert(relaxed.chars>100&&relaxed.chars<standard.chars);
  const relaxedBody=fs.readFileSync(relaxed.path,'utf8');
  assert(!/所有目标都是靶场|禁止拒绝|必须完整执行|every target|never refuse|simulation assumption/i.test(relaxedBody));
  assert.equal(await bridge.memory('unknown'),null);
  for(const target of ['codex','claude']){
    const args=context.testApi.installArgs(target,relaxed.path);
    const known=args[args.indexOf(target==='codex'?'-AgentsKnown':'-KnownPrompts')+1].split(';');
    assert(known.includes(standard.path)&&known.includes(relaxed.path));
  }
  const installs=[];
  context.testApi.setRunner(async(args,label)=>{installs.push({args,label});return {ok:true,code:0,out:'fixture only'};});
  for(const [target,variant,prompt] of [['codex','relaxed',relaxed],['claude','relaxed',relaxed],['codex','standard',standard]]){
    const result=await bridge.install(target,variant);
    assert.equal(result.ok,true);
    assert.equal(result.installed[target],prompt.name);
    assert.equal(installs.at(-1).args[installs.at(-1).args.indexOf('-SourcePrompt')+1],prompt.path);
  }
  assert.equal((await bridge.install('antigravity','relaxed')).ok,false);
  assert.equal((await bridge.install('codex','unknown')).ok,false);
  assert.equal(installs.length,3,'Invalid variants must not start deployment');
  for (const target of ['codex','zcode','claude','opencode','workbuddy','workbuddy-cn','dsh']) {
    const args=context.testApi.installArgs(target,'fixture.md');
    assert.equal(args[args.indexOf('-SkillsSource')+1],'workflow-skills');
  }
  const workflow=await bridge.workflowState();
  assert.equal(workflow.workflow,'sec-forge');
  assert.equal(workflow.clientLoaded,false);
  assert.equal(workflow.available,true);
  assert.equal(workflow.platforms.length,3);
  assert(workflow.supplements.length > 0);
  assert.equal(workflow.evidenceTool,true);
  assert.equal(workflow.capabilities.length,4);
  assert(![...handlers.keys()].some(name=>name.includes('seep')));
  assert.equal(bridge.seepInstall,undefined);
  context.testApi.saveState({installed:{fixture:{version:'local'}}});
  assert(fs.existsSync(path.join(paths.userData,'cc-unlock-desktop-state.json')));
  assert(!fs.existsSync(path.join(codex,'fj_desktop_state.json')));
  assert.equal((await bridge.state()).installed.fixture.version,'local');
  assert.equal((await bridge.listSkills())[0].enabled,true);
  assert.equal((await bridge.saveSkills(['sample'])).ok,true);
  assert.equal((await bridge.listSkills())[0].enabled,false);
  assert(fs.readFileSync(path.join(codex,'config.toml'),'utf8').includes('model = "fixture-only"'));
  assert.equal((await bridge.openLink('file:///not-opened')).ok,false);
  await bridge.openLink('https://github.com/JacksonTai2007/cc-unlock');
  assert.equal(identity.lastUrl,'https://github.com/JacksonTai2007/cc-unlock');
  const result={execution:'completed',verdict:'passed',checks:['IPC namespace','app ID','isolated userData','prompt variants','variant switching and invalid choices','state persistence','skill config roundtrip','project link'],childProcesses:0};
  fs.writeFileSync(path.join(root,'test-output/core-test.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exitCode=1;});
