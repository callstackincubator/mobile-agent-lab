const $ = (s) => document.querySelector(s);
const sample = window.recording || (await fetch('/sample.json').then((r) => r.json()));
let events = sample,
  live = null,
  playing = false,
  at = 0,
  speed = 1,
  last,
  tab = 'timeline',
  start = 0,
  old = '';
const duration = () => events.at(-1)?.at || 0;
const clock = (ms) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
const secs = (ms) => (ms / 1000).toFixed(1) + 's';
const stages = [
  ['edit', 'Code change'],
  ['build', 'Vercel Sandbox'],
  ['test', 'DeviceRouter · Android'],
  ['done', 'Test result'],
];
function show() {
  const seen = events.filter((e) => e.at <= at);
  const event = seen.at(-1);
  const frame = seen.findLast((e) => e.image);
  const end = seen.find((e) => ['done', 'error'].includes(e.stage));
  $('#seek').max = duration();
  $('#seek').value = at;
  $('#time').textContent = clock(at);
  $('#length').textContent = live ? 'Live' : clock(duration());
  $('#play').textContent = live ? 'Stop' : playing ? 'Pause' : at >= duration() ? 'Replay' : 'Play';
  for (const id of ['seek', 'sample', 'new', 'file', 'speed', 'save']) $('#' + id).disabled = !!live;
  $('#status').textContent = end
    ? end.stage === 'done'
      ? 'Passed'
      : 'Stopped'
    : live
      ? 'Running'
      : 'Replay';
  $('#caption').textContent = end?.stage === 'error' ? end.text : event?.text || 'Preparing Wallet';
  $('#progress').textContent =
    event?.stage === 'test' ? 'Waiting for the first screen' : event?.text || 'Preparing';
  const iframe = $('iframe');
  const hasStream = live && iframe.hasAttribute('src');
  $('#phone').hidden = !(hasStream || frame);
  $('#build').hidden = !$('#phone').hidden;
  iframe.hidden = !hasStream;
  $('img').hidden = !!hasStream;
  if (frame && $('img').getAttribute('src') !== frame.image) $('img').src = frame.image;
  $('#mode').textContent = live
    ? hasStream
      ? 'Live stream'
      : frame
        ? 'Device capture'
        : 'Running'
    : events === sample
      ? 'Recorded run'
      : 'Replay';
  $('#source').textContent = hasStream || frame ? 'Android · ADC' : 'Build environment';
  const key = [seen.length, tab, events.length, live !== null, end?.stage].join('/');
  if (key === old) return;
  old = key;
  const patch = seen.find((e) => e.diff)?.diff || '';
  const terminal = $('#terminal');
  terminal.textContent = patch ? 'MainActivity.java' : 'Wallet / Android';
  for (const l of patch
    .split('\n')
    .filter((l) => l.startsWith('+ '))
    .slice(0, 3)) {
    const row = document.createElement('span');
    row.textContent = '+ ' + l.slice(1).trim().replace('private static final ', '');
    terminal.append(row);
  }
  const action = document.createElement('b');
  action.textContent =
    '\n' +
    (event?.stage === 'test'
      ? '✓ Wallet.apk  →  DeviceRouter'
      : seen.some((e) => e.text.includes('Compiling'))
        ? '$ bash android/build.sh'
        : event?.stage === 'build'
          ? '› Preparing Android SDK 35'
          : '› Reading Wallet source');
  terminal.append(action);
  $('#prompt').textContent = events[0]?.prompt || '';
  $('#steps').hidden = tab !== 'timeline';
  $('#code').hidden = tab === 'timeline';
  $('#steps').replaceChildren();
  stages.forEach(([stage, name], index) => {
    const entries = seen.filter((e) => e.stage === stage);
    const first = entries[0],
      next = seen.find(
        (e) => first && e.at >= first.at && e.stage !== stage && seen.indexOf(e) > seen.indexOf(first),
      );
    const b = document.createElement('button');
    b.className = 'step ' + (!first ? 'pending' : !next && stage !== 'done' && !end ? 'active' : '');
    b.innerHTML = '<i></i><div><b></b><p></p></div><span class="duration"></span>';
    b.querySelector('i').textContent = !first ? index + 1 : next || stage === 'done' ? '✓' : '•';
    b.querySelector('b').textContent = name;
    b.querySelector('p').textContent =
      stage === 'done' && end?.stage === 'error'
        ? end.text
        : !first
          ? 'Waiting'
          : stage === 'done'
            ? 'Wallet verified · ' + secs(end.at) + ' total'
            : stage === 'build' && next
              ? entries.at(-1).text
              : stage === 'test' && next
                ? 'Card frozen, restored and phone released'
                : entries.at(-1).text;
    b.querySelector('span').textContent =
      next && next.at - first.at > 50
        ? secs((stage === 'build' ? entries.at(-1).at : next.at) - first.at)
        : '';
    const target = events.find((e) => e.stage === stage);
    b.disabled = !!live || !target;
    b.onclick = () => jump(target.at);
    $('#steps').append(b);
  });
  $('#code').replaceChildren();
  for (const line of (seen.find((e) => e.diff)?.diff || 'Waiting for a patch…').split('\n')) {
    const span = document.createElement('span');
    span.textContent = line + '\n';
    if (/^[+-] /.test(line)) span.className = line[0] === '+' ? 'added' : 'removed';
    $('#code').append(span);
  }
}
function jump(t) {
  playing = false;
  at = t;
  show();
}
if (window.recording) $('#new').hidden = true;
function refresh() {
  old = '';
  jump(duration());
}
function tick(now) {
  if (playing) {
    at = Math.min(duration(), at + (now - last) * speed);
    if (at >= duration()) playing = false;
    show();
  }
  if (live) {
    at = Math.max(duration(), now - start);
    show();
  }
  last = now;
  requestAnimationFrame(tick);
}
for (const id of ['timeline', 'diff'])
  $('#' + id).onclick = () => {
    tab = id;
    for (const b of document.querySelectorAll('nav button')) b.classList.toggle('selected', b.id === tab);
    show();
  };
$('#play').onclick = () => {
  if (live) {
    live.abort();
    return;
  }
  if (at >= duration()) at = 0;
  playing = !playing;
  last = performance.now();
  show();
};
$('#speed').onclick = () => {
  speed = speed === 4 ? 0.5 : speed * 2;
  $('#speed').textContent = speed + '×';
};
$('#seek').oninput = (e) => jump(Number(e.target.value));
$('#sample').onclick = () => {
  events = sample;
  refresh();
};
$('#save').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(events)], { type: 'application/json' }));
  link.download = 'wallet-replay.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
$('#file').onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f || f.size > 8e6) throw Error();
    const data = JSON.parse(await f.text());
    if (
      !Array.isArray(data) ||
      !data.length ||
      data.length > 120 ||
      !data.every(
        (r) =>
          Number.isFinite(r.at) &&
          r.at >= 0 &&
          typeof r.text === 'string' &&
          (!r.diff || typeof r.diff === 'string') &&
          (!r.image || /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(r.image)) &&
          !('viewer' in r),
      )
    )
      throw Error();
    if (!live) {
      events = data;
      refresh();
    }
  } catch {
    alert('Select a Wallet replay JSON under 8 MB.');
  }
  e.target.value = '';
};
$('textarea').value = sample[0].prompt;
$('#new').onclick = () => {
  $('.consent input').checked = false;
  $('dialog').showModal();
};
$('#close').onclick = () => $('dialog').close();
document
  .querySelectorAll('#ideas button')
  .forEach(
    (b, i) =>
      (b.onclick = () =>
        ($('textarea').value = [
          'Enable dark mode by default.',
          'Hide the balance by default.',
          'Change the Wallet headline to Travel wallet.',
        ][i])),
  );
$('form').onsubmit = async (e) => {
  e.preventDefault();
  if (live) return;
  const prompt = $('textarea').value.trim();
  if (!prompt) return;
  $('dialog').close();
  playing = false;
  live = new AbortController();
  start = performance.now();
  events = [{ stage: 'edit', at: 0, text: 'Starting', prompt }];
  $('#timeline').click();
  refresh();
  try {
    const res = await fetch('/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, approved: true }),
      signal: live.signal,
    });
    if (!res.ok) throw Error(await res.text());
    let partial = '';
    for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
      const lines = (partial + part).split('\n');
      partial = lines.pop();
      for (const line of lines) {
        const row = JSON.parse(line);
        if ('viewer' in row) {
          if (row.viewer) $('iframe').src = row.viewer;
          else $('iframe').removeAttribute('src');
          continue;
        }
        if (row.prompt) events = [];
        events.push(row);
        at = row.at;
        show();
      }
    }
    if (!['done', 'error'].includes(events.at(-1).stage))
      throw Error('Connection interrupted. Verify cleanup.');
  } catch (err) {
    events.push({
      at: performance.now() - start,
      stage: 'error',
      text: live.signal.aborted ? 'Stop requested. Verify cloud cleanup.' : err.message,
    });
  } finally {
    live = null;
    $('iframe').removeAttribute('src');
    refresh();
  }
};
refresh();
requestAnimationFrame(tick);
