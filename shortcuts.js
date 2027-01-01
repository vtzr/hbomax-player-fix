(() => {
  'use strict';

  const SEEK_SECONDS = 5;
  const VOLUME_STEP = 0.05;
  const UNMUTE_VOLUME = 0.5;
  const HOLD_INTERVAL_MS = 200;

  const SHORTCUTS = {
    ' ': { run: togglePlay },
    arrowleft: { run: video => seek(video, -SEEK_SECONDS), repeats: true },
    arrowright: { run: video => seek(video, SEEK_SECONDS), repeats: true },
    arrowup: { run: video => changeVolume(video, VOLUME_STEP), repeats: true },
    arrowdown: { run: video => changeVolume(video, -VOLUME_STEP), repeats: true },
    m: { run: toggleMute },
    f: { run: toggleFullscreen },
  };

  const TEXT_FIELDS = 'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], ' +
    'input:not([type="range"], [type="button"], [type="checkbox"])';
  const PANELS = '[role="menu"], [role="listbox"], [role="radiogroup"], [role="dialog"], ' +
    '[data-testid="track_selector"], #layer-root-modal, #layer-root-drawer';

  const handledKeys = new Set();
  let lastRunAt = 0;
  let audibleVolume = UNMUTE_VOLUME;

  function clickControl(name) {
    const button = document.querySelector(`[data-testid="player-ux-${name}-button"]`);
    button?.click();
    return Boolean(button);
  }

  function togglePlay(video) {
    if (clickControl('play-pause')) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  function seek(video, seconds) {
    if (!video.seekable.length) return;
    const start = video.seekable.start(0);
    const end = video.seekable.end(video.seekable.length - 1);
    video.currentTime = Math.min(end, Math.max(start, video.currentTime + seconds));
  }

  function changeVolume(video, step) {
    if (step > 0) video.muted = false;
    video.volume = Math.min(1, Math.max(0, Math.round((video.volume + step) * 100) / 100));
  }

  function toggleMute(video) {
    if (video.muted || video.volume === 0) {
      video.muted = false;
      video.volume = video.volume || audibleVolume;
    } else {
      audibleVolume = video.volume;
      video.volume = 0;
    }
  }

  function toggleFullscreen(video) {
    if (clickControl('fullscreen')) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else video.closest('[data-testid="playerContainer"]')?.requestFullscreen();
  }

  function ownsKeys(target, video) {
    if (!(target instanceof Element) || !target.checkVisibility({ visibilityProperty: true })) return false;
    if (target.closest(TEXT_FIELDS)) return true;
    const panel = target.closest(PANELS);
    return Boolean(panel && !panel.contains(video));
  }

  function forwardToPlayer(event) {
    const player = document.getElementById('overlay-root');
    const hasFocus = ![null, document.body, document.documentElement].includes(document.activeElement);
    if (!player || hasFocus || event.key === 'Tab') return;
    event.stopImmediatePropagation();
    player.focus({ preventScroll: true });
    player.dispatchEvent(new KeyboardEvent(event.type, event));
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const video = findVideo();
    if (!video || ownsKeys(event.composedPath()[0], video)) return;

    const shortcut = SHORTCUTS[event.key?.toLowerCase()];
    if (!shortcut) {
      forwardToPlayer(event);
      return;
    }

    consume(event);
    handledKeys.add(event.code);
    if (event.repeat && (!shortcut.repeats || event.timeStamp - lastRunAt < HOLD_INTERVAL_MS)) return;
    lastRunAt = event.timeStamp;
    shortcut.run(video);
  }, true);

  window.addEventListener('keyup', event => {
    if (handledKeys.delete(event.code)) consume(event);
  }, true);

  document.addEventListener('volumechange', event => {
    if (event.target.volume > 0) audibleVolume = event.target.volume;
  }, true);
})();
