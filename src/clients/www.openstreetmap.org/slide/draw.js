/**
 * Slide drawing (#55), prototype: the Heatmap button (see index.js) draws a
 * new line, or continues the selected end of one, along the heatmap. Each click lands on the middle of the nearest heat (snapToHeat),
 * and the section from the previous click is slid along the heat, so every
 * click is one undo step with its section already fitted. Dragging a point of
 * a new line slides the sections on both sides again (reslideAfterDrag).
 *
 * Clicks on an existing node or way keep iD's snapping. A click with no heat
 * nearby adds nothing (NO_HEAT): this mode follows the heatmap, and iD's Line
 * and Continue draw anywhere else. Built from iD's public pieces (behaviorDraw for clicks and keys,
 * actions, modes): iD's own draw mode cannot be extended, because it keeps a
 * temporary edit that it drops when the line is finished.
 *
 * Not yet: self-intersection checks,
 * choosing between several enabled heatmaps (the first one is followed).
 */
import {
  createHeatmapRaster,
  SLIDE_DEFAULTS,
  slideLineTwice,
  slidePaths,
  snapToHeat,
  longestDarkMeters,
  unproject,
} from './algorithm.js';
import { createSlideAction, getSlideSelection } from './action.js';
import { loadSlideTiles } from './tiles.js';

const ANNOTATION = 'Continued a line along the Strava heatmap.';

// Points placed by a click (or moved by a drag): the sections between them
// are what was slid, so a drag slides again up to the next ones.
const clickPoints = new Set();
// Lines drawn here: only those slide again after a drag.
const drawnWays = new Set();

// Decoded heatmap tiles, kept between clicks and lines (see loadSlideTiles).
const keptTiles = new Map();

// Where a click's time goes, logged to the console after each click:
// { tiles, raster, slide, route } in ms.
let timing = null;
const now = () => performance.now();
function timed(step, started) {
  if (timing) timing[step] = Math.round((timing[step] || 0) + now() - started);
}

// While the pointer rests, the tiles a click there would need start loading,
// so they are usually ready when it clicks (they are kept in keptTiles).
// Errors are left for the click itself to report.
let aheadTimer;
function loadAhead(locations, source, signal) {
  clearTimeout(aheadTimer);
  aheadTimer = setTimeout(() => {
    if (signal.aborted) return;
    loadSlideTiles(locations, source, signal, undefined, keptTiles).catch(() => {});
  }, 250);
}

// Heat raster around these points.
async function heatRaster(locations, source, signal) {
  let started = now();
  const loaded = await loadSlideTiles(locations, source, signal, undefined, keptTiles);
  timed('tiles', started);
  started = now();
  const raster = createHeatmapRaster(loaded.tiles, loaded.zoom, loaded.bounds);
  timed('raster', started);
  return raster;
}

// Other mapped roads and paths near the section: their heat is theirs.
function otherWays(context, graph, locations, wayID) {
  const extent = window.iD
    .geoExtent(
      [Math.min(...locations.map((l) => l[0])), Math.min(...locations.map((l) => l[1]))],
      [Math.max(...locations.map((l) => l[0])), Math.max(...locations.map((l) => l[1]))]
    )
    .padByMeters(SLIDE_DEFAULTS.maxSearchRadiusMeters);
  return (
    context
      .history()
      .intersects(extent)
      .filter(
        (entity) =>
          entity.type === 'way' &&
          entity.id !== wayID &&
          entity.tags.highway &&
          (!entity.tags.tunnel || entity.tags.tunnel === 'no')
      )
      // As in `graph`: a click may have just joined one of them.
      .flatMap((entity) => (graph.hasEntity(entity.id) ? [graph.entity(entity.id)] : []))
      .map((way) =>
        way.nodes.flatMap((id) => (graph.hasEntity(id) ? [graph.entity(id).loc] : []))
      )
  );
}

// How far a click looks for heat: SNAP_PIXELS on screen, so a click that looks
// close to the trail lands on it at any zoom, within the heat loaded around it.
const SNAP_PIXELS = 50;
const SNAP_METERS = [20, 60];
function snapMeters(context, loc) {
  const metersPerPixel =
    (40075016.686 * Math.cos((loc[1] * Math.PI) / 180)) / 2 ** (context.map().zoom() + 8);
  return Math.max(SNAP_METERS[0], Math.min(SNAP_METERS[1], SNAP_PIXELS * metersPerPixel));
}

// Slide searches for the trail only near the straight segment between two
// clicks (SLIDE_DEFAULTS.maxSearchRadiusMeters). When the trail swings out
// further, route along the heat between them instead (slidePaths) and slide
// that route, with a vertex every ROUTE_VERTEX_METERS. Routing searches freely,
// so it may take a brighter trail: it is only the fallback.
const ROUTE_VERTEX_METERS = 15;
const groundMeters = (a, b) =>
  Math.hypot(
    (b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180),
    (b[1] - a[1]) * 110540
  );
async function routeAlongHeat(ends, heat, signal) {
  const [path] = await slidePaths(ends[0], [ends[1]], heat, { signal });
  const line = [ends[0]];
  for (const point of path.points.slice(1, -1)) {
    const loc = unproject(point, heat.zoom);
    if (
      groundMeters(line.at(-1), loc) >= ROUTE_VERTEX_METERS &&
      groundMeters(loc, ends[1]) >= ROUTE_VERTEX_METERS / 2
    )
      line.push(loc);
  }
  line.push(ends[1]);
  return line;
}

// A section crossing more dark ground than this is not following a trail
// (lab, sections between clicks 150 m apart: 2 of 448 slid or routed ones
// over 40 m, at most 63 m; a click across to another trail, hundreds).
const MAX_DARK_METERS = 50;

// The graph with the section of `wayID` between nodes `a` and `b` replaced by
// a slid one: only its two ends stay, the points between are slid anew. Throws
// SLIDE_NO_SIGNAL when there is no heatmap trail between them, or when the
// slid section crosses over MAX_DARK_METERS without heat; null when Slide
// cannot select that section.
async function slideSection(context, graph, wayID, a, b, { source, signal, heat }) {
  const selection = getSlideSelection(graph, [a, b]);
  if (!selection || selection.way.id !== wayID) return null;
  const last = selection.nodes.length - 1;
  // The two ends in the way's order, as Slide expects them.
  const ends = [selection.nodes[0].loc, selection.nodes[last].loc];
  heat ||= await heatRaster(ends, source, signal);
  const slide = (line, raster) =>
    slideLineTwice(line, raster, {
      fixedIndices: [0, line.length - 1],
      otherWays: otherWays(context, graph, line, wayID),
      endsAsJunctions: true,
      signal,
    });
  let line = ends;
  let raster = heat;
  let result;
  let started = now();
  try {
    result = await slide(ends, heat);
    timed('slide', started);
  } catch (error) {
    timed('slide', started);
    if (error.code !== 'SLIDE_NO_SIGNAL') throw error;
    started = now();
    line = await routeAlongHeat(ends, heat, signal);
    timed('route', started);
    raster = await heatRaster(line, source, signal);
    started = now();
    result = await slide(line, raster);
    timed('slide', started);
  }
  const slid = result.map((p) => p.loc);
  if (longestDarkMeters(slid, raster) > MAX_DARK_METERS) {
    const error = new Error('The section crosses ground with no heatmap.');
    error.code = 'SLIDE_NO_SIGNAL';
    throw error;
  }
  // Only the two ends are graph nodes: the selection's first and last. The
  // old points between go, and so do the route's own vertices.
  const records = result.map((p) =>
    p.nodeIndex === 0
      ? p
      : { ...p, nodeIndex: p.nodeIndex === line.length - 1 ? last : null }
  );
  return createSlideAction(
    graph,
    selection,
    records,
    (attrs) => new window.iD.osmNode(attrs)
  )(graph);
}

// Where a section slid again after a drag ends: a click point, an end of the
// line, a tagged node or a junction.
function isAnchor(graph, way, id) {
  const node = graph.entity(id);
  return (
    clickPoints.has(id) ||
    id === way.first() ||
    id === way.last() ||
    Object.keys(node.tags).length > 0 ||
    graph.parentWays(node).length > 1
  );
}

// After iD's drag of `nodeID` (its edit is the last one): on each new line
// drawn along the heatmap through it, slide the sections from the previous to the next anchor again,
// with the dragged point fixed, in the same undo step. Lines already on the
// map are left alone: they change only with Shift+S.
export async function reslideAfterDrag(context, nodeID, { source, notify }) {
  const graph = context.graph();
  const node = graph.hasEntity(nodeID);
  if (!node) return;
  const ways = graph
    .parentWays(node)
    .filter(
      (way) =>
        drawnWays.has(way.id) &&
        way.isNew() &&
        way.geometry(graph) === 'line' &&
        !way.isClosed()
    );
  if (!ways.length) return;
  clickPoints.add(nodeID);
  const signal = new AbortController().signal;
  let next = graph;
  try {
    for (const way of ways) {
      const k = way.nodes.indexOf(nodeID);
      let before = k - 1;
      while (before > 0 && !isAnchor(graph, way, way.nodes[before])) before--;
      let after = k + 1;
      while (after < way.nodes.length - 1 && !isAnchor(graph, way, way.nodes[after]))
        after++;
      for (const other of [way.nodes[before], way.nodes[after]]) {
        if (!other) continue;
        try {
          next =
            (await slideSection(context, next, way.id, other, nodeID, {
              source,
              signal,
            })) || next;
        } catch (error) {
          if (error.code !== 'SLIDE_NO_SIGNAL') throw error;
        }
      }
    }
  } catch (error) {
    console.warn('[StravaHeatmapExt] Slide after a drag:', error);
    return notify(error.message || 'Could not slide the line again.');
  }
  // Into the drag's own edit, if nothing changed meanwhile.
  if (next === graph || context.graph() !== graph) return;
  context.replace(function actionSlideAfterDrag() {
    return next;
  }, context.history().undoAnnotation());
}

const NO_TRAIL =
  'No heatmap trail from the previous point to this click: point not added. Click along the trail, or use Line or Continue (A) off the heatmap.';
const NO_HEAT =
  'No heatmap trail near this click: point not added. Off the heatmap, use Line or Continue (A).';

// Waits for a new line's first click, like iD's Line button (behaviorAddWay:
// on empty ground, on a way or on a node), then draws it with modeSlideDraw.
// On empty ground the first point goes onto the heat, and with no heat near
// the click no line starts.
export function modeSlideAdd(context, { source, notify }) {
  const iD = window.iD;
  const mode = { id: 'add-line', button: 'heatmap', stravaSlide: true };
  const controller = new AbortController();
  let starting = false;
  function start(...actions) {
    const way = new iD.osmWay({});
    context.perform(iD.actionAddEntity(way), ...actions.map((action) => action(way)));
    context.enter(modeSlideDraw(context, { wayID: way.id, isNew: true, source, notify }));
  }
  const behavior = iD
    .behaviorAddWay(context)
    .on('start', async (loc) => {
      if (starting) return;
      starting = true;
      timing = {};
      const started = now();
      try {
        const heat = await heatRaster([loc], source, controller.signal);
        const snapped = snapToHeat(loc, heat, snapMeters(context, loc));
        if (controller.signal.aborted) return;
        if (!snapped) return notify(NO_HEAT);
        const node = new iD.osmNode({ loc: snapped });
        start(
          () => iD.actionAddEntity(node),
          (way) => iD.actionAddVertex(way.id, node.id)
        );
      } catch (error) {
        if (error.name !== 'AbortError')
          notify(error.message || 'Could not load the heatmap here.');
      } finally {
        console.info('[StravaHeatmapExt] Heatmap drawing first click (ms):', {
          total: Math.round(now() - started),
          ...timing,
        });
        timing = null;
        starting = false;
      }
    })
    .on('startFromWay', (loc, edge) => {
      const node = new iD.osmNode({ loc });
      start(
        () => iD.actionAddEntity(node),
        (way) => iD.actionAddVertex(way.id, node.id),
        () => iD.actionAddMidpoint({ loc, edge }, node)
      );
    })
    .on('startFromNode', (node) => start((way) => iD.actionAddVertex(way.id, node.id)));
  const ahead = (event) =>
    loadAhead(
      [context.projection.invert(context.map().mouse(event))],
      source,
      controller.signal
    );
  mode.enter = () => {
    context.install(behavior);
    context.surface().on('pointermove.strava-slide-add', ahead);
  };
  mode.exit = () => {
    controller.abort();
    context.surface().on('pointermove.strava-slide-add', null);
    context.uninstall(behavior);
  };
  return mode;
}

// Draws `wayID` along the heatmap: `isNew` (modeSlideAdd just created it with
// its first node), or continued at its first node (`prefix`) or last.
// `source`: the heatmap overlay to follow. `notify(message)`: a short flash.
export function modeSlideDraw(context, { wayID, isNew, prefix, source, notify }) {
  const iD = window.iD;
  const mode = { id: 'draw-line', button: 'heatmap', wayID, isContinuing: !isNew };
  mode.stravaSlide = true;
  drawnWays.add(wayID);
  const startGraph = context.graph();
  const controller = new AbortController();
  const signal = controller.signal;
  let active = false;
  // Clicks wait here while the previous one is still loading tiles or sliding.
  const queue = [];
  let running = false;

  const behavior = iD
    .behaviorDraw(context)
    .on('click', (loc) => enqueue({ loc }))
    .on('clickWay', (loc, edge) => enqueue({ loc, edge }))
    .on('clickNode', (node) => enqueue({ node }))
    .on('undo', () => context.undo())
    .on('cancel', cancel)
    .on('finish', finish);

  // The click being worked on: with those waiting in `queue`, marked on the
  // map until its point is added (or refused), so a click shows at once.
  let current = null;

  function enqueue(click) {
    queue.push(click);
    drawPreview();
    if (!running) run();
  }

  async function run() {
    running = true;
    try {
      while (queue.length && active) {
        current = queue.shift();
        timing = {};
        const started = now();
        try {
          await add(current);
        } finally {
          console.info('[StravaHeatmapExt] Heatmap drawing click (ms):', {
            total: Math.round(now() - started),
            ...timing,
          });
          timing = null;
          current = null;
          drawPreview();
        }
      }
    } catch (error) {
      queue.length = 0;
      if (error.name !== 'AbortError') {
        console.warn('[StravaHeatmapExt] Slide drawing failed:', error);
        notify(error.message || 'Slide drawing failed.');
      }
    } finally {
      running = false;
    }
  }

  // The end being drawn from.
  const end = (way) => (prefix ? way.first() : way.last());

  // The pending segment from that end to the pointer. iD draws it as a
  // temporary node of the way; here it is only drawn on the map, so each
  // click still starts from the edit it was made on.
  let pointer = null;
  function drawPreview() {
    const layer = context.surface().select('.data-layer.osm');
    if (layer.empty()) return;
    let group = layer.select('.strava-draw-preview');
    if (group.empty())
      group = layer.insert('g', '.layer-osm.points').attr('class', 'strava-draw-preview');
    const way = active && context.hasEntity(wayID);
    const from = way && context.hasEntity(end(way));
    const ends = from && pointer ? [[from.loc, pointer].map(context.projection)] : [];
    const line = group.selectAll('line').data(ends);
    line.exit().remove();
    line
      .enter()
      .append('line')
      .merge(line)
      .attr('x1', (d) => d[0][0])
      .attr('y1', (d) => d[0][1])
      .attr('x2', (d) => d[1][0])
      .attr('y2', (d) => d[1][1]);
    const waiting = active ? [current, ...queue].filter(Boolean) : [];
    const marks = group
      .selectAll('circle')
      .data(waiting.map((click) => context.projection(click.node?.loc || click.loc)));
    marks.exit().remove();
    marks
      .enter()
      .append('circle')
      .attr('r', 5)
      .merge(marks)
      .attr('cx', (d) => d[0])
      .attr('cy', (d) => d[1]);
  }
  function movePreview(event) {
    pointer = context.projection.invert(context.map().mouse(event));
    drawPreview();
    const way = context.hasEntity(wayID);
    const from = way && context.hasEntity(end(way));
    if (from) loadAhead([from.loc, pointer], source, signal);
  }

  async function add(click) {
    const graph = context.graph();
    const way = graph.hasEntity(wayID);
    if (!way) return exitTo(iD.modeBrowse(context));
    // Clicking the point drawn from again finishes the line, as in iD.
    if (click.node?.id === end(way)) return finish();
    const previous = graph.entity(end(way));
    let loc = click.node?.loc || click.loc;
    let heat;
    if (!click.node && !click.edge) {
      heat = await heatRaster([previous.loc, loc], source, signal);
      const snapped = snapToHeat(loc, heat, snapMeters(context, loc));
      if (!snapped) return notify(NO_HEAT);
      loc = snapped;
    }
    if (!active || context.graph() !== graph) return;

    // The new vertex, as iD's own drawing adds it.
    const actions = [];
    let node = click.node;
    if (!node) {
      node = new iD.osmNode({ loc });
      actions.push(iD.actionAddEntity(node));
      if (click.edge) actions.push(iD.actionAddMidpoint({ loc, edge: click.edge }, node));
    }
    // Closing the line on itself: no section to slide (it would be the whole way).
    const closing = way.nodes.includes(node.id);
    actions.push(iD.actionAddVertex(wayID, node.id, prefix ? 0 : undefined));
    const after = actions.reduce((g, action) => action(g), graph);

    // Slide the section from the previous click, in the same undo step. With
    // no trail to follow, the click adds nothing, as off the heat.
    let final = after;
    if (!closing) {
      try {
        final =
          (await slideSection(context, after, wayID, previous.id, node.id, {
            source,
            signal,
            heat,
          })) || after;
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        if (error.code !== 'SLIDE_NO_SIGNAL') {
          console.warn('[StravaHeatmapExt] Slide drawing:', error);
          return notify(error.message || NO_TRAIL);
        }
        return notify(NO_TRAIL);
      }
    }
    // One undo step per click. Everything was computed from `graph`: apply it
    // only if nothing changed meanwhile.
    if (!active || context.graph() !== graph) return;
    clickPoints.add(previous.id).add(node.id);
    context.perform(function actionSlideDraw() {
      return final;
    }, ANNOTATION);
    if (closing) finish();
  }

  function exitTo(next) {
    active = false;
    context.enter(next);
  }

  // Double-click zooms again once drawing is over, as after iD's drawing.
  const zoomLater = () =>
    window.setTimeout(() => context.map().dblclickZoomEnable(true), 1000);

  function finish() {
    const way = context.hasEntity(wayID);
    if (!way || way.isDegenerate()) return cancel();
    exitTo(iD.modeSelect(context, [wayID]).newFeature(isNew));
  }

  // Back to before drawing: a new line goes entirely, with the edit that
  // started it.
  function cancel() {
    active = false;
    context.pauseChangeDispatch();
    if (isNew) while (context.hasEntity(wayID)) context.pop();
    else while (context.graph() !== startGraph) context.pop();
    context.resumeChangeDispatch();
    context.enter(iD.modeBrowse(context));
  }

  // Undo past the first point removes a new line; undo past the first click of
  // a continued line returns to it.
  function undone() {
    if (!context.hasEntity(wayID)) exitTo(iD.modeBrowse(context));
    else if (context.graph() === startGraph && !isNew)
      exitTo(iD.modeSelect(context, [wayID]));
  }

  mode.enter = () => {
    active = true;
    context.map().dblclickZoomEnable(false);
    context.install(behavior);
    context.history().on('undone.strava-slide-draw', undone);
    context.surface().on('pointermove.strava-slide-draw', movePreview);
    context.map().on('drawn.strava-slide-draw', drawPreview);
  };

  mode.exit = () => {
    active = false;
    controller.abort();
    queue.length = 0;
    context.uninstall(behavior);
    context.history().on('undone.strava-slide-draw', null);
    context.surface().on('pointermove.strava-slide-draw', null);
    context.map().on('drawn.strava-slide-draw', null);
    drawPreview();
    zoomLater();
  };

  mode.selectedIDs = () => [wayID];
  mode.activeID = () => [];

  return mode;
}
