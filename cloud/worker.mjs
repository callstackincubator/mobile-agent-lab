import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, mkdir, writeFile, appendFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { edit, tasks } from './agent.mjs';
const exec = promisify(execFile);
const { mode, prompt } = JSON.parse(await readFile('task.json', 'utf8'));
const spec = tasks[mode],
  ios = mode === 'ios',
  refresh = mode === 'expo';
const session = 'lab-' + randomUUID(),
  root = process.cwd();
const env = {
  ...process.env,
  ANDROID_HOME: '/opt/android-sdk',
  ANDROID_PLATFORM: '36',
  ANDROID_BUILD_TOOLS: '36.0.0',
  JAVA_HOME: '/usr/lib/jvm/java-17-openjdk-amd64',
  EXPO_NO_TELEMETRY: '1',
  NODE_USE_SYSTEM_CA: '1',
};
env.PATH = '/vercel/tools/node_modules/.bin:/opt/android-sdk/platform-tools:' + env.PATH;
const start = Date.now();
let booked = false,
  metro;
async function event(stage, text, extra = {}) {
  const row = { at: Date.now() - start, stage, text, ...extra };
  console.log(row.at, stage, text);
  await appendFile('events.ndjson', JSON.stringify(row) + '\n');
}
async function run(cmd, args, cwd = root, extra = {}) {
  const time = 235000 - (Date.now() - start);
  const cleanup = args[0] === 'disconnect';
  if (!cleanup && time < 1000) throw Error('Deadline');
  return (
    await exec(cmd, args, { cwd, env: { ...env, ...extra }, timeout: cleanup ? 12000 : time, maxBuffer: 5e6 })
  ).stdout;
}
async function cli(...args) {
  const stdout = await run(
    'agent-device',
    [...args, '--json', ...(args[0] === 'build' ? [] : ['--session', session])],
    ios ? 'ios-wallet' : refresh ? 'wallet' : root,
    { AGENT_DEVICE_CLOUD_API_KEY: 'sandbox-broker' },
  );
  const result = JSON.parse(stdout);
  if (!result.success) throw Error('CLI failed');
  return result.data;
}
async function build() {
  if (!ios) {
    await run('bash', ['android/build.sh']);
    return resolve('build/Wallet.apk');
  }
  await event('build', 'Requesting a sponsored iOS build');
  const preview = await cli('build', '--platform', 'ios');
  if (preview.quote?.funding !== 'sponsored' || Number(preview.quote.maxUsdMicros) !== 0)
    throw Error('Not sponsored');
  const result = await cli('build', '--platform', 'ios', '--send-source', '--max-usd', '0');
  await mkdir('product');
  await run('tar', ['xzf', resolve('ios-wallet', result.artifactPath), '-C', 'product']);
  return resolve('product/Wallet.app');
}
async function connect(artifact) {
  if (Date.now() - start > 190000) throw Error('Insufficient time to test');
  await event('test', 'Booking ' + (ios ? 'iOS simulator' : 'Android device'));
  booked = true;
  await cli(
    'connect',
    'cloud',
    '--platform',
    ios ? 'ios' : 'android',
    '--vendor',
    ios ? 'runcloud' : 'adc',
    '--device',
    ios ? 'iphone-17e' : 'android-phone',
    '--needs',
    refresh ? 'app-install,metro-tunnel' : 'app-install',
    '--max-minutes',
    '5',
    '--max-usd',
    '0.50',
    '--no-login',
  );
  await event('test', 'Installing Wallet');
  await cli('install', spec.app, artifact);
  await event('test', 'Opening Wallet');
  await cli('open', spec.app, ...(refresh ? ['--metro-port', '8081'] : []));
}
async function capture(label, tag) {
  await cli('wait', 'text', label, '30000');
  await event('test', 'Verified ' + label);
  const path = resolve(tag + '.png');
  await cli('screenshot', path);
  await event('test', 'Device capture', {
    image: 'data:image/png;base64,' + (await readFile(path)).toString('base64'),
  });
}
async function main() {
  await event('edit', 'Reading Wallet source', { prompt });
  if (refresh) {
    await event('build', 'Starting Metro with the prebuilt debug APK');
    metro = spawn(
      './node_modules/.bin/expo',
      ['start', '--localhost', '--port', '8081', '--max-workers', '4'],
      { cwd: 'wallet', env: { ...env, EXPO_OFFLINE: '1' }, stdio: 'ignore' },
    );
    await run('curl', [
      '-fsS',
      '--retry',
      '16',
      '--retry-delay',
      '1',
      '--retry-connrefused',
      'http://127.0.0.1:8081/status',
    ]);
    await connect(resolve('wallet/android/app/build/outputs/apk/debug/app-debug.apk'));
    await capture('Total balance', 'before');
  } else if (mode === 'native') {
    await event('build', 'Compiling the original Android app');
    await build();
  }
  await event('edit', 'Luna is editing Wallet');
  const { label, diff, cost } = await edit(spec, prompt);
  await event('edit', 'Patch ready', { diff, cost });
  if (!refresh) {
    await event('build', ios ? 'Building Wallet on DeviceRouter' : 'Recompiling Wallet on Linux');
    const artifact = await build();
    await event('build', 'Artifact ready');
    await connect(artifact);
  }
  await capture(label, 'after');
}
try {
  try {
    await main();
  } finally {
    metro?.kill();
    if (booked) {
      await cli('disconnect');
      await event('test', 'Cloud device disconnected');
    }
  }
  await event('done', 'Checks passed');
} catch (e) {
  const step = e.cmd?.split(' ').slice(0, 2).join(' ') || e.name;
  await event('error', 'Stopped at ' + step);
  let code;
  try {
    code = JSON.parse(e.stdout).error.code;
  } catch {}
  console.error('Step failed', step, code ?? e.code ?? 'unknown');
  process.exitCode = 1;
}
