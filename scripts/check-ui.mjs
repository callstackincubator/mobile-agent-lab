import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const live = process.argv.includes('--live');
const port = '4341';
await mkdir('build', { recursive: true });
const server = spawn(process.execPath, [...(live ? ['--env-file-if-exists=.env.local'] : []), 'server.mjs'], {
  env: { ...process.env, PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Server stopped');
    }),
  ]);
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port);
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Passed');
  await page.click('#new');
  assert.equal(await page.locator('form').evaluate((f) => f.checkValidity()), false);
  if (live) {
    await page.fill(
      'textarea',
      'Rename the wallet headline to Travel wallet, enable dark mode and hide the balance by default. Check that the card still freezes and unfreezes.',
    );
    await page.check('.consent input');
    await page.click('.primary');
    await page.waitForFunction(() => !document.querySelector('#save').disabled, null, { timeout: 600000 });
    assert.equal(await page.textContent('#status'), 'Passed', await page.textContent('#caption'));
  } else await page.click('#close');
  const path = live ? 'build/live.json' : 'build/sample.json';
  const download = page.waitForEvent('download');
  await page.click('#save');
  await (await download).saveAs(path);
  const rows = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(rows.at(-1).stage, 'done');
  assert.equal(rows.filter((r) => r.image).length, 3);
  assert(
    rows.every((r) =>
      Object.keys(r).every((k) => ['at', 'stage', 'text', 'prompt', 'image', 'diff'].includes(k)),
    ),
  );
  console.table(rows.map(({ at, text }) => ({ at, text })));
  await page.click('#sample');
  await page.setInputFiles('#file', path);
  await page.waitForFunction((t) => Number(document.querySelector('#seek').max) === t, rows.at(-1).at);
  for (const [name, time] of [
    ['preview', rows.at(-1).at],
    ['frozen', rows.filter((r) => r.image)[1].at],
    ['patch', rows.find((r) => r.diff).at],
  ]) {
    await page.locator('#seek').evaluate((el, t) => {
      el.value = t;
      el.dispatchEvent(new Event('input'));
    }, time);
    if (name === 'patch') await page.click('#diff');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: 'build/' + name + '.png', fullPage: true });
  }
  await page.click('#timeline');
  await page.click('#play');
  await page.waitForFunction((t) => +document.querySelector('#seek').value > t, rows.find((r) => r.diff).at);
  await page.click('#play');
  await page.click('#sample');
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'build/mobile.png', fullPage: true });
  if (!live) {
    // Exercise the private viewer channel without booking a device or fetching a real link.
    await page.route('https://api.agentdevicecloud.xyz/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<p>Fixture</p>' }),
    );
    await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = (url, opts) => {
        if (url !== '/run') return original(url, opts);
        return Promise.resolve(
          new Response(
            new ReadableStream({
              start(controller) {
                const send = (row) =>
                  controller.enqueue(new TextEncoder().encode(JSON.stringify(row) + '\n'));
                send({ at: 0, stage: 'test', text: 'Booking', prompt: 'Viewer fixture' });
                send({ viewer: 'https://api.agentdevicecloud.xyz/demo#private-fixture' });
                window.finishFixture = () => {
                  send({ viewer: null });
                  send({ at: 1000, stage: 'done', text: 'Finished' });
                  controller.close();
                };
              },
            }),
          ),
        );
      };
    });
    await page.click('#new');
    await page.check('.consent input');
    await page.click('.primary');
    await page.locator('iframe').waitFor({ state: 'visible' });
    assert.equal(await page.textContent('#mode'), 'Live stream');
    await page.evaluate(() => window.finishFixture());
    await page.locator('iframe').waitFor({ state: 'hidden' });
    assert.equal(await page.getAttribute('iframe', 'src'), null);
    const exported = page.waitForEvent('download');
    await page.click('#save');
    assert(!(await readFile(await (await exported).path(), 'utf8')).includes('private-fixture'));
  }
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser?.close();
}
