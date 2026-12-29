import { mkdir, readFile, writeFile } from 'node:fs/promises';
const runs = [];
const inputs = process.argv.slice(2);
if (!inputs.length) {
  for (const mode of ['native', 'ios', 'expo']) inputs.push('cloud/samples/' + mode + '/events.ndjson');
}
for (const path of inputs) {
  const events = (await readFile(path, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  if (events.at(-1)?.stage !== 'done' || !events.some((e) => e.image)) throw Error('Use completed runs only');
  const name = path.split('/').at(-2).split('-')[0];
  runs.push({ name, events });
}
await mkdir('build/cloud', { recursive: true });
const template = await readFile(new URL('./replay.html', import.meta.url), 'utf8');
await writeFile(
  'build/cloud/Wallet.html',
  template.replace('/*RUNS*/', () => JSON.stringify(runs).replaceAll('<', '\\u003c')),
);
