import { setupAuthStatusChangeListener } from '../common/auth.js';
import {
  parseLayerPresets,
  setupLayerPresetsChangeListener,
  getLayerConfigs,
  getSwatch,
  cycleHeatmaps,
} from '../common/layers.js';
import { PALETTES } from '../common/palettes.js';

async function waitForGpxStudio(maxAttempts = 50, interval = 100) {
  for (let i = 0; i < maxAttempts; i++) {
    // v2 may drop the v1 methods such as ensureLoaded
    if (window.gpxstudio && (window.gpxstudio.version === 2 || typeof window.gpxstudio.ensureLoaded === 'function')) {
      console.log('[StravaHeatmapExt] gpx.studio API detected');
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, interval));
  }
  throw new Error('[StravaHeatmapExt] Timeout waiting for gpx.studio API');
}

// Strava tiles are 512 px; drawing them as 256 keeps the look of the v1 API
const TILE_SIZE = 256;

// Strava's palette as a color-relief ramp: the intensity (red channel) of the
// grayscale tile is read as the elevation of a raster-dem source.
function getColorRamp(color) {
  const bytes = PALETTES[color].match(/../g).map((hex) => parseInt(hex, 16));
  const stops = [];
  for (let i = 0; i < 256; i++) {
    const [r, g, b, a] = bytes.slice(i * 4, i * 4 + 4);
    stops.push(i, `rgba(${r},${g},${b},${+(a / 255).toFixed(4)})`);
  }
  return ['interpolate', ['linear'], ['elevation'], ...stops];
}

function getOverlayStyle(config, color, authenticated) {
  const source = {
    tiles: [config.template],
    tileSize: TILE_SIZE,
    maxzoom: config.zoomExtent[1],
  };
  if (!authenticated) {
    // the logged-out fallback is a plain image
    return {
      version: 8,
      sources: { heatmap: { type: 'raster', ...source } },
      layers: [{ id: 'heatmap', type: 'raster', source: 'heatmap' }],
    };
  }
  return {
    version: 8,
    sources: {
      heatmap: {
        type: 'raster-dem',
        ...source,
        encoding: 'custom',
        // green and blue must not be 0: MapLibre divides by the smallest factor
        redFactor: 1,
        greenFactor: 1 / 65536,
        blueFactor: 1 / 65536,
        baseShift: 0,
      },
    },
    layers: [
      {
        id: 'heatmap',
        type: 'color-relief',
        source: 'heatmap',
        paint: { 'color-relief-color': getColorRamp(color) },
      },
    ],
  };
}

// gpx.studio leaves remembering the visible overlays to the extension (API v2)
const storageKeyVisible = 'strava-heatmap-visible';

function getSavedVisibility() {
  try {
    return JSON.parse(localStorage.getItem(storageKeyVisible)) ?? {};
  } catch {
    return {};
  }
}

// Keep each tab's selection independent of changes in other gpx.studio tabs.
let tabVisibility = {};
let overlays = [];
let cycle = {};
let toastTimer;
function saveVisibility(visible) {
  Object.assign(tabVisibility, visible);
  try {
    localStorage.setItem(
      storageKeyVisible,
      JSON.stringify({ ...getSavedVisibility(), ...visible })
    );
  } catch {
    // storage unavailable: the overlays are just not remembered
  }
}

function setOverlays(visibility) {
  window.gpxstudio.setOverlays(
    'Strava Heatmap',
    overlays.map(({ id, name, style }) => ({ id, name, style, visible: visibility[id] }))
  );
}

function announce(shown) {
  let toast = document.getElementById('strava-heatmap-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'strava-heatmap-toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = '';
  for (const { name, color } of shown) {
    const swatch = document.createElement('span');
    swatch.className = 'strava-heatmap-swatch';
    swatch.style.backgroundImage = getSwatch(color);
    const label = document.createElement('span');
    label.textContent = name.replace(/^[\u{E0000}-\u{E007F}]+/u, '');
    toast.append(swatch, label);
  }
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2000);
}

function showNextHeatmap() {
  if (!overlays.length) return;
  const ids = overlays.map(({ id }) => id);
  const result = cycleHeatmaps(ids, ids.filter((id) => tabVisibility[id]), cycle);
  cycle = result.cycle;
  const visibility = Object.fromEntries(ids.map((id) => [id, result.next.includes(id)]));
  setOverlays(visibility);
  saveVisibility(visibility);
  announce(overlays.filter(({ id }) => visibility[id]));
}

function onKeydown(event) {
  if (
    event.key?.toLowerCase() !== 'j' ||
    !event.shiftKey ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.repeat ||
    event.isComposing ||
    event.defaultPrevented
  )
    return;
  const target = event.target;
  if (target?.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target?.tagName)) return;
  event.preventDefault();
  showNextHeatmap();
}

async function applyOverlays(layerPresets, authenticated, version) {
  console.log('[StravaHeatmapExt] Applying overlays to gpx.studio', { layerPresets, authenticated });

  if (window.gpxstudio.version === 2) {
    const layerConfigs = getLayerConfigs(layerPresets, authenticated, version, true);
    tabVisibility = getSavedVisibility();
    cycle = {};
    overlays = layerConfigs.map((config, index) => ({
      id: config.id,
      name: config.name,
      style: getOverlayStyle(config, layerPresets[index].color, authenticated),
      color: layerPresets[index].color,
    }));
    setOverlays(tabVisibility);
    console.log('[StravaHeatmapExt] Successfully applied overlays to gpx.studio (API v2)');
    return;
  }

  // The v1 API can't colorize grayscale tiles, use legacy pre-colored tiles
  const layerConfigs = getLayerConfigs(layerPresets, authenticated, version, true, true);

  window.gpxstudio.filterOverlays(layerConfigs.map((config) => config.id));

  // Add each layer as an overlay
  for (const config of layerConfigs) {
    const overlay = {
      extensionName: "Strava Heatmap",
      id: config.id,
      name: config.name,
      tileUrls: [config.template],
      maxZoom: config.zoomExtent[1],
    };
    
    window.gpxstudio.addOrUpdateOverlay(overlay);
    console.log('[StravaHeatmapExt] Added overlay:', overlay);
  }

  window.gpxstudio.updateOverlaysOrder(layerConfigs.map((config) => config.id));

  console.log('[StravaHeatmapExt] Successfully applied overlays to gpx.studio');
}

async function main() {
  const script = document.querySelector('script#strava-heatmap-client');

  const version = script.dataset.version;

  let authenticated = script.dataset.authenticated === 'true';
  let layerPresets = parseLayerPresets(script.dataset.layers);

  console.log('[StravaHeatmapExt] Initializing gpx.studio integration', {
    version,
    authenticated,
    layerPresets,
  });

  try {
    // Wait for gpx.studio API to be available
    await waitForGpxStudio();

    // Wait until UI is loaded
    await (window.gpxstudio.version === 2
      ? window.gpxstudio.ready
      : window.gpxstudio.ensureLoaded());

    // Apply initial overlays
    await applyOverlays(layerPresets, authenticated, version);

    // Remember the overlays the user shows or hides
    if (window.gpxstudio.version === 2) {
      window.gpxstudio.onVisibilityChange('Strava Heatmap', saveVisibility);
      document.addEventListener('keydown', onKeydown);
      script.addEventListener('requestVisibleHeatmaps', () => {
        script.dataset.visibleHeatmaps = Object.keys(tabVisibility)
          .filter((id) => tabVisibility[id])
          .join(',');
      });
    }

    // Listen for authentication status changes
    setupAuthStatusChangeListener(async (newAuthenticated) => {
      console.log('[StravaHeatmapExt] Authentication status changed:', newAuthenticated);
      authenticated = newAuthenticated;
      await applyOverlays(layerPresets, authenticated, version);
    });

    // Listen for layer preset changes
    setupLayerPresetsChangeListener(async (layers) => {
      console.log('[StravaHeatmapExt] Layer presets changed:', layers);
      layerPresets = parseLayerPresets(layers);
      await applyOverlays(layerPresets, authenticated, version);
    });
  } catch (error) {
    console.error('[StravaHeatmapExt] Failed to initialize gpx.studio integration:', error);
  }
}

main();
