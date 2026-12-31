import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeDocument, setGlobals, settle } from './fakes.mjs';
import { getSwatch } from '../src/clients/common/layers.js';

let imports = 0;

async function setup(t, { layers = 'all:orange;ride:purple;run:sunset', visible = {} } = {}) {
  const document = new FakeDocument();
  const script = document.build(['script', { id: 'strava-heatmap-client' }]);
  Object.assign(script.dataset, { authenticated: 'true', version: '1.2.3', layers });
  document.body.appendChild(script);

  const storage = new Map([['strava-heatmap-visible', JSON.stringify(visible)]]);
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  };
  const gpxstudio = {
    version: 2,
    ready: Promise.resolve(),
    calls: [],
    setOverlays: (name, overlays) => gpxstudio.calls.push(overlays),
    onVisibilityChange: (name, callback) => (gpxstudio.userChange = callback),
  };
  const window = { gpxstudio, addEventListener() {} };
  setGlobals(t, { document, window, localStorage });
  t.mock.method(console, 'log', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });

  await import(`../src/clients/gpx.studio/index.js?test=${imports++}`);
  await settle();

  const press = (event = {}) => {
    const keydown = {
      key: 'J',
      shiftKey: true,
      target: document.body,
      prevented: false,
      preventDefault: () => (keydown.prevented = true),
      ...event,
    };
    document.dispatch('keydown', keydown);
    return keydown;
  };
  const shown = () =>
    gpxstudio.calls
      .at(-1)
      .filter(({ visible }) => visible)
      .map(({ id }) => id.replace('strava-heatmap-', ''))
      .join(',');
  const saved = () => JSON.parse(storage.get('strava-heatmap-visible'));
  const toast = () => document.getElementById('strava-heatmap-toast');
  return { document, gpxstudio, press, shown, saved, toast };
}

test('Shift + J shows the next configured Strava layer in gpx.studio and wraps', async (t) => {
  const { gpxstudio, press, shown, saved } = await setup(t, {
    visible: { 'strava-heatmap-all': true },
  });
  assert.equal(shown(), 'all');
  assert.equal(press().prevented, true);
  assert.equal(shown(), 'ride');
  press();
  assert.equal(shown(), 'run');
  press();
  assert.equal(shown(), 'all');
  assert.deepEqual(saved(), {
    'strava-heatmap-all': true,
    'strava-heatmap-ride': false,
    'strava-heatmap-run': false,
  });

  const [first, last] = [gpxstudio.calls[0], gpxstudio.calls.at(-1)];
  assert.ok(last.every((overlay, index) => overlay.style === first[index].style));
});

test('Shift + J in gpx.studio shows several layers one by one, then together again', async (t) => {
  const { press, shown } = await setup(t, {
    visible: { 'strava-heatmap-ride': true, 'strava-heatmap-run': true },
  });
  const seen = [];
  for (let i = 0; i < 5; i++) {
    press();
    seen.push(shown());
  }
  assert.deepEqual(seen, ['ride', 'run', 'ride,run', 'all', 'ride']);
});

test('Shift + J in gpx.studio starts over after the user changes the layers', async (t) => {
  const { gpxstudio, press, shown } = await setup(t, {
    visible: { 'strava-heatmap-all': true, 'strava-heatmap-ride': true },
  });
  press();
  assert.equal(shown(), 'all');
  gpxstudio.userChange({ 'strava-heatmap-all': false, 'strava-heatmap-run': true });
  press();
  assert.equal(shown(), 'all');
  press();
  press();
  press();
  assert.equal(shown(), 'all');
});

test('the layer shown in gpx.studio is announced with its swatch, then hidden', async (t) => {
  const { press, toast } = await setup(t, { visible: { 'strava-heatmap-all': true } });
  assert.equal(toast(), null);
  press();
  assert.equal(toast().hidden, false);
  assert.equal(toast().getAttribute('role'), 'status');
  assert.equal(toast().textContent, 'All Cycle Sports');
  assert.equal(toast().children[0].style.backgroundImage, getSwatch('purple'));
  t.mock.timers.tick(2000);
  assert.equal(toast().hidden, true);
});

test('Shift + J in gpx.studio ignores typing, other modifiers and key repeat', async (t) => {
  const { document, gpxstudio, press } = await setup(t, { visible: { 'strava-heatmap-all': true } });
  const input = document.build(['input']);
  for (const event of [
    { target: input },
    { target: { isContentEditable: true } },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { shiftKey: false, key: 'j' },
    { repeat: true },
    { key: 'K' },
  ]) {
    assert.equal(press(event).prevented, false);
  }
  assert.equal(gpxstudio.calls.length, 1);
});
