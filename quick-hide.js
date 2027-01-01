(() => {
  'use strict';

  const HIDE_AFTER_MS = 2000;

  const IDLE_CLASS = 'player-fix-idle';
  const CONTROLS = '[data-testid="playback_controls"]';
  const IN_USE = ['button', 'a', 'input', '[role="button"]', '[role="slider"]', '[role="radio"]']
    .map(control => `${CONTROLS} ${control}:is(:hover, :active)`).join(', ');
  const OPEN_MENUS = '[role="menu"], [role="listbox"], [role="radiogroup"], [role="dialog"]';

  let timer;
  let lastX;
  let lastY;

  function controlsInUse(video) {
    if (document.querySelector(IN_USE)) return true;
    return [...document.querySelectorAll(OPEN_MENUS)].some(menu => !menu.contains(video) && menu.checkVisibility({ visibilityProperty: true }));
  }

  function hideWhenIdle() {
    const video = findVideo();
    if (!video || video.paused) return;
    if (controlsInUse(video)) startCountdown();
    else document.documentElement.classList.add(IDLE_CLASS);
  }

  function startCountdown() {
    clearTimeout(timer);
    timer = setTimeout(hideWhenIdle, HIDE_AFTER_MS);
  }

  function wake() {
    document.documentElement.classList.remove(IDLE_CLASS);
    startCountdown();
  }

  window.addEventListener('mousemove', event => {
    if (event.screenX === lastX && event.screenY === lastY) return;
    lastX = event.screenX;
    lastY = event.screenY;
    wake();
  }, true);

  window.addEventListener('keydown', wake, true);

  for (const change of ['play', 'pause']) document.addEventListener(change, wake, true);
})();
