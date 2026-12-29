import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { execute } from './run.mjs';

const port = Number(process.env.PORT || 4338);
const host = '127.0.0.1:' + port;
const routes = {
  '/': ['public/index.html', 'text/html'],
  '/style.css': ['public/style.css', 'text/css'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/sample.json': ['public/sample.json', 'application/json'],
  '/geist.woff2': [
    'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
    'font/woff2',
  ],
  '/mono.woff2': [
    'node_modules/@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2',
    'font/woff2',
  ],
};
let active;
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src https://api.agentdevicecloud.xyz; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader('Referrer-Policy', 'no-referrer');
  function fail(status, reason) {
    res.writeHead(status);
    res.end(reason);
  }
  if (req.headers.host !== host) return fail(403, 'Use ' + host);
  try {
    if (req.method === 'GET' && Object.hasOwn(routes, req.url)) {
      const [path, type] = routes[req.url];
      const bytes = await readFile(new URL(path, import.meta.url));
      res.setHeader('Content-Type', type);
      return res.end(bytes);
    }
    if (req.method !== 'POST' || req.url !== '/run') return fail(404, 'Unknown route');
    if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json')
      return fail(403, 'Local requests only');
    let body = '';
    req.setEncoding('utf8');
    for await (const part of req) {
      body += part;
      if (body.length > 2500) return fail(413, 'Request too long');
    }
    const { prompt, approved } = JSON.parse(body);
    if (approved !== true || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 600)
      return fail(400, 'Enter a task and confirm spend.');
    if (!process.env.VERCEL_OIDC_TOKEN && !process.env.VERCEL_TOKEN)
      return fail(503, 'Link Vercel and pull an OIDC token. See README.');
    if (!process.env.AGENT_DEVICE_CLOUD_API_KEY && process.env.ALLOW_CLI_LOGIN !== '1')
      return fail(503, 'Configure a device key or enable CLI login. See README.');
    if (!process.env.ANDROID_SNAPSHOT_ID && process.env.ANDROID_SDK_LICENSE_ACCEPTED !== '1')
      return fail(503, 'Configure an Android snapshot or SDK setup. See README.');
    if (active) return fail(409, 'One run is already in progress.');
    const controller = (active = new AbortController());
    res.on('close', () => controller.abort());
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    try {
      await execute({
        prompt,
        signal: controller.signal,
        send: (event) => {
          if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
        },
      });
    } finally {
      active = null;
      res.end();
    }
  } catch {
    if (res.headersSent) res.end();
    else fail(400, 'Unable to process request.');
  }
});
server.listen(port, '127.0.0.1', () => console.log('http://' + host));
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    active?.abort();
    server.close();
  });
