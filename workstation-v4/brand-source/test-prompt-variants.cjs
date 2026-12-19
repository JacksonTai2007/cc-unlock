// Exercise the existing installers against disposable homes, never live client files.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=path.dirname(__dirname),resources=path.join(root,'resources');
const out=path.join(root,'test-output');
fs.mkdirSync(out,{recursive:true});
const fixture=fs.mkdtempSync(path.join(out,'prompt-variants-'));
const standard=path.join(fixture,'standard.md');
const relaxed=path.join(resources,'memory/variants/cc-unlock宽松.md');
const original=path.join(resources,'memory/cc-unlock记忆.md');
const originalBytes=fs.readFileSync(original);
const standardBody='# Standard fixture\nOnly a harmless installer test.\n';
const relaxedBody=fs.readFileSync(relaxed,'utf8').trim();
fs.writeFileSync(standard,standardBody);
const skills=path.join(fixture,'empty-skills');fs.mkdirSync(skills);
const userHead='# User settings\nKeep my edits.\n';
const userTail='\n# User tail\nDo not restore deleted sections.\n';
const read=file=>fs.readFileSync(file,'utf8');
const checks=[];
for(const client of ['codex','claude']){
  const home=path.join(fixture,client);fs.mkdirSync(home);
  const instructions=path.join(home,client==='codex'?'AGENTS.md':'CLAUDE.md');
  fs.writeFileSync(instructions,userHead);
  if(client==='codex')fs.writeFileSync(path.join(home,'config.toml'),'model = "fixture-only"\n');
  for(const [index,prompt] of [standard,relaxed,relaxed,standard].entries()){
    const args=['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(resources,client==='codex'?'install.ps1':'install-claude.ps1'),
      client==='codex'?'-CodexHome':'-ClaudeHome',home,'-SourcePrompt',prompt];
    if(client==='codex')args.push('-NoSkills','-InjectAgents','-AgentsKnown',standard+';'+relaxed);
    else args.push('-SkillsSource',skills,'-KnownPrompts',standard+';'+relaxed);
    execFileSync('powershell.exe',args,{cwd:root,windowsHide:true,encoding:'utf8',timeout:30000});
    if(index===0)fs.appendFileSync(instructions,userTail);
    const content=read(instructions),wanted=prompt===standard?standardBody.trim():relaxedBody;
    assert(content.includes(userHead.trim())&&content.includes(userTail.trim()),client+' preserves user content');
    assert.equal(content.split(wanted).length-1,1,client+' contains exactly one selected prompt');
    assert(!content.includes(prompt===standard?relaxedBody:standardBody.trim()),client+' removes previous managed variant');
    if(client==='codex'){
      const config=read(path.join(home,'config.toml'));
      assert(config.includes('model = "fixture-only"'));
      assert(config.includes(path.basename(prompt)),'Codex active configuration selects the variant');
      assert.equal(read(path.join(home,'cc-unlock-prompts',path.basename(prompt))).trim(),wanted);
    }
  }
  checks.push(client+': standard → relaxed → relaxed → standard; user edits preserved');
}
assert(fs.readFileSync(original).equals(originalBytes),'The original bundled prompt is untouched');
const result={execution:'completed',verdict:'passed',fixtureOnly:true,checks,originalUnchanged:true,liveDeployment:false};
fs.writeFileSync(path.join(out,'prompt-variants-test.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
