const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const assets = path.join(root,'dist/assets');
const bundle = fs.readdirSync(assets).filter(n=>/^index-.*\.js$/.test(n));
if(bundle.length!==1) throw Error('Renderer bundle is not unique');
const file=path.join(assets,bundle[0]);
let code=fs.readFileSync(file,'utf8');
const marker='// cc-unlock-workbench:start';
const start=code.indexOf(marker)>=0?code.indexOf(marker):code.indexOf('function ContextExtension(')>=0?code.indexOf('function ContextExtension('):code.indexOf('function Ug(');
const end=code.indexOf('const CCClientLogo',start);
if(start<0||end<0) throw Error('Renderer component boundary not found');
code=code.slice(0,start)+marker+'\n'+['workbench.js','pages.js'].map(name=>fs.readFileSync(path.join(root,'ui',name),'utf8')).join('\n')+'\n'+code.slice(end);
// Keep the selected prompt variant through the existing parent state and IPC flow.
const installStart=code.indexOf('H=q.useCallback(async');
const installEnd=code.indexOf(',Cl=q.useCallback',installStart);
if(installStart<0||installEnd<0)throw Error('Deployment callback boundary not found');
code=code.slice(0,installStart)+`H=q.useCallback(async (p,variant="standard")=>{
  y("");E(variant==="relaxed"?"正在部署宽松版提示词…":"正在部署…");d("busy");r(!0);
  try{
    const V=await sl.install(p,variant);n(V.installed||{});
    if(V.ok){E(variant==="relaxed"?"宽松版提示词部署完成":["codex","claude"].includes(p)?"原版提示词与技能部署完成":["cursor","doubao"].includes(p)?"提示词部署完成":"提示词与技能部署完成");d("ok");}
    else{E("部署未完成（退出码 "+V.code+"）");d("err");if((V.error||V.out||"").includes("记忆文件为空")){_("error");N("提示词文件为空：请检查 resources/memory 目录中的 .md 文件");}}
  }catch(error){E("部署未完成："+String(error.message||error));d("err");}
  finally{r(!1);O();}
},[O])`+code.slice(installEnd);
code=code.replace('onInstall:()=>H(dt.id)','onInstall:variant=>H(dt.id,variant)');
code=code.replace('children:"工作区"','children:"部署工作区"').replace('children:"提示词与技能 · 本地部署"','children:"LOCAL / 本机控制台"');
const tutorial=[
  '01  选择客户端',
  '在左侧选择已安装的客户端。Cursor 和豆包只部署提示词；其余支持项同时部署 sec-forge。',
  '',
  '02  部署配置',
  '核对提示词来源后点击部署。Codex 和 Claude 可选“部署原版”或“部署宽松版”；原版文件保留，宽松版仅精简工作流程。查看操作日志，确认文件写入结果。提示词源文件位于 resources/memory。',
  '',
  '03  在客户端使用',
  '按日志提示重启客户端或打开新会话，直接提交任务。部署记录不等于运行时已加载，实际加载以客户端表现为准。',
  '',
  'Antigravity 1M 上下文扩展',
  '独立开关，不随提示词部署启用。修改前需退出后端；只修改本地预算相关字节。关闭时按恢复记录撤销本模块，不影响 Gemini OFF。服务端满窗能力须单独验证。',
  '',
  'Codex 上下文清理',
  '一键先删除锁文件，再清理会话中匹配的旧版协作模式指令。保留对话正文，无需退出 Codex；不会重置正在运行的模型上下文。',
  '',
  '还原与移除',
  '“还原提示词”保留技能；“移除部署”移除本工具管理的配置，不卸载客户端。结果及无法处理的项目均显示在日志中。'
].join('\n');
const metaStart=code.indexOf('Bt='),metaEnd=code.indexOf(',_d=',metaStart);
if(metaStart<0||metaEnd<0)throw Error('Client description not found');
code=code.slice(0,metaStart)+'Bt='+JSON.stringify('将当前提示词与适用技能部署到客户端。保留用户已有配置，按操作日志确认结果。')+code.slice(metaEnd);
const guideStart=code.indexOf('Xh='),guideEnd=code.indexOf(',Zh=',guideStart);
if(guideStart<0||guideEnd<0)throw Error('Tutorial boundary not found');
code=code.slice(0,guideStart)+'Xh='+JSON.stringify(tutorial)+code.slice(guideEnd);
code=code.replace('Lh="https://github.com/JacksonTai2007/cc-unlock"','Lh="https://github.com/JacksonTai2007/cc-unlock#readme"');
const edits=[
  ['ul("workflow","sec-forge",ir)','ul("workflow","sec-forge",CCWorkflowIcon)'],
  ['ul("skills","Skills 管理",Ag)','ul("skills","Skills 管理",CCSkillsIcon)'],
  ['ul("tutorial","使用教程",bg)','ul("tutorial","使用教程",CCHelpIcon)'],
  ['h.jsx(nr,{size:16})','h.jsx(CCRepositoryIcon,{size:16})'],
  ['h.jsx(cr,{size:16})','h.jsx(CCRepositoryIcon,{size:16})'],
  ['h.jsx(Eg,{size:16})','h.jsx(CCHelpIcon,{size:16})'],
  ['h.jsx(Og,{size:16})','h.jsx(CCInfoIcon,{size:16})'],
  ['正在卸载 …','正在移除部署…'],
  ['已卸载 · 技能已一并清除','部署移除完成 · 详情见日志'],
  ['卸载失败（退出码 ','移除未完成（退出码 '],
  ['正在安装 …','正在部署…'],
  ['E("已安装 · 提示词与技能库已写入")','E(["cursor","doubao"].includes(p)?"提示词部署完成":"提示词与技能部署完成")'],
  ['安装失败（退出码 ','部署未完成（退出码 '],
  ['记忆文件为空：请先把提示词粘进 memory 目录下的 .md 文件','提示词文件为空：请检查 resources/memory 目录中的 .md 文件'],
  ['正在装回原始记忆 …','正在还原提示词…'],
  ['原始记忆已装回 · 自动重注入已暂停','提示词还原完成 · 详情见日志'],
  ['装回失败（退出码 ','还原未完成（退出码 ']
];
for(const [before,after] of edits)code=code.replace(before,after);
// The two old repository entries opened the same page. Keep one, plus the README link.
const duplicate=code.indexOf('h.jsxs("button",{type:"button",className:"settings-nav-item","aria-label":"项目仓库"');
if(duplicate>=0){
  const following=code.indexOf('h.jsxs("button",{type:"button",className:"settings-nav-item","aria-label":"使用文档"',duplicate);
  if(following<0)throw Error('Repository navigation boundary not found');
  code=code.slice(0,duplicate)+code.slice(following);
}
fs.writeFileSync(file,code);
fs.copyFileSync(path.join(root,'cc-unlock.css'),path.join(root,'dist/cc-unlock.css'));
