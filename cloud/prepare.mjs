import { Sandbox, Snapshot } from '@vercel/sandbox';
import { readFile } from 'node:fs/promises';

async function stage(parent, work) {
  const box = await Sandbox.create({
    persistent: false,
    timeout: 300000,
    resources: { vcpus: 8 },
    ...(parent ? { source: { type: 'snapshot', snapshotId: parent.snapshotId } } : { architecture: 'amd64' }),
  });
  let saved = false;
  try {
    await work(box);
    const snapshot = await box.snapshot({ expiration: 86400000 });
    saved = true;
    return snapshot;
  } finally {
    if (!saved) await box.stop();
  }
}
async function shell(box, cmd, sudo = false) {
  const result = await box.runCommand({
    cmd: 'bash',
    args: ['-euc', cmd],
    sudo,
    stdout: process.stdout,
    stderr: process.stderr,
  });
  if (result.exitCode !== 0) throw Error('Preparation failed');
}
async function prepare() {
  const inputs = {
    'android-sdk-license': process.env.ANDROID_HOME + '/licenses/android-sdk-license',
    'native.sh': 'android/build.sh',
    'MainActivity.java': 'android/MainActivity.java',
    'AndroidManifest.xml': 'android/AndroidManifest.xml',
  };
  for (const script of ['tools', 'prep', 'sdk', 'debug']) inputs[script + '.sh'] = 'cloud/' + script + '.sh';
  for (const archive of ['wallet', 'ios'])
    inputs[archive + '.tgz'] = 'build/cloud/fixtures/' + archive + '.tgz';
  const files = await Promise.all(
    Object.entries(inputs).map(async ([path, file]) => ({ path, content: await readFile(file) })),
  );
  const base = await stage(null, async (box) => {
    await box.writeFiles(files);
    await shell(box, 'bash sdk.sh', true);
    await shell(
      box,
      'bash prep.sh && mkdir wallet && tar xzf wallet.tgz -C wallet && cd wallet && npx --yes pnpm@11.29.1 install --frozen-lockfile && CI=1 ./node_modules/.bin/expo prebuild --no-install --platform android',
    );
  });
  try {
    const ready = await stage(base, (box) => shell(box, 'bash debug.sh'));
    console.log('WALLET_SNAPSHOT_ID=' + ready.snapshotId);
  } finally {
    await base.delete();
  }
}
async function main() {
  if (process.argv[2] === '--delete' && process.env.WALLET_SNAPSHOT_ID) {
    const snapshot = await Snapshot.get({ snapshotId: process.env.WALLET_SNAPSHOT_ID });
    await snapshot.delete();
  } else if (process.argv[2] === '--prepare') await prepare();
  else throw Error('Specify --prepare or --delete');
}
main().catch((e) => {
  console.error('Snapshot operation failed', e.name, e.status, e.code);
  process.exitCode = 1;
});
