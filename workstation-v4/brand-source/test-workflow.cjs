// Fixture-only regression: never changes the user's real client homes or runs samples.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const root = path.dirname(__dirname);
const resources = path.join(root, 'resources');
const fixture = fs.mkdtempSync(path.join(root, 'test-output', 'workflow-'));
const checks = [];
function ps(script, args = [], env = {}) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    {encoding:'utf8', env:{...process.env, ...env}, windowsHide:true, timeout:120000});
  if (r.error) throw r.error;
  return {code:r.status, out:r.stdout + r.stderr};
}
function write(file, text) { fs.mkdirSync(path.dirname(file), {recursive:true}); fs.writeFileSync(file, text); }
function check(condition, message) { assert(condition, message); checks.push(message); }
const prompt = path.join(fixture, 'fixture-prompt.md');
write(prompt, '# Fixture instructions\nFollow the current test task only.\n');
const bundle = JSON.parse(fs.readFileSync(path.join(resources, 'workflow-skills/bundle.json')));
check(bundle.controller === 'sec-forge', 'sec-forge is the sole bundled controller');
check(JSON.stringify(bundle.skills) === '["sec-forge"]', 'only sec-forge is deployed');
check(!fs.existsSync(path.join(resources, 'workflow-skills/softseep')), 'legacy Seep controller excluded from default workflow');
check(bundle.revision === '2026-12-16' && bundle.capabilities.length === 4, 'upgraded sec-forge revision and capabilities included');
check(fs.readFileSync(path.join(resources,'workflow-skills/sec-forge/SKILL.md'),'utf8').includes('references/tool-adapters.md'), 'entry routes to integrated tooling');
check(fs.existsSync(path.join(resources,'workflow-skills/sec-forge/scripts/evidence.py')), 'read-only evidence helper included');
check(!fs.existsSync(path.join(resources,'workflow-skills/sec-forge/android-reverse/artifacts')), 'private task artifacts excluded');
for (const target of ['codex', 'claude']) {
  const home = path.join(fixture, target);
  const personal = '# Personal instructions\nPreserve my notes.\n';
  const instructions = path.join(home, target === 'codex' ? 'AGENTS.md' : 'CLAUDE.md');
  write(instructions, personal);
  write(path.join(home, 'skills/personal/SKILL.md'), '---\nname: personal\ndescription: fixture\n---\n');
  write(path.join(home, 'skills/sec-forge/SKILL.md'), '---\nname: sec-forge\ndescription: personal revision\n---\n');
  write(path.join(home, 'skills/sec-forge/my-notes.txt'), 'personal skill notes');
  if (target === 'codex') write(path.join(home, 'config.toml'), 'model = "fixture-only"\n');
  const script = path.join(resources, target === 'codex' ? 'install.ps1' : 'install-claude.ps1');
  const homeArgs = [target === 'codex' ? '-CodexHome' : '-ClaudeHome', home];
  const install = ps(script, [...homeArgs, '-SourcePrompt', prompt, '-SkillsSource', 'workflow-skills', ...(target === 'codex' ? ['-InjectAgents'] : [])]);
  write(path.join(fixture, target + '-install.log'), install.out);
  check(install.code === 0, target + ' fixture installation succeeds: ' + install.out.slice(-350));
  check(fs.existsSync(path.join(home, 'skills/sec-forge/supplements/INDEX.md')), target + ' deploys full sec-forge references');
  check(!fs.existsSync(path.join(home, 'skills/seep-tools/SKILL.md')), target + ' does not deploy obsolete adapter');
  check(!fs.existsSync(path.join(home, 'skills/softseep')), target + ' does not deploy the legacy controller');
  check(fs.existsSync(path.join(home, 'skills/personal/SKILL.md')), target + ' preserves unrelated skill');
  check(fs.readFileSync(instructions, 'utf8').includes(personal.trim()), target + ' preserves personal prompt content');
  if (target === 'codex') check(!fs.readFileSync(path.join(home,'config.toml'),'utf8').includes('enabled = false'), 'Codex installation does not disable unrelated skills');
  const statePath = path.join(home,'cc-unlock-prompts/cc-unlock-install-state.json');
  const state = JSON.parse(fs.readFileSync(statePath,'utf8'));
  state.installedSkills = [...[state.installedSkills].flat(), 'seep-tools'];
  write(statePath, JSON.stringify(state));
  write(path.join(home,'skills/seep-tools/SKILL.md'),'---\nname: seep-tools\ndescription: retired managed fixture\n---\n');
  const reinstallArgs = [...homeArgs, '-SourcePrompt', prompt, '-SkillsSource', 'workflow-skills', ...(target === 'codex' ? ['-InjectAgents'] : [])];
  check(ps(script,reinstallArgs).code === 0, target + ' upgrade succeeds');
  check(!fs.existsSync(path.join(home,'skills/seep-tools')), target + ' removes previously managed obsolete adapter');
  write(path.join(home,'skills/seep-tools/SKILL.md'),'---\nname: seep-tools\ndescription: personal fixture\n---\n');
  check(ps(script,reinstallArgs).code === 0, target + ' reinstall succeeds');
  check(fs.existsSync(path.join(home,'skills/seep-tools/SKILL.md')), target + ' leaves independently installed adapter untouched');
  const uninstall = ps(script, [...homeArgs, '-Uninstall']);
  write(path.join(fixture, target + '-uninstall.log'), uninstall.out);
  check(uninstall.code === 0, target + ' fixture uninstall succeeds: ' + uninstall.out.slice(-350));
  check(fs.readFileSync(path.join(home,'skills/sec-forge/my-notes.txt'),'utf8') === 'personal skill notes', target + ' restores prior sec-forge customization');
  check(fs.readFileSync(instructions,'utf8') === personal, target + ' restores exact personal prompt');
  check(fs.existsSync(path.join(home,'skills/seep-tools/SKILL.md')), target + ' uninstall preserves unrelated adapter');
}
const result = {execution:'completed', verdict:'passed', fixture, checks, network:'NOT_RUN', realClientHomes:'NOT_TOUCHED', modelRequests:'NOT_RUN'};
write(path.join(root,'test-output/workflow-test.json'), JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
