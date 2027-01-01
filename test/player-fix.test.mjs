import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const chromePath = process.env.TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const watchUrl = 'https://play.hbomax.com/video/watch/fake-id/fake-id';
const homeUrl = 'https://play.hbomax.com/home';
const fixture = Buffer.from(readFileSync(join(here, 'fixture.html'))).toString('base64');

let chrome, profile, session, nextId = 0, buffer = '';
const pending = new Map();

function send(method, params = {}, sessionId = session) {
  const id = ++nextId;
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject, method }));
}

function receive(message) {
  if (message.method === 'Fetch.requestPaused') {
    send('Fetch.fulfillRequest', {
      requestId: message.params.requestId, responseCode: 200, body: fixture,
      responseHeaders: [{ name: 'content-type', value: 'text/html; charset=utf-8' }],
    }, message.sessionId).catch(() => {});
  }
  const call = pending.get(message.id);
  if (!call) return;
  pending.delete(message.id);
  if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`));
  else call.resolve(message.result);
}

async function run(expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function open(url) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i += 1) {
    if (await run(`location.href === ${JSON.stringify(url)} && document.querySelector('video')?.readyState >= 1`).catch(() => false)) {
      await run(`new Promise(done => { video.onseeked = () => { video.onseeked = null; done(); }; video.currentTime = 30; })`);
      return;
    }
    await new Promise(done => setTimeout(done, 50));
  }
  throw new Error('fixture did not load');
}

async function press(key, { repeat = false, modifiers = 0 } = {}) {
  const event = { key, code: key, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowRight: 39 }[key], modifiers };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', autoRepeat: repeat, ...event });
  if (!repeat) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

const time = () => run('video.currentTime');
const wait = ms => new Promise(done => setTimeout(done, ms));
const moveMouse = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const visibility = selector => run(`getComputedStyle(document.querySelector('${selector}')).visibility`);
const controls = () => visibility('#rewind');
const cursor = () => run('getComputedStyle(player).cursor');

async function pointAtPicture() {
  const spot = await run(`(() => { const r = player.getBoundingClientRect(); return { x: r.x + 400, y: r.y + 150 }; })()`);
  await moveMouse(spot.x - 20, spot.y);
  await moveMouse(spot.x, spot.y);
  return spot;
}

before(async () => {
  profile = mkdtempSync(join(tmpdir(), 'hbomax-fix-'));
  chrome = spawn(chromePath, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  chrome.stdio[4].on('data', chunk => {
    buffer += chunk;
    const messages = buffer.split('\0');
    buffer = messages.pop();
    messages.forEach(message => receive(JSON.parse(message)));
  });
  await send('Extensions.loadUnpacked', { path: join(here, '..') }, undefined);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, undefined);
  ({ sessionId: session } = await send('Target.attachToTarget', { targetId, flatten: true }, undefined));
  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://play.hbomax.com/*' }] });
});

after(async () => {
  const closed = new Promise(done => chrome.once('exit', done));
  send('Browser.close', {}, undefined).catch(() => {});
  await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

beforeEach(() => open(watchUrl));

test('arrows move 5 seconds while the player has focus', async () => {
  await run('player.focus()');
  await press('ArrowLeft');
  assert.equal(await time(), 25);
  await press('ArrowRight');
  assert.equal(await time(), 30);
  assert.equal(await run('nativeSeeks'), 0);
});

test('arrows keep working after the player loses focus', async () => {
  await run('document.activeElement.blur()');
  await press('ArrowLeft');
  assert.equal(await time(), 25);
});

test('arrows still move the video after using the volume or the timeline', async () => {
  for (const id of ['volume', 'timeline']) {
    await run(`video.currentTime = 30; document.getElementById('${id}').focus()`);
    await press('ArrowLeft');
    assert.equal(await time(), 25, id);
  }
  assert.equal(await run('volume.value'), '50');
});

test('quick presses add up, and holding the key does not fly through the movie', async () => {
  await press('ArrowLeft');
  await press('ArrowLeft');
  assert.equal(await time(), 20);
  await run('video.currentTime = 30');
  await press('ArrowRight');
  for (let i = 0; i < 5; i += 1) await press('ArrowRight', { repeat: true });
  assert.ok(await time() <= 40, `moved to ${await time()}`);
});

test('stays inside the video at both ends', async () => {
  await run('video.currentTime = 2');
  await press('ArrowLeft');
  assert.equal(await time(), 0);
  await run('video.currentTime = 58');
  await press('ArrowRight');
  assert.ok(await time() <= 60);
});

test('leaves text fields, key combinations and other pages alone', async () => {
  await run('search.focus()');
  await press('ArrowLeft');
  assert.equal(await time(), 30);
  await run('player.focus()');
  await press('ArrowLeft', { modifiers: 8 });
  assert.equal(await run('nativeSeeks'), 1);
  await open(homeUrl);
  await run('document.activeElement.blur()');
  await press('ArrowLeft');
  assert.equal(await time(), 30);
});

test('removes the shading but keeps click-to-pause and the controls', async () => {
  const style = await run(`({
    shade: getComputedStyle(shade).backgroundColor,
    top: getComputedStyle(document.getElementById('top')).visibility,
    bottom: getComputedStyle(bottom).visibility,
    center: getComputedStyle(center).visibility,
    controls: getComputedStyle(document.querySelector('[data-testid="playback_controls"]')).visibility,
  })`);
  assert.deepEqual(style, { shade: 'rgba(0, 0, 0, 0)', top: 'hidden', bottom: 'hidden', center: 'hidden', controls: 'visible' });
  const at = await run(`(() => { const r = shade.getBoundingClientRect(); return { x: r.x + 400, y: r.y + 200 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  }
  assert.equal(await run('layerClicks'), 1);
});

test('hides the controls and the cursor 2 seconds after the mouse stops', async () => {
  await run('video.play()');
  const spot = await pointAtPicture();
  await wait(1300);
  assert.equal(await controls(), 'visible', 'too early');
  await wait(1200);
  assert.equal(await controls(), 'hidden');
  assert.equal(await cursor(), 'none');

  await moveMouse(spot.x, spot.y);
  assert.equal(await controls(), 'hidden', 'woke up without movement');
  await moveMouse(spot.x + 10, spot.y);
  assert.equal(await controls(), 'visible');
  assert.notEqual(await cursor(), 'none');
});

test('once hidden, arrows do not bring the controls back, and a click still pauses', async () => {
  await run('video.play()');
  const spot = await pointAtPicture();
  await wait(2500);
  await press('ArrowLeft');
  assert.equal(await controls(), 'hidden');
  assert.equal(await visibility('#skip'), 'visible', 'skip intro must stay');
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
  }
  assert.equal(await run('layerClicks'), 1);
  assert.equal(await run('video.paused'), true);
  const shownAfter = await run(`(async () => {
    const start = performance.now();
    while (getComputedStyle(rewind).visibility !== 'visible' && performance.now() - start < 1000) await new Promise(requestAnimationFrame);
    return performance.now() - start;
  })()`);
  assert.ok(shownAfter < 300, `controls took ${shownAfter} ms to show after pausing`);
});

test('keeps the controls while paused, over a button, or with a menu open', async () => {
  await pointAtPicture();
  await wait(2500);
  assert.equal(await controls(), 'visible', 'paused');

  await run('video.play()');
  const button = await run(`(() => { const r = rewind.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await moveMouse(button.x, button.y);
  await wait(2500);
  assert.equal(await controls(), 'visible', 'over a button');

  await run(`volume.insertAdjacentHTML('afterend', '<div role="menu" id="audio">Audio</div>')`);
  await pointAtPicture();
  await wait(2500);
  assert.equal(await controls(), 'visible', 'menu open');
  await run('audio.remove()');
  await wait(2500);
  assert.equal(await controls(), 'hidden', 'menu closed');
});
