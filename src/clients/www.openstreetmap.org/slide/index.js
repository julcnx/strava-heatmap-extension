/**
 * iD integration for Strava Slide.
 *
 * This module is the only one that talks to the editor. Its responsibilities:
 *   * register Slide in iD's context menu and on Shift+S, and drawing along
 *     the heatmap (draw.js) as a toolbar button (4) and on Shift+A,
 *   * show the progress / heatmap-chooser dialog,
 *   * run the pipeline: tiles.js (download) → png.js (decode, via tiles.js) →
 *     algorithm.js (fit the line to the heatmap) → action.js (graph edit), and
 *   * guard against races: the user editing while Slide runs, and iD
 *     rebuilding its UI with node IDs that Slide just deleted.
 *
 * iD (the openstreetmap.org editor) exposes itself as window.iD and drives
 * everything through a `context` object — context.graph(), context.mode(),
 * context.perform(), context.keybinding() and so on. We only use that public
 * surface, so nothing here depends on iD's internals.
 */
import { createHeatmapRaster, SLIDE_DEFAULTS, slideLineTwice } from './algorithm.js';
import {
  cleanSlideResult,
  createSlideAction,
  getSlideSelection,
  slideConstraints,
  restoreSourceNodes,
  sharpSlideBends,
  isStructure,
  selectionUnchanged,
} from './action.js';
import { modeSlideAdd, modeSlideDraw, reslideAfterDrag } from './draw.js';
import { loadSlideTiles, slideTileURL } from './tiles.js';

// Keep the rings aligned during pan/zoom and clear them on the next edit.
let clearBends;
function highlightBends(context, bends) {
  clearBends?.();
  const graph = context.graph();
  const group = context.surface().select('.data-layer.osm').append('g').attr('pointer-events', 'none');
  const rings = group.selectAll('circle').data(bends).enter().append('circle')
    .attr('r', 13).attr('fill', 'none').attr('stroke', '#ff9a00')
    .attr('stroke-width', 4).attr('stroke-dasharray', '6 3');
  const clear = () => {
    clearTimeout(timer);
    group.remove();
    context.map().on('drawn.strava-slide-bends', null);
    clearBends = null;
  };
  const timer = setTimeout(clear, 10000);
  clearBends = clear;
  const draw = () => {
    if (context.graph() !== graph) return clear();
    rings.attr('transform', (loc) => `translate(${context.projection(loc)})`);
  };
  draw();
  context.map().on('drawn.strava-slide-bends', draw);
}

// iD expects menu labels to be functions that append text to a d3 selection;
// giving the function a toString() keeps the plain text usable in tooltips,
// flash messages and log output.
function label(text) {
  const append = (selection) => selection.text(text);
  append.toString = () => text;
  return append;
}

// Put the Slide icon into a hidden SVG sprite as a <symbol>. iD renders
// operation icons with <use href="#iD-operation-slide">, the same ID its own
// operations use, which is how our entry claims the native icon slot in the
// context menu. The icon itself uses currentColor, so it follows iD's theme.
async function installIcon() {
  if (document.getElementById('iD-operation-slide')) return;
  const url = new URL('../../../../icons/slide.svg', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the Slide icon.');
  const svg = new DOMParser().parseFromString(
    await response.text(),
    'image/svg+xml'
  ).documentElement;
  const ns = 'http://www.w3.org/2000/svg';
  const sprite = document.createElementNS(ns, 'svg');
  sprite.setAttribute('class', 'strava-slide-sprite');
  sprite.setAttribute('aria-hidden', 'true');
  const symbol = document.createElementNS(ns, 'symbol');
  symbol.id = 'iD-operation-slide';
  symbol.setAttribute('viewBox', svg.getAttribute('viewBox'));
  for (const child of [...svg.children]) symbol.append(document.importNode(child, true));
  // The same icon for "Continue along heatmap", which iD looks up by its id
  // when it flashes the operation on touch screens.
  const alias = symbol.cloneNode(true);
  alias.id = 'iD-operation-continue-heatmap';
  sprite.append(symbol, alias);
  document.body.append(sprite);
}

// Modal dialog with a progress bar. When several Strava heatmap overlays are
// enabled, the user first picks which activity to follow (chooseSource());
// with exactly one overlay that step is skipped. Returns small controls for
// the caller: chooseSource(), update(text, value) and close().
function showProgress(context, controller, sources) {
  const dialog = document.createElement('dialog');
  dialog.className = 'strava-slide-dialog';
  const header = document.createElement('header');
  const icon = document.createElement('img');
  icon.src = new URL('../../../../icons/icon-128.png', import.meta.url);
  icon.alt = '';
  const heading = document.createElement('h3');
  heading.textContent = 'Strava Slide';
  heading.tabIndex = -1;
  header.append(icon, heading);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Loading heatmap…';
  const progress = document.createElement('progress');
  progress.max = 1;
  progress.value = 0;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => controller.abort());
  const buttons = document.createElement('div');
  buttons.className = 'strava-slide-buttons';
  buttons.append(cancel);
  // Modal dialogs suppress iD's global event handling (its keyboard shortcuts
  // would fire while typing, and map gestures would leak through). Suppress
  // those events here instead of letting them reach iD.
  for (const type of ['click', 'pointerdown', 'pointerup', 'mousedown', 'keydown']) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    controller.abort();
  });
  dialog.append(header, status, progress, buttons);
  heading.id = 'strava-slide-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  context.container().node().append(dialog);
  dialog.showModal();
  // Not on Cancel, the first button: Enter would cancel.
  heading.focus();
  const chooseSource = () =>
    sources.length === 1
      ? Promise.resolve(sources[0])
      : new Promise((resolve, reject) => {
          status.textContent = 'Choose the activity heatmap to follow:';
          progress.hidden = true;
          const select = document.createElement('select');
          select.setAttribute('aria-label', 'Heatmap activity');
          sources.forEach((source, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = source.name();
            select.append(option);
          });
          const start = document.createElement('button');
          start.type = 'button';
          start.textContent = 'Slide';
          start.className = 'strava-slide-start';
          dialog.insertBefore(select, buttons);
          buttons.append(start);
          // Enter in the closed dropdown starts Slide; in the open one it picks.
          select.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || !CSS.supports('selector(:open)')) return;
            if (select.matches(':open')) return;
            event.preventDefault();
            start.click();
          });
          select.focus();
          const abort = () => reject(new DOMException('Slide cancelled.', 'AbortError'));
          controller.signal.addEventListener('abort', abort, { once: true });
          start.addEventListener(
            'click',
            () => {
              controller.signal.removeEventListener('abort', abort);
              select.remove();
              start.remove();
              progress.hidden = false;
              resolve(sources[Number(select.value)]);
            },
            { once: true }
          );
        });
  return {
    chooseSource,
    update(text, value) {
      status.textContent = text;
      progress.value = value;
    },
    close() {
      dialog.close();
      dialog.remove();
    },
  };
}

// Called once by the extension after iD has booted. `isAuthenticated` reports
// the Strava login state of the extension (the tile requests would come back
// 401 without it).
// Download the OSM data Slide needs, if iD has not loaded it yet: around every
// point of the line (what it connects to) and SLIDE_DEFAULTS.maxSearchRadiusMeters
// beyond (the other roads and paths whose heat is ignored). iD shows a whole
// line as soon as part of it is loaded, so this is often missing. iD's own
// loader merges the data into the map, like panning there would.
const OSM_DATA_TIMEOUT_MS = 30000;
async function loadOsmData(context, locations, signal, onProgress) {
  const connection = context.connection();
  if (!connection || typeof context.loadTileAtLoc !== 'function') return;
  const pad = SLIDE_DEFAULTS.maxSearchRadiusMeters / 111320;
  const points = locations.flatMap(([lon, lat]) => {
    const dLon = pad / Math.cos((lat * Math.PI) / 180);
    return [
      [lon, lat],
      [lon - dLon, lat],
      [lon + dLon, lat],
      [lon, lat - pad],
      [lon, lat + pad],
    ];
  });
  const missing = () => points.filter((loc) => !connection.isDataLoaded(loc));
  const started = Date.now();
  for (let round = 0; missing().length; round++) {
    onProgress(1 - missing().length / points.length);
    if (signal.aborted) throw new DOMException('Slide was cancelled.', 'AbortError');
    if (Date.now() - started > OSM_DATA_TIMEOUT_MS)
      throw new Error('The OSM data around the line could not be downloaded. Please try again.');
    // Ask again every second: iD skips tiles already loading, and drops
    // requests while its queue is full.
    if (round % 5 === 0) missing().forEach((loc) => context.loadTileAtLoc(loc));
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

function isEmptyPresetSearch(target) {
  return (
    target instanceof HTMLInputElement &&
    target.matches('.preset-search-input') &&
    !target.value
  );
}

export async function setupSlide(
  context,
  isAuthenticated,
  ensureNotice = async () => true
) {
  await installIcon();
  let busy = false;
  const shortcut = window.iD.uiCmd('⇧S');
  const drawShortcut = '4';
  const continueShortcut = window.iD.uiCmd('⇧A');

  // Create the iD operation ("Slide") for the given selected IDs. iD asks
  // available()/disabled() whenever the context menu opens or a shortcut is
  // pressed; running the operation performs the whole pipeline. `ids` is
  // captured at that moment so undo/redo and partial-way selections always refer
  // to the selection the user actually acted on.
  function createOperation(ids) {
    const operation = async () => {
      if (operation.disabled()) return;
      // The heatmap notice must have been acknowledged once (see notice.js);
      // the selection may have changed while it was open.
      if (!(await ensureNotice())) return;
      if (operation.disabled()) return;
      const controller = new AbortController();
      const sources = heatmapSources();
      busy = true;
      let progress;
      try {
        progress = showProgress(context, controller, sources);
        const source = await progress.chooseSource();
        // Only shown when iD has not loaded all the data yet.
        await loadOsmData(
          context,
          getSlideSelection(context.graph(), ids).nodes.map((node) => node.loc),
          controller.signal,
          (value) => progress.update('Loading OSM data…', value)
        );
        // Snapshot the graph: everything is computed against this state, and
        // action.js refuses to apply the edit if it no longer matches.
        const graph = context.graph();
        const selection = getSlideSelection(graph, ids);
        if (!selection) throw new Error('The line changed while Slide was running. Please try again.');
        const locations = selection.nodes.map((node) => node.loc);
        // Other roads and paths near the line: their heat is theirs, so the
        // line is not pulled onto a stronger parallel trail.
        const extent = window.iD
          .geoExtent(
            [
              Math.min(...locations.map((loc) => loc[0])),
              Math.min(...locations.map((loc) => loc[1])),
            ],
            [
              Math.max(...locations.map((loc) => loc[0])),
              Math.max(...locations.map((loc) => loc[1])),
            ]
          )
          .padByMeters(SLIDE_DEFAULTS.maxSearchRadiusMeters);
        // Tunnels have no heat (no GPS underground): masking them would erase
        // the heat of a trail crossing over them.
        const others = context
          .history()
          .intersects(extent)
          .filter(
            (entity) =>
              entity.type === 'way' &&
              entity.id !== selection.way.id &&
              entity.tags.highway &&
              (!entity.tags.tunnel || entity.tags.tunnel === 'no')
          )
          .map((way) =>
            way.nodes.flatMap((id) => (graph.hasEntity(id) ? [graph.entity(id).loc] : []))
          );
        // 1. Tiles: downloaded and decoded to ordered heat density (tiles.js /
        //    png.js), buffered by the widest search radius the algorithm uses.
        const loaded = await loadSlideTiles(
          locations,
          source,
          controller.signal,
          (value) => progress.update('Loading heatmap…', value * 0.35)
        );
        progress.update('Following heatmap density…', 0.35);
        // 2. Merge the tiles into one raster and 3. fit the line to it. Fixed
        //    indices (tagged nodes, junctions, the line's ends) are passed
        //    along; the ones that may still move onto the band (road and path
        //    junctions, free ends) are passed as movable, unless they connect
        //    to features hidden in iD, like iD's own Move operation.
        const raster = createHeatmapRaster(loaded.tiles, loaded.zoom, loaded.bounds);
        const { fixedIndices, movableIndices, free, protectedCount } = slideConstraints(
          graph, selection, (i) => !context.features().hasHiddenConnections(selection.nodes[i], graph)
        );
        const fitted = await slideLineTwice(locations, raster, {
          fixedIndices,
          movableIndices,
          otherWays: others,
          signal: controller.signal,
          onProgress: (value) =>
            progress.update('Following heatmap density…', 0.35 + value * 0.65),
        });
        if (!selectionUnchanged(graph, context.graph(), selection)) {
          throw new Error('The line changed while Slide was running. Please try again.');
        }
        if (!context.editable() || !isAuthenticated()) {
          throw new Error(
            'The editor or Strava session is no longer available. Please try again.'
          );
        }
        // 4. Clean up duplicate vertices (action.js holds the rules) and turn
        //    the result into an undoable graph edit.
        const result = restoreSourceNodes(selection.nodes, fitted, free);
        const cleaned = cleanSlideResult(graph, selection, result);
        const action = createSlideAction(
          graph,
          selection,
          cleaned,
          (attrs) => new window.iD.osmNode(attrs)
        );
        // iD rebuilds its select-mode operations synchronously on history
        // changes. Drop IDs of cleaned-up selected vertices first, so it never
        // dereferences a deleted node. Range endpoints (and the way) survive.
        const retained = new Set(
          cleaned
            .filter((point) => point.nodeIndex !== null)
            .map((point) => selection.nodes[point.nodeIndex].id)
        );
        const mode = context.mode();
        let previousSelection;
        if (mode?.id === 'select') {
          const current = mode.selectedIDs();
          const selected = current.filter(
            (id) => !selection.nodes.some((node) => node.id === id) || retained.has(id)
          );
          if (selected.length !== current.length) {
            previousSelection = current.slice();
            mode.selectedIDs(selected);
          }
        }
        try {
          context.perform(action, 'Slide along Strava heatmap');
        } catch (error) {
          // If the action failed, no node was deleted — restore the old
          // selection so the user's context is not lost.
          if (
            previousSelection &&
            previousSelection.every((id) => context.graph().hasEntity(id))
          ) {
            mode.selectedIDs(previousSelection);
          }
          throw error;
        }
        context.validator().validate();
        const bends = sharpSlideBends(selection, cleaned, fixedIndices);
        const held = fitted.heldJunctions?.length || 0;
        if (held || protectedCount || result.skipped || fitted.ambiguous || cleaned.alongOther || bends.length) {
          const sections = (count) => `${count} ${count === 1 ? 'section' : 'sections'}`;
          const messages = [];
          if (bends.length) {
            highlightBends(context, bends);
            messages.push('Review the marked sharp bends before saving. Adjust the points or undo Slide.');
          }
          if (held)
            messages.push(`Slide kept ${held} ${held === 1 ? 'junction' : 'junctions'} in place to avoid doubling back.`);
          if (protectedCount)
            messages.push(`Slide kept ${protectedCount} protected ${protectedCount === 1 ? 'node' : 'nodes'} in place.`);
          if (fitted.ambiguous)
            messages.push(`${sections(fitted.ambiguous)} left as drawn because the heatmap was ambiguous near a bend.`);
          if (result.skipped)
            messages.push(
              `${sections(result.skipped)} without a usable heatmap trail left as drawn.`
            );
          if (cleaned.alongOther)
            messages.push(
              `${sections(cleaned.alongOther)} following a connected way's trail left as drawn.`
            );
          context
            .ui()
            .flash.duration(7000)
            .label(label(messages.join(' ')))();
        } else {
          // Brief confirmation, like iD's own operations (behavior/operation.js).
          context
            .ui()
            .flash.duration(2000)
            .iconName('#iD-operation-slide')
            .iconClass('operation')
            .label(label('Slid along Strava heatmap.'))();
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.warn('[StravaHeatmapExt] Slide failed:', error);
          context
            .ui()
            .flash.duration(7000)
            .iconName('#iD-operation-slide')
            .iconClass('operation disabled strava-slide-error')
            .label(label(error.message || 'Slide failed. No edits were applied.'))();
        }
      } finally {
        controller.abort();
        progress?.close();
        busy = false;
      }
    };
    operation.id = 'slide';
    operation.keys = [shortcut];
    operation.title = label('Slide');
    operation.annotation = () => 'Slide along Strava heatmap';
    operation.available = () => Boolean(getSlideSelection(context.graph(), ids));
    // Preconditions, each mapped to a message the user can act on. They are
    // re-evaluated on every menu render because the state can change while
    // the menu is open (login, enabled overlays, downloaded data …).
    operation.disabled = () => {
      if (busy) return 'Slide is already running.';
      const selection = getSlideSelection(context.graph(), ids);
      if (!selection) return 'Select a line, or two or more points on the same line.';
      if (context.inIntro() || !context.editable())
        return 'Slide is unavailable outside normal editing mode.';
      if (!isAuthenticated()) return 'Log into Strava using the extension first.';
      const sources = heatmapSources();
      if (!sources.length) return 'Enable a Strava heatmap overlay first.';
      for (const source of sources) {
        try {
          slideTileURL(source, 0, 0, 15);
        } catch (error) {
          return error.message;
        }
        if (source.offset?.().some((value) => value !== 0))
          return 'Reset the heatmap imagery offset before sliding.';
      }
      if (selection.nodes.length > 1000)
        return 'Select a shorter section (at most 1000 points).';
      if (isStructure(selection.way)) return 'Slide does not move bridges or tunnels.';
      // Missing OSM data around the line is downloaded when Slide runs. Hidden
      // connected features need not be shown: Slide never deletes a node
      // shared with another way, and moves none connected to a hidden one.
      return false;
    };
    operation.tooltip = () =>
      // While disabled, iD shows the reason instead of the tooltip text.
      operation.disabled() ||
      'Slide the selected line or section along the Strava heatmap (Shift+S). Undo restores it.';
    return operation;
  }

  // The extension registers each Strava overlay as a background layer whose id
  // starts with "strava-heatmap-"; those are the candidate heatmap sources, and
  // the user picks one in the dialog when several are enabled.
  function heatmapSources() {
    return context
      .background()
      .overlayLayerSources()
      .filter((source) => source.id.startsWith('strava-heatmap-'));
  }

  // Shift+S handler. iD's bundled operation registry cannot be extended from
  // the outside, so the shortcut is bound here and runs the operation directly
  // (see attach() for the matching context-menu integration).
  function keypress(event) {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      busy ||
      !event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    const target = event.target;
    if (
      target instanceof Element &&
      !isEmptyPresetSearch(target) &&
      (target.isContentEditable ||
        target.closest('input, textarea, select, [role="textbox"]'))
    )
      return;
    const mode = context.mode();
    if (mode?.id !== 'select' || !context.editable() || context.inIntro()) return;
    // Resolve the current selection/graph at keypress time, not when the menu
    // was opened: undo, selection changes and partial-way ranges must work too.
    const operation = createOperation(mode.selectedIDs().slice());
    if (!operation.available()) {
      // Say why, like iD does for its own unavailable operations, except while
      // typing into the preset search (a capital S is just a letter there).
      if (!isEmptyPresetSearch(target)) {
        context
          .ui()
          .flash.duration(4000)
          .iconName('#iD-operation-slide')
          .iconClass('operation disabled strava-slide-error')
          .label(label('Slide works on a line, or on two or more points of one line.'))();
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (operation.disabled()) {
      // Same refusal style as iD's own operations (behavior/operation.js).
      context
        .ui()
        .flash.duration(4000)
        .iconName('#iD-operation-slide')
        .iconClass('operation disabled strava-slide-error')
        .label(label(operation.tooltip()))();
      return;
    }
    context.ui().closeEditMenu();
    return operation();
  }

  // Drawing along the heatmap (draw.js): the Heatmap button next to Point,
  // Line and Area (or 4) draws a new line, and "Continue along heatmap" in
  // the context menu (or Shift+A) continues the selected end of one.
  const flash = (message, disabled = false) =>
    context
      .ui()
      .flash.duration(disabled ? 4000 : 3000)
      .iconName('#iD-operation-slide')
      .iconClass(disabled ? 'operation disabled strava-slide-error' : 'operation')
      .label(label(message))();

  // The button sits in iD's Point/Line/Area group, which iD only fills with
  // its own buttons (its toolbar would choke on an item it did not create).
  // iD can rebuild the toolbar, so it is added again when missing.
  function showHeatmapButton() {
    const group = context
      .container()
      .node()
      .querySelector('.top-toolbar .toolbar-item.old-modes .joined');
    if (!group) return;
    let button = group.querySelector('.strava-draw-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'bar-button strava-draw-button';
      button.innerHTML =
        '<svg class="icon"><use href="#iD-operation-slide"></use></svg><span class="label">Heatmap</span>';
      button.addEventListener('click', drawAlongHeatmap);
      group.append(button);
      // iD's Line button, pressed while the Heatmap one waits for its first
      // click, would see its own mode id ('add-line') and stop instead.
      group.addEventListener(
        'click',
        (event) => {
          const line = event.target.closest?.('button.add-line');
          if (line && enterIdLine(line)) event.stopPropagation();
        },
        true
      );
      // The same tooltip as iD's own buttons.
      context
        .container()
        .select('.strava-draw-button')
        .call(
          window.iD
            .uiTooltip()
            .placement('bottom')
            .title(() => button.title)
            .keys([drawShortcut])
            .scrollContainer(context.container().select('.top-toolbar'))
        );
    }
    const active = context.mode()?.button === 'heatmap';
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    // Keep this tool discoverable when its prerequisite is missing, and say
    // what to do in its tooltip. Like iD's other drawing buttons, it is also
    // unavailable while OSM data is hidden.
    const unavailable = !context.editable()
      ? 'Zoom in and make sure OSM data is visible.'
      : drawUnavailable();
    const disabled = Boolean(unavailable);
    button.classList.toggle('disabled', disabled);
    button.setAttribute('aria-disabled', String(disabled));
    button.title = unavailable || 'Draw a line along the Strava heatmap.';
    button.setAttribute(
      'aria-label',
      disabled
        ? `Heatmap drawing unavailable. ${unavailable}`
        : 'Draw a line along the Strava heatmap.'
    );
  }

  // iD's Line mode, from its button, when the Heatmap button's waits for its
  // first click. True when entered.
  function enterIdLine(button) {
    const mode = context.mode();
    const line = button?.__data__;
    if (!mode?.stravaSlide || mode.id !== 'add-line' || line?.id !== 'add-line')
      return false;
    context.enter(line);
    return true;
  }

  // Why lines cannot be drawn along the heatmap right now, or false.
  function drawUnavailable() {
    if (!isAuthenticated()) return 'Log into Strava using the extension first.';
    const sources = heatmapSources();
    if (!sources.length) return 'Enable a Strava heatmap overlay first.';
    if (sources[0].offset?.().some((value) => value !== 0))
      return 'Reset the heatmap imagery offset before drawing along it.';
    return false;
  }

  async function drawAlongHeatmap() {
    const mode = context.mode();
    // Pressed again before the first click: stop, like iD's own buttons.
    if (mode?.stravaSlide && mode.id === 'add-line')
      return context.enter(window.iD.modeBrowse(context));
    // From iD's Point, Line or Area before their first click too, as they
    // switch between themselves.
    if (
      !['browse', 'select', 'add-point', 'add-line', 'add-area'].includes(mode?.id) ||
      !context.editable() ||
      context.inIntro()
    )
      return;
    // Like iD's Line button, which does not continue a selected line either.
    const reason = drawUnavailable();
    if (reason) return flash(reason, true);
    if (!(await ensureNotice())) return;
    context.enter(modeSlideAdd(context, drawOptions()));
  }

  const drawOptions = () => ({
    source: heatmapSources()[0],
    notify: (message) => flash(message),
  });

  // The line to continue from the selected end point, as iD's Continue
  // finds it: one vertex, and optionally the line, when it ends several.
  function continueCandidates(ids) {
    const graph = context.graph();
    const entities = ids.map((id) => graph.hasEntity(id));
    const vertices = entities.filter((e) => e?.type === 'node');
    const lines = entities.filter((e) => e?.type === 'way');
    if (vertices.length !== 1 || lines.length > 1) return [];
    if (vertices.length + lines.length !== ids.length) return [];
    return graph
      .parentWays(vertices[0])
      .filter(
        (way) =>
          way.geometry(graph) === 'line' &&
          !way.isClosed() &&
          way.affix(vertices[0].id) &&
          (!lines.length || lines[0] === way)
      )
      .map((way) => ({ way, prefix: way.affix(vertices[0].id) === 'prefix' }));
  }

  // "Continue along heatmap" in the context menu, next to iD's Continue.
  function createContinueOperation(ids) {
    const operation = async () => {
      if (operation.disabled()) return;
      if (!(await ensureNotice())) return;
      if (operation.disabled()) return;
      const [{ way, prefix }] = continueCandidates(ids);
      context.enter(
        modeSlideDraw(context, { ...drawOptions(), wayID: way.id, isNew: false, prefix })
      );
    };
    operation.id = 'continue-heatmap';
    operation.icon = () => '#iD-operation-slide';
    operation.keys = [continueShortcut];
    operation.title = label('Continue along heatmap');
    operation.annotation = () => 'Continue a line along Strava heatmap';
    operation.available = () => continueCandidates(ids).length > 0;
    operation.disabled = () => {
      if (context.inIntro() || !context.editable())
        return 'Drawing along the heatmap is unavailable outside normal editing mode.';
      if (continueCandidates(ids).length > 1)
        return 'Several lines end here: select the line to continue too.';
      return drawUnavailable();
    };
    operation.tooltip = () =>
      operation.disabled() || 'Continue this line along the Strava heatmap.';
    return operation;
  }

  function continueKeypress(event) {
    if (event.defaultPrevented || event.repeat || event.isComposing) return;
    const mode = context.mode();
    if (mode?.id !== 'select') return;
    event.preventDefault();
    const operation = createContinueOperation(mode.selectedIDs().slice());
    if (!operation.available())
      return flash(
        'Select the end point of a line to continue it along the heatmap.',
        true
      );
    if (operation.disabled()) return flash(operation.tooltip(), true);
    context.ui().closeEditMenu();
    operation();
  }

  // Key 2 (iD's Line) in the same case, before iD's own binding sees it.
  function lineKeypress(event) {
    const button = context
      .container()
      .node()
      .querySelector('.top-toolbar .toolbar-item.old-modes button.add-line');
    if (!context.editable() || !enterIdLine(button)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function drawKeypress(event) {
    if (event.defaultPrevented || event.repeat || event.isComposing) return;
    const target = event.target;
    if (
      target instanceof Element &&
      (target.isContentEditable ||
        target.closest('input, textarea, select, [role="textbox"]'))
    )
      return;
    event.preventDefault();
    drawAlongHeatmap();
  }

  // When iD's drag of a point ends, slide lines drawn along the heatmap
  // through it again.
  const enter = context.enter;
  let dragStart = null;
  context.enter = (next) => {
    const current = context.mode();
    if (next?.id === 'drag-node') dragStart = context.graph();
    else if (current?.id === 'drag-node' && dragStart) {
      const before = dragStart;
      dragStart = null;
      const nodeID = current.selectedIDs()[0];
      enter(next);
      const node = nodeID && context.hasEntity(nodeID);
      const moved = node && before.hasEntity(nodeID)?.loc.join() !== node.loc.join();
      if (moved && !context.inIntro() && !drawUnavailable())
        reslideAfterDrag(context, nodeID, {
          source: heatmapSources()[0],
          notify: (message) => flash(message, true),
        });
      return;
    }
    return enter(next);
  };

  // iD closes over its bundled operation registry. Extending window.iD alone
  // does not register a new operation. Wrap each select mode's public accessor
  // instead, so the native edit menu positions, renders and invokes Slide.
  const wrapped = new WeakSet();
  // Hook a fresh select mode: bind ⇧S and splice Slide into the operations iD
  // renders in the context menu (just before "Delete", with the line tools).
  function attach() {
    // The context binding gives ⇧S priority over native S (Straighten), while
    // leaving unshifted S untouched. ui.restart() clears bindings and enters
    // browse mode, so rebind on EVERY mode entry, including an already-wrapped
    // select mode, rather than only on first selection.
    context.keybinding().off(shortcut).on(shortcut, keypress);
    context.keybinding().off(drawShortcut).on(drawShortcut, drawKeypress);
    context.keybinding().off(continueShortcut).on(continueShortcut, continueKeypress);
    context.keybinding().off('2', true).on('2', lineKeypress, true);
    showHeatmapButton();
    const mode = context.mode();
    if (mode?.id !== 'select' || !mode.operations || wrapped.has(mode)) return;
    const original = mode.operations;
    mode.operations = function (...args) {
      let operations = original.apply(this, args);
      const continueHeatmap = createContinueOperation(mode.selectedIDs().slice());
      if (
        continueHeatmap.available() &&
        !operations.some((op) => op.id === continueHeatmap.id)
      ) {
        // Just after iD's Continue, or first if iD does not show it.
        const index = operations.findIndex((op) => op.id === 'continue') + 1;
        operations = operations.slice();
        operations.splice(index, 0, continueHeatmap);
      }
      const slide = createOperation(mode.selectedIDs().slice());
      if (!slide.available() || operations.some((op) => op.id === 'slide'))
        return operations;
      // Next to Straighten, its closest relative; iD keeps Copy/Downgrade/Delete
      // grouped last, so fall back to just before Copy.
      const straighten = operations.findIndex((op) => op.id === 'straighten');
      const copy = operations.findIndex((op) => op.id === 'copy');
      const index =
        straighten >= 0 ? straighten + 1 : copy >= 0 ? copy : operations.length;
      const result = operations.slice();
      result.splice(index, 0, slide);
      return result;
    };
    wrapped.add(mode);
  }
  // After drawing a line, iD focuses the empty preset search, and its
  // keybinding ignores keys typed in inputs. Like iD's own undo hack there,
  // treat ⇧S as Slide until something is typed into that search.
  document.addEventListener(
    'keydown',
    (event) => {
      if (isEmptyPresetSearch(event.target) && event.key.toLowerCase() === 's')
        keypress(event);
    },
    true
  );
  context.on('enter.strava-slide', attach);
  // Hiding or showing the OSM data redraws the map without changing mode.
  context.map().on('drawn.strava-heatmap-button', showHeatmapButton);
  document.addEventListener('change', (event) => {
    if (event.target?.matches?.('input[type="checkbox"][name="layers"]'))
      showHeatmapButton();
  });
  attach();
}
