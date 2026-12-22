const { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, rmdirSync } = require('node:fs');
const { join, resolve } = require('node:path');

const project = resolve(__dirname, '..');
const apk = join(project, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const artifacts = join(project, 'artifacts');
const download = join(artifacts, 'Vyapaar.apk');

mkdirSync(artifacts, { recursive: true });
const staging = mkdtempSync(join(artifacts, '.apk-'));
const stagedApk = join(staging, 'Vyapaar.apk');
try {
  copyFileSync(apk, stagedApk);
  renameSync(stagedApk, download);
  console.log(`APK ready at ${download}`);
} finally {
  rmSync(stagedApk, { force: true });
  rmdirSync(staging);
}

