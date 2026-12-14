// The settings popup's layer editor (src/popups/settings.js), on a fake DOM
// and `browser`. Run with `npm test`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowser, FakeDocument, setGlobals, settle } from './fakes.mjs';

const STORED = 'all:orange;ride:purple;run:sunset';
let imports = 0;

// settings.html, with settings.js loaded fresh and the page loaded
async function openPopup(t, { storage = { layers: STORED }, version = '1.2.3' } = {}) {
  const document = new FakeDocument();
  document.body.appendChild(
    document.build([
      'div',
      {},
      ['span', { id: 'settings-title' }],
      ['span', { id: 'version' }],
      ['span', { id: 'login-status' }],
      ['button', { id: 'sign-out', hidden: true }],
      ['button', { id: 'help' }],
      ['button', { id: 'close-settings' }],
      ['button', { id: 'reset-settings' }],
      ['ul', { id: 'layer-list' }],
      ['button', { id: 'add-layer', disabled: true }],
      ['button', { id: 'apply-settings', disabled: true }],
    ])
  );
  const browser = createBrowser({ storage, version });
  const window = { innerHeight: 600, closed: false, close: () => (window.closed = true) };
  setGlobals(t, { document, browser, window, navigator: { userAgent: 'node' } });

  await import(`../src/popups/settings.js?test=${imports++}`);
  await Promise.all(document.dispatch('DOMContentLoaded'));
  await settle();

  const $ = (id) => document.getElementById(id);
  const items = () => $('layer-list').children;
  const click = async (element) => {
    await element.click();
    await settle();
  };
  return { document, browser, window, $, items, click };
}

// "activity:color" of each row, as it would be saved
const rows = (items) =>
  items().map((li) => `${li.querySelector('.activity').value}:${li.querySelector('.color-picker').dataset.value}`);

async function setActivity(li, value) {
  const select = li.querySelector('.activity');
  select.value = value;
  await select.onchange();
  await settle();
}

async function pickColor(li, label) {
  const picker = li.querySelector('.color-picker');
  picker.querySelector('.color-button').onclick();
  const option = picker.querySelector('.color-list').children.find((o) => o.text === label);
  option.onclick();
  await settle();
}

test('the popup shows the stored layers, the version and the login status', async (t) => {
  const { $, items } = await openPopup(t, { version: '0.17.0' });
  assert.equal($('settings-title').textContent, 'Strava Heatmap');
  assert.equal($('version').textContent, 'v0.17.0');
  assert.deepEqual(rows(items), ['all:orange', 'ride:purple', 'run:sunset']);
  assert.equal($('login-status').textContent, 'Not logged in to Strava');
  assert.equal($('login-status').classList.contains('logged-in'), false);
  assert.equal($('sign-out').hidden, true);
  assert.equal($('apply-settings').disabled, true, 'nothing changed yet');
  assert.equal($('add-layer').disabled, false);
});

test('each layer offers only the activities no other layer uses', async (t) => {
  const { items } = await openPopup(t);
  const disabled = (li) =>
    li.querySelectorAll('option').filter((o) => o.disabled && o.value).map((o) => o.value);
  assert.deepEqual(disabled(items()[0]), ['run', 'ride']);

  await setActivity(items()[1], 'sport_MountainBikeRide');
  assert.deepEqual(disabled(items()[0]), ['run', 'sport_MountainBikeRide']);
});

test('logged in, Sign out opens the Strava logout and closes the popup', async (t) => {
  const { $, browser, window, click } = await openPopup(t, {
    storage: { layers: STORED, credentials: 'cookies' },
  });
  assert.equal($('login-status').textContent, 'Logged in to Strava');
  assert.equal($('login-status').classList.contains('logged-in'), true);
  assert.equal($('sign-out').hidden, false);

  await click($('sign-out'));
  assert.deepEqual(browser.tabs.created, [{ url: 'https://www.strava.com/logout?ext=true' }]);
  assert.equal(window.closed, true);
});

test('Help opens the README of this version and closes the popup', async (t) => {
  const { $, browser, window, click } = await openPopup(t, { version: '0.17.0' });
  await click($('help'));
  assert.deepEqual(browser.tabs.created, [
    { url: 'https://github.com/julcnx/strava-heatmap-extension/blob/v0.17.0/README.md' },
  ]);
  assert.equal(window.closed, true);
});

test('a new layer starts with no activity or color, and Apply waits for both', async (t) => {
  const { $, items, click, browser, window } = await openPopup(t);
  await click($('add-layer'));
  const added = items()[3];
  assert.equal(added.querySelector('.activity').value, '');
  assert.equal(added.querySelector('.activity').classList.contains('invalid'), true);
  assert.equal(added.querySelector('.color-picker').dataset.value, '');
  assert.equal(added.querySelector('.color-button').text, 'Pick a color');
  assert.equal($('apply-settings').disabled, true);

  await setActivity(items()[3], 'sport_Hike');
  assert.equal($('apply-settings').disabled, true, 'still no color');

  await pickColor(items()[3], 'Pink');
  assert.equal($('apply-settings').disabled, false);

  await click($('apply-settings'));
  assert.equal(browser.storage.data.layers, `${STORED};sport_Hike:pink`);
  assert.equal(window.closed, true);
});

test('a popup has at most 8 layers', async (t) => {
  const { $, items, click } = await openPopup(t);
  for (let i = 0; i < 5; i++) await click($('add-layer'));
  assert.equal(items().length, 8);
  assert.equal($('add-layer').disabled, true);
});

test('removing layers, down to the last one', async (t) => {
  const { $, items, click, browser } = await openPopup(t);
  await click(items()[1].querySelector('.layer-remove'));
  assert.deepEqual(rows(items), ['all:orange', 'run:sunset']);
  assert.equal($('apply-settings').disabled, false);

  await click(items()[1].querySelector('.layer-remove'));
  assert.equal(items()[0].querySelector('.layer-remove').disabled, true, 'the last layer stays');

  await click($('apply-settings'));
  assert.equal(browser.storage.data.layers, 'all:orange');
});

test('Reset to Defaults is only saved with Apply changes', async (t) => {
  const { $, items, click, browser, window } = await openPopup(t);
  await click($('reset-settings'));
  assert.deepEqual(rows(items), [
    'all:orange',
    'ride:purple',
    'run:sunset',
    'water:blue',
    'winter:highcontrast',
  ]);
  assert.equal(browser.storage.data.layers, STORED);
  assert.equal(window.closed, false);

  await click($('apply-settings'));
  assert.equal(
    browser.storage.data.layers,
    'all:orange;ride:purple;run:sunset;water:blue;winter:highcontrast'
  );
});

test('moving a layer with the arrow keys keeps the focus on its handle', async (t) => {
  const { $, items, document } = await openPopup(t);
  const handle = items()[2].querySelector('.drag-handle');
  handle.focus();
  handle.onkeydown({ key: 'ArrowUp', preventDefault() {} });
  await settle();
  assert.deepEqual(rows(items), ['all:orange', 'run:sunset', 'ride:purple']);
  // Not assert.equal: printing elements would take the whole page
  assert.ok(document.activeElement === items()[1].querySelector('.drag-handle'), 'focus on the moved handle');
  assert.equal($('apply-settings').disabled, false);

  document.activeElement.onkeydown({ key: 'ArrowDown', preventDefault() {} });
  await settle();
  assert.deepEqual(rows(items), ['all:orange', 'ride:purple', 'run:sunset']);
  // Not assert.equal: printing elements would take the whole page
  assert.ok(document.activeElement === items()[2].querySelector('.drag-handle'), 'focus on the moved handle');
  assert.equal($('apply-settings').disabled, true, 'back to the stored order');
});

test('changing a color enables Apply, changing it back disables it', async (t) => {
  const { $, items } = await openPopup(t);
  await pickColor(items()[0], 'Blue');
  assert.equal($('apply-settings').disabled, false);
  await pickColor(items()[0], 'Orange');
  assert.equal($('apply-settings').disabled, true);
});
