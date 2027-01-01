(() => {
  'use strict';

  const SEEK_SECONDS = 5;
  const HOLD_INTERVAL_MS = 200;

  const DIRECTION = { ArrowLeft: -1, ArrowRight: 1 };
  const TEXT_FIELDS = 'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], ' +
    'input:not([type="range"], [type="button"], [type="checkbox"])';
  const MENUS = '[role="menu"], [role="listbox"], [role="radiogroup"], [role="dialog"]';

  const handledKeys = new Set();
  let lastSeekAt = 0;

  function needsArrows(target, video) {
    if (!(target instanceof Element)) return false;
    if (target.closest(TEXT_FIELDS)) return true;
    const menu = target.closest(MENUS);
    return Boolean(menu && !menu.contains(video));
  }

  function seek(video, seconds) {
    const start = video.seekable.start(0);
    const end = video.seekable.end(video.seekable.length - 1);
    video.currentTime = Math.min(end, Math.max(start, video.currentTime + seconds));
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  window.addEventListener('keydown', event => {
    const direction = DIRECTION[event.key];
    if (!direction || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const video = findVideo();
    if (!video || needsArrows(event.composedPath()[0], video)) return;

    consume(event);
    handledKeys.add(event.key);
    if (event.repeat && event.timeStamp - lastSeekAt < HOLD_INTERVAL_MS) return;
    lastSeekAt = event.timeStamp;
    seek(video, direction * SEEK_SECONDS);
  }, true);

  window.addEventListener('keyup', event => {
    if (handledKeys.delete(event.key)) consume(event);
  }, true);
})();
