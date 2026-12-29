import { readFile } from 'node:fs/promises';
import { plan, apply } from './edit.mjs';
import { buildApk } from './sandbox.mjs';
import { testApk } from './device.mjs';

export async function execute({ prompt, signal, send, editor = plan, build = buildApk, test = testApk }) {
  const start = performance.now();
  function event(stage, text, data = {}) {
    send({ at: Math.round(performance.now() - start), stage, text, ...data });
  }
  try {
    event('edit', 'Reading MainActivity.java', { prompt });
    const source = await readFile(new URL('android/MainActivity.java', import.meta.url), 'utf8');
    event('edit', 'Codex is editing Wallet');
    const changed = apply(source, await editor(source, prompt, signal));
    signal.throwIfAborted();
    event('edit', 'Patch ready', { diff: changed.diff });
    const apk = await build({ source: changed.source, signal, emit: (text) => event('build', text) });
    event('build', 'APK verified · ' + (apk.length / 1024).toFixed(1) + ' KB');
    signal.throwIfAborted();
    await test({
      apk,
      expected: changed.expected,
      signal,
      emit: (text) => event('test', text),
      viewer: (url) => send({ viewer: url }),
      screen: (buffer) =>
        event('test', 'Device capture', { image: 'data:image/png;base64,' + buffer.toString('base64') }),
    });
    event('done', 'Checks passed');
  } catch (e) {
    event(
      'error',
      signal.aborted && !e.message.includes('unconfirmed') ? 'Run stopped' : e.message.slice(0, 200),
    );
  }
}
