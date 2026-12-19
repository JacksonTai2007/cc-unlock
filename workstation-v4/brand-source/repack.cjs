const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const deps = process.env.CC_UNLOCK_BUILD_DEPS || path.join(os.homedir(), 'Desktop/cc work skill/cc-unlock/cc-unlock-codex/node_modules');
const asar = require(path.join(deps, '@electron/asar'));
const ResEdit = require(path.join(deps, 'resedit'));
const PE = require(path.join(deps, 'pe-library'));
const source = __dirname;
const root = path.dirname(source);
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
const variant = JSON.parse(fs.readFileSync(path.join(source, 'variant.json'), 'utf8'));
const numericVersion = manifest.version.split('-')[0].split('.').map(Number);
require('./sync-ui.cjs');
assert.equal(variant.version, manifest.version, 'App and variant versions must match');
assert(numericVersion.length === 3 && numericVersion.every(Number.isInteger), 'Invalid Windows product version');

(async () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-unlock-repack-'));
  try {
    asar.extractAll(path.join(root, 'resources/app.asar'), staging);
    for (const name of ['electron', 'dist', 'package.json', 'variant.json'])
      fs.cpSync(path.join(source, name), path.join(staging, name), {recursive:true});
    const output = path.join(root, 'resources/app.asar.new');
    await asar.createPackage(staging, output);
    const packed = JSON.parse(asar.extractFile(output, 'package.json'));
    assert.equal(packed.name, 'cc-unlock-workstation');
    assert.equal(packed.version, manifest.version);
    fs.renameSync(output, path.join(root, 'resources/app.asar'));
  } finally { fs.rmSync(staging, {recursive:true, force:true}); }
  const exePath = path.join(root, 'cc-unlock.exe');
  const exe = PE.NtExecutable.from(fs.readFileSync(exePath), {ignoreCert:true});
  const resource = PE.NtExecutableResource.from(exe);
  const icon = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(root,'resources/cc-unlock.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(resource.entries);
  for (const group of groups)
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(resource.entries, group.id, group.lang, icon.icons.map(i => i.data));
  for (const vi of ResEdit.Resource.VersionInfo.fromEntries(resource.entries)) {
    vi.setFileVersion(...numericVersion, 0, 1033);
    vi.setProductVersion(...numericVersion, 0, 1033);
    for (const language of vi.getAvailableLanguages()) {
      vi.setStringValues(language, {ProductName:'cc-unlock', FileDescription:'cc-unlock · AI逆向工作台', CompanyName:'JacksonTai2007', InternalName:'cc-unlock-workstation', OriginalFilename:'cc-unlock.exe', FileVersion:manifest.version, ProductVersion:manifest.version});
    }
    vi.outputToResourceEntries(resource.entries);
  }
  resource.outputResource(exe);
  fs.writeFileSync(exePath + '.new', Buffer.from(exe.generate()));
  fs.renameSync(exePath + '.new', exePath);
  console.log(`cc-unlock v${manifest.version}: ASAR and Windows product metadata/icon rebuilt`);
})().catch(e => { console.error(e);process.exitCode=1; });
