/**
 * Slide drawing mode (#55), prototype: draw a new line along the Strava
 * heatmap. Each click lands on the middle of the nearest heat (snapToHeat),
 * and the section from the previous click is slid along the heat, so every
 * click is one undo step with its section already fitted.
 *
 * Clicks on an existing node or way keep iD's snapping. A click with no heat
 * nearby is placed as clicked, with a straight section, like iD's normal
 * drawing. iD's own line drawing is untouched: this is a separate mode, built
 * from iD's public pieces (behaviorDraw for clicks and keys, actions, modes).
 *
 * Not yet: a preview line following the pointer, self-intersection checks,
 * choosing between several enabled heatmaps (the first one is followed).
 */
import {
  createHeatmapRaster,
  SLIDE_DEFAULTS,
  slideLineTwice,
  snapToHeat,
} from './algorithm.js';
import { createSlideAction, getSlideSelection } from './action.js';
import { loadSlideTiles } from './tiles.js';

const START = 'Started a line along the Strava heatmap.';
const CONTINUE = 'Continued a line along the Strava heatmap.';

// `source`: the heatmap overlay to follow. `notify(message)`: a short flash.
export function modeSlideDraw(context, source, notify) {
  const iD = window.iD;
  const mode = { id: 'draw-line', button: 'line' };
  const startGraph = context.graph();
  const controller = new AbortController();
  let wayID = null;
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

  function enqueue(click) {
    queue.push(click);
    if (!running) run();
  }

  async function run() {
    running = true;
    try {
      while (queue.length && active) await add(queue.shift());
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

  // Heat raster around these points.
  async function raster(locations) {
    const loaded = await loadSlideTiles(locations, source, controller.signal);
    return createHeatmapRaster(loaded.tiles, loaded.zoom, loaded.bounds);
  }

  // Other mapped roads and paths near the section: their heat is theirs.
  function otherWays(graph, locations) {
    const extent = iD
      .geoExtent(
        [
          Math.min(...locations.map((l) => l[0])),
          Math.min(...locations.map((l) => l[1])),
        ],
        [Math.max(...locations.map((l) => l[0])), Math.max(...locations.map((l) => l[1]))]
      )
      .padByMeters(SLIDE_DEFAULTS.maxSearchRadiusMeters);
    return context
      .history()
      .intersects(extent)
      .filter(
        (entity) =>
          entity.type === 'way' &&
          entity.id !== wayID &&
          entity.tags.highway &&
          (!entity.tags.tunnel || entity.tags.tunnel === 'no')
      )
      .map((way) =>
        way.nodes.flatMap((id) => (graph.hasEntity(id) ? [graph.entity(id).loc] : []))
      );
  }

  async function add(click) {
    const graph = context.graph();
    const way = wayID && graph.hasEntity(wayID);
    if (wayID && !way) return exitTo(iD.modeBrowse(context));
    // Clicking the last point again finishes the line, as in iD.
    if (way && click.node?.id === way.last()) return finish();
    const previous = way && graph.entity(way.last());
    let loc = click.node?.loc || click.loc;
    let heat;
    let noHeat = false;
    if (!click.node && !click.edge) {
      heat = await raster(previous ? [previous.loc, loc] : [loc]);
      const snapped = snapToHeat(loc, heat);
      if (snapped) loc = snapped;
      else {
        noHeat = true;
        notify('No heatmap here: point placed as clicked.');
      }
    }
    if (!active || context.graph() !== graph) return;

    // The new vertex, as iD's own drawing adds it.
    const actions = [];
    let node = click.node;
    let newWay;
    if (!way) {
      newWay = new iD.osmWay({});
      actions.push(iD.actionAddEntity(newWay));
    }
    const id = wayID || newWay.id;
    if (!node) {
      node = new iD.osmNode({ loc });
      actions.push(iD.actionAddEntity(node));
      if (click.edge) actions.push(iD.actionAddMidpoint({ loc, edge: click.edge }, node));
    }
    actions.push(iD.actionAddVertex(id, node.id));
    const after = actions.reduce((g, action) => action(g), graph);
    if (!way) {
      wayID = id;
      return commit(graph, after, START);
    }

    // Slide the section from the previous click, in the same undo step.
    let final = after;
    const selection = getSlideSelection(after, [previous.id, node.id]);
    if (selection) {
      try {
        heat ||= await raster([previous.loc, loc]);
        const result = await slideLineTwice([previous.loc, loc], heat, {
          fixedIndices: [0, 1],
          otherWays: otherWays(graph, [previous.loc, loc]),
          endsAsJunctions: true,
          signal: controller.signal,
        });
        final = createSlideAction(
          after,
          selection,
          result,
          (attrs) => new iD.osmNode(attrs)
        )(after);
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        if (error.code !== 'SLIDE_NO_SIGNAL')
          console.warn('[StravaHeatmapExt] Slide drawing:', error);
        if (!noHeat) notify('No heatmap trail between these points: drawn straight.');
      }
    }
    commit(graph, final, CONTINUE);
  }

  // One undo step per click. The graphs were computed from `graph`: apply them
  // only if nothing changed meanwhile.
  function commit(graph, next, annotation) {
    if (!active || context.graph() !== graph) return;
    context.perform(function actionSlideDraw() {
      return next;
    }, annotation);
  }

  function exitTo(next) {
    active = false;
    context.enter(next);
  }

  function finish() {
    const way = wayID && context.hasEntity(wayID);
    if (!way || way.isDegenerate()) return cancel();
    exitTo(iD.modeSelect(context, [wayID]).newFeature(true));
  }

  function cancel() {
    active = false;
    context.pauseChangeDispatch();
    while (context.graph() !== startGraph) context.pop();
    context.resumeChangeDispatch();
    context.enter(iD.modeBrowse(context));
  }

  // Undo past the first click: nothing is left to draw on.
  function undone() {
    if (wayID && !context.hasEntity(wayID)) exitTo(iD.modeBrowse(context));
  }

  mode.enter = () => {
    active = true;
    context.install(behavior);
    context.history().on('undone.strava-slide-draw', undone);
  };

  mode.exit = () => {
    active = false;
    controller.abort();
    queue.length = 0;
    context.uninstall(behavior);
    context.history().on('undone.strava-slide-draw', null);
  };

  mode.selectedIDs = () => (wayID ? [wayID] : []);
  mode.activeID = () => [];

  return mode;
}
