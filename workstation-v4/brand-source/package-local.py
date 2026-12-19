"""Package the portable runtime, selecting only the declared skill bundle."""
import json
import os
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
OUTPUT = ROOT.parent / "artifacts" / f"cc-unlock-v{VERSION}-win-x64.zip"
ROOT_FILES = [
    "cc-unlock.exe", "chrome_100_percent.pak", "chrome_200_percent.pak",
    "d3dcompiler_47.dll", "ffmpeg.dll", "icudtl.dat", "libEGL.dll", "libGLESv2.dll",
    "LICENSE.electron.txt", "LICENSES.chromium.html", "portable-uninstall.ps1",
    "README-cc-unlock.md", "resources.pak", "snapshot_blob.bin", "THIRD_PARTY_NOTICES.md",
    "v8_context_snapshot.bin", "vk_swiftshader_icd.json", "vk_swiftshader.dll",
    "vulkan-1.dll", "卸载-便携版.bat",
]
RESOURCE_FILES = [
    "app.asar", "cc-unlock.ico", "icon.png", "install.ps1", "install-claude.ps1",
    "install-cursor.ps1", "install-doubao.ps1", "install-dsh.ps1", "install-antigravity.ps1",
    "install-opencode.ps1", "install-workbuddy.ps1", "install-zcode.ps1",
    "scripts/clear-injected-prompts.ps1", "scripts/skill-bundle.ps1",
    "workflow-skills/bundle.json", "context-extension/context_core.py", "context-extension/context_patch.py",
]
EXCLUDED = {".git", ".work", "artifacts", "node_modules", "__pycache__"}


def tree(directory):
    for base, dirs, files in os.walk(directory, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in EXCLUDED and not (Path(base) / d).is_symlink())
        for name in sorted(files):
            path = Path(base) / name
            if not path.is_symlink() and path.suffix != ".pyc":
                yield path


def package():
    bundle = json.loads((ROOT / "resources/workflow-skills/bundle.json").read_text(encoding="utf-8"))
    if bundle["controller"] != "sec-forge" or bundle["skills"] != ["sec-forge"]:
        raise ValueError("Expected the unified sec-forge bundle")
    files = [ROOT / name for name in ROOT_FILES]
    files += [ROOT / "resources" / name for name in RESOURCE_FILES]
    for folder in ["locales", "resources/memory", "resources/client-logo-notices",
                   "resources/workflow-skills/sec-forge"]:
        files += list(tree(ROOT / folder))
    for path in files:
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"Missing or unsupported release file: {path}")
    files = sorted(set(files))
    prompt = "cc-unlock/resources/memory/cc-unlock记忆.md"
    prompt_bytes = (ROOT / "resources/memory/cc-unlock记忆.md").read_bytes()
    preserved = None
    if OUTPUT.exists():
        with zipfile.ZipFile(OUTPUT) as old:
            preserved = old.read(prompt) == prompt_bytes
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".zip.new")
    with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for path in files:
            archive.write(path, "cc-unlock/" + path.relative_to(ROOT).as_posix())
    # Close before reopening/replacing the archive on Windows.
    with zipfile.ZipFile(temporary) as archive:
        names = archive.namelist()
        assert archive.read(prompt) == prompt_bytes, "Prompt changed during packaging"
        assert not any("/seep-kit/" in n or "/seep-tools/" in n or "/__pycache__/" in n for n in names)
        assert "cc-unlock/resources/scripts/skill-bundle.ps1" in names
        assert "cc-unlock/resources/install-antigravity.ps1" in names
        assert "cc-unlock/resources/context-extension/context_core.py" in names
        assert "cc-unlock/resources/context-extension/context_patch.py" in names
        assert "cc-unlock/resources/workflow-skills/sec-forge/scripts/evidence.py" in names
        packed_bundle = json.loads(archive.read("cc-unlock/resources/workflow-skills/bundle.json"))
        assert packed_bundle == bundle
    os.replace(temporary, OUTPUT)
    result = {
        "version": VERSION, "product": "cc-unlock · AI逆向工作台", "package": str(OUTPUT),
        "files": len(files), "bytes": OUTPUT.stat().st_size,
        "workflow": bundle["controller"], "workflowRevision": bundle["revision"],
        "priorReleasePromptUnchanged": preserved, "legacyRuntimePackaged": False,
        "github": "NOT_PUSHED", "realModelTests": "NOT_RUN",
    }
    (ROOT / "test-output").mkdir(exist_ok=True)
    (ROOT / "test-output/release-test.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    package()
