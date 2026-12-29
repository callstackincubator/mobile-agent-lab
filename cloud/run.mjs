import { Sandbox } from '@vercel/sandbox';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { tasks } from './agent.mjs';
import { pathToFileURL } from 'node:url';
import { buffer } from 'node:stream/consumers';

export function policy(key, token) {
  const deny = { response: { statusCode: 403 } };
  const authorized = (match, secret) => [
    { match, transform: [{ headers: { authorization: 'Bearer ' + secret } }] },
    deny,
  ];
  const api = authorized(
    {
      path: { startsWith: '/v1/' },
      headers: [{ key: { regex: '(?i)^authorization$' }, value: { exact: 'Bearer sandbox-broker' } }],
    },
    key,
  );
  return {
    allow: {
      '*': [],
      'cloud.agent-device.dev': api,
      'api.agent-device.dev': api,
      'ai-gateway.vercel.sh': authorized(
        { path: { exact: '/v1/chat/completions' }, method: ['POST'] },
        token,
      ),
    },
  };
}
export async function run({ mode, prompt, key, snapshotId }) {
  const token = process.env.VERCEL_OIDC_TOKEN;
  if (!Object.hasOwn(tasks, mode) || !prompt?.trim() || prompt.length > 500 || !key || !token || !snapshotId)
    throw Error('Missing configuration');
  const dir = 'build/cloud/' + mode + '-' + Date.now();
  await mkdir(dir, { recursive: true });
  console.log(dir);
  const box = await Sandbox.create({
    persistent: false,
    timeout: 300000,
    resources: { vcpus: 8 },
    source: { type: 'snapshot', snapshotId },
  });
  try {
    await writeFile(dir + '/vm', box.name);
    await box.updateNetworkPolicy(policy(key, token));
    const files = await Promise.all(
      ['agent.mjs', 'worker.mjs'].map(async (path) => ({
        path,
        content: await readFile(new URL(path, import.meta.url)),
      })),
    );
    await box.writeFiles([
      ...files,
      { path: 'task.json', content: Buffer.from(JSON.stringify({ mode, prompt })) },
    ]);
    const result = await box.runCommand({
      cmd: 'timeout',
      args: ['-k', '3', '248', 'node', '--use-system-ca', 'worker.mjs'],
      stdout: process.stdout,
      stderr: process.stderr,
    });
    const stream = await box.readFile({ path: 'events.ndjson' });
    if (stream) await writeFile(dir + '/events.ndjson', await buffer(stream));
    if (result.exitCode !== 0 || !stream) throw Error('Run failed');
  } finally {
    await box.stop();
    console.log('Sandbox stopped');
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , flag, mode, prompt] = process.argv;
  if (flag !== '--live') throw Error('Expected --live, mode and issue');
  run({
    mode,
    prompt,
    key: process.env.AGENT_DEVICE_CLOUD_API_KEY,
    snapshotId: process.env.WALLET_SNAPSHOT_ID,
  }).catch((e) => {
    console.error('Run failed', e.name, e.status);
    process.exitCode = 1;
  });
}
