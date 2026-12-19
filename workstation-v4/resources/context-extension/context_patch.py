"""Independent, optional Antigravity Windows x64 context patch.

No network requests, output-limit changes, rules patches or whole-EXE restore.
Python 3.10+, standard library only. Run with --help for the four actions.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import struct
import sys
import uuid

sys.dont_write_bytecode = True
import context_core as core

NAMES = {"applyOverride_exit", "trampolineHost_entry", "trampolineHost_trampoline",
         "context_output_reserve", "context_validation_reserve"}
LIMIT = 1_048_576


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".new")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp, path)


def discover():
    """Use the installed product layout, not a fixed user name or drive."""
    roots = [Path(os.environ.get("LOCALAPPDATA", Path.home()/"AppData/Local"))/"Programs/antigravity",
             Path(os.environ.get("ProgramFiles", "C:/Program Files"))/"Antigravity"]
    candidates = [r/"resources/bin/language_server.exe" for r in roots]
    existing = [p.resolve() for p in candidates if p.is_file()]
    if len(existing) != 1:
        raise ValueError("Target not unique or not installed; specify --target")
    return existing[0]


def version(target):
    try:
        return json.loads((target.parent.parent/"app/package.json").read_text(encoding="utf-8"))["version"]
    except (OSError, ValueError, KeyError):
        return "unknown"


def locate(data):
    img = core.BinaryImage(data)
    pcln, base, funcs, hosts = core.locate_go_functions(img)
    # pclntab + all symbol/PC table bytes identify a compiler build without
    # including unrelated code patches (such as Gemini OFF) in the identity.
    nfunc, _, _, names, cu, _, _, table = struct.unpack_from("<8Q", data, pcln+8)
    if not (0 < names < cu < table and pcln+table+(nfunc+1)*8 <= len(data)):
        raise ValueError("Unsupported Go table boundaries")
    build = digest(data[pcln:pcln+cu] + data[pcln+table:pcln+table+(nfunc+1)*8])
    return img, pcln, base, funcs, hosts, build


def validate_changes(changes, size):
    if len(changes) != 5 or {c["name"] for c in changes} != NAMES:
        raise ValueError("Plan must contain exactly five context-only ranges")
    ranges = []
    for c in changes:
        a, b = bytes.fromhex(c["beforeBytes"]), bytes.fromhex(c["afterBytes"])
        off = c["fileOffset"]
        if type(off) is not int or off < 0 or not 0 < len(a) == len(b) <= 78 or off+len(a) > size:
            raise ValueError("Invalid patch range")
        ranges.append((off, off+len(a)))
    ranges.sort()
    if any(x[1] > y[0] for x, y in zip(ranges, ranges[1:])):
        raise ValueError("Overlapping patch ranges")


def raw_plan(data, limit=LIMIT):
    if type(limit) is not int or not 1 <= limit <= LIMIT:
        raise ValueError("Context limit must be between 1 and 1048576")
    img, pcln, base, funcs, hosts, build = locate(data)
    host, ambiguous = core.choose_trampoline_host(img, funcs, hosts, base)
    funcs = dict(funcs, trampolineHost=host)
    generated = core.build_x86_64_plan(img, funcs, limit)
    changes = [{"name":c["name"], "fileOffset":int(c["offset"],16),
                "beforeBytes":c["before"], "afterBytes":c["after"]} for c in generated["changes"]]
    validate_changes(changes, len(data))
    current = [data[c["fileOffset"]:c["fileOffset"]+len(bytes.fromhex(c["afterBytes"]))] for c in changes]
    after = all(b == bytes.fromhex(c["afterBytes"]) for b,c in zip(current,changes))
    fixed = all(b == bytes.fromhex(c["beforeBytes"]) for b,c in zip(current,changes)
                if c["name"] not in {"trampolineHost_entry","trampolineHost_trampoline"})
    entry = next(c for c in changes if c["name"] == "trampolineHost_entry")
    original_host = core.valid_checkpoint_entry(img,host) and not ambiguous
    if not core.valid_checkpoint_entry(img,funcs["checkpointNeeded"]):
        raise ValueError("Native checkpoint entry is not a supported layout")
    if after:
        state = "EXTERNAL_PATCH"
    elif fixed and original_host and entry["beforeBytes"] != entry["afterBytes"]:
        state = "COMPATIBLE"
    else:
        raise ValueError("Partial patch, changed prologue or unknown compiler layout")
    return {"schema":1,"module":"antigravity-context","architecture":"windows-x64",
            "contextLimit":limit,"buildIdentity":build,"status":state,
            "pclntabOffset":pcln,"fieldOffsets":generated["field_offsets"],"changes":changes,
            "functions":{k:{"offset":v["file_start"],"length":v["file_end"]-v["file_start"]}
                         for k,v in funcs.items()}}


def recovery_for(target, data, recovery_dir=None):
    """Validate a previous context-only receipt before taking over its five ranges."""
    root = Path(recovery_dir or Path.home()/".gemini/agy-patches").resolve()
    found = []
    for file in root.glob("*/language_server.exe-*-manifest-context-1m.json"):
        try:
            saved = json.loads(file.read_text(encoding="utf-8"))
            if os.path.normcase(str(Path(saved["path"]).resolve())) != os.path.normcase(str(target)):
                continue
            changes = [{"name":c["name"],"fileOffset":int(c["offset"],16),
                        "beforeBytes":c["before"],"afterBytes":c["after"]} for c in saved["changes"]]
            validate_changes(changes,len(data))
            if not matches(data,changes,"afterBytes"):
                continue
            backup = Path(saved["backup_path"]).resolve()
            if not backup.is_relative_to(file.parent.resolve()):
                continue
            original = backup.read_bytes()
            candidate = raw_plan(original)
            if candidate["status"] != "COMPATIBLE" or candidate["changes"] != changes:
                continue
            # Reconstruct only these ranges in today's file. Other modifications stay present.
            baseline = bytearray(data)
            for c in changes:
                off=c["fileOffset"];b=bytes.fromhex(c["beforeBytes"]);baseline[off:off+len(b)]=b
            current = raw_plan(baseline)
            if current["status"] != "COMPATIBLE" or current["changes"] != changes or current["buildIdentity"] != candidate["buildIdentity"]:
                continue
            found.append((current,str(file)))
        except (OSError,ValueError,KeyError,RuntimeError,struct.error,IndexError):
            continue
    if len(found) != 1:
        raise ValueError("Existing context patch has no unique, validated recovery record")
    return found[0]


def inspect(target=None, receipt=None, recovery_dir=None):
    target = Path(target).resolve() if target else discover()
    data = target.read_bytes()
    result = {"target":str(target),"version":version(target),"architecture":"windows-x64",
              "contextLimit":LIMIT,"installed":False,"offlineVerified":False,
              "requestObserved":False,"serverFullWindowVerified":False}
    try:
        if receipt and Path(receipt).is_file():
            saved = load_plan(receipt)
            if saved["target"] != str(target):
                raise ValueError("Receipt belongs to a different target")
            _,_,_,_,_,build = locate(data)
            if build != saved["buildIdentity"]:
                raise ValueError("Client build changed; old receipt cannot be used")
            match = matches(data,saved["changes"],"afterBytes")
            before = matches(data,saved["changes"],"beforeBytes")
            if not (match or before): raise ValueError("Context patch range conflicts with another change")
            result.update(status="INSTALLED" if match else "COMPATIBLE",installed=match,
                          offlineVerified=bool(match and saved.get("offlineVerified")))
        else:
            plan = raw_plan(data)
            result.update(status=plan["status"], installed=plan["status"]=="EXTERNAL_PATCH",
                          changes=plan["changes"])
            if result["installed"]:
                try:
                    _, origin = recovery_for(target,data,recovery_dir)
                    result.update(canAdopt=True,recoveryRecord=origin)
                except ValueError as e:
                    result.update(canAdopt=False,recoveryReason=str(e))
        result["compatible"] = True
    except (ValueError,RuntimeError,struct.error,IndexError) as e:
        result.update(compatible=False,status="UNSUPPORTED",reason=str(e))
    return result


def matches(data, changes, side):
    return all(data[c["fileOffset"]:c["fileOffset"]+len(bytes.fromhex(c[side]))] == bytes.fromhex(c[side]) for c in changes)


def prepare(target=None, work_dir=None, context_limit=LIMIT, recovery_dir=None):
    target = Path(target).resolve() if target else discover()
    data = target.read_bytes()
    plan = raw_plan(data,context_limit)
    adopted = plan["status"] == "EXTERNAL_PATCH"
    origin = None
    if adopted:
        if context_limit != LIMIT:
            raise ValueError("Existing patch can only be adopted at its verified 1M limit")
        plan,origin = recovery_for(target,data,recovery_dir)
    root = Path(work_dir or Path(os.environ.get("LOCALAPPDATA",Path.home()))/"cc-unlock-workstation/context-plans")
    directory = root.resolve()/uuid.uuid4().hex
    directory.mkdir(parents=True)
    patched = bytearray(data)
    for c in plan["changes"]:
        off=c["fileOffset"]; b=bytes.fromhex(c["afterBytes"]); patched[off:off+len(b)]=b
    if raw_plan(patched,context_limit)["status"] != "EXTERNAL_PATCH":
        raise ValueError("Prepared bytes did not pass structural validation")
    # This is an instruction-plan check, not execution of the native clamp or a model request.
    copy = directory/"language_server.prepared.exe"
    copy.write_bytes(patched)
    plan.update(target=str(target),version=version(target),status="INSTALLED" if adopted else "PREPARED",preparedCopy=str(copy),
                sourceDigest=digest(data),preparedDigest=digest(patched),sourceSize=len(data),
                structuralVerified=True,offlineVerified=False,requestObserved=False,serverFullWindowVerified=False)
    if adopted: plan.update(adopted=True,recoveryRecord=origin)
    dest = directory/"plan.json"
    write_json(dest,plan)
    return {"plan":str(dest),"status":plan["status"],"adopted":adopted,"structuralVerified":True,
            "offlineVerified":False,"changes":plan["changes"],"target":str(target)}


def load_plan(path):
    plan=json.loads(Path(path).read_text(encoding="utf-8"))
    if plan.get("schema") != 1 or plan.get("module") != "antigravity-context":
        raise ValueError("Not a context module receipt")
    validate_changes(plan["changes"],plan["sourceSize"])
    return plan


def exclusive_file(path):
    if os.name != "nt": raise ValueError("Apply/restore supports Windows only")
    import ctypes
    from ctypes import wintypes
    import msvcrt
    fn=ctypes.WinDLL("kernel32",use_last_error=True).CreateFileW
    fn.argtypes=[wintypes.LPCWSTR,wintypes.DWORD,wintypes.DWORD,wintypes.LPVOID,wintypes.DWORD,wintypes.DWORD,wintypes.HANDLE]
    fn.restype=wintypes.HANDLE
    handle=fn(str(path),0xC0000000,0,None,3,0x80,None)
    if handle == wintypes.HANDLE(-1).value:
        raise OSError(ctypes.get_last_error(),"Cannot acquire exclusive backend access. Exit Antigravity and its backend first.")
    return os.fdopen(msvcrt.open_osfhandle(handle,os.O_RDWR|os.O_BINARY),"r+b")


def update(plan_path, restore=False):
    plan_path=Path(plan_path).resolve(); plan=load_plan(plan_path)
    target=Path(plan["target"])
    with exclusive_file(target) as f:
        data=f.read()
        _,_,_,_,_,build=locate(data)
        if build != plan["buildIdentity"]:
            raise ValueError("Client updated; refuse to use an old plan")
        side="afterBytes" if restore else "beforeBytes"
        validate_changes(plan["changes"],len(data))
        if not matches(data,plan["changes"],side):
            raise ValueError("Patch range conflict; no bytes written")
        if not restore:
            if plan["status"] != "PREPARED" or digest(data) != plan["sourceDigest"]:
                raise ValueError("Target changed after prepare; prepare a new plan")
            prepared=Path(plan["preparedCopy"]).read_bytes()
            if digest(prepared) != plan["preparedDigest"] or not matches(prepared,plan["changes"],"afterBytes"):
                raise ValueError("Prepared copy changed")
        elif plan["status"] != "INSTALLED":
            raise ValueError("Receipt does not describe an installed patch")
        baseline=bytearray(data)
        if restore:
            for c in plan["changes"]:
                off=c["fileOffset"];b=bytes.fromhex(c["beforeBytes"]);baseline[off:off+len(b)]=b
        regenerated=raw_plan(baseline,plan["contextLimit"])
        if regenerated["status"] != "COMPATIBLE" or regenerated["changes"] != plan["changes"]:
            raise ValueError("Plan no longer matches the dynamic context-only locator")
        other="beforeBytes" if restore else "afterBytes"
        done=[]
        try:
            for c in plan["changes"]:
                f.seek(c["fileOffset"]); f.write(bytes.fromhex(c[other])); done.append(c)
            f.flush(); os.fsync(f.fileno()); f.seek(0)
            if not matches(f.read(),plan["changes"],other): raise OSError("Write verification failed")
        except BaseException:
            for c in done:
                f.seek(c["fileOffset"]);f.write(bytes.fromhex(c[side]))
            f.flush();os.fsync(f.fileno());raise
    plan["status"]="RESTORED" if restore else "INSTALLED"
    write_json(plan_path,plan)
    return {"status":plan["status"],"target":str(target),"plan":str(plan_path),
            "changedRanges":len(plan["changes"]),"offlineVerified":False,
            "serverFullWindowVerified":False}


def apply(plan): return update(plan)
def restore(plan): return update(plan,restore=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=["inspect","prepare","apply","restore"])
    p.add_argument("--target");p.add_argument("--plan");p.add_argument("--work-dir");p.add_argument("--recovery-dir")
    p.add_argument("--context-limit",type=int,default=LIMIT)
    a=p.parse_args()
    try:
        if a.action=="inspect": result=inspect(a.target,a.plan,a.recovery_dir)
        elif a.action=="prepare": result=prepare(a.target,a.work_dir,a.context_limit,a.recovery_dir)
        else:
            if not a.plan: raise ValueError("--plan is required")
            result=update(a.plan,restore=a.action=="restore")
        print(json.dumps(result,ensure_ascii=False))
        return 0
    except (OSError,ValueError,RuntimeError,KeyError,struct.error,IndexError) as e:
        print(json.dumps({"status":"ERROR","reason":str(e)},ensure_ascii=False));return 1


if __name__=="__main__": sys.exit(main())
