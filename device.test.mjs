import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testApk } from './device.mjs';

const id = '635dc3f6-a784-422b-b1aa-be1d179e83d1';
const url = 'https://api.agentdevicecloud.xyz/v2/leases/' + id + '/viewer#adc_lease.viewer.private';

async function fixture(t, { signIn = false, fail = '', link = url } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wallet-double-'));
  const env = process.env;
  t.after(async () => {
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });
  // Only test doubles are reachable, even on a developer machine with live credentials.
  process.env = {
    PATH: dir,
    HOME: dir,
    OTHER_SECRET: 'not-for-the-cli',
    ...(signIn ? { ALLOW_CLI_LOGIN: '1' } : { AGENT_DEVICE_CLOUD_API_KEY: 'test-key' }),
  };
  const exec = (name, body) =>
    writeFile(join(dir, name), '#!' + process.execPath + '\n' + body, { mode: 0o700 });
  await exec('adb', 'process.exit(process.argv[2] === "version" ? 0 : 1)');
  await exec(
    'agent-device',
    `
    const fs = require('node:fs');
    const args = process.argv.slice(2);
    fs.appendFileSync(__dirname + '/calls', JSON.stringify(args) + '\\n');
    if (args[0] === '${fail}' || process.env.OTHER_SECRET) {
      console.error('private-cli-data');
      process.exit(1);
    }
    const data = {
      plugins: {plugins:[{name:'@agent-device/adc', compatible:true}]},
      auth: {authenticated:true, expired:false},
      connect: {cloudSessionId:'${id}', ready:true, vendor:'adc', platform:'android'},
    };
    if (args[0] === 'screenshot') fs.writeFileSync(args[1], require('node:path').basename(args[1]));
    console.log(JSON.stringify({success:true,data:data[args[0]] || {}}));
  `,
  );
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id, platform: 'android', vendor: 'adc', viewerUrl: link }),
  );
  const events = [],
    frames = [],
    links = [];
  const options = {
    apk: Buffer.from('mock'),
    expected: 'Show balance',
    emit: (message) => events.push(message),
    viewer: (value) => links.push(value),
    screen: async (bytes) => frames.push(bytes.toString()),
  };
  return {
    options,
    events,
    frames,
    links,
    fetch,
    calls: async () =>
      (await readFile(join(dir, 'calls'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
  };
}

test('books a bounded ADC phone and shares only the viewer link with the live callback', async (t) => {
  const f = await fixture(t);
  await testApk(f.options);
  const calls = await f.calls();
  const connect = calls.find((args) => args[0] === 'connect');
  assert.deepEqual(connect.slice(0, -3), [
    'connect',
    'cloud',
    '--vendor',
    'adc',
    '--platform',
    'android',
    '--device',
    'android-phone',
    '--needs',
    'viewer,app-install',
    '--max-minutes',
    '5',
    '--max-usd',
    '0.50',
    '--no-login',
  ]);
  assert.match(connect.at(-2), /^wallet-[0-9a-f-]{36}$/);
  for (const args of calls.slice(1)) assert.deepEqual(args.slice(-3), connect.slice(-3));
  assert.equal(calls.at(-1)[0], 'disconnect');
  assert.deepEqual(
    calls.filter((args) => args[0] === 'wait').map((args) => args[2]),
    ['Show balance', 'Card frozen', 'Card active'],
  );
  assert.equal(
    f.fetch.mock.calls[0].arguments[0],
    'https://api.agent-device.dev/v1/sessions/' + id + '?attach=1',
  );
  assert.deepEqual(f.links, [url, null]);
  assert.deepEqual(f.frames, ['initial.png', 'frozen.png', 'restored.png']);
  assert.doesNotMatch(JSON.stringify([f.events, calls]), /private|test-key/);
  await assert.rejects(readFile(calls.find((args) => args[0] === 'install')[1]), { code: 'ENOENT' });
});

test('local login requires opt-in and uses screenshots only', async (t) => {
  const f = await fixture(t, { signIn: true });
  delete process.env.ALLOW_CLI_LOGIN;
  await assert.rejects(testApk(f.options), /API_KEY/);
  process.env.ALLOW_CLI_LOGIN = '1';
  await testApk(f.options);
  assert.deepEqual((await f.calls())[1], ['auth', 'status', '--json']);
  assert.equal(f.fetch.mock.callCount(), 0);
  assert.deepEqual(f.links, [null]);
  assert.equal(f.frames.length, 3);
});

test('rejects a control credential as viewer and redacts failed CLI output', async (t) => {
  const f = await fixture(t, { fail: 'install', link: url.replace('.viewer.', '.adb.') });
  await assert.rejects(testApk(f.options), { message: 'Device test failed while installing Wallet.' });
  assert.deepEqual(f.links, [null]);
  assert.equal((await f.calls()).at(-1)[0], 'disconnect');
});

test('an aborted test can still disconnect', async (t) => {
  const f = await fixture(t);
  const controller = new AbortController();
  await assert.rejects(
    testApk({ ...f.options, signal: controller.signal, screen: () => controller.abort() }),
    { name: 'AbortError' },
  );
  assert.equal((await f.calls()).at(-1)[0], 'disconnect');
  assert.equal(f.links.at(-1), null);
});

test('disconnect failure surfaces the recovery command and clears the viewer', async (t) => {
  const f = await fixture(t, { fail: 'disconnect' });
  await assert.rejects(
    testApk(f.options),
    /Disconnect unconfirmed. Run agent-device disconnect --session wallet-/,
  );
  assert.equal(f.links.at(-1), null);
});
