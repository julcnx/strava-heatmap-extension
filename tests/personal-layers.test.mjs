import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  getLayerConfigs, parseLayerPresets, PERSONAL_FILTER_DEFAULTS, DEFAULT_GRADIENT_STOPS,
} from '../src/clients/common/layers.js';
import { formatLayerPresets, validateLayerPresets } from '../src/background/layers.js';
import { athleteIdFromCredentials } from '../src/background/cookies.js';
import { updateHeatmapRules } from '../src/background/rules.js';

const presets = [
  { activity: 'all', color: 'orange' },
  { activity: 'all', color: 'blue', period: 'personal' },
];

test('personal flags and optional dates survive storage and reach tile requests', () => {
  for (const color of ['blue', 'grayscale']) {
    const layer = {
      activity: 'all', color, period: 'personal',
      ...(color === 'grayscale' ? {
        gradientStops: DEFAULT_GRADIENT_STOPS,
        gradientId: 'test', gradientName: 'Test', gradientEmoji: 'T',
      } : {}),
      personalFilters: {
        ...Object.fromEntries(Object.entries(PERSONAL_FILTER_DEFAULTS).map(([key, value]) => [key, !value])),
        filterByDate: true, filter_start: '2026-11-01', filter_end: '2026-11-30',
      },
    };
    const restored = parseLayerPresets(formatLayerPresets([layer]));
    assert.deepEqual(restored, [layer]);
    assert.equal(validateLayerPresets(restored), true);
    const params = () => new URL(getLayerConfigs(restored, true, 'test', true, false, '12345')[0]
      .template.replace(/{[xyz]}/g, '1')).searchParams;
    for (const [key, value] of Object.entries(layer.personalFilters)) {
      if (key !== 'filterByDate') assert.equal(params().get(key), String(value));
    }
    restored[0].personalFilters.filterByDate = false;
    assert.equal(params().has('filter_start'), false);
    assert.equal(params().has('filter_end'), false);
  }
});

test('legacy personal presets retain their defaults without date filtering or unsaved changes', () => {
  const layer = presets[1];
  const [config] = getLayerConfigs([layer], true, 'test', true, false, '12345');
  const params = new URL(config.template.replace(/{[xyz]}/g, '1')).searchParams;
  for (const [key, value] of Object.entries(PERSONAL_FILTER_DEFAULTS)) {
    assert.equal(params.get(key), String(value));
  }
  assert.equal(params.has('filter_start'), false);
  assert.equal(params.has('filter_end'), false);
  assert.equal(formatLayerPresets([{ ...layer, personalFilters: {
    ...PERSONAL_FILTER_DEFAULTS, filterByDate: false, filter_start: '', filter_end: '',
  } }]), formatLayerPresets([layer]));
});

test('personal date filtering rejects missing, impossible and reversed ranges', () => {
  for (const filters of [
    {},
    { filter_start: '2026-11-01' },
    { filter_start: '2026-02-30', filter_end: '2026-03-01' },
    { filter_start: '2026-11-30', filter_end: '2026-11-01' },
  ]) {
    const layer = { ...presets[1], personalFilters: { ...filters, filterByDate: true } };
    assert.equal(validateLayerPresets([layer]), false);
    assert.throws(() => getLayerConfigs([layer], true, 'test', true, false, '12345'),
      /Invalid personal heatmap date range/);
    layer.personalFilters.filterByDate = false;
    assert.equal(validateLayerPresets([layer]), true);
  }
  for (const key of [...Object.keys(PERSONAL_FILTER_DEFAULTS), 'filterByDate']) {
    assert.equal(validateLayerPresets([{ ...presets[1], personalFilters: { [key]: 'false' } }]), false);
  }
});

test('personal layer targets the athlete\'s tiles and keeps the palette color', () => {
  const configs = getLayerConfigs(presets, true, '0.15.2.0', true, false, '12345');
  assert.equal(configs.length, 2);
  const url = new URL(configs[1].template.replace('{z}/{x}/{y}', '11/330/715'));
  assert.equal(url.origin, 'https://personal-heatmaps-external.strava.com');
  assert.equal(url.pathname, '/tiles/12345/grayscale/11/330/715@2x.png');
  assert.equal(url.searchParams.get('heatmap-color'), 'blue');
  assert.equal(url.searchParams.get('filter_type'), 'all');
  assert.equal(configs[1].id, 'strava-heatmap-all-personal');
  assert.deepEqual(configs[1].zoomExtent, [0, 14]);
  assert.deepEqual(configs[0].zoomExtent, [0, 15]);
});

test('personal layer is hidden without authentication or an athlete id', () => {
  for (const [authenticated, athleteId] of [[true, null], [false, '12345']]) {
    const configs = getLayerConfigs(presets, authenticated, '0.15.2.0', true, false, athleteId);
    assert.deepEqual(configs.map(({ id }) => id), ['strava-heatmap-all']);
  }
});

test('personal layers filter by the chosen sport', () => {
  const layer = { activity: 'sport_Hike', color: 'blue', period: 'personal' };
  const [hike] = getLayerConfigs([layer], true, '0.15.2.0', true, false, '12345');
  assert.equal(new URL(hike.template.replace(/{[xyz]}/g, '1')).searchParams.get('filter_type'), 'sport_Hike');
  assert.equal(validateLayerPresets([layer]), true);
});

for (const [activity, name, filter] of [
  ['winter', 'All Winter Sports', 'sport_AlpineSki,sport_BackcountrySki,sport_IceSkate,sport_NordicSki,sport_Snowboard,sport_Snowshoe'],
  ['water', 'All Water Sports', 'sport_Canoeing,sport_Kayaking,sport_Kitesurf,sport_Rowing,sport_Sail,sport_StandUpPaddling,sport_Surfing,sport_Swim,sport_Windsurf'],
]) {
  test(`${activity} expands to individual sports only for personal heatmaps`, () => {
    for (const legacy of [false, true]) {
      const presets = ['personal', 'weekly', 'global'].map((period) => ({
        activity, color: 'blue', period,
      }));
      const [personal, weekly, global] = getLayerConfigs(presets, true, '0.15.4.1', true, legacy, '12345');
      const url = (config) => new URL(config.template.replace(/{[xyz]}/g, '1'));
      assert.equal(url(personal).searchParams.get('filter_type'), filter);
      assert.equal(personal.id, `strava-heatmap-${activity}-personal`);
      assert.equal(personal.label, `${name} (Personal)`);
      assert.equal(url(weekly).searchParams.get('sport_types'), activity);
      assert.ok(url(global).pathname.startsWith(`/identified/globalheat/${activity}/`));
    }
  });
}

test('request rules authenticate personal tiles and nothing else on that host', async (t) => {
  const previous = globalThis.browser;
  globalThis.browser = {
    declarativeNetRequest: { updateDynamicRules: async () => {} },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.browser;
    else globalThis.browser = previous;
  });
  const rules = await updateHeatmapRules('test-cookie=value');
  const [{ template }] = getLayerConfigs([presets[1]], true, '0.15.2.0', true, false, '12345');
  const tile = template.replace('{z}/{x}/{y}', '11/330/715');
  const matches = (url) => rules.some(({ condition }) => new RegExp(condition.regexFilter).test(url));
  assert.ok(matches(tile));
  assert.equal(matches('https://personal-heatmaps-external.strava.com/other/12345/x.png'), false);
  assert.equal(matches('https://example.com/tiles/12345/grayscale/11/330/715@2x.png'), false);
});

test('personal presets survive storage validation and parsing', () => {
  const [layer] = parseLayerPresets('all:blue:personal');
  assert.equal(layer.period, 'personal');
  assert.equal(validateLayerPresets([layer]), true);
});

test('athlete id is read from the _strava_idcf session token', () => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${part({ typ: 'JWT' })}.${part({ athleteId: 12345 })}.signature`;
  assert.equal(athleteIdFromCredentials(`CloudFront-Policy=x; _strava_idcf=${token}; other=y`), '12345');
  for (const credentials of [null, '', 'other=y', '_strava_idcf=not-a-jwt']) {
    assert.equal(athleteIdFromCredentials(credentials), null);
  }
});

test('only the personal rule carries the login session cookie', async (t) => {
  const previous = globalThis.browser;
  globalThis.browser = {
    declarativeNetRequest: { updateDynamicRules: async () => {} },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.browser;
    else globalThis.browser = previous;
  });
  const [global, personal] = await updateHeatmapRules('a=1', 'a=1; _strava4_session=s');
  const cookie = (rule) => rule.action.requestHeaders[0].value;
  assert.equal(cookie(global), 'a=1');
  assert.equal(cookie(personal), 'a=1; _strava4_session=s');
  const [, defaulted] = await updateHeatmapRules('a=1');
  assert.equal(cookie(defaulted), 'a=1');
});

test('personal layers are flagged, including repeated layers', () => {
  const personal = { activity: 'all', color: 'blue', period: 'personal' };
  const configs = getLayerConfigs(
    [{ activity: 'all', color: 'blue' }, personal, personal],
    true, '0.15.2.0', true, false, '12345'
  );
  assert.deepEqual(configs.map(({ personal }) => personal === true), [false, true, true]);
});

test('the personal rule, which carries the login session, only fires for supported sites', async (t) => {
  const previous = globalThis.browser;
  globalThis.browser = { declarativeNetRequest: { updateDynamicRules: async () => {} } };
  t.after(() => {
    if (previous === undefined) delete globalThis.browser;
    else globalThis.browser = previous;
  });
  const [, personal] = await updateHeatmapRules('a=1', 'a=1; _strava4_session=s');
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  const sites = manifest.host_permissions
    .map((pattern) => new URL(pattern.replace('*://', 'https://').replace('/*', '/')).hostname)
    .filter((host) => !host.endsWith('strava.com'));
  assert.ok(sites.length > 0);
  for (const site of sites) {
    assert.ok(
      personal.condition.initiatorDomains.some((domain) => site === domain || site.endsWith(`.${domain}`)),
      `${site} must be an allowed initiator`
    );
  }
  assert.equal(personal.condition.excludedInitiatorDomains, undefined);
});
