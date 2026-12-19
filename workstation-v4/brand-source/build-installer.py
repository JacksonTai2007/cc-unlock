"""Wrap the current portable package in a Windows x64 NSIS installer."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parent.parent
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
ARTIFACTS = ROOT.parent / "artifacts"
PORTABLE = ARTIFACTS / f"cc-unlock-v{VERSION}-win-x64.zip"
INSTALLER = ARTIFACTS / f"cc-unlock-Setup-v{VERSION}-win-x64.exe"
MAKENSIS = Path(os.environ.get("CC_UNLOCK_MAKENSIS",
    Path.home() / "Desktop/cc work skill/cc-unlock/.build-tools/nsis/Bin/makensis.exe"))


def quote(value):
    return str(value).replace("$", "$$").replace('"', '$\\"')


def main():
    if not PORTABLE.is_file():
        raise FileNotFoundError(f"Build the portable package first: {PORTABLE}")
    if not MAKENSIS.is_file():
        raise FileNotFoundError(f"NSIS compiler not found: {MAKENSIS}")
    with tempfile.TemporaryDirectory(prefix="ccu-v4-") as tmp:
        stage = Path(tmp)
        with zipfile.ZipFile(PORTABLE) as archive:
            names = archive.namelist()
            prefix = "cc-unlock/"
            if not names or any(not n.startswith(prefix) or ".." in Path(n).parts for n in names):
                raise ValueError("Unexpected portable package paths")
            archive.extractall(stage)
        payload = stage / "cc-unlock"
        icon = stage / "icon.ico"
        shutil.copyfile(ROOT / "resources/cc-unlock.ico", icon)
        files = sorted(p for p in payload.rglob("*") if p.is_file())
        dirs = sorted((p for p in payload.rglob("*") if p.is_dir()),
                      key=lambda p: len(p.parts), reverse=True)
        if not (payload / "cc-unlock.exe").is_file():
            raise ValueError("Portable package is missing cc-unlock.exe")
        script = [
            'Unicode true', '!include "MUI2.nsh"',
            f'Name "cc-unlock v{quote(VERSION)}"',
            f'OutFile "{quote(INSTALLER)}"',
            'InstallDir "$LOCALAPPDATA\\Programs\\cc-unlock"',
            'RequestExecutionLevel user',
            f'Icon "{quote(icon)}"',
            f'UninstallIcon "{quote(icon)}"',
            '!insertmacro MUI_PAGE_WELCOME',
            '!insertmacro MUI_PAGE_DIRECTORY',
            '!insertmacro MUI_PAGE_INSTFILES',
            '!insertmacro MUI_PAGE_FINISH',
            '!insertmacro MUI_UNPAGE_CONFIRM',
            '!insertmacro MUI_UNPAGE_INSTFILES',
            '!insertmacro MUI_LANGUAGE "SimpChinese"',
            '!insertmacro MUI_LANGUAGE "English"',
            'Section "安装 cc-unlock"',
            '  SetOutPath "$INSTDIR"',
            f'  File /r "{quote(payload)}\\*"',
            '  WriteUninstaller "$INSTDIR\\Uninstall.exe"',
            '  CreateDirectory "$SMPROGRAMS\\cc-unlock"',
            '  CreateShortCut "$SMPROGRAMS\\cc-unlock\\cc-unlock.lnk" "$INSTDIR\\cc-unlock.exe"',
            '  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cc-unlock" "DisplayName" "cc-unlock"',
            f'  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cc-unlock" "DisplayVersion" "{quote(VERSION)}"',
            '  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cc-unlock" "UninstallString" "$INSTDIR\\Uninstall.exe"',
            'SectionEnd',
            'Section "Uninstall"',
            '  Delete "$SMPROGRAMS\\cc-unlock\\cc-unlock.lnk"',
            '  RMDir "$SMPROGRAMS\\cc-unlock"',
            '  Delete "$INSTDIR\\Uninstall.exe"',
        ]
        for file in files:
            relative = file.relative_to(payload).as_posix().replace("/", "\\")
            script.append(f'  Delete "$INSTDIR\\{quote(relative)}"')
        for folder in dirs:
            relative = folder.relative_to(payload).as_posix().replace("/", "\\")
            script.append(f'  RMDir "$INSTDIR\\{quote(relative)}"')
        script += [
            '  RMDir "$INSTDIR"',
            '  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cc-unlock"',
            'SectionEnd',
        ]
        nsi = stage / "installer.nsi"
        nsi.write_text("\n".join(script) + "\n", encoding="utf-8-sig")
        subprocess.run([str(MAKENSIS), "/V1", str(nsi)], check=True)
    print(INSTALLER)


if __name__ == "__main__":
    main()
