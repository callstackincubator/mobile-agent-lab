import { readFileSync as file, writeFileSync, mkdirSync } from 'node:fs';
const get = (p) => file(p, 'utf8');
let css = get('public/style.css');
for (const [url, path] of [
  ['geist', '@fontsource-variable/geist/files/geist-latin-wght-normal'],
  ['mono', '@fontsource/geist-mono/files/geist-mono-latin-400-normal'],
]) {
  css = css.replace(
    '/' + url + '.woff2',
    'data:font/woff2;base64,' + file('node_modules/' + path + '.woff2').toString('base64'),
  );
}
const notices = ['@fontsource-variable/geist', '@fontsource/geist-mono']
  .map((pkg) => get('node_modules/' + pkg + '/LICENSE'))
  .join('\n');
const html = get('public/index.html')
  .replace('</head>', () => '<!--' + notices + '--></head>')
  .replace('<link rel="stylesheet" href="/style.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script type="module" src="/app.js"></script>',
    () =>
      '<script type="module">window.recording=' +
      get('public/sample.json').replaceAll('<', '\\u003c') +
      ';\n' +
      get('public/app.js') +
      '</script>',
  );
mkdirSync('build', { recursive: true });
writeFileSync('build/Wallet-replay.html', html);
