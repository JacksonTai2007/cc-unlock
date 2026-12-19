"""Windows fixture regression; never installs or starts the user's backend."""
import json
from pathlib import Path
import shutil
import sys
import tempfile

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"resources/context-extension"))
import context_patch as mod

source=Path(sys.argv[1])
root=Path(tempfile.mkdtemp(prefix="context-module-",dir=ROOT/"test-output"))
target=root/"language_server.exe"
shutil.copyfile(source,target)
before=target.read_bytes()
checks=[]
def check(condition,label):
    assert condition,label
    checks.append(label)
def fails(fn,label):
    try: fn()
    except (ValueError,OSError,RuntimeError): checks.append(label)
    else: raise AssertionError(label)

first=mod.inspect(target)
check(first["status"]=="COMPATIBLE","Windows x64 original located dynamically")
prepared=mod.prepare(target,root/"plans")
plan=mod.load_plan(prepared["plan"])
check({c['name'] for c in plan['changes']}==mod.NAMES,"Exactly five context ranges")
expected=bytearray(before)
for c in plan['changes']:
    offset=c['fileOffset'];data=bytes.fromhex(c['afterBytes'])
    expected[offset:offset+len(data)]=data
check(Path(plan['preparedCopy']).read_bytes()==expected,"Prepared copy changes no other bytes")
mod.apply(prepared['plan'])
check(target.read_bytes()==expected,"Apply matches the prepared copy")
check(mod.inspect(target,prepared['plan'])["status"]=="INSTALLED","Installed receipt recognized")
overlay=b"\nUNRELATED_CONFIGURATION_FIXTURE\n"
with target.open('ab') as f:f.write(overlay)
mod.restore(prepared['plan'])
check(target.read_bytes()==before+overlay,"Restore preserves changes outside the five ranges")

second=mod.prepare(target,root/'plans')
mod.apply(second['plan'])
plan2=mod.load_plan(second['plan'])
with target.open('r+b') as f:
    f.seek(plan2['changes'][0]['fileOffset']);f.write(b'\xCC')
conflict=target.read_bytes()
fails(lambda:mod.restore(second['plan']),'Conflicting context patch rejected')
check(target.read_bytes()==conflict,'Conflict causes no file writes')

target.write_bytes(expected+overlay)
recovery=root/'recovery/client-context'
recovery.mkdir(parents=True)
original=recovery/'original.bak';original.write_bytes(before)
historical={'path':str(target),'backup_path':str(original),'changes':[
    {'name':c['name'],'offset':hex(c['fileOffset']),'before':c['beforeBytes'],'after':c['afterBytes']}
    for c in plan['changes']]}
record=recovery/'language_server.exe-fixture-manifest-context-1m.json'
record.write_text(json.dumps(historical),encoding='utf-8')
check(mod.inspect(target,recovery_dir=recovery.parent)['canAdopt'],'Validated historical context receipt can be managed')
adopted=mod.prepare(target,root/'plans',recovery_dir=recovery.parent)
check(adopted['adopted'] and adopted['status']=='INSTALLED','Adoption saves module receipt without repatching')
check(target.read_bytes()==expected+overlay,'Adoption is read-only for the target')
mod.restore(adopted['plan'])
check(target.read_bytes()==before+overlay,'Historical context restore preserves unrelated changes')
target.write_bytes(expected+overlay)
historical['changes'][0]['before']='90909090'
record.write_text(json.dumps(historical),encoding='utf-8')
check(not mod.inspect(target,recovery_dir=recovery.parent)['canAdopt'],'Unverifiable recovery data rejected')
fails(lambda:mod.raw_plan(b'not a PE'),'Unsupported format rejected')
report={'execution':'completed','verdict':'passed','fixture':str(root),'checks':checks,
        'nativeBudgetExecution':'NOT_RUN','modelRequests':0,'realClientModified':False}
(ROOT/'test-output/context-module-test.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,indent=2))
