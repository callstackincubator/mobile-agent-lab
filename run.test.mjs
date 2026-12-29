import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execute } from './run.mjs';
import { apply } from './edit.mjs';
const before = 'private static final boolean DARK_MODE = false;';
const after = before.replace('false', 'true');
const editor = async () => ({ edits: [{ before, after }], expected: 'Dark mode' });
test('sends the edited source to the builder and only the resulting binary to the device', async () => {
  const events = [];
  await execute({
    prompt: 'Make it dark',
    signal: new AbortController().signal,
    editor,
    build: async ({ source }) => {
      assert.ok(source.includes(after));
      return Buffer.from('APK');
    },
    test: async ({ apk, viewer, screen, expected }) => {
      assert.equal(apk.toString(), 'APK');
      assert.equal(expected, 'Dark mode');
      viewer('ephemeral');
      screen(Buffer.from('test'));
      viewer(null);
    },
    send: (e) => events.push(e),
  });
  assert.equal(events.at(-1).stage, 'done');
  const replay = events.filter((e) => !('viewer' in e));
  assert.ok(!JSON.stringify(replay).includes('ephemeral'));
  assert.ok(replay.some((e) => e.diff?.includes(after)));
  assert.ok(replay.some((e) => e.image));
});
test('failed build cannot book', async () => {
  const events = [];
  await execute({
    prompt: 'Dark',
    signal: new AbortController().signal,
    editor,
    build: async () => {
      throw Error('Compile failed');
    },
    test: () => assert.fail(),
    send: (e) => events.push(e),
  });
  assert.equal(events.at(-1).text, 'Compile failed');
});
test('edits cannot introduce statements, multiline source, or empty changes', () => {
  for (const a of ['return;', after + '\nrun();', before]) {
    assert.throws(() => apply(before + '\n"test"', { edits: [{ before, after: a }], expected: 'test' }));
  }
});
