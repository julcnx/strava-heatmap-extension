import { setupAuthStatusChangeListener } from '../common/auth.js';
import { injectHeatmapColorFilters } from '../common/colors.js';
import { installGradientTileRecoloring } from '../common/gradient-tiles.js';
import { installCalTopoSnap } from './snap.js';
import { installCalTopoMapSheets } from './map-sheet.js';
import {
  getLayerConfigs,
  parseLayerPresets,
  setupLayerPresetsChangeListener,
} from '../common/layers.js';

// Recolour palette tiles once on a canvas instead of running a live SVG filter
// on every tile: the filter made panning and zooming slow in Firefox. The SVG
// filters stay only as a fallback for tiles the canvas path could not load.
installGradientTileRecoloring({ recolorPalettes: 'images' });
injectHeatmapColorFilters();

const OVERLAY_KEY = '__stravaHeatmapCalTopoOverlay';
const RIBBON_ID = 'strava-heatmap-caltopo-ribbon';
const SECTION_HEADING_ID = `${RIBBON_ID}-heading`;
const SECTION_LIST_ID = `${RIBBON_ID}-layers`;
const STORAGE_KEY = 'strava-heatmap-extension:caltopo-layer-state';
const RETRY_INTERVAL_MS = 500;
const MAX_ATTEMPTS = 120;

let lastEnabledLayerId;
let layerConfigs = [];
let layerOrder = [];
const layerStates = new Map();
const overlaysById = new Map();
const controlsById = new Map();
let initialLayerState = { enabled: true, opacity: 1 };
let observedOverlayMapTypes;
let overlayMapTypeListeners = [];
let restoreOverlayTimer;
let ribbonObserver;
let snapIntegration;

function loadState() {
  try {
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!state || typeof state !== 'object') return;

    if (typeof state.layerId === 'string') lastEnabledLayerId = state.layerId;
    if (Array.isArray(state.layerOrder)) {
      layerOrder = [...new Set(state.layerOrder.filter((id) => typeof id === 'string'))];
    }
    if (state.layers && typeof state.layers === 'object') {
      for (const [id, layer] of Object.entries(state.layers)) {
        if (typeof layer?.enabled !== 'boolean' || !Number.isFinite(layer.opacity)) continue;
        layerStates.set(id, {
          enabled: layer.enabled,
          opacity: Math.max(0, Math.min(1, layer.opacity)),
        });
      }
    } else {
      if (typeof state.enabled === 'boolean') initialLayerState.enabled = state.enabled;
      if (Number.isFinite(state.opacity)) {
        initialLayerState.opacity = Math.max(0, Math.min(1, state.opacity));
      }
    }
  } catch (error) {
    console.warn('[StravaHeatmapExt] Could not restore CalTopo layer state.', error);
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ layerId: lastEnabledLayerId, layers: Object.fromEntries(layerStates), layerOrder }),
    );
  } catch (error) {
    console.warn('[StravaHeatmapExt] Could not save CalTopo layer state.', error);
  }
}

function getGoogleMap() {
  const googleMap = window.map?.map?.map;
  return window.google?.maps && googleMap?.overlayMapTypes ? googleMap : null;
}

function getCalTopoMap() {
  return window.map?.map?.map;
}

// 3D mode swaps the map for a Mapbox GL one, which also has addLayer/removeLayer
// and rejects Leaflet layers, so it must be told apart from Leaflet.
function getMapboxMap() {
  const map = getCalTopoMap();
  return typeof map?.addSource === 'function' && typeof map.getStyle === 'function' ? map : null;
}

function getLeafletMap() {
  const leafletMap = getCalTopoMap();
  return !getMapboxMap() && window.L?.tileLayer && leafletMap?.addLayer && leafletMap?.removeLayer
    ? leafletMap
    : null;
}

// Keeps heatmaps under CalTopo's own lines, polygons and markers.
const MAPBOX_BEFORE_LAYER = 'polys-part-stable';

function addMapboxLayer(map, layerId, config, opacity) {
  const [minzoom, maxzoom] = config.zoomExtent;
  if (!map.getSource(layerId)) {
    const [base, hash] = config.template.split('#');
    const tiles = `${base}${base.includes('?') ? '&' : '?'}recolor-fetch=1${hash === undefined ? '' : `#${hash}`}`;
    map.addSource(layerId, { type: 'raster', tiles: [tiles], tileSize: 256, minzoom, maxzoom });
  }
  if (!map.getLayer(layerId)) {
    map.addLayer(
      { id: layerId, type: 'raster', source: layerId, paint: { 'raster-opacity': opacity } },
      map.getLayer(MAPBOX_BEFORE_LAYER) ? MAPBOX_BEFORE_LAYER : undefined,
    );
  }
}

function getActiveLayerConfigs() {
  return layerOrder.map((id) => layerConfigs.find((config) => config.id === id));
}

// Snap reads heat at zoom 15+, which personal tiles don't have.
function getTopLayerConfig() {
  return getActiveLayerConfigs().filter(({ personal }) => !personal).at(-1);
}

function getMapSheetLayers(activate = false) {
  // Map sheets need zoom 15 tiles, which personal heatmaps don't have.
  const usable = layerConfigs.filter(({ personal }) => !personal);
  let configs = getActiveLayerConfigs().filter(({ personal }) => !personal);
  if (!configs.length) {
    const config = usable.find(({ id }) => id === lastEnabledLayerId) ?? usable[0];
    if (!config) return [];
    if (activate) toggleOverlay(config.id);
    configs = [config];
  }
  return configs.map((config) => ({ ...config, opacity: layerStates.get(config.id).opacity }));
}

function restoreOverlayOnTop() {
  restoreOverlayTimer = undefined;
  const activeOverlays = getActiveLayerConfigs().map(({ id }) => overlaysById.get(id)).filter(Boolean);
  for (const overlay of activeOverlays) {
    if (overlay.__stravaHeatmapRenderer === 'leaflet') overlay.bringToFront();
  }
  const googleMap = getGoogleMap();
  if (!activeOverlays.length || !googleMap) return;

  const overlays = googleMap.overlayMapTypes;
  const managed = new Set(activeOverlays);
  const overlayIndexes = [];
  for (let index = 0; index < overlays.getLength(); index++) {
    if (managed.has(overlays.getAt(index))) overlayIndexes.push(index);
  }
  if (
    activeOverlays.every((overlay, index) =>
      overlays.getAt(overlays.getLength() - activeOverlays.length + index) === overlay)
  ) {
    return;
  }

  for (let index = overlayIndexes.length - 1; index >= 0; index--) {
    overlays.removeAt(overlayIndexes[index]);
  }
  for (const overlay of activeOverlays) overlays.push(overlay);
}

function setupOverlayMapTypesListener(googleMap) {
  const overlays = googleMap.overlayMapTypes;
  if (observedOverlayMapTypes === overlays) return;

  for (const listener of overlayMapTypeListeners) listener.remove();
  observedOverlayMapTypes = overlays;
  const scheduleRestore = () => {
    if (restoreOverlayTimer !== undefined) return;
    restoreOverlayTimer = window.setTimeout(restoreOverlayOnTop, 0);
  };
  overlayMapTypeListeners = ['insert_at', 'remove_at', 'set_at'].map((event) =>
    overlays.addListener(event, scheduleRestore),
  );
}

function detachOverlay(id) {
  const overlay = overlaysById.get(id);
  if (!overlay) return;
  if (overlay.__stravaHeatmapRenderer) {
    overlay.remove();
  } else {
    const overlays = overlay.__stravaHeatmapMap.overlayMapTypes;
    for (let index = overlays.getLength() - 1; index >= 0; index--) {
      if (overlays.getAt(index) === overlay) overlays.removeAt(index);
    }
  }
  overlaysById.delete(id);
}

function toggleOverlay(id) {
  const state = layerStates.get(id);
  state.enabled = !state.enabled;
  layerOrder = layerOrder.filter((layerId) => layerId !== id);
  if (state.enabled) {
    lastEnabledLayerId = id;
    layerOrder.push(id);
    addOverlay(id);
  } else {
    detachOverlay(id);
  }
  snapIntegration?.invalidate();
  updateControls();
  saveState();
}

function addOverlay(id) {
  const leafletMap = getLeafletMap();
  const googleMap = getGoogleMap();
  const mapboxMap = getMapboxMap();
  const config = layerConfigs.find((config) => config.id === id);
  const state = layerStates.get(id);
  if ((!leafletMap && !googleMap && !mapboxMap) || !config) {
    return false;
  }

  if (mapboxMap) {
    const existingOverlay = overlaysById.get(id);
    if (existingOverlay?.__stravaHeatmapMap === mapboxMap) return true;
    if (existingOverlay) detachOverlay(id);

    const layerId = `strava-heatmap-${id}`;
    const overlay = {
      __stravaHeatmapRenderer: 'mapbox',
      __stravaHeatmapMap: mapboxMap,
      // Throws while the style is still loading; the styledata watcher retries.
      ensure() {
        try {
          addMapboxLayer(mapboxMap, layerId, config, layerStates.get(id).opacity);
        } catch (error) {
          console.debug('[StravaHeatmapExt] Mapbox style not ready.', error);
        }
      },
      setOpacity: (value) => mapboxMap.getLayer(layerId)
        && mapboxMap.setPaintProperty(layerId, 'raster-opacity', value),
      remove() {
        // Leaving 3D can destroy the map before we get to clean up.
        try {
          if (mapboxMap.getLayer(layerId)) mapboxMap.removeLayer(layerId);
          if (mapboxMap.getSource(layerId)) mapboxMap.removeSource(layerId);
        } catch {}
      },
    };
    overlaysById.set(id, overlay);
    watchMapboxStyle(mapboxMap);
    overlay.ensure();
    updateControls();
    return true;
  }

  if (leafletMap) {
    const existingOverlay = overlaysById.get(id);
    if (
      existingOverlay?.__stravaHeatmapRenderer === 'leaflet' &&
      existingOverlay._map === leafletMap
    ) {
      restoreOverlayOnTop();
      updateControls();
      return true;
    }
    if (existingOverlay) detachOverlay(id);

    const [minZoom, maxZoom] = config.zoomExtent;
    const overlay = window.L.tileLayer(config.template, {
      minZoom,
      maxNativeZoom: maxZoom,
      maxZoom: 21,
      opacity: state.opacity,
      tileSize: 256,
      zIndex: 1000,
    });
    overlay.__stravaHeatmapRenderer = 'leaflet';
    overlay.addTo(leafletMap);
    overlaysById.set(id, overlay);
    restoreOverlayOnTop();
    updateControls();
    return true;
  }

  setupOverlayMapTypesListener(googleMap);
  const existingOverlay = overlaysById.get(id);
  if (existingOverlay?.__stravaHeatmapMap === googleMap) {
    restoreOverlayOnTop();
    updateControls();
    return true;
  }
  if (existingOverlay) detachOverlay(id);

  const tiles = new Set();
  const tileSize = 256;
  const [minZoom, maxZoom] = config.zoomExtent;
  const overlay = {
    tileSize: new window.google.maps.Size(tileSize, tileSize),
    minZoom,
    maxZoom: 21,
    name: config.name,
    opacity: state.opacity,
    __stravaHeatmapMap: googleMap,
    getTile(coord, requestedZoom, ownerDocument) {
      const tile = ownerDocument.createElement('div');
      tile.style.width = `${tileSize}px`;
      tile.style.height = `${tileSize}px`;
      tile.style.overflow = 'hidden';
      tile.style.opacity = String(this.opacity);
      tiles.add(tile);

      if (requestedZoom < minZoom) return tile;

      const sourceZoom = Math.min(requestedZoom, maxZoom);
      const scale = 2 ** (requestedZoom - sourceZoom);
      const requestedTileCount = 2 ** requestedZoom;
      const requestedX =
        ((coord.x % requestedTileCount) + requestedTileCount) % requestedTileCount;
      if (coord.y < 0 || coord.y >= requestedTileCount) return tile;

      const sourceX = Math.floor(requestedX / scale);
      const sourceY = Math.floor(coord.y / scale);
      const image = ownerDocument.createElement('img');
      image.src = config.template
        .replace('{z}', sourceZoom)
        .replace('{x}', sourceX)
        .replace('{y}', sourceY);
      image.style.width = `${tileSize}px`;
      image.style.height = `${tileSize}px`;
      image.style.transformOrigin = 'top left';
      image.style.transform = `scale(${scale})`;
      image.style.marginLeft = `${-(requestedX % scale) * tileSize}px`;
      image.style.marginTop = `${-(coord.y % scale) * tileSize}px`;
      tile.appendChild(image);
      return tile;
    },
    releaseTile(tile) {
      tiles.delete(tile);
    },
    setOpacity(value) {
      this.opacity = value;
      for (const tile of tiles) tile.style.opacity = String(value);
    },
  };

  googleMap.overlayMapTypes.push(overlay);
  overlaysById.set(id, overlay);
  restoreOverlayOnTop();
  updateControls();
  return true;
}

// Changing the base layer reloads the style, which drops our sources and layers.
let styleWatchedMap;
function watchMapboxStyle(map) {
  if (styleWatchedMap === map) return;
  styleWatchedMap = map;
  map.on('styledata', () => {
    for (const overlay of overlaysById.values()) {
      if (overlay.__stravaHeatmapMap === map) overlay.ensure?.();
    }
  });
}

function refreshOverlays() {
  snapIntegration?.invalidate();
  for (const id of overlaysById.keys()) detachOverlay(id);
  for (const { id } of getActiveLayerConfigs()) addOverlay(id);
  updateControls();
}

function setOpacity(id, value) {
  const state = layerStates.get(id);
  state.opacity = Math.max(0, Math.min(1, Number(value)));
  overlaysById.get(id)?.setOpacity(state.opacity);
  updateControls();
  saveState();
}

function updateControls() {
  const topLayerId = getTopLayerConfig()?.id;
  if (overlaysById.has(topLayerId)) window[OVERLAY_KEY] = overlaysById.get(topLayerId);
  else delete window[OVERLAY_KEY];
  for (const [id, controls] of controlsById) {
    const { enabled, opacity } = layerStates.get(id);
    const { stack, toggleButton, controlsCollapse, opacityInput, opacityValue } = controls;
    controls.swatchEmoji.style.display = enabled ? 'none' : '';
    controls.selectedIcon.style.display = enabled ? '' : 'none';
    stack.classList.toggle('strava-heatmap-layer-active', enabled);
    toggleButton.setAttribute('aria-pressed', String(enabled));
    toggleButton.setAttribute('aria-expanded', String(enabled));
    toggleButton.classList.toggle('strava-heatmap-active', enabled);
    controlsCollapse.classList.toggle('MuiCollapse-hidden', !enabled);
    controlsCollapse.style.minHeight = enabled ? '' : '0px';
    controlsCollapse.style.height = enabled ? 'auto' : '0px';
    controlsCollapse.style.visibility = enabled ? 'visible' : 'hidden';
    opacityInput.value = String(Math.round(opacity * 100));
    opacityInput.disabled = !enabled;
    opacityInput.style.setProperty('--opacity-percentage', `${Math.round(opacity * 100)}%`);
    if (document.activeElement !== opacityValue) {
      opacityValue.value = opacityInput.value;
    }
    opacityValue.disabled = !enabled;
  }
}

function setupLayerShortcut() {
  document.addEventListener('keydown', (event) => {
    if (event.key?.toLowerCase() !== 'v' || event.defaultPrevented || event.repeat
      || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.composedPath?.()[0] ?? event.target;
    if (target?.isContentEditable
      || target?.closest?.('input, textarea, select, [role="textbox"]')) return;
    const firstLayer = layerConfigs[0];
    if (!firstLayer) return;
    event.preventDefault();
    toggleOverlay(firstLayer.id);
  });
}

function createRibbon() {
  const routeDiscoveryHeading = [...document.querySelectorAll('p')].find(
    ({ textContent }) => textContent.trim() === 'Route Discovery',
  );
  const routeDiscoveryList = routeDiscoveryHeading?.nextElementSibling;
  if (routeDiscoveryList?.tagName !== 'UL') return;

  let heatmapHeading = document.getElementById(SECTION_HEADING_ID);
  if (!heatmapHeading) {
    heatmapHeading = document.createElement('p');
    heatmapHeading.id = SECTION_HEADING_ID;
    heatmapHeading.className = routeDiscoveryHeading.className;
    heatmapHeading.textContent = 'Strava Heatmap';
    const settingsButton = document.createElement('button');
    settingsButton.type = 'button';
    settingsButton.className = 'strava-heatmap-settings';
    settingsButton.title = 'Configure heatmap layers and gradients';
    settingsButton.setAttribute('aria-label', settingsButton.title);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 70 70');
    icon.setAttribute('aria-hidden', 'true');
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('transform', 'scale(0.9) translate(4,4)');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '35');
    circle.setAttribute('cy', '35');
    circle.setAttribute('r', '13.78');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M64.89,43.54,60.06,39.4a25.66,25.66,0,0,0,0-8.8l4.83-4.14a2.58,2.58,0,0,0,.43-3.39l-4.83-8.36a2.58,2.58,0,0,0-3.15-1.33l-6,2.12a25.53,25.53,0,0,0-7.62-4.41L42.55,4.84a2.57,2.57,0,0,0-2.72-2.06H30.17a2.57,2.57,0,0,0-2.72,2.06l-1.17,6.25a25.53,25.53,0,0,0-7.62,4.41l-6-2.12a2.58,2.58,0,0,0-3.15,1.33L4.68,23.07a2.58,2.58,0,0,0,.43,3.39L9.94,30.6a25.66,25.66,0,0,0,0,8.8L5.11,43.54a2.58,2.58,0,0,0-.43,3.39l4.83,8.36a2.58,2.58,0,0,0,3.15,1.33l6-2.12a25.53,25.53,0,0,0,7.62,4.41l1.17,6.25a2.57,2.57,0,0,0,2.72,2.06h9.66a2.57,2.57,0,0,0,2.72-2.06l1.17-6.25a25.53,25.53,0,0,0,7.62-4.41l6,2.12a2.58,2.58,0,0,0,3.15-1.33l4.83-8.36A2.58,2.58,0,0,0,64.89,43.54Z');
    group.append(circle, path);
    icon.appendChild(group);
    settingsButton.appendChild(icon);
    settingsButton.addEventListener('click', () => {
      window.postMessage({ type: 'stravaHeatmapOpenSettings' }, window.location.origin);
    });
    heatmapHeading.appendChild(settingsButton);
  }
  let heatmapList = document.getElementById(SECTION_LIST_ID);
  if (!heatmapList) {
    heatmapList = document.createElement('ul');
    heatmapList.id = SECTION_LIST_ID;
    heatmapList.className = routeDiscoveryList.className;
    heatmapList.setAttribute('aria-labelledby', SECTION_HEADING_ID);
  }
  if (routeDiscoveryList.nextElementSibling !== heatmapHeading) {
    routeDiscoveryList.parentElement.insertBefore(heatmapHeading, routeDiscoveryList.nextElementSibling);
  }
  if (heatmapHeading.nextElementSibling !== heatmapList) {
    heatmapHeading.parentElement.insertBefore(heatmapList, heatmapHeading.nextElementSibling);
  }

  for (const config of layerConfigs) {
    const ribbonId = `${RIBBON_ID}-${config.id}`;
    if (document.getElementById(ribbonId)) continue;
    const controls = createLayerControls(config);
    controlsById.set(config.id, controls);
    heatmapList.appendChild(controls.ribbon);
  }
  updateControls();
}

function createLayerControls(config) {
  const ribbon = document.createElement('li');
  ribbon.id = `${RIBBON_ID}-${config.id}`;
  ribbon.className =
    'MuiListItem-root MuiListItem-gutters MuiListItem-padding css-5rcv3b';
  const label = config.label;
  ribbon.setAttribute('value', label);

  const stack = document.createElement('div');
  stack.className = 'MuiStack-root css-12mbytc';

  const toggleButton = document.createElement('div');
  toggleButton.className = 'MuiButtonBase-root MuiBox-root css-lp7ikr strava-heatmap-toggle';
  toggleButton.tabIndex = 0;
  toggleButton.setAttribute('role', 'button');
  toggleButton.setAttribute('aria-label', label);
  toggleButton.addEventListener('click', () => toggleOverlay(config.id));
  toggleButton.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggleOverlay(config.id);
  });

  const swatch = document.createElement('div');
  swatch.className = 'MuiBox-root strava-heatmap-swatch';
  swatch.setAttribute('aria-hidden', 'true');
  const swatchEmoji = document.createElement('span');
  swatchEmoji.className = 'strava-heatmap-swatch-emoji';
  swatchEmoji.textContent = config.emoji;
  swatch.appendChild(swatchEmoji);

  const selectedIcon = document.createElement('div');
  selectedIcon.className = 'strava-heatmap-selected-icon';
  const checkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  checkSvg.setAttribute('class', 'strava-heatmap-check-icon');
  checkSvg.setAttribute('focusable', 'false');
  checkSvg.setAttribute('aria-hidden', 'true');
  checkSvg.setAttribute('viewBox', '0 0 24 24');
  const checkPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  checkPath.setAttribute('d', 'M16.59 7.58 10 14.17l-3.59-3.58L5 12l5 5 8-8zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8');
  checkSvg.appendChild(checkPath);
  selectedIcon.appendChild(checkSvg);
  swatch.appendChild(selectedIcon);

  const titleGrid = document.createElement('div');
  titleGrid.className =
    'MuiGrid-root MuiGrid-container MuiGrid-item MuiGrid-grid-xs-12 css-cjc644 strava-heatmap-title-grid';
  const titleItem = document.createElement('div');
  titleItem.className =
    'MuiGrid-root MuiGrid-item MuiGrid-grid-xs-true css-1kofupb';
  const title = document.createElement('span');
  title.className = 'strava-heatmap-title';
  title.setAttribute('aria-label', label);
  title.textContent = label;
  titleItem.appendChild(title);
  titleGrid.appendChild(titleItem);
  if (config.id === layerConfigs[0]?.id) {
    toggleButton.setAttribute('aria-keyshortcuts', 'V');
    const shortcutItem = document.createElement('div');
    shortcutItem.className =
      'MuiGrid-root MuiGrid-container MuiGrid-item MuiGrid-grid-xs-auto css-sz2b20 strava-heatmap-shortcut';
    const shortcut = document.createElement('span');
    shortcut.className = 'shortcut';
    shortcut.textContent = 'V';
    shortcutItem.appendChild(shortcut);
    titleGrid.appendChild(shortcutItem);
  }
  toggleButton.append(swatch, titleGrid);

  const controlsCollapse = document.createElement('div');
  controlsCollapse.id = `${ribbon.id}-controls`;
  toggleButton.setAttribute('aria-controls', controlsCollapse.id);
  controlsCollapse.className =
    'MuiCollapse-root MuiCollapse-vertical css-a0y2e3';
  const collapseWrapper = document.createElement('div');
  collapseWrapper.className =
    'MuiCollapse-wrapper MuiCollapse-vertical css-hboir5';
  const collapseInner = document.createElement('div');
  collapseInner.className =
    'MuiCollapse-wrapperInner MuiCollapse-vertical css-8atqhb';
  const controls = document.createElement('div');
  controls.className = 'MuiBox-root css-1y82lur strava-heatmap-controls';

  const opacityRow = document.createElement('div');
  opacityRow.className = 'strava-heatmap-opacity';
  const slider = document.createElement('div');
  slider.className = 'strava-heatmap-opacity-slider';
  const opacityInput = document.createElement('input');
  opacityInput.type = 'range';
  opacityInput.min = '0';
  opacityInput.max = '100';
  opacityInput.step = '1';
  opacityInput.setAttribute('aria-label', `${label} opacity`);
  opacityInput.addEventListener('input', () => {
    setOpacity(config.id, Number(opacityInput.value) / 100);
  });
  const opacityValue = document.createElement('input');
  opacityValue.className = 'strava-heatmap-opacity-value';
  opacityValue.type = 'text';
  opacityValue.inputMode = 'numeric';
  opacityValue.setAttribute('aria-label', `${label} opacity percent`);
  opacityValue.addEventListener('input', () => {
    const digits = opacityValue.value.replace(/[^0-9]/g, '');
    const value = digits === '' ? '' : String(Math.min(100, Number(digits)));
    if (opacityValue.value !== value) opacityValue.value = value;
    if (value !== '') setOpacity(config.id, Number(value) / 100);
  });
  const finishOpacityEdit = () => { opacityValue.value = opacityInput.value; };
  opacityValue.addEventListener('change', finishOpacityEdit);
  opacityValue.addEventListener('blur', finishOpacityEdit);
  opacityValue.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      opacityValue.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      opacityValue.value = opacityInput.value;
      opacityValue.blur();
    }
  });
  slider.appendChild(opacityInput);
  opacityRow.append(slider, opacityValue);

  controls.appendChild(opacityRow);
  collapseInner.appendChild(controls);
  collapseWrapper.appendChild(collapseInner);
  controlsCollapse.appendChild(collapseWrapper);
  stack.append(toggleButton, controlsCollapse);
  ribbon.appendChild(stack);
  return {
    ribbon, stack, toggleButton, controlsCollapse, opacityInput, opacityValue,
    swatch, swatchEmoji, selectedIcon,
  };
}

function setupRibbonObserver() {
  createRibbon();
  if (ribbonObserver) return;

  // Coalesce bursts of page mutations (map tiles, markers) into one check.
  let ribbonCheckQueued = false;
  ribbonObserver = new MutationObserver(() => {
    if (ribbonCheckQueued) return;
    ribbonCheckQueued = true;
    window.setTimeout(() => {
      ribbonCheckQueued = false;
      if (!document.getElementById(SECTION_HEADING_ID)
        || !document.getElementById(SECTION_LIST_ID)
        || layerConfigs.some(({ id }) => !document.getElementById(`${RIBBON_ID}-${id}`))) createRibbon();
    }, 250);
  });
  ribbonObserver.observe(document.body, { childList: true, subtree: true });
}

function applyLayerConfigs(layerPresets, authenticated, version, athleteId) {
  const previousLayerId = layerOrder.at(-1) ?? lastEnabledLayerId ?? layerConfigs[0]?.id;
  const previousState = layerStates.get(previousLayerId) ?? initialLayerState;
  layerConfigs = getLayerConfigs(layerPresets, authenticated, version, true, false, athleteId);
  const selectedLayerId = layerConfigs.some(({ id }) => id === previousLayerId)
    ? previousLayerId
    : layerConfigs.find(({ id }) => layerStates.get(id)?.enabled)?.id ?? layerConfigs[0]?.id;
  const ids = new Set(layerConfigs.map(({ id }) => id));
  for (const id of layerStates.keys()) {
    if (!ids.has(id)) layerStates.delete(id);
  }
  for (const { id } of layerConfigs) {
    if (!layerStates.has(id)) {
      layerStates.set(id, id === selectedLayerId ? { ...previousState } : { enabled: false, opacity: 1 });
    }
  }
  layerOrder = layerOrder.filter((id) => ids.has(id) && layerStates.get(id).enabled);
  for (const { id } of layerConfigs) {
    if (layerStates.get(id).enabled && !layerOrder.includes(id)) layerOrder.push(id);
  }
  if (!ids.has(lastEnabledLayerId)) lastEnabledLayerId = layerOrder.at(-1);
  for (const { ribbon } of controlsById.values()) ribbon.remove();
  controlsById.clear();
  createRibbon();
  refreshOverlays();
  saveState();
}

async function main() {
  if (/^\/print(?:\/|$)/.test(window.location.pathname)) return;

  const script = document.querySelector('script#strava-heatmap-client');
  const version = script.dataset.version;
  const athleteId = script.dataset.athleteId;
  let authenticated = script.dataset.authenticated === 'true';
  let layerPresets = parseLayerPresets(script.dataset.layers);

  loadState();
  applyLayerConfigs(layerPresets, authenticated, version, athleteId);
  setupRibbonObserver();
  setupLayerShortcut();
  installCalTopoMapSheets(
    getMapSheetLayers,
    () => getLeafletMap() || getGoogleMap(),
    Number(script.dataset.mapsheetmaxsize ?? 0),
  );

  setupAuthStatusChangeListener((newAuthenticated) => {
    authenticated = newAuthenticated;
    applyLayerConfigs(layerPresets, authenticated, version, athleteId);
  });

  setupLayerPresetsChangeListener((layers) => {
    layerPresets = parseLayerPresets(layers);
    applyLayerConfigs(layerPresets, authenticated, version, athleteId);
  });

  let attempts = 0;
  const timer = window.setInterval(() => {
    attempts += 1;
    const manager = window.imap?.drawingManager;
    if (!snapIntegration && manager) {
      snapIntegration = installCalTopoSnap(manager, getTopLayerConfig);
    }
    const overlayReady = getActiveLayerConfigs()
      .every(({ id }) => addOverlay(id));
    if ((overlayReady && snapIntegration) || attempts >= MAX_ATTEMPTS) {
      window.clearInterval(timer);
      if (attempts >= MAX_ATTEMPTS && !overlayReady) {
        console.warn('[StravaHeatmapExt] CalTopo map was not found.');
      }
      if (!snapIntegration) {
        console.warn('[StravaHeatmapExt] CalTopo drawing manager was not found.');
      }
    }
  }, RETRY_INTERVAL_MS);

  // Entering or leaving 3D replaces the map object, dropping our overlays.
  let lastMap = getCalTopoMap();
  window.setInterval(() => {
    const map = getCalTopoMap();
    if (!map || map === lastMap) return;
    lastMap = map;
    refreshOverlays();
  }, 1000);
}

main();
