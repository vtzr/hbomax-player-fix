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

let chrome, profile, session, extensionId, nextId = 0, buffer = '';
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

async function run(expression, target = session) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, target);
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

const keyCodes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ' ': 32 };

async function press(key, { repeat = false, modifiers = 0 } = {}) {
  const printable = key.length === 1;
  const event = { key, modifiers, windowsVirtualKeyCode: keyCodes[key] || key.toUpperCase().charCodeAt(0),
    code: key === ' ' ? 'Space' : printable ? `Key${key.toUpperCase()}` : key };
  await send('Input.dispatchKeyEvent', { type: printable ? 'keyDown' : 'rawKeyDown', autoRepeat: repeat, text: printable ? key : undefined, ...event });
  if (!repeat) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

const time = () => run('video.currentTime');
const wait = ms => new Promise(done => setTimeout(done, ms));
const moveMouse = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const visibility = selector => run(`getComputedStyle(document.querySelector('${selector}')).visibility`);
const controls = () => visibility('#rewind');
const cursor = () => run('getComputedStyle(player).cursor');
const volume = async () => Math.round(await run('video.volume') * 100);
const paused = () => run('video.paused');

async function clickOn(id) {
  const spot = await run(`(() => { const r = byId('${id}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await moveMouse(spot.x, spot.y);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
  }
}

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
  ({ id: extensionId } = await send('Extensions.loadUnpacked', { path: join(here, '..') }, undefined));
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
  await run('overlay.focus()');
  await press('ArrowLeft');
  assert.equal(await time(), 25);
  await press('ArrowRight');
  assert.equal(await time(), 30);
  assert.deepEqual(await run('nativeKeys'), []);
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
  await run('overlay.focus()');
  await press('ArrowLeft', { modifiers: 8 });
  assert.deepEqual(await run('nativeKeys'), ['ArrowLeft']);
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
  assert.equal(await run('clicks.shade'), 1);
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
  assert.equal(await run('clicks.shade'), 1);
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

test('space pauses and plays wherever the focus is', async () => {
  for (const focus of ['overlay.focus()', 'document.activeElement.blur()', 'volumeButton.focus()', 'timeline.focus()']) {
    await run(`video.play(); ${focus}`);
    await press(' ');
    assert.equal(await paused(), true, `pause after ${focus}`);
    await press(' ');
    assert.equal(await paused(), false, `play after ${focus}`);
  }
  assert.equal(await run('clicks.volumeButton'), 0);
});

test('up and down change the volume wherever the focus is', async () => {
  for (const focus of ['overlay.focus()', 'document.activeElement.blur()', 'byId("volume").focus()', 'timeline.focus()']) {
    await run(`video.volume = 0.5; ${focus}`);
    await press('ArrowUp');
    assert.equal(await volume(), 55, focus);
    await press('ArrowDown');
    await press('ArrowDown');
    assert.equal(await volume(), 45, focus);
  }
  await run('video.volume = 0.98');
  await press('ArrowUp');
  assert.equal(await volume(), 100);
  await run('video.volume = 0.02');
  await press('ArrowDown');
  assert.equal(await volume(), 0);
});

test('M mutes and brings the same volume back', async () => {
  await run('video.volume = 0.7; document.activeElement.blur()');
  await press('m');
  assert.equal(await volume(), 0);
  await press('m');
  assert.equal(await volume(), 70);
  await run('video.muted = true');
  await press('M');
  assert.deepEqual([await run('video.muted'), await volume()], [false, 70]);
  await run('video.muted = true');
  await press('ArrowUp');
  assert.deepEqual([await run('video.muted'), await volume()], [false, 75]);
});

test('F toggles full screen through the button of the site', async () => {
  for (const focus of ['overlay.focus()', 'document.activeElement.blur()', 'volumeButton.focus()']) {
    for (const expected of [true, false]) {
      await run(focus);
      await press('f');
      await wait(300);
      assert.equal(await run('Boolean(document.fullscreenElement)'), expected, focus);
    }
  }
  assert.equal(await run('clicks.fullscreen'), 6);
});

test('the other shortcuts of the site survive the controls hiding', async () => {
  await run('video.play()');
  await clickOn('volumeButton');
  await pointAtPicture();
  await wait(2400);
  assert.equal(await controls(), 'hidden');
  await press('c');
  assert.deepEqual(await run('nativeKeys'), ['c']);
});

test('shortcuts also come back when the focused button is removed', async () => {
  await run('captions.focus(); captions.remove()');
  await wait(100);
  await press('c');
  assert.deepEqual(await run('nativeKeys'), ['c']);
});

test('open menus, dialogs and text fields keep their own keys', async () => {
  await run(`video.play(); tracks.style.visibility = 'visible'; track.focus()`);
  await press(' ');
  assert.equal(await run('clicks.track'), 1);

  await run(`document.getElementById('layer-root-modal').innerHTML = '<button id="confirm" onclick="window.confirmed = true">OK</button>'; byId('confirm').focus()`);
  await press(' ');
  assert.equal(await run('window.confirmed'), true);

  await run('search.focus(); search.select()');
  for (const key of ['m', ' ', 'f']) await press(key);
  assert.equal(await run('search.value'), 'm f');
  assert.equal(await run('Boolean(document.fullscreenElement)'), false);
});

test('a closed menu does not hold the keys', async () => {
  await run(`video.play(); tracks.style.visibility = 'visible'; track.focus(); tracks.style.visibility = 'hidden'`);
  await press(' ');
  assert.equal(await paused(), true);
});

test('shortcuts work even when the site removes its buttons', async () => {
  await run('video.play(); playPause.remove(); fullscreen.remove()');
  await press(' ');
  assert.equal(await paused(), true);
  await press('f');
  await wait(300);
  assert.equal(await run('document.fullscreenElement?.id'), 'player');
  await press('f');
  await wait(300);
  assert.equal(await run('document.fullscreenElement'), null);
});

test('the popup changes, limits and resets the settings of the open player', async () => {
  const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${extensionId}/popup/popup.html`, background: true }, undefined);
  const { sessionId: popup } = await send('Target.attachToTarget', { targetId, flatten: true }, undefined);
  const inPopup = expression => run(expression, popup);
  const shown = () => inPopup(`[seekSeconds.value, hideSeconds.value, reset.disabled].join(' ')`);
  const click = (name, direction) => inPopup(`document.querySelector('[data-for="${name}"][data-direction="${direction}"]').click()`);
  const type = (name, value) => inPopup(`document.getElementById('${name}').value = '${value}'; document.getElementById('${name}').dispatchEvent(new Event('change'))`);
  await wait(300);
  assert.equal(await shown(), '5 2 true');

  await click('seekSeconds', 1);
  await click('hideSeconds', -1);
  assert.equal(await shown(), '6 1.5 false');
  await type('seekSeconds', 15);
  await type('hideSeconds', 1);
  await wait(200);
  await press('ArrowLeft');
  assert.equal(await time(), 15);
  await run('video.play()');
  await pointAtPicture();
  await wait(1300);
  assert.equal(await controls(), 'hidden');

  await type('seekSeconds', 900);
  await type('hideSeconds', 0);
  assert.equal(await shown(), '60 0.5 false');
  await type('seekSeconds', '');
  assert.equal(await shown(), '60 0.5 false');
  await inPopup('location.reload()');
  await wait(400);
  assert.equal(await shown(), '60 0.5 false', 'settings are kept');
  await inPopup('reset.click()');
  assert.equal(await shown(), '5 2 true');
  await wait(200);
  await run('video.currentTime = 30');
  await press('ArrowLeft');
  assert.equal(await time() >= 25 && await time() < 26, true);
  await send('Target.closeTarget', { targetId }, undefined);
});
