// Pure-JS Windows PE icon & version-info patcher for electron-builder `afterPack`.
// Lets `win.signAndEditExecutable = false` avoid winCodeSign's macOS symlink failure on non-admin Windows
// while still embedding `build/icon.ico` and clean Windows Explorer metadata into `Unseen Blade.exe`.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.join(__dirname, 'build', 'icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  const ResEdit = require('resedit');
  const { NtExecutable, NtExecutableResource } = require('pe-library');

  const exe = NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const iconGroupId = groups.length > 0 ? groups[0].id : 1;
  const iconLang = groups.length > 0 ? groups[0].lang : 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    iconLang,
    iconFile.icons.map(item => item.data),
  );

  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const [maj = 1, min = 0, pat = 0] = String(context.packager.appInfo.version || '1.0.0')
      .split('.')
      .map(n => Number.parseInt(n, 10) || 0);
    vi.setFileVersion(maj, min, pat, 0, 1033);
    vi.setProductVersion(maj, min, pat, 0, 1033);
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        FileDescription: 'Unseen Blade',
        ProductName: 'Unseen Blade',
        InternalName: 'Unseen Blade',
        OriginalFilename: exeName,
        CompanyName: 'Unseen Blade',
      },
    );
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const outBuf = Buffer.from(exe.generate());
  const tmpPath = `${exePath}.tmp`;
  fs.writeFileSync(tmpPath, outBuf);
  fs.renameSync(tmpPath, exePath);
  console.log(`[steam:afterPack] Embedded icon & PE metadata into ${exePath} (groupId=${iconGroupId})`);
};
