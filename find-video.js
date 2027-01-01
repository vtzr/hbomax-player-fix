'use strict';

function findVideo() {
  if (!/\/watch(\/|$)/.test(location.pathname)) return null;
  const area = video => video.clientWidth * video.clientHeight;
  const isLoaded = video => Number(video.readyState > 0);
  return [...document.querySelectorAll('video')]
    .filter(video => area(video) > 0)
    .sort((a, b) => isLoaded(b) - isLoaded(a) || area(b) - area(a))[0] || null;
}
