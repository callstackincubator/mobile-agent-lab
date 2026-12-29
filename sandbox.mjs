import { readFile } from 'node:fs/promises';
import { Sandbox } from '@vercel/sandbox';

const lifetime = 300_000;
const maxApkBytes = 8 * 1024 * 1024;
const local = (path) => readFile(new URL(path, import.meta.url));

// This runner has no device, model or repository credentials. It accepts a single
// source file, never build commands, a project archive or an arbitrary path.
export async function buildApk({ source, signal, emit }) {
  const snapshotId = process.env.ANDROID_SNAPSHOT_ID?.trim();
  if (!snapshotId && process.env.ANDROID_SDK_LICENSE_ACCEPTED !== '1') {
    throw new Error(
      'Provide ANDROID_SNAPSHOT_ID or review https://developer.android.com/studio/terms before setting ANDROID_SDK_LICENSE_ACCEPTED=1.',
    );
  }
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source) > 128 * 1024) {
    throw new Error('Expected a non-empty Wallet source file up to 128 KiB.');
  }
  const deadline = AbortSignal.timeout(lifetime);
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
  stop.throwIfAborted();
  const [manifest, script, setup] = await Promise.all([
    local('android/AndroidManifest.xml'),
    local('android/build.sh'),
    snapshotId ? null : local('scripts/android-toolchain.sh'),
  ]);

  let sandbox;
  let stage = 'starting Vercel Sandbox';
  try {
    emit?.('Starting an isolated Android build');
    stop.throwIfAborted();
    sandbox = await Sandbox.create({
      persistent: false,
      timeout: lifetime,
      signal: stop,
      ...(snapshotId
        ? { source: { type: 'snapshot', snapshotId }, networkPolicy: 'deny-all' }
        : { architecture: 'amd64' }),
    });
    stop.throwIfAborted();
    if (setup) {
      stage = 'installing Android SDK 35';
      emit?.('Installing the Android toolchain');
      const install = await sandbox.runCommand({
        cmd: 'bash',
        args: ['-c', setup.toString()],
        sudo: true,
        signal: stop,
        timeoutMs: 210_000,
      });
      if (install.exitCode !== 0) throw new Error();
      stage = 'isolating the build network';
      await sandbox.update({ networkPolicy: 'deny-all' }, { signal: stop });
    }

    stage = 'uploading Wallet source';
    stop.throwIfAborted();
    await sandbox.mkDir('android', { signal: stop });
    await sandbox.writeFiles(
      [
        { path: 'android/MainActivity.java', content: Buffer.from(source) },
        { path: 'android/AndroidManifest.xml', content: manifest },
        { path: 'android/build.sh', content: script },
      ],
      { signal: stop },
    );
    stage = 'compiling and signing Wallet';
    emit?.('Compiling Wallet and verifying the APK signature');
    const build = await sandbox.runCommand({
      cmd: 'bash',
      args: ['android/build.sh'],
      env: { ANDROID_HOME: '/opt/android-sdk' },
      signal: stop,
      timeoutMs: 60_000,
    });
    if (build.exitCode !== 0) throw new Error();

    stage = 'retrieving the APK';
    const stream = await sandbox.readFile({ path: 'build/Wallet.apk' }, { signal: stop });
    if (!stream) throw new Error();
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
      stop.throwIfAborted();
      if (typeof chunk === 'string') throw new Error();
      size += chunk.length;
      if (size > maxApkBytes) throw new Error();
      chunks.push(chunk);
    }
    const apk = Buffer.concat(chunks);
    if (apk.length < 4 || apk.readUInt32LE(0) !== 0x04034b50) throw new Error();
    return apk;
  } catch {
    // The SDK and compiler can include credentials or app source in errors.
    stop.throwIfAborted();
    throw new Error(`Build failed while ${stage}.`);
  } finally {
    if (sandbox) {
      try {
        await sandbox.stop({ signal: AbortSignal.timeout(15_000) });
      } catch {
        throw new Error(
          'Sandbox stop unconfirmed. Verify shutdown in Vercel. The VM has a five-minute limit.',
        );
      }
    }
  }
}
