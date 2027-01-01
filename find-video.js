'use strict';

function findVideo() {
  if (!/\/watch(\/|$)/.test(location.pathname)) return null;
  const area = video => video.clientWidth * video.clientHeight;
  return [...document.querySelectorAll('video')]
    .filter(video => video.readyState >= 1 && video.seekable.length && area(video) > 0)
    .sort((a, b) => area(b) - area(a))[0] || null;
}
