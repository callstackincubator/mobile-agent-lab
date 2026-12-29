import test from 'node:test';
import assert from 'node:assert/strict';
import { change, tasks } from './cloud/agent.mjs';
import { policy } from './cloud/run.mjs';
test('replace one existing literal and preserve surrounding syntax', () => {
  for (const [spec, source, before] of [
    [tasks.expo, '<Text>Total balance</Text>', 'Total balance'],
    [tasks.native, 'label("Available balance", 15)', 'Available balance'],
  ]) {
    const edit = { before, after: 'Travel funds' };
    assert.equal(change(spec, source, edit).updated, source.replace(before, edit.after));
    assert.throws(() => change(spec, source + source, edit));
    for (const after of ['Bad"syntax', '{number}', '<Tag>', 'Same\nline', before])
      assert.throws(() => change(spec, source, { before, after }));
  }
});
test('credentials are injected only on matching API and inference requests', () => {
  const { allow } = policy('device', 'model');
  assert.deepEqual(allow['*'], []);
  for (const host of ['api.agent-device.dev', 'cloud.agent-device.dev']) {
    const [rule, deny] = allow[host];
    assert.equal(rule.match.headers[0].value.exact, 'Bearer sandbox-broker');
    assert.equal(rule.match.path.startsWith, '/v1/');
    assert.equal(rule.transform[0].headers.authorization, 'Bearer device');
    assert.equal(deny.response.statusCode, 403);
  }
  assert.deepEqual(allow['ai-gateway.vercel.sh'][0].match, {
    method: ['POST'],
    path: { exact: '/v1/chat/completions' },
  });
});

test('recorded runs contain only public demo events and disconnect before success', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const mode of Object.keys(tasks)) {
    const rows = (await readFile('cloud/samples/' + mode + '/events.ndjson', 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    let last = 0;
    for (const row of rows) {
      assert.ok(row.at >= last && row.at < 300000);
      last = row.at;
      assert.ok(
        Object.keys(row).every((key) =>
          ['stage', 'text', 'at', 'diff', 'prompt', 'image', 'cost'].includes(key),
        ),
      );
      if (row.image) assert.match(row.image, /^data:image\/png;base64,iVBOR[\w+/=]+$/);
    }
    assert.equal(rows.filter((row) => row.image).length, mode === 'expo' ? 2 : 1);
    assert.ok(rows.some((row) => row.diff?.includes(tasks[mode].path)));
    assert.equal(rows.at(-2).text, 'Cloud device disconnected');
    assert.equal(rows.at(-1).stage, 'done');
  }
});
