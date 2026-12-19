// Renderer components use the existing React runtime (q/h) and IPC bridge (sl).
function FeatureIcon({name,size=20}) {
  const paths={
    context:['M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3','M8 9h8M8 12h8M8 15h5'],
    cleanup:['M4 5h16M8 5V3h8v2M6 5l1 16h10l1-16','M10 9v8M14 9v8'],
    workflow:['M5 5h5v5H5zM14 14h5v5h-5z','M10 7h6a1 1 0 0 1 1 1v6M7 10v6a1 1 0 0 0 1 1h6'],
    skills:['M5 4h5v5H5zM14 4h5v5h-5zM5 13h5v6H5z','M14 16h6M17 13v6'],
    help:['M5 4h6l1 2 1-2h6v16h-6l-1-2-1 2H5z','M12 6v12M7 8h2M15 8h2M7 11h2M15 11h2'],
    repository:['M6 3v12a3 3 0 0 0 3 3h7M6 7h10V3','M4 3h4v4H4zM14 3h4v4h-4zM16 16h4v4h-4z'],
    info:['M12 8v.01M12 11v6','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'],
    deploy:['M12 3v12M8 11l4 4 4-4','M4 15v5h16v-5'],
    restore:['M4 4v5h5M4 9a8 8 0 1 1 0 6','M12 8v5l3 2'],
    remove:['M4 4h11v4M4 4v16h11v-4','M10 12h11M18 9l3 3-3 3'],
    refresh:['M20 4v5h-5M20 9a8 8 0 0 0-14-3M4 20v-5h5M4 15a8 8 0 0 0 14 3'],
    log:['M5 3h14v18H5z','M8 7h8M8 11h8M8 15h5'],
    check:['M5 12l4 4L19 6'],
    alert:['M12 8v5M12 16v.01','M10.3 4.5a2 2 0 0 1 3.4 0l7.2 12.4a2 2 0 0 1-1.7 3.1H4.8a2 2 0 0 1-1.7-3.1z']
  };
  return h.jsx('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round',strokeLinejoin:'round',className:'cc-feature-icon','aria-hidden':true,focusable:false,'data-feature-icon':name,children:(paths[name]||paths.info).map((d,i)=>h.jsx('path',{d},i))});
}
const CCWorkflowIcon=()=>h.jsx(FeatureIcon,{name:'workflow'});
const CCSkillsIcon=()=>h.jsx(FeatureIcon,{name:'skills'});
const CCHelpIcon=()=>h.jsx(FeatureIcon,{name:'help'});
const CCRepositoryIcon=()=>h.jsx(FeatureIcon,{name:'repository'});
const CCInfoIcon=()=>h.jsx(FeatureIcon,{name:'info'});
function FeatureHeading({icon,eyebrow,title,id}) {
  return h.jsxs('div',{className:'cc-feature-heading',children:[
    h.jsx('span',{className:'cc-feature-mark',children:h.jsx(FeatureIcon,{name:icon,size:24})}),
    h.jsxs('div',{children:[h.jsx('div',{className:'cc-eyebrow',children:eyebrow}),h.jsx('h2',{id,children:title})]})]});
}
function ActionLabel({icon,children}) {return h.jsxs(h.Fragment,{children:[h.jsx(FeatureIcon,{name:icon,size:16}),children]});}

function ContextExtension({disabled}) {
  const [info,setInfo]=q.useState(null);
  const [phase,setPhase]=q.useState('');
  const [error,setError]=q.useState('');
  const [notice,setNotice]=q.useState('');
  const mounted=q.useRef(false),running=q.useRef(false);
  const pending=!!phase;
  const inspect=q.useCallback(async()=>{
    const next=await sl.contextAction('inspect');
    if(!next.ok)throw Error(next.reason||'无法读取上下文模块状态');
    if(mounted.current)setInfo(next);
    return next;
  },[]);
  const refresh=q.useCallback(async()=>{
    if(running.current)return;
    running.current=true;setPhase('正在读取状态…');setError('');
    try {await inspect();}
    catch(e){if(mounted.current){setInfo(null);setError(String(e.message||e));}}
    finally{running.current=false;if(mounted.current)setPhase('');}
  },[inspect]);
  q.useEffect(()=>{mounted.current=true;refresh();return()=>{mounted.current=false;};},[refresh]);
  const on=!!info?.installed;
  const owned=info?.status==='INSTALLED'&&info?.canRestore;
  const available=info?.status==='COMPATIBLE'||owned||!!info?.canAdopt;
  const label={INSTALLED:'已开启 · 本工具管理',EXTERNAL_PATCH:info?.canAdopt?'已开启 · 可恢复':'已开启 · 外部补丁',COMPATIBLE:'未开启',UNSUPPORTED:'当前构建不支持',ERROR:'状态不可用'}[info?.status]||(pending?'正在读取状态…':'状态不可用');
  async function toggle(){
    if(running.current||disabled||!available)return;
    running.current=true;setPhase(on?'正在关闭…':'正在开启…');setError('');setNotice('');
    let failure='';
    try{
      if(on){
        if(info.status==='EXTERNAL_PATCH'){
          const plan=await sl.contextAction('prepare');
          if(!plan.ok||!plan.adopted)throw Error(plan.reason||'现有补丁没有可用的恢复记录');
        }
        const result=await sl.contextAction('restore');
        if(!result.ok)throw Error(result.reason||'恢复未完成');
      }else{
        const plan=await sl.contextAction('prepare');
        if(!plan.ok)throw Error(plan.reason||'补丁准备未完成');
        const result=await sl.contextAction('apply');
        if(!result.ok)throw Error(result.reason||'补丁安装未完成');
      }
    }catch(e){failure=String(e.message||e);}
    // A failed command can still have changed disk state. Re-read, never assume rollback.
    try{
      const next=await inspect();
      if(!failure&&!!next.installed===on)failure='操作后的磁盘状态未达到预期，请查看状态后重试。';
      if(mounted.current&&!failure)setNotice(on?'已恢复上下文模块的修改，其他补丁保持不变。':'上下文补丁已安装；实际请求预算仍需单独观察。');
    }catch(e){
      if(mounted.current)setInfo(null);
      failure+=(failure?'\n':'')+'状态复核失败：'+String(e.message||e);
    }finally{
      running.current=false;
      if(mounted.current){setError(failure);setPhase('');}
    }
  }
  const check=(name,value,text)=>h.jsxs('li',{children:[
    h.jsx('span',{className:value?'cc-check yes':'cc-check',children:value?h.jsx(FeatureIcon,{name:'check',size:16}):'—'}),
    h.jsx('span',{children:name}),h.jsx('small',{children:text})]},name);
  return h.jsxs('section',{className:'cc-context','aria-labelledby':'context-heading','aria-busy':pending,children:[
    h.jsxs('div',{className:'cc-context-head',children:[
      h.jsx(FeatureHeading,{icon:'context',eyebrow:'可选组件 / ANTIGRAVITY',title:'1M 上下文扩展',id:'context-heading'}),
      h.jsxs('div',{className:'cc-switch-control',children:[
        h.jsx('span',{id:'context-state',role:'status',children:phase||label}),
        h.jsx('button',{type:'button',role:'switch','aria-label':'1M 上下文扩展','aria-checked':on,'aria-describedby':'context-state context-help',disabled:pending||disabled||!available,className:'cc-switch'+(on?' is-on':''),onClick:toggle,children:h.jsx('span',{})})]})]}),
    h.jsxs('div',{className:'cc-budget',children:[
      h.jsxs('div',{children:[h.jsx('span',{className:'cc-budget-label',children:'目标本地预算'}),h.jsxs('strong',{children:['1,048,576',h.jsx('small',{children:'TOKENS'})]})]}),
      h.jsx('p',{id:'context-help',children:'仅调整 Windows x64 客户端的本地预算，保留自动压缩、模型窗口检查和输出限制。开启或关闭前请退出 Antigravity 后端。此数值不代表服务端已支持满窗输入。'})]}),
    error&&h.jsx('p',{className:'cc-inline-error',role:'alert',children:error}),
    notice&&h.jsx('p',{className:'cc-inline-success',role:'status',children:notice}),
    info?.status==='EXTERNAL_PATCH'&&h.jsx('p',{className:'cc-inline-note',children:info.canAdopt?'已匹配现有补丁及恢复记录。关闭时只恢复五处上下文字节，不还原整份 EXE，不影响 Gemini OFF。':'检测到外部补丁，但没有唯一、有效的恢复记录。开关暂不可用，现有修改保持不变。'}),
    info?.status==='UNSUPPORTED'&&h.jsx('p',{className:'cc-inline-note',children:info.reason||'未识别到兼容的 Windows x64 构建，不会修改文件。'}),
    h.jsxs('ul',{className:'cc-verification','aria-label':'上下文模块验证状态',children:[
      check('磁盘补丁',on,info?(on?'已匹配':'未安装'):'未知'),
      check('离线预算验证',!!info?.offlineVerified,info?.offlineVerified?'通过':'未执行'),
      check('新请求观察',!!info?.requestObserved,info?.requestObserved?'已观察':'未执行'),
      check('服务端满窗',!!info?.serverFullWindowVerified,info?.serverFullWindowVerified?'已验证':'未验证')]}),
    h.jsxs('footer',{className:'cc-context-footer',children:[
      h.jsxs('div',{children:[h.jsx('strong',{children:info?.version&&info.version!=='unknown'?'Antigravity '+info.version:'Windows x64'}),h.jsx('code',{children:info?.target||'自动定位本机安装目录'})]}),
      h.jsx('button',{type:'button',className:'btn btn-secondary',disabled:pending||disabled,onClick:refresh,children:h.jsx(ActionLabel,{icon:'refresh',children:'刷新状态'})})]})]});
}

function CodexCleanup({disabled}){
  const [pending,setPending]=q.useState(false),[result,setResult]=q.useState(null);
  const mounted=q.useRef(false),running=q.useRef(false);
  q.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function clean(){
    if(running.current||disabled)return;
    running.current=true;setPending(true);setResult(null);
    try{const next=await sl.cleanCodexContext();if(mounted.current)setResult(next);}
    catch(e){if(mounted.current)setResult({ok:false,failures:[{error:String(e.message||e)}]});}
    finally{running.current=false;if(mounted.current)setPending(false);}
  }
  const notScanned=result?.sessionsStatus==='not_run';
  const denied=result?.failures?.filter(f=>f.stage==='locks'&&['EPERM','EACCES','EBUSY'].includes(f.code))||[];
  const summary=notScanned?'会话清理未执行':result?.sessionsStatus==='completed'&&result?.locksStatus==='failed'?(result.recordsCleared?'上下文已清理 · 部分锁文件未删除':'会话检查完成 · 部分锁文件未删除'):result?.ok?(result.recordsCleared?'清理完成':'处理完成 · 未发现匹配的旧版指令'):'未全部完成 · 已完成项见下方统计';
  return h.jsxs('section',{className:'cc-context cc-cleanup','aria-labelledby':'cleanup-heading','aria-busy':pending,children:[
    h.jsxs('div',{className:'cc-context-head',children:[
      h.jsx(FeatureHeading,{icon:'cleanup',eyebrow:'本地维护 / CODEX',title:'上下文清理',id:'cleanup-heading'}),
      h.jsx('button',{type:'button',className:'btn btn-primary',disabled:pending||disabled,onClick:clean,children:h.jsx(ActionLabel,{icon:'cleanup',children:pending?'正在清理…':'一键清理上下文'})})]}),
    h.jsx('p',{className:'cc-cleanup-description',children:'一次操作：先尝试删除当前 Codex 目录内的全部 writer lock 文件，再直接清理现有及归档会话中匹配的旧版协作模式指令，保留对话正文。'}),
    h.jsx('small',{className:'cc-cleanup-limit',children:'无需退出 Codex，不创建备份。个别锁删除失败不阻断会话清理；文件无法写入或字段被并发修改时，只跳过该文件。仅修改磁盘记录，不重置当前模型内存。'}),
    pending&&h.jsx('p',{className:'cc-operation-progress',role:'status',children:'正在删除锁文件并检查会话记录，请勿重复操作。'}),
    result&&h.jsxs('div',{className:'cc-cleanup-result',role:result.ok?'status':'alert',children:[
      h.jsx('p',{className:result.ok?'cc-cleanup-summary':'cc-inline-error',children:summary}),
      denied.length>0&&h.jsx('p',{className:'cc-cleanup-limit',children:'Windows 拒绝删除 '+denied.length+' 个锁文件，已继续处理其他会话。未删除项保留并列入错误详情。'}),
      h.jsx('div',{className:'cc-cleanup-counts',children:[['已删除锁文件',result.locksRemoved],['已检查会话',notScanned?'未执行':result.filesScanned],['已清理记录',notScanned?'未执行':result.recordsCleared]].map(([label,count])=>h.jsxs('div',{children:[h.jsx('strong',{children:count??'—'}),h.jsx('span',{children:label})]},label))}),
      result.home&&h.jsx('code',{className:'cc-cleanup-path',children:result.home}),
      !!result.invalidLines&&h.jsx('p',{className:'cc-cleanup-limit',children:'跳过 '+result.invalidLines+' 条无效记录；未完成的尾行保持原样。'}),
      result.failures?.length>0&&h.jsxs('details',{className:'cc-cleanup-errors',children:[h.jsx('summary',{children:'查看 '+result.failures.length+' 条原始错误'}),h.jsx('pre',{className:'app-pre cc-inline-error',children:result.failures.map(f=>(f.code?'['+f.code+'] ':'')+(f.file?f.file+'\n':'')+f.error).join('\n\n')})]})]})]});
}

function Ug({target:l,installed:t,memory:a,busy:e,status:u,level:n,logText:c,onInstall:i,onUninstall:f,onRestoreMemory:v,onRestart:m}){
  const g=!!t,promptOnly=['cursor','doubao'].includes(l.id),native=l.id==='antigravity';
  const hasVariants=['codex','claude'].includes(l.id),deploying=q.useRef(false);
  const [relaxed,setRelaxed]=q.useState(null),[variantError,setVariantError]=q.useState('');
  q.useEffect(()=>{
    let active=true;
    if(hasVariants)sl.memory('relaxed').then(value=>{
      if(active){setRelaxed(value);setVariantError(value?'':'宽松版提示词不存在或为空，请检查 resources/memory/variants。');}
    }).catch(error=>{if(active)setVariantError(String(error.message||error));});
    return()=>{active=false;};
  },[hasVariants]);
  async function deploy(variant){
    if(e||deploying.current)return;
    deploying.current=true;
    try{await i(variant);}finally{deploying.current=false;}
  }
  return h.jsxs(h.Fragment,{children:[
    h.jsxs('header',{className:'cc-page-head',children:[
      h.jsxs('div',{children:[h.jsx('div',{className:'cc-eyebrow',children:'客户端 / 本地部署'}),h.jsx('h1',{className:'settings-section-title',children:l.title})]}),
      h.jsx('span',{className:'badge '+(g?'badge-success':'badge-neutral'),children:g?'已有部署记录':'尚无部署记录'})]}),
    native&&h.jsx(ContextExtension,{disabled:e}),
    l.id==='codex'&&h.jsx(CodexCleanup,{disabled:e}),
    h.jsxs('div',{className:'cc-deployment-grid',children:[
      h.jsxs('section',{className:'cc-deployment','aria-label':'部署配置','aria-busy':e,children:[
        h.jsxs('div',{className:'cc-section-heading',children:[h.jsx(FeatureIcon,{name:'deploy'}),h.jsx('h2',{children:'部署配置'})]}),
        h.jsx('p',{className:'settings-card-description',children:'将当前提示词'+(promptOnly?'':'与 sec-forge 技能库')+'部署到 '+l.title.replace(' 工作台','')+'。保留已有用户配置，仅更新本工具管理的内容。'}),
        h.jsxs('dl',{className:'cc-manifest',children:[
          h.jsxs('div',{children:[h.jsx('dt',{children:'提示词来源'}),h.jsx('dd',{children:a?a.name:'未找到提示词文件'})]}),
          h.jsxs('div',{children:[h.jsx('dt',{children:'文件内容'}),h.jsx('dd',{children:a?a.chars.toLocaleString()+' 字符':'请检查 resources/memory 目录'})]}),
          hasVariants&&h.jsxs('div',{children:[h.jsx('dt',{children:'宽松版来源'}),h.jsx('dd',{children:relaxed?relaxed.name+' · '+relaxed.chars.toLocaleString()+' 字符':variantError?'宽松版不可用':'正在读取宽松版…'})]}),
          h.jsxs('div',{children:[h.jsx('dt',{children:'部署方式'}),h.jsx('dd',{children:promptOnly?'此客户端仅部署提示词。':native?'GEMINI.md 引用 + sec-forge':'提示词 + sec-forge'})]}),
          g&&h.jsxs('div',{children:[h.jsx('dt',{children:'上次部署'}),h.jsx('dd',{children:t})]})]}),
        h.jsxs('div',{className:'app-inline-actions',children:[
          h.jsx('button',{type:'button',className:'btn btn-primary',disabled:e||!a,onClick:()=>deploy('standard'),children:h.jsx(ActionLabel,{icon:'deploy',children:hasVariants?'部署原版':e?'处理中…':g?'更新部署':'一键部署'})}),
          hasVariants&&h.jsx('button',{type:'button',className:'btn btn-secondary',disabled:e||!relaxed,onClick:()=>deploy('relaxed'),'aria-describedby':'relaxed-prompt-help',children:h.jsx(ActionLabel,{icon:'deploy',children:'部署宽松版'})}),
          l.id==='codex'&&h.jsx('button',{type:'button',className:'btn btn-secondary',disabled:e,onClick:m,children:h.jsx(ActionLabel,{icon:'refresh',children:'重启 Codex'})}),
          h.jsx('button',{type:'button',className:'btn btn-secondary',disabled:e,onClick:v,children:h.jsx(ActionLabel,{icon:'restore',children:'还原提示词'})}),
          h.jsx('button',{type:'button',className:'btn btn-ghost',disabled:e,onClick:f,children:h.jsx(ActionLabel,{icon:'remove',children:'移除部署'})})]}),
        hasVariants&&h.jsx('p',{id:'relaxed-prompt-help',className:'settings-card-description',children:'原版文件完整保留。宽松版不含全目标靶场假定、禁止拒绝或无条件执行要求，保留正常工程规范并减少重复验证。点击后切换本工具管理的提示词，技能部署方式不变；未点击不会更改客户端配置。'}),
        variantError&&h.jsx('p',{className:'cc-inline-error',role:'alert',children:variantError})]}),
      h.jsxs('aside',{className:'cc-deploy-notes',children:[h.jsx('div',{className:'cc-eyebrow',children:'部署说明'}),
        h.jsx('h2',{children:native?'规则与扩展独立管理':'保留配置，按需部署'}),
        h.jsx('p',{children:native?'提示词与技能使用原生入口。1M 扩展是独立组件，不随提示词部署自动开启。':'移除部署不等于卸载客户端。还原提示词保留技能；具体处理结果以操作日志为准。'}),
        native&&h.jsxs('dl',{className:'cc-paths',children:[
          h.jsxs('div',{children:[h.jsx('dt',{children:'全局规则'}),h.jsx('dd',{children:'~/.gemini/GEMINI.md'})]}),
          h.jsxs('div',{children:[h.jsx('dt',{children:'技能目录'}),h.jsx('dd',{children:'~/.gemini/antigravity/skills'})]}),
          h.jsxs('div',{children:[h.jsx('dt',{children:'完整参考'}),h.jsx('dd',{children:'~/.gemini/antigravity/cc-unlock/prompt.md'})]})]}),
        h.jsx('small',{children:native?'保留原有 GEMINI.md。参考文件不等于已内联加载的系统提示词。':'部署记录只说明文件操作已完成，请在客户端新会话中确认加载。'})]})]}),
    h.jsxs('section',{className:'cc-task-log','aria-label':'操作日志',children:[
      h.jsxs('div',{className:'cc-section-heading',children:[h.jsx(FeatureIcon,{name:'log'}),h.jsx('h2',{children:'操作日志'}),h.jsx('span',{className:'cc-log-state '+(n||''),role:'status',children:u||'就绪'})]}),
      c?h.jsx('pre',{className:'app-pre',children:c}):h.jsx('p',{className:'cc-log-empty',children:'暂无部署操作。上下文模块的处理结果显示在对应功能区域。'})]})]});
}
