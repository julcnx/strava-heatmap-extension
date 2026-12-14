// iD's overlay list and its shortcuts (src/clients/www.openstreetmap.org/
// overlays.js and imagery.js), on a fake DOM and a fake iD. Run with `npm test`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeDocument, FakeElement, setGlobals } from './fakes.mjs';
import {
  bindOverlaysShortcuts,
  getDefaultOverlaysHash,
  injectOverlaysShortcuts,
  restoreOverlays,
  setupOverlaysListeners,
} from '../src/clients/www.openstreetmap.org/overlays.js';
import { applyImagery } from '../src/clients/www.openstreetmap.org/imagery.js';
import { getSwatch } from '../src/clients/common/layers.js';

// iD's shortcuts help: the Browsing tab's first column
function shortcutRows() {
  return [
    { text: 'shortcuts.browsing.display_options.background' },
    { text: 'shortcuts.browsing.display_options.map_data' },
    { text: 'shortcuts.browsing.display_options.minimap' },
  ];
}

// iD's background: overlays are on when in `enabled`
function createBackground(ids, enabled = []) {
  const on = new Set(enabled);
  const background = {
    on,
    sources: ids.map((id) => ({ id })),
    overlayLayerSources: () => background.sources.filter(({ id }) => on.has(id)),
    toggleOverlayLayer: ({ id }) => (on.has(id) ? on.delete(id) : on.add(id)),
    findSource: (id) => background.sources.find((source) => source.id === id),
  };
  return background;
}

function setup(t, { hash = '', lastUsed } = {}) {
  const document = new FakeDocument();
  const storage = new Map(lastUsed === undefined ? [] : [['overlays-last-used', lastUsed]]);
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  };
  const rows = shortcutRows();
  const iD = {
    uiCmd: (keys) => keys,
    modeBrowse: () => ({ id: 'browse' }),
    fileFetcher: {
      get: async () => {},
      cache: () => ({ shortcuts: [{ tab: 'browsing', columns: [{ rows }] }] }),
    },
  };
  const location = new URL(`https://www.openstreetmap.org/edit#map=16/46/7${hash}`);
  setGlobals(t, { document, localStorage, iD, location, HTMLElement: FakeElement });

  // iD's context: its keybinding, mode and OSM data layer
  const keys = {};
  const osmLayer = { on: true, enabled: (value) => (value === undefined ? osmLayer.on : (osmLayer.on = value)) };
  const context = {
    keybinding: () => ({ on: (key, handler) => (keys[key] = handler) }),
    mode: () => context.currentMode,
    enter: (mode) => (context.currentMode = mode),
    layers: () => ({ layer: () => osmLayer }),
  };
  bindOverlaysShortcuts(context);
  const press = (key) => keys[key]({ stopImmediatePropagation() {}, preventDefault() {} });

  const { body } = document;
  const state = () => ({
    classes: body.className,
    summary: body.style.getPropertyValue('--overlays-summary'),
  });
  return { document, storage, rows, context, osmLayer, press, state, location };
}

test('Shift + Q hides and shows all overlays', async (t) => {
  const { press, state } = setup(t);
  press('⇧Q');
  assert.deepEqual(state(), { classes: 'overlays-hidden', summary: '"Hidden"' });
  press('⇧Q');
  assert.deepEqual(state(), { classes: '', summary: '"Visible"' });
});

test('Shift + H hides and shows only the Strava heatmap', async (t) => {
  const { press, state } = setup(t);
  press('⇧H');
  assert.deepEqual(state(), { classes: 'strava-hidden', summary: '"Strava hidden"' });
  press('⇧H');
  assert.deepEqual(state(), { classes: '', summary: '"Visible"' });
});

test('Shift + H with the overlays hidden shows Strava alone, and Shift + Q keeps it', async (t) => {
  const { press, state } = setup(t);
  press('⇧Q');
  press('⇧H');
  assert.deepEqual(state(), { classes: 'overlays-hidden strava-only', summary: '"Only Strava"' });
  press('⇧Q');
  assert.deepEqual(state(), { classes: '', summary: '"Visible"' });
});

test('Strava hidden, then shown alone, stays shown with the other overlays', async (t) => {
  const { press, state } = setup(t);
  press('⇧H');
  press('⇧Q');
  press('⇧H');
  assert.equal(state().summary, '"Only Strava"');
  press('⇧Q');
  assert.deepEqual(state(), { classes: '', summary: '"Visible"' });
});

test('Strava hidden stays hidden through Shift + Q', async (t) => {
  const { press, state } = setup(t);
  press('⇧H');
  press('⇧Q');
  assert.deepEqual(state(), { classes: 'strava-hidden overlays-hidden', summary: '"Hidden"' });
  press('⇧Q');
  assert.deepEqual(state(), { classes: 'strava-hidden', summary: '"Strava hidden"' });
});

test('Shift + W hides the OSM data and leaves an add mode, not a drawing', async (t) => {
  const { press, context, osmLayer } = setup(t);
  context.enter({ id: 'add-line' });
  press('⇧W');
  assert.equal(osmLayer.on, false);
  assert.equal(context.mode().id, 'browse');
  press('⇧W');
  assert.equal(osmLayer.on, true);

  context.enter({ id: 'draw-line' });
  press('⇧W');
  assert.equal(osmLayer.on, true, 'unchanged while drawing');
  assert.equal(context.mode().id, 'draw-line');
});

test('the overlay list help and the shortcuts help mention Shift + Q, H and W', async (t) => {
  const { document, rows, context } = setup(t);
  await setupOverlaysListeners(context);
  assert.match(document.body.style.getPropertyValue('--overlays-help'), /\[Shift\+Q\].*\[Shift\+H\]/);
  assert.equal(document.body.style.getPropertyValue('--overlays-summary'), '"Visible"');
  assert.deepEqual(
    rows.map(({ shortcuts, text }) => (shortcuts ? `⇧${shortcuts[0]} ${text}` : text)),
    [
      'shortcuts.browsing.display_options.background',
      '⇧Q Toggle Overlays Visibility',
      '⇧H Toggle Strava Heatmap Visibility',
      '⇧W shortcuts.browsing.display_options.osm_data',
      'shortcuts.browsing.display_options.minimap',
    ]
  );

  // Not added twice when iD restarts its UI
  await injectOverlaysShortcuts();
  assert.equal(rows.length, 5);
});

test('ticking an overlay shows the overlays again and remembers the selection', async (t) => {
  const { document, storage, press, state, context } = setup(t, {
    hash: '&overlays=strava-heatmap-ride,other',
  });
  await setupOverlaysListeners(context);
  press('⇧Q');
  const checkbox = document.build(['input', { type: 'checkbox', name: 'layers' }]);
  await Promise.all(document.dispatch('change', { target: checkbox }));
  assert.deepEqual(state(), { classes: '', summary: '"Visible"' });
  assert.equal(storage.get('overlays-last-used'), 'strava-heatmap-ride,other');

  // Other inputs are left alone
  press('⇧Q');
  const other = document.build(['input', { type: 'checkbox', name: 'data' }]);
  await Promise.all(document.dispatch('change', { target: other }));
  assert.equal(state().summary, '"Hidden"');
});

test('unticking every overlay is remembered too', async (t) => {
  const { document, storage, context } = setup(t, { lastUsed: 'strava-heatmap-all' });
  await setupOverlaysListeners(context);
  const checkbox = document.build(['input', { type: 'checkbox', name: 'layers' }]);
  await Promise.all(document.dispatch('change', { target: checkbox }));
  assert.equal(storage.get('overlays-last-used'), '');
  assert.equal(getDefaultOverlaysHash(), '');
});

test('the overlays shown at start: the URL, else the last used, else All Sports', async (t) => {
  setup(t, { hash: '&overlays=a,b', lastUsed: 'c' });
  assert.equal(getDefaultOverlaysHash(), 'a,b');
  setup(t, { lastUsed: 'c' });
  assert.equal(getDefaultOverlaysHash(), 'c');
  setup(t);
  assert.equal(getDefaultOverlaysHash(), 'strava-heatmap-all');
});

test('restoring overlays turns off the others and skips removed layers', async (t) => {
  t.mock.method(console, 'debug', () => {});
  const background = createBackground(['a', 'b', 'c'], ['a']);
  restoreOverlays(background, 'b,removed,c');
  assert.deepEqual([...background.on].sort(), ['b', 'c']);
});

test('the overlay list shows each Strava layer with its palette swatch', async (t) => {
  const { context, storage } = setup(t, { lastUsed: 'strava-heatmap-ride,other' });
  t.mock.method(console, 'log', () => {});

  const imagery = { backgrounds: [{ id: 'other' }, { id: 'strava-heatmap-old' }] };
  const background = createBackground(['other'], ['other']);
  Object.assign(background, {
    ensureLoaded: async () => imagery,
    init: async () => {
      background.sources = imagery.backgrounds;
    },
  });
  // iD's label renders the name into a d3 selection
  iD.rendererBackgroundSource = (config) => ({
    ...config,
    label: () => (selection) => selection.calls.push(['name of', config.id]),
  });
  Object.assign(context, {
    background: () => background,
    history: () => ({ hasRestorableChanges: () => true }),
  });

  const layerPresets = [
    { activity: 'all', color: 'orange' },
    { activity: 'ride', color: 'purple' },
  ];
  await applyImagery(context, layerPresets, true, '1.2.3');

  assert.deepEqual(
    imagery.backgrounds.map(({ id }) => id),
    ['other', 'strava-heatmap-all', 'strava-heatmap-ride']
  );
  assert.deepEqual([...background.on].sort(), ['other', 'strava-heatmap-ride']);
  assert.equal(storage.get('overlays-last-used'), 'strava-heatmap-ride,other');

  // A d3 selection recording its calls
  const selection = {
    calls: [],
    classed(...args) { this.calls.push(['classed', ...args]); return this; },
    append(...args) { this.calls.push(['append', ...args]); return this; },
    attr(...args) { this.calls.push(['attr', ...args]); return this; },
    style(...args) { this.calls.push(['style', ...args]); return this; },
  };
  imagery.backgrounds[2].label()(selection);
  assert.deepEqual(selection.calls, [
    ['classed', 'strava-heatmap-label', true],
    ['append', 'span'],
    ['attr', 'class', 'strava-heatmap-swatch'],
    ['style', 'background-image', getSwatch('purple')],
    ['name of', 'strava-heatmap-ride'],
  ]);
});
