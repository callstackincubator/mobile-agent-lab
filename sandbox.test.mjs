import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Sandbox } from '@vercel/sandbox';
import { buildApk } from './sandbox.mjs';

const source = 'class MainActivity {} // $(never interpret this)';
const apk = Buffer.from([80, 75, 3, 4, 5]);
function fixture(t, overrides = {}) {
  for (const key of ['ANDROID_SNAPSHOT_ID', 'ANDROID_SDK_LICENSE_ACCEPTED']) {
    const saved = process.env[key];
    t.after(() => (saved === undefined ? delete process.env[key] : (process.env[key] = saved)));
    delete process.env[key];
  }
  process.env.ANDROID_SNAPSHOT_ID = 'fixture';
  const actions = [];
  const vm = {
    mkDir: async (path) => actions.push(['mkdir', path]),
    writeFiles: async (files) => actions.push(['write', files]),
    runCommand: async (opts) => {
      actions.push(['run', opts]);
      return { exitCode: 0 };
    },
    readFile: async ({ path }) => {
      actions.push(['read', path]);
      return Readable.from([apk]);
    },
    update: async (opts) => actions.push(['update', opts]),
    stop: async ({ signal }) => actions.push(['stop', signal.aborted]),
    ...overrides,
  };
  t.mock.method(Sandbox, 'create', async (opts) => {
    actions.push(['create', opts]);
    return vm;
  });
  return actions;
}

test('snapshot VM runs the fixed build offline with only the three required files', async (t) => {
  const actions = fixture(t);
  const messages = [];
  assert.deepEqual(await buildApk({ source, emit: (msg) => messages.push(msg) }), apk);
  assert.deepEqual(
    actions.map(([name]) => name),
    ['create', 'mkdir', 'write', 'run', 'read', 'stop'],
  );
  const opts = actions[0][1];
  assert.equal(opts.persistent, false);
  assert.equal(opts.timeout, 300_000);
  assert.deepEqual(opts.source, { type: 'snapshot', snapshotId: 'fixture' });
  assert.equal(opts.networkPolicy, 'deny-all');
  const files = actions[2][1];
  assert.deepEqual(
    files.map((f) => f.path),
    ['android/MainActivity.java', 'android/AndroidManifest.xml', 'android/build.sh'],
  );
  assert.equal(files[0].content.toString(), source);
  assert.deepEqual(actions[3][1].args, ['android/build.sh']);
  assert.deepEqual(actions[3][1].env, { ANDROID_HOME: '/opt/android-sdk' });
  assert.equal(actions[4][1], 'build/Wallet.apk');
  assert.ok(messages.length > 0 && !messages.join().includes(source));
});

test('fresh SDK setup requires opt-in and blocks egress before source upload', async (t) => {
  const actions = fixture(t);
  delete process.env.ANDROID_SNAPSHOT_ID;
  await assert.rejects(buildApk({ source }), /ANDROID_SDK_LICENSE_ACCEPTED/);
  assert.equal(actions.length, 0);
  process.env.ANDROID_SDK_LICENSE_ACCEPTED = '1';
  await buildApk({ source });
  assert.deepEqual(
    actions.map(([name]) => name),
    ['create', 'run', 'update', 'mkdir', 'write', 'run', 'read', 'stop'],
  );
  assert.equal(actions[1][1].sudo, true);
  assert.deepEqual(actions[2][1], { networkPolicy: 'deny-all' });
});

test('bad input and pre-cancelled runs never create a VM', async (t) => {
  const actions = fixture(t);
  await assert.rejects(buildApk({ source: 'x'.repeat(131073) }), /128 KiB/);
  await assert.rejects(buildApk({ source, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.deepEqual(actions, []);
});

test('cancellation stops the VM with a fresh signal', async (t) => {
  const controller = new AbortController();
  const actions = fixture(t, {
    async runCommand({ signal }) {
      controller.abort();
      signal.throwIfAborted();
    },
  });
  await assert.rejects(buildApk({ source, signal: controller.signal }), { name: 'AbortError' });
  assert.deepEqual(actions.at(-1), ['stop', false]);
});

test('build failure sanitizes provider details and skips artifact download', async (t) => {
  const actions = fixture(t, {
    async runCommand() {
      throw new Error('sensitive raw data');
    },
  });
  await assert.rejects(buildApk({ source }), { message: 'Build failed while compiling and signing Wallet.' });
  assert.deepEqual(
    actions.map(([name]) => name),
    ['create', 'mkdir', 'write', 'stop'],
  );
});

test('missing, malformed and oversized output fail closed', async (t) => {
  const outputs = [
    null,
    Readable.from([Buffer.from('bad')]),
    Readable.from([apk, Buffer.alloc(8 * 1024 * 1024)]),
  ];
  const actions = fixture(t, {
    async readFile() {
      return outputs.shift();
    },
  });
  for (let i = 0; i < 3; i++) await assert.rejects(buildApk({ source }), /retrieving the APK/);
  assert.equal(actions.filter(([name]) => name === 'stop').length, 3);
});

test('unconfirmed stop prevents delivery and tells the operator to check shutdown', async (t) => {
  fixture(t, {
    async stop() {
      throw new Error('sensitive raw data');
    },
  });
  await assert.rejects(buildApk({ source }), /Sandbox stop unconfirmed/);
});
