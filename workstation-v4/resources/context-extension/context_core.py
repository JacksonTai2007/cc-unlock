"""Windows x64 context-only locator.
No client versions or absolute file offsets are whitelisted; unknown layouts fail.
"""
from __future__ import annotations
import struct
import re
TARGET_FUNCS = {'GetPlannerConfig': 'google3/third_party/jetski/cortex_pb/cortex_go_proto.(*CascadeConfig).GetPlannerConfig', 'GetPlanModel': 'google3/third_party/jetski/cortex_pb/cortex_go_proto.(*CascadePlannerConfig).GetPlanModel', 'GetMaxTokenLimit': 'google3/third_party/jetski/cortex_pb/cortex_go_proto.(*CheckpointConfig).GetMaxTokenLimit', 'applyOverride': 'google3/third_party/jetski/cortex/config/config.applyFeatureProviderCheckpointOverrideConfig', 'clampAndValidate': 'google3/third_party/jetski/cortex/config/config.clampAndValidateConfig', 'clampForModel': 'google3/third_party/jetski/cortex/utils/utils.ClampCheckpointConfigForModelInfo', 'validateConfig': 'google3/third_party/jetski/cortex/config/config.validateConfig', 'validateCheckpoint': 'google3/third_party/jetski/cortex/utils/utils.ValidateCheckpointConfigForModelInfo', 'GetPlannerMaxOutputTokens': 'google3/third_party/jetski/cortex_pb/cortex_go_proto.(*CascadePlannerConfig).GetMaxOutputTokens', 'checkpointNeeded': 'google3/third_party/oneharness/internal/core/hooks/hooks.checkpointNeeded'}
HOST_SYMBOL_MARKER = "cortex_pb/cortex_go_proto.(*CheckpointConfig)."
HOST_FALLBACK_SYMBOLS = ()
HOST_PREFERENCE = ("(*CheckpointConfig).SetSessionSummaryPromptOverride", "(*CheckpointConfig).SetContextWindow", "(*CheckpointConfig).SetCheckpointPromptOverride", "(*CheckpointConfig).SetContinuationPromptOverride")
HOST_SPAN = {"x86_64": 78}
HOST_NOOP_ENTRY = {"x86_64": bytes.fromhex("31c031db31c9c3")}
DATA_SEGMENT_SKIP = (".debug", ".zdebug", ".reloc", ".rsrc")
DEFAULT_CONTEXT_LIMIT = 1048576

def _resolve_elf_rela_text_base(*args):
    return 0, False

class BinaryImage:
    def __init__(self, data):
        self.data = data
        self.fmt = "PE"
        self.arch = "x86_64"
        self.is_pie = False
        self.segments = []
        self.rela_ranges = []
        if len(data) < 256 or data[:2] != b"MZ":
            raise ValueError("Only Windows PE x64 is supported")
        pe = struct.unpack_from("<I", data, 0x3c)[0]
        if pe + 24 > len(data) or data[pe:pe+4] != b"PE\0\0":
            raise ValueError("Invalid PE header")
        machine, count, _, _, _, opt_size, _ = struct.unpack_from("<HHIIIHH", data, pe+4)
        opt = pe+24
        if machine != 0x8664 or count > 96 or opt_size < 112 or opt+opt_size+count*40 > len(data):
            raise ValueError("Only well-formed Windows x64 PE32+ is supported")
        if struct.unpack_from("<H", data, opt)[0] != 0x20b:
            raise ValueError("Expected PE32+")
        base = struct.unpack_from("<Q", data, opt+24)[0]
        for i in range(count):
            off = opt+opt_size+i*40
            name = data[off:off+8].rstrip(b"\0").decode("ascii",errors="replace")
            vsize,rva,size,raw = struct.unpack_from("<4I",data,off+8)
            flags = struct.unpack_from("<I",data,off+36)[0]
            if raw+size > len(data): raise ValueError("Section exceeds file")
            self.segments.append((name,base+rva,max(vsize,size),raw,size,bool(flags&0x20000000)))
    def va_to_file(self, va):
        for _,base,_,off,size,_ in self.segments:
            if base <= va < base+size: return off+va-base
        raise ValueError("Unmapped virtual address: "+hex(va))


def _bsearch_ftab(data: bytes, ftab_base: int, nfunc: int, target_func_off: int) -> int:
    lo, hi = 0, nfunc - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        foff = struct.unpack_from("<I", data, ftab_base + mid * 8 + 4)[0]
        if foff == target_func_off:
            return mid
        if foff < target_func_off:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

def locate_go_functions(img: BinaryImage):
    magic = b"\xf1\xff\xff\xff\x00\x00\x01\x08" if img.arch == "x86_64" else b"\xf1\xff\xff\xff\x00\x00\x04\x08"
    want_rev = {v: k for k, v in TARGET_FUNCS.items()}
    data = img.data
    pos = 0
    while True:
        idx = data.find(magic, pos)
        if idx == -1:
            break
        pos = idx + 1
        if idx + 72 > len(data):
            continue
        nfunc, nfiles, text_start, funcname_off, cu_off, filetab_off, pctab_off, pcln_off = struct.unpack_from(
            "<8Q", data, idx + 8
        )
        if not (1000 < nfunc < 5000000 and funcname_off < len(data) and pcln_off < len(data)):
            continue
        ftab_base = idx + pcln_off
        names_base = idx + funcname_off
        if ftab_base + (nfunc + 1) * 8 > len(data):
            continue
        names_end = min(len(data), idx + cu_off) if cu_off > funcname_off else len(data)
        first_foff = struct.unpack_from("<I", data, ftab_base + 4)[0]
        last_foff = struct.unpack_from("<I", data, ftab_base + (nfunc - 1) * 8 + 4)[0]
        funcrec_start = ftab_base + first_foff
        funcrec_end = min(len(data), ftab_base + last_foff + 64)

        def lookup_name_off(noff: int, hint: int = funcrec_start):
            needle = struct.pack("<i", noff)
            for start_pos in ((hint, funcrec_start) if hint > funcrec_start else (funcrec_start,)):
                cur = start_pos
                while True:
                    at = data.find(needle, cur, funcrec_end)
                    if at == -1:
                        break
                    i = _bsearch_ftab(data, ftab_base, nfunc, (at - 4) - ftab_base)
                    if i != -1:
                        s_off = struct.unpack_from("<I", data, ftab_base + i * 8)[0]
                        e_off = struct.unpack_from("<I", data, ftab_base + (i + 1) * 8)[0]
                        return (s_off, e_off), at + 4
                    cur = at + 1
            return None, hint

        found = {}
        for k, sym in TARGET_FUNCS.items():
            candidates = (sym, sym.replace("/internal/core/hooks/", "/internal/hooks/")) if k == "checkpointNeeded" else (sym,)
            for candidate in dict.fromkeys(candidates):
                at = data.find(b"\x00" + candidate.encode() + b"\x00", names_base - 1, names_end)
                if at == -1 and data.startswith(candidate.encode() + b"\x00", names_base):
                    at = names_base - 1
                if at != -1:
                    bounds, _ = lookup_name_off((at + 1) - names_base)
                    if bounds is not None:
                        if k in found:
                            raise RuntimeError(f"Multiple Go functions matched {k}")
                        found[k] = (candidate, *bounds)

        hosts = {}
        if len(found) == len(TARGET_FUNCS):
            marker = HOST_SYMBOL_MARKER.encode()
            m_pos = names_base
            rec_hint = funcrec_start
            while True:
                at = data.find(marker, m_pos, names_end)
                if at == -1:
                    break
                s_start = data.rfind(b"\x00", names_base - 1, at)
                s_start = names_base if s_start == -1 else s_start + 1
                s_end = data.find(b"\x00", at, names_end)
                if s_end == -1:
                    break
                name = data[s_start:s_end].decode("utf-8", errors="replace")
                if name not in want_rev:
                    bounds, rec_hint = lookup_name_off(s_start - names_base, rec_hint)
                    if bounds is not None:
                        hosts[name] = bounds
                m_pos = s_end + 1
            for fb_sym in HOST_FALLBACK_SYMBOLS:
                at = data.find(b"\x00" + fb_sym.encode() + b"\x00", names_base - 1, names_end)
                if at == -1 and data.startswith(fb_sym.encode() + b"\x00", names_base):
                    at = names_base - 1
                if at != -1:
                    bounds, _ = lookup_name_off((at + 1) - names_base)
                    if bounds is not None:
                        hosts[fb_sym] = bounds
        if len(found) == len(TARGET_FUNCS):
            go_text_va = text_start
            if go_text_va == 0:
                total_len = struct.unpack_from("<I", data, ftab_base + nfunc * 8)[0]
                exec_ranges = [(sva, sva + svsize) for _, sva, svsize, _, _, is_exec in img.segments if is_exec]
                pcln_va = next((sva + (idx - raw_ptr) for _, sva, _, raw_ptr, raw_size, _ in img.segments
                                if raw_ptr <= idx < raw_ptr + raw_size), None)
                if pcln_va is not None:
                    needle = struct.pack("<Q", pcln_va)
                    for _, _, _, raw_ptr, raw_size, is_exec in img.segments:
                        if is_exec or raw_size < 256:
                            continue
                        s_pos = raw_ptr
                        while True:
                            at = data.find(needle, s_pos, raw_ptr + raw_size - 240)
                            if at == -1:
                                break
                            for m_off in range(at + 8, at + 240, 8):
                                minpc, maxpc = struct.unpack_from("<QQ", data, m_off)
                                if minpc > 0 and maxpc - minpc == total_len and any(lo <= minpc < hi for lo, hi in exec_ranges):
                                    go_text_va = minpc
                                    break
                            if go_text_va != 0:
                                break
                            s_pos = at + 1
                        if go_text_va != 0:
                            break
                ambiguous_reloc = False
                if go_text_va == 0:
                    go_text_va, ambiguous_reloc = _resolve_elf_rela_text_base(img, total_len, exec_ranges, pcln_va)
                # Unverified raw (minpc, maxpc) fallback is only safe on non-PIE builds:
                # on PIE ELF (ET_DYN), LOAD_0 starts at vaddr 0 and moduledata slots are
                # relocated rather than stored in raw bytes.
                if go_text_va == 0 and not ambiguous_reloc and not getattr(img, "is_pie", False):
                    for _, _, _, raw_ptr, raw_size, is_exec in img.segments:
                        if is_exec:
                            continue
                        for off in range(raw_ptr, raw_ptr + raw_size - 16, 8):
                            minpc, maxpc = struct.unpack_from("<QQ", data, off)
                            if minpc > 0 and maxpc - minpc == total_len and any(lo <= minpc < hi for lo, hi in exec_ranges):
                                go_text_va = minpc
                                break
                        if go_text_va != 0:
                            break
            if go_text_va == 0:
                raise RuntimeError("Found pclntab but could not resolve Go text base VA from moduledata")
            funcs = {}
            for k, (symbol, s_off, e_off) in found.items():
                funcs[k] = describe_function(img, go_text_va, symbol, s_off, e_off)
            return idx, go_text_va, funcs, hosts
    raise RuntimeError(f"Could not locate the {len(TARGET_FUNCS)} required Go functions in pclntab")

def describe_function(img: BinaryImage, go_text_va: int, symbol: str, pc_start: int, pc_end: int):
    va_s = go_text_va + pc_start
    foff_s = img.va_to_file(va_s)
    return {
        "symbol": symbol,
        "pc_start": pc_start,
        "pc_end": pc_end,
        "va_start": va_s,
        "va_end": go_text_va + pc_end,
        "file_start": foff_s,
        "file_end": foff_s + (pc_end - pc_start),
    }

def order_host_candidates(hosts: dict):
    """Preferred symbols first, then the smallest remaining bodies, for a stable choice."""
    ordered = []
    for suffix in HOST_PREFERENCE:
        ordered.extend(sorted(n for n in hosts if n.endswith(suffix) and n not in ordered))
    ordered.extend(sorted((n for n in hosts if n not in ordered),
                          key=lambda n: (hosts[n][1] - hosts[n][0], n)))
    return ordered

def go_text_bounds(img: BinaryImage, go_text_va: int):
    """File range and VA delta of the executable segment holding the Go text."""
    for _, sva, svsize, raw_ptr, raw_size, is_exec in img.segments:
        if is_exec and sva <= go_text_va < sva + svsize:
            return raw_ptr, raw_ptr + raw_size, sva - raw_ptr
    raise RuntimeError("Go text is not inside an executable segment")

def maybe_sign_extend(value, bits):
    sign = 1 << (bits - 1)
    return value - (sign << 1) if value & sign else value

def collect_text_references(img: BinaryImage, go_text_va: int, wanted):
    """Map each wanted VA to the instructions that branch to it, direct only."""
    if not wanted:
        return {}
    lo, hi, delta = go_text_bounds(img, go_text_va)
    data = img.data
    sites = {}

    def note(target, site):
        if target in wanted:
            sites.setdefault(target, []).append(site)

    if img.arch == "x86_64":
        # CALL rel32, JMP rel32 and JMP rel8: a tail call leaves no other trace.
        for opcode, length, fmt in ((b"\xe8", 5, "<i"), (b"\xe9", 5, "<i"), (b"\xeb", 2, "<b")):
            pos = lo
            while True:
                pos = data.find(opcode, pos, hi - length)
                if pos < 0:
                    break
                note(pos + delta + length + struct.unpack_from(fmt, data, pos + 1)[0], pos + delta)
                pos += 1
        return sites


def stored_address_present(img: BinaryImage, func_va: int):
    """True if any data word or ELF R_*_RELATIVE addend holds this VA: funcval, itab or table entry."""
    rela_ranges = tuple(getattr(img, "rela_ranges", ()))
    if getattr(img, "fmt", None) == "ELF" and rela_ranges and 0 <= func_va <= 0xFFFFFFFFFFFFFFFF:
        rel_type = 8 if img.arch == "x86_64" else 1027
        rel_needle = struct.pack("<QQ", rel_type, func_va)
        for rel_off, rel_size in rela_ranges:
            rel_end = rel_off + rel_size
            pos = rel_off
            while True:
                at = img.data.find(rel_needle, pos, rel_end)
                if at == -1:
                    break
                if (at - rel_off) % 24 == 8:
                    return True
                pos = at + 1
    needle = struct.pack("<Q", func_va)
    for name, _, _, raw_ptr, raw_size, _ in img.segments:
        # Executable segments still hold constants and pointers, so only debug
        # and relocation metadata are excluded.
        if not raw_size or name.startswith(DATA_SEGMENT_SKIP):
            continue
        seg_end = raw_ptr + raw_size
        pos = raw_ptr
        while pos < seg_end:
            at = img.data.find(needle, pos, seg_end)
            if at == -1:
                break
            hit_rel_end = next(
                (rel_off + rel_size for rel_off, rel_size in rela_ranges
                 if at + 8 > rel_off and at < rel_off + rel_size),
                None,
            )
            if hit_rel_end is None:
                return True
            pos = hit_rel_end
    return False

def externally_referenced(func, sites):
    """References from outside the body count; a tail jump inside it does not."""
    return any(not (func["va_start"] <= site < func["va_end"]) for site in sites)

def entry_has_nop_fill(arch: str, span: bytes) -> bool:
    """NOPs inside the patched entry bytes mean the prologue was rewritten."""
    if arch == "arm64":
        return any(word == 0xD503201F
                   for (word,) in struct.iter_unpack("<I", span[: len(span) // 4 * 4]))
    return span.count(b"\x90") >= 2

def choose_trampoline_host(img: BinaryImage, funcs: dict, hosts: dict, go_text_va: int):
    """Pick a body nothing reaches.

    Returns the function and whether a higher-priority candidate was rejected by
    its prologue alone. That case is ambiguous: either the prologue was edited or
    the build emits nosplit setters, and only the caller may decide.
    """
    if not hosts:
        raise RuntimeError("No (*CheckpointConfig) method is available to host the trampoline")
    required = {f["symbol"] for f in funcs.values()}
    candidates = [n for n in order_host_candidates(hosts) if n not in required and ".Set" in n]
    records = {n: describe_function(img, go_text_va, n, *hosts[n]) for n in candidates}
    noop = HOST_NOOP_ENTRY[img.arch]
    # Fast path for an already-patched binary: if a candidate already carries
    # the exact patched noop entry and is large enough, return it without a
    # 75 MB full-text reference scan.
    for name in candidates:
        func = records[name]
        if (func["file_end"] - func["file_start"] >= HOST_SPAN[img.arch]
                and img.data[func["file_start"] : func["file_start"] + len(noop)] == noop):
            return func, False
    references = collect_text_references(img, go_text_va, {r["va_start"] for r in records.values()})
    rejected = []
    first_unclean = None
    for name in candidates:
        func = records[name]
        size = func["file_end"] - func["file_start"]
        if size < HOST_SPAN[img.arch]:
            rejected.append(f"{name}: {size} bytes")
            continue
        if externally_referenced(func, references.get(func["va_start"], ())):
            rejected.append(f"{name}: branched to")
            continue
        if stored_address_present(img, func["va_start"]):
            rejected.append(f"{name}: address stored")
            continue
        span = img.data[func["file_start"] : func["file_start"] + len(noop)]
        if valid_checkpoint_entry(img, func) and not entry_has_nop_fill(img.arch, span):
            # Switching hosts to dodge an edited prologue would hide the edit.
            return func, first_unclean is not None
        if first_unclean is None:
            first_unclean = func
    if first_unclean is not None:
        # Unrecognised prologue: usable only with recorded evidence.
        return first_unclean, True
    raise RuntimeError(
        "No unreferenced (*CheckpointConfig) method can host the trampoline ("
        + ("; ".join(rejected[:4]) or "none present") + ")")

def build_x86_64_plan(img: BinaryImage, funcs: dict, context_limit=DEFAULT_CONTEXT_LIMIT):
    data = img.data

    def fbytes(k):
        f = funcs[k]
        return data[f["file_start"] : f["file_end"]]

    # 1. Extract struct field offsets from getters
    b_planner = fbytes("GetPlannerConfig")
    if b_planner[:7] != b"\x48\x85\xc0\x74\x05\x48\x8b" or b_planner[7] != 0x40 or b_planner[9] != 0xC3:
        raise RuntimeError(f"Unexpected GetPlannerConfig bytes: {b_planner[:12].hex()}")
    planner_off = b_planner[8]

    b_model = fbytes("GetPlanModel")
    if b_model[:6] != b"\x48\x85\xc0\x74\x04\x8b" or b_model[6] != 0x40 or b_model[8] != 0xC3:
        raise RuntimeError(f"Unexpected GetPlanModel bytes: {b_model[:12].hex()}")
    plan_model_off = b_model[7]

    b_limit = fbytes("GetMaxTokenLimit")
    if b_limit[:6] != b"\x48\x85\xc0\x74\x04\x8b" or b_limit[6] != 0x40 or b_limit[8] != 0xC3:
        raise RuntimeError(f"Unexpected GetMaxTokenLimit bytes: {b_limit[:12].hex()}")
    max_limit_off = b_limit[7]

    # 2. Locate final merge exit in applyFeatureProviderCheckpointOverrideConfig
    b_apply = fbytes("applyOverride")
    f_apply = funcs["applyOverride"]
    tail_idx = b_apply.find(b"\x31\xc9\xc9\xc3")
    if tail_idx < 9 or b_apply.find(b"\x31\xc9\xc9\xc3", tail_idx + 1) != -1:
        raise RuntimeError("Could not uniquely locate epilogue (31 c9 c9 c3) in applyFeatureProviderCheckpointOverrideConfig")

    f_chk = funcs["trampolineHost"]
    if f_chk["file_end"] - f_chk["file_start"] < HOST_SPAN[img.arch]:
        raise RuntimeError(f"{f_chk['symbol']} is too small to host the trampoline")
    chk_va = f_chk["va_start"]
    chk_foff = f_chk["file_start"]
    tramp_va = chk_va + 0x20
    tramp_foff = chk_foff + 0x20

    # Supported compiler layouts for the final checkpoint store before epilogue:
    # - layout A (<=1.4.12 / language_server): mov [rax + off], rcx; xor ebx, ebx (6 bytes at tail_idx - 6)
    #   where rax = config, rcx = checkpoint
    # - layout B (1.5.0+ agy): mov [rdx + off], rax; mov rax, rdx; xor ebx, ebx (9 bytes at tail_idx - 9)
    #   where rdx = config, rax = checkpoint (copied rdx->rax right after store)
    exit_rel_a = tail_idx - 6
    exit_cur_a = b_apply[exit_rel_a : exit_rel_a + 6]
    exit_rel_b = tail_idx - 9
    exit_cur_b = b_apply[exit_rel_b : exit_rel_b + 9]
    tramp_done = data[tramp_foff + 35 : tramp_foff + 41]

    if exit_cur_a[:3] == b"\x48\x89\x48" and exit_cur_a[4:6] == b"\x31\xdb":
        exit_layout = "rax_rcx"
        checkpoint_off = exit_cur_a[3]
        exit_rel = exit_rel_a
    elif exit_cur_b[:3] == b"\x48\x89\x42" and exit_cur_b[4:9] == b"\x48\x89\xd0\x31\xdb":
        exit_layout = "rdx_rax"
        checkpoint_off = exit_cur_b[3]
        exit_rel = exit_rel_b
    elif tramp_done[:3] == b"\x48\x89\x48" and tramp_done[4:6] == b"\x31\xdb" and exit_cur_a[0] == 0xE9 and exit_cur_a[5] == 0x90:
        exit_layout = "rax_rcx"
        checkpoint_off = tramp_done[3]
        exit_rel = exit_rel_a
    elif tramp_done[:3] == b"\x48\x89\x42" and tramp_done[4:6] == b"\x31\xdb" and exit_cur_b[0] == 0xE9 and exit_cur_b[5:9] == b"\x90\x48\x89\xd0":
        exit_layout = "rdx_rax"
        checkpoint_off = tramp_done[3]
        exit_rel = exit_rel_b
    else:
        raise RuntimeError(f"Unrecognized instruction sequence at applyOverride exit: {exit_cur_b.hex()}")

    exit_va = f_apply["va_start"] + exit_rel
    exit_foff = f_apply["file_start"] + exit_rel
    jmp_to_tramp_rel = tramp_va - (exit_va + 5)
    if not (-0x80000000 <= jmp_to_tramp_rel <= 0x7FFFFFFF):
        raise RuntimeError("Trampoline is out of 32-bit relative jump range")
    jmp_back_rel = (exit_va + 6) - (tramp_va + 46)
    if exit_layout == "rax_rcx":
        exit_before = bytes([0x48, 0x89, 0x48, checkpoint_off, 0x31, 0xDB])
        exit_after = b"\xe9" + struct.pack("<i", jmp_to_tramp_rel) + b"\x90"
        test_checkpoint = b"\x48\x85\xc9"                  # test rcx, rcx
        set_limit = bytes([0xC7, 0x41, max_limit_off])      # mov dword ptr [rcx + max_limit_off], imm32
        store_checkpoint = exit_before[:4]
    else:
        exit_before = bytes([0x48, 0x89, 0x42, checkpoint_off, 0x48, 0x89, 0xD0, 0x31, 0xDB])
        exit_after = b"\xe9" + struct.pack("<i", jmp_to_tramp_rel) + b"\x90\x48\x89\xd0"
        test_checkpoint = b"\x48\x85\xc0"                  # test rax, rax
        set_limit = bytes([0xC7, 0x40, max_limit_off])      # mov dword ptr [rax + max_limit_off], imm32
        store_checkpoint = exit_before[:4]
    # Keep the immediate and checkpoint store at the offsets used to identify older patches.
    tramp_after = (
        test_checkpoint
        + b"\x74\x1e"                                      # je .done (offset 35)
        + b"\xeb\x15"                                      # jmp .write (offset 28)
        + b"\x90" * 21
        + set_limit + struct.pack("<I", context_limit)     # .write
        + store_checkpoint                                 # .done
        + b"\x31\xdb"                                      # xor ebx, ebx
        + b"\xe9" + struct.pack("<i", jmp_back_rel)        # jmp (exit_va + 6)
    )
    assert len(tramp_after) == 46
    chk_entry_after = b"\x31\xc0\x31\xdb\x31\xc9\xc3"

    # The final model clamp otherwise subtracts the entire output allowance again.
    # Change only its reservation argument; do not change the model/output limits.
    output_getter = fbytes("GetPlannerMaxOutputTokens")
    if output_getter[:7] != bytes.fromhex("4885c074048b40") or output_getter[8] != 0xC3:
        raise RuntimeError("Unrecognized planner max-output getter")
    reserve_before = bytes([0x8B, 0x4E, output_getter[7]])
    reserve_after = bytes.fromhex("31c990")
    validator = funcs["clampAndValidate"]
    validator_bytes = fbytes("clampAndValidate")
    call_suffix = bytes.fromhex("eb0231c94889c3488b442428e8")
    suffix_at = validator_bytes.find(call_suffix)
    pointer_check = bytes.fromhex("4885f67405")
    if suffix_at == -1:
        # Desktop 2.34.0 adds context arguments to the clamp; output moves to ESI.
        call_suffix = bytes.fromhex("eb0231f6488b5c2460488b4c24304889c7488b442458e8")
        suffix_at = validator_bytes.find(call_suffix)
        reserve_before = bytes([0x41, 0x8B, 0x70, output_getter[7]])
        reserve_after = bytes.fromhex("31f66690")
        pointer_check = bytes.fromhex("4d85c07406")
    if suffix_at < len(reserve_before) + len(pointer_check) or validator_bytes.find(call_suffix, suffix_at + 1) != -1:
        raise RuntimeError("Could not uniquely locate the final model clamp call")
    reserve_at = suffix_at - len(reserve_before)
    if validator_bytes[reserve_at - len(pointer_check):reserve_at] != pointer_check:
        raise RuntimeError("Unrecognized planner pointer check before the model clamp")
    if validator_bytes[reserve_at:suffix_at] not in (reserve_before, reserve_after):
        raise RuntimeError("Unrecognized model clamp reservation argument")
    call_at = suffix_at + len(call_suffix) - 1
    destination = validator["va_start"] + call_at + 5 + struct.unpack_from("<i", validator_bytes, call_at + 1)[0]
    if destination != funcs["clampForModel"]["va_start"]:
        raise RuntimeError("Reservation call does not target ClampCheckpointConfigForModelInfo")

    # Validation must use the same input budget as the clamp. All remaining
    # checkpoint, native-window and output-limit validation stays unchanged.
    validation = funcs["validateConfig"]
    validation_bytes = fbytes("validateConfig")
    validation_before = bytes([0x41, 0x8B, 0x70, output_getter[7]])
    validation_after = bytes.fromhex("31f66690")
    validation_suffix = bytes.fromhex("eb0231f64889442448488b4a10488b9c24880000004889c7488b842480000000e8")
    validation_suffix_at = validation_bytes.find(validation_suffix)
    if validation_suffix_at < 9 or validation_bytes.find(validation_suffix, validation_suffix_at + 1) != -1:
        raise RuntimeError("Could not uniquely locate the checkpoint validation call")
    validation_at = validation_suffix_at - 4
    if validation_bytes[validation_suffix_at - 9:validation_at] != bytes.fromhex("4d85c07406"):
        raise RuntimeError("Unrecognized planner pointer check before checkpoint validation")
    if validation_bytes[validation_at:validation_suffix_at] not in (validation_before, validation_after):
        raise RuntimeError("Unrecognized checkpoint validation reservation argument")
    validation_call_at = validation_suffix_at + len(validation_suffix) - 1
    validation_destination = validation["va_start"] + validation_call_at + 5 + struct.unpack_from("<i", validation_bytes, validation_call_at + 1)[0]
    if validation_destination != funcs["validateCheckpoint"]["va_start"]:
        raise RuntimeError("Reservation call does not target ValidateCheckpointConfigForModelInfo")

    changes = [
        {
            "name": "context_validation_reserve",
            "purpose": "checkpoint validation: match zero output reservation without bypassing validation",
            "va": hex(validation["va_start"] + validation_at),
            "offset": hex(validation["file_start"] + validation_at),
            "before": validation_before.hex(),
            "after": validation_after.hex(),
            "fixed_before": True,
        },
        {
            "name": "context_output_reserve",
            "purpose": "final model clamp: zero output reservation, preserve native window and output limits",
            "va": hex(validator["va_start"] + reserve_at),
            "offset": hex(validator["file_start"] + reserve_at),
            "before": reserve_before.hex(),
            "after": reserve_after.hex(),
            "fixed_before": True,
        },
        {
            "name": "applyOverride_exit",
            "purpose": f"applyFeatureProviderCheckpointOverrideConfig: jump to {context_limit} token context trampoline",
            "va": hex(exit_va),
            "offset": hex(exit_foff),
            "before": exit_before.hex(),
            "after": exit_after.hex(),
            "fixed_before": True,
        },
        {
            "name": "trampolineHost_entry",
            "purpose": f"{f_chk['symbol']}: no-op return at entry",
            "va": hex(chk_va),
            "offset": hex(chk_foff),
            "before": data[chk_foff : chk_foff + len(chk_entry_after)].hex(),
            "after": chk_entry_after.hex(),
            "fixed_before": False,
        },
        {
            "name": "trampolineHost_trampoline",
            "purpose": f"{f_chk['symbol']}+0x20: set merged checkpoint max_token_limit={context_limit}",
            "va": hex(tramp_va),
            "offset": hex(tramp_foff),
            "before": data[tramp_foff : tramp_foff + len(tramp_after)].hex(),
            "after": tramp_after.hex(),
            "fixed_before": False,
        },
    ]
    return {
        "field_offsets": {
            "planner": planner_off,
            "plan_model": plan_model_off,
            "max_token_limit": max_limit_off,
            "checkpoint": checkpoint_off,
        },
        "changes": changes,
    }

def valid_checkpoint_entry(img, function):
    start,end=function["file_start"],function["file_end"]
    code=img.data[start:end]
    # CMP RSP,[R14+16] or LEA R12,[RSP-frame]; CMP R12,[R14+16].
    if code.startswith(bytes.fromhex("493b6610")):
        branch_at = 4
    elif code.startswith(bytes.fromhex("4c8da424")) and code[8:12] == bytes.fromhex("4d3b6610"):
        branch_at = 12
    elif code.startswith(bytes.fromhex("4c8d6424")) and code[5:9] == bytes.fromhex("4d3b6610"):
        branch_at = 9
    else:
        return False
    if code[branch_at:branch_at+1] == b"\x76" and len(code) >= branch_at + 2:
        destination = branch_at + 2 + struct.unpack_from("<b", code, branch_at + 1)[0]
        return branch_at + 2 <= destination < len(code)
    if code[branch_at:branch_at+2] == b"\x0f\x86" and len(code) >= branch_at + 6:
        destination = branch_at + 6 + struct.unpack_from("<i", code, branch_at + 2)[0]
        return branch_at + 6 <= destination < len(code)
    return False
