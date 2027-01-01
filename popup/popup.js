'use strict';

const names = Object.keys(SETTINGS);
const steppers = [...document.querySelectorAll('[data-for]')];
const reset = document.getElementById('reset');

function render() {
  for (const name of names) document.getElementById(name).value = settings[name];
  for (const button of steppers) {
    const { min, max } = SETTINGS[button.dataset.for];
    button.disabled = settings[button.dataset.for] === (button.dataset.direction === '1' ? max : min);
  }
  reset.disabled = names.every(name => settings[name] === SETTINGS[name].initial);
}

function save(name, value) {
  if (Number.isFinite(value)) {
    const { min, max, step } = SETTINGS[name];
    settings[name] = Math.min(max, Math.max(min, Math.round(value / step) * step));
    chrome.storage.local.set({ [name]: settings[name] });
  }
  render();
}

for (const name of names) {
  const input = document.getElementById(name);
  const { min, max, step } = SETTINGS[name];
  Object.assign(input, { min, max, step });
  input.addEventListener('change', () => save(name, input.valueAsNumber));
}

for (const button of steppers) {
  const { for: name, direction } = button.dataset;
  button.addEventListener('click', () => save(name, settings[name] + Number(direction) * SETTINGS[name].step));
}

reset.addEventListener('click', () => {
  for (const name of names) save(name, SETTINGS[name].initial);
});

settingsLoaded.then(render);
