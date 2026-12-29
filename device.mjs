import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const sessionId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const watchUrl =
  /^https:\/\/api\.agentdevicecloud\.xyz\/v2\/leases\/([a-f0-9-]+)\/viewer#adc_lease\.viewer\.[\w-]+$/;

// CLI JSON intentionally omits the private viewer link. Fetch only this booking
// with the same API key. Never send the attachment or the link to the timeline.
async function watch(booking, key, signal) {
  const response = await fetch(`https://api.agent-device.dev/v1/sessions/${booking}?attach=1`, {
    headers: { Authorization: `Bearer ${key}` },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok) throw new Error('Viewer unavailable');
  const { id, platform, vendor, viewerUrl } = await response.json();
  const match = typeof viewerUrl === 'string' && watchUrl.exec(viewerUrl);
  if (id !== booking || platform !== 'android' || vendor !== 'adc' || !match || !sessionId.test(match[1])) {
    throw new Error('Unexpected viewer');
  }
  return viewerUrl;
}

export async function testApk({ apk, signal, emit, viewer, screen, expected }) {
  const key = process.env.AGENT_DEVICE_CLOUD_API_KEY?.trim();
  if (!key && process.env.ALLOW_CLI_LOGIN !== '1')
    throw new Error('Set a dedicated AGENT_DEVICE_CLOUD_API_KEY before booking.');
  if (
    !Buffer.isBuffer(apk) ||
    !apk.length ||
    typeof expected !== 'string' ||
    !expected.trim() ||
    expected.startsWith('-') ||
    expected.includes('\0')
  ) {
    throw new Error('Provide a Wallet APK and a visible text assertion.');
  }
  const deadline = AbortSignal.timeout(300_000);
  const run = signal ? AbortSignal.any([signal, deadline]) : deadline;
  run.throwIfAborted();
  const session = 'wallet-' + randomUUID();
  const cwd = await mkdtemp(join(tmpdir(), 'wallet-device-'));
  const file = join(cwd, 'Wallet.apk');
  // Do not forward the agent's model or Vercel credentials to device tools.
  const { PATH, HOME, ANDROID_HOME, ANDROID_SDK_ROOT, TMPDIR } = process.env;
  const env = { PATH, HOME, ANDROID_HOME, ANDROID_SDK_ROOT, TMPDIR, CI: '1' };
  async function cli(...args) {
    const stop = args[0] === 'disconnect';
    const scope = ['auth', 'plugins'].includes(args[0]) ? [] : ['--session', session];
    const { stdout } = await exec('agent-device', [...args, ...scope, '--json'], {
      env: { ...env, AGENT_DEVICE_CLOUD_API_KEY: key },
      cwd,
      timeout: stop ? 30_000 : 300_000,
      signal: stop ? undefined : run,
      maxBuffer: 4 * 1024 * 1024,
    });
    const result = JSON.parse(stdout);
    if (result.success !== true) throw new Error('Command failed');
    return result.data;
  }

  async function capture(name) {
    const path = join(cwd, name + '.png');
    await cli('screenshot', path);
    await screen(await readFile(path));
  }

  let attempted = false;
  let stage = 'checking agent-device, the ADC plugin and adb';
  try {
    await writeFile(file, apk, { mode: 0o600 });
    await exec('adb', ['version'], { cwd, env, signal: run, timeout: 5000 });
    const plugins = await cli('plugins', 'list');
    if (!plugins.plugins.some((p) => p.name === '@agent-device/adc' && p.compatible)) {
      throw new Error('Missing ADC plugin');
    }
    if (!key) {
      stage = 'checking local agent-device sign-in';
      const auth = await cli('auth', 'status');
      if (!auth.authenticated || auth.expired) throw new Error('Sign-in required');
    }
    stage = 'booking the Android phone';
    await emit('Booking an Android phone on ADC · 5 minutes · $0.50 cap');
    run.throwIfAborted();
    attempted = true;
    const booking = await cli(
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
    );
    if (
      !booking.ready ||
      booking.vendor !== 'adc' ||
      booking.platform !== 'android' ||
      !sessionId.test(booking.cloudSessionId)
    )
      throw new Error('Unexpected booking');
    if (key) {
      const url = await watch(booking.cloudSessionId, key, run).catch(() => null);
      run.throwIfAborted();
      if (url) await viewer(url);
      else await emit('Live viewer unavailable · showing device screenshots');
    } else {
      await emit('Using CLI sign-in · showing device screenshots');
    }
    stage = 'installing Wallet';
    await emit('Installing Wallet on the cloud phone');
    await cli('install', file);
    stage = 'launching Wallet';
    await emit('Opening Wallet');
    await cli('open', 'dev.example.wallet');
    stage = 'checking the requested text';
    await cli('wait', 'text', expected, '15000');
    await capture('initial');
    stage = 'checking the card controls';
    await emit('Text verified · freezing the sample card');
    await cli('find', 'Freeze card', 'click');
    await cli('wait', 'text', 'Card frozen', '10000');
    await capture('frozen');
    await emit('Card frozen · restoring it');
    await cli('find', 'Unfreeze card', 'click');
    await cli('wait', 'text', 'Card active', '10000');
    stage = 'capturing the final screen';
    await emit('Card active · capturing the final screen');
    await capture('restored');
  } catch {
    // execFile errors can include the entire command, stderr and private output.
    run.throwIfAborted();
    throw new Error(`Device test failed while ${stage}.`);
  } finally {
    try {
      if (attempted) {
        try {
          await cli('disconnect');
        } catch {
          throw new Error(`Disconnect unconfirmed. Run agent-device disconnect --session ${session}.`);
        }
        await emit('Cloud phone disconnected');
      }
    } finally {
      try {
        await viewer(null);
      } finally {
        await rm(cwd, { force: true, recursive: true });
      }
    }
  }
}
