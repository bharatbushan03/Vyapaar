const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { createInterface } = require('node:readline/promises');

function getAdbPath() {
  const windows = process.platform === 'win32';
  const executable = windows ? 'adb.exe' : 'adb';
  const defaultSdk = windows && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
    : undefined;
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || defaultSdk;
  if (sdk) {
    const adb = join(sdk, 'platform-tools', executable);
    if (existsSync(adb)) {
      process.env.ANDROID_HOME ||= sdk;
      return adb;
    }
  }
  return executable;
}

async function selectDevice(adb) {
  const listing = execFileSync(adb, ['devices', '-l'], { encoding: 'utf8' });
  const connected = listing.split(/\r?\n/)
    .map(line => line.match(/^(\S+)\s+device(?:\s+(.*))?$/))
    .filter(Boolean)
    .map(([, serial, details]) => ({
      serial,
      name: details?.match(/\bmodel:(\S+)/)?.[1] || serial,
    }));

  if (!connected.length) {
    throw new Error('No authorized Android device found. Connect a phone with USB debugging or start an emulator.');
  }
  connected.forEach(({ serial, name }, index) => {
    console.log((index + 1) + '. ' + name + ' (' + serial + ')');
  });
  if (!process.stdin.isTTY) {
    console.log('Run npm run android -- --device <serial> to launch a device from a non-interactive shell.');
    return;
  }

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  prompt.on('SIGINT', () => prompt.close());
  try {
    const choice = Number(await prompt.question('Select a device number: '));
    if (!Number.isInteger(choice) || !connected[choice - 1]) {
      throw new Error('Choose a number from the device list.');
    }
    return connected[choice - 1].serial;
  } finally {
    prompt.close();
  }
}

async function main() {
  const adb = getAdbPath();
  const requested = process.argv.slice(2);
  const args = requested.filter(arg => arg !== '--list-devices');
  if (requested.includes('--list-devices')) {
    const serial = await selectDevice(adb);
    if (!serial) return;
    args.push('--device', serial);
  }

  const cli = join(dirname(require.resolve('react-native/package.json')), 'cli.js');
  const result = spawnSync(process.execPath, [
    cli, 'run-android', '--mode', 'debug', '--appId', 'com.vyapaar.app.debug',
    '--active-arch-only', '--no-packager', ...args,
  ], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

