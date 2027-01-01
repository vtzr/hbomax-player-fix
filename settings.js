'use strict';

const SETTINGS = {
  seekSeconds: { initial: 5, min: 1, max: 60, step: 1 },
  hideSeconds: { initial: 2, min: 0.5, max: 10, step: 0.5 },
};

const settings = Object.fromEntries(Object.entries(SETTINGS).map(([name, { initial }]) => [name, initial]));

const settingsLoaded = chrome.storage.local.get(settings).then(saved => Object.assign(settings, saved));

chrome.storage.onChanged.addListener(changes => {
  for (const name of Object.keys(SETTINGS)) {
    if (name in changes) settings[name] = changes[name].newValue ?? SETTINGS[name].initial;
  }
});
