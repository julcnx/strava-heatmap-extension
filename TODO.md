# TODO

What's next, in order. Update it whenever something is done, added or postponed.

## 0.16.0: released 2026-12-01, live on both stores

Branch `v0.16.0` (renamed from `v0.15.5`, never released), code complete.

Before:

- [x] Retest in Chrome and Firefox, after the layer names lost their emoji: swatches in iD's overlay list, layers still ticked, Shift + H and Shift + Q, the new icon (toolbar, logged out in gray, notifications), names in the Strava Slide dropdown, gpx.studio layers
- [x] `images/screenshot1.png` (was screenshot2): new icon, version number removed so it stays current
- [x] Check #43 for 0.15.4 reports: none as of 2026-12-01, no new issues either

Release (see CLAUDE.md):

- [x] Set the date in `CHANGELOG.md`
- [x] `npm test` and `npm run slide-lab:check` (South Fork Valley still needs too many tiles, as in 0.15.4)
- [x] `npm run build`
- [x] Push `master` and `v0.16.0`
- [x] Upload both zips, and the three screenshots in `images/`, to the Chrome and Firefox stores
- [x] Paste the descriptions in `store/` into the store listings, and the `manifest.json` description into the Firefox summary
- [x] Once live: closed #32, noted 0.16.0 on #50 (already closed by rene78); Slide unchanged, nothing on #43

## 0.16.1: released 2026-12-04, published on both stores

- [x] Color picker button toggles the list (#56, PR #57 by tjasz merged into `v0.16.1`)
- [x] `npm test`, date in `CHANGELOG.md`, `npm run build`, push `master` and `v0.16.1`
- [x] Upload both zips to the Chrome and Firefox stores (descriptions and screenshots unchanged)
- [x] Thanked tjasz on #56 (GitHub closed it when `master` got the fix)

## Next versions

Next: 0.17.0, with #55 (#54 closed). Branch `v0.17.0` started 2026-12-08 (version bump and CHANGELOG entry done).

1. [x] More palettes (#54): closed 2026-12-08, not planned. Compared on OSM Carto and imagery: `_light` ramps lose faint tracks on light maps (except Purple and Contrast), and `weekly_rainbow` is nearly transparent below intensity 20 on global tiles. If light maps ever need it, try a manual `highcontrast_light` color
2. [x] `slide-lab:check` with junctions moving, as in iD: done 2026-12-08, it also records iD refusals (none). Snapshots re-accepted, 28 ways changed
3. [ ] Slide drawing mode (#55): a separate mode with its own shortcut, where each click routes along the heat from the previous click. iD's normal drawing stays untouched
   - [ ] Lab first: a "clicks only" case (few rough clicks per lab way), routed between clicks with `slidePaths()` from tjasz's fork (one shortest-path search on Slide's tracking surface). Judge the lines before any iD work
     - 2026-12-08: `npm run slide-lab -- --clicks [ids]` (clicks every 150 m, raw routes, images in `.slide-lab/clicks/`). Follows heat well, tight switchbacks included; fails only where the drawn line has no heat. Open: raw pixel stair-steps (~0.5 points/m), unsnapped first click leaves a stub, a section's end can cross ~50 m of dark ground (556809921), prefers a bright road over a faint drawn link (1568166643 end)
     - Decided 2026-12-08: snap each click to the middle of the nearest heat (20 m), then Slide the section from the previous click (`--clicks=slide`, the user's idea). Routing (`--clicks`, `--clicks=both`) stays in the lab: it follows switchbacks between clicks but can jump to a brighter trail; mappers click at switchbacks anyway
     - A click with no heat within 20 m is still added, as clicked, with a straight section and a short note (a click that does nothing looks broken; trails with no heat exist)
     - `--clicks=steps`: click by click gives the same line as the whole line at once (15 ways identical), except no-heat sections, which go straight (Slide throws for a two-point line, catch `SLIDE_NO_SIGNAL`)
     - Masking fixed 2026-12-08 (opt-in `endsAsJunctions`, Shift + S unchanged): other ways ending within 10 m of the new line count as junctions; clicks on another way's vertex stay (iD snapping). Straight sections on the lab 79 → 49, roads 77603052, 99288154, 360893038: 10, 8, 4 → 2, 4, 0, no jumps onto side streets. Rest: no heat, or masking left (99288154: 0 without masking). Speed: up to 1.1 s per click in the lab because the raster covers the whole way; iD should load tiles for the section only
   - [ ] Shortcuts: no corridor, so a route can jump to a brighter parallel band or cut a switchback. Limit the search to an area around the two clicks
   - [ ] Run Slide's band-centre and smoothing passes on each routed section
   - [ ] Clicks: on an existing node or way, keep iD's snapping. On empty ground, move to the nearest heat within a limit, so a click off the trail doesn't block the route
   - [ ] iD prototype, built from `window.iD` (`modeDrawLine`, `behaviorDraw`, actions), all available through `id.js`. Routed points go before iD's temporary drawing node; closing and finishing the line must keep working
     - 2026-12-08: `slide/draw.js`. User asked for a remembered toggle instead of a separate mode, to continue lines: Shift + D turns "draw along the heatmap" on or off (localStorage, orange mark under the Line button); while on, `context.enter` hands iD's draw-line mode (new line or Continue, either end) to draw.js's own mode on `behaviorDraw`. Each click one precomputed graph, clicks queued while one slides, a new line's first point snapped with the second click. 2026-12-09, user's screenshot: a section whose trail swings beyond Slide's 80 m corridor was drawn straight; now routed along the heat with `slidePaths()` (vertex every 15 m) and slid, only when Slide finds nothing (lab `--clicks=steps`: straight sections 49 → 12, 49 routed, checked 897542732 and 765245726). Dragging a point of a new (unsaved) line slides the sections to the previous and next anchor again (click points, ends, tagged nodes, junctions), dragged point fixed, inside the drag's own edit; lines already on the map left alone. 2026-12-09 user feedback: first point now snapped at once (in iD's start edit; cancel pops until the way is gone), snap radius 50 screen pixels (20 to 60 m; lab, clicks 15–45 m off: 25 px 61% on trail, 22% no heat; 50 px 78%, 2%; a lower heat threshold did not help), Heatmap toggle button in iD's Point/Line/Area group (orange when on, starts a line when turned on), other ways taken from the edited graph so a line ending on another line sees the junction. Then, user's choice: a separate Heatmap button instead of the remembered toggle (iD's Line and Continue stay normal): Heatmap or Shift + D starts a new line along the heatmap, or with a line's end vertex selected continues that line; active (iD's own blue, user 2026-12-09) only while drawing; drag re-slide only for lines drawn this way. Then (user's choice): button and 4 only start new lines; "Continue along heatmap" in the context menu after iD's Continue, on Shift + A; Shift + D dropped. 2026-12-09, user's screenshot (faint trail, clicks kept off it): the click snap needed heat ≥ 0.12, too bright for trails few people use; now half the brightest heat within reach (0.03 to 0.12): lab with heat ×0.2, placed as clicked 33% → 3%, normal heat unchanged. Not tried in iD yet. Pending segment to the pointer drawn as an SVG line on the map (2026-12-09, user). Missing: self-intersection checks, a choice between several enabled heatmaps (the first is followed). Store descriptions and README not updated until it works
   - [ ] Tiles take time: one undo step per click, routed points included. Queue clicks made before the route is ready, or show a dashed preview until it is
   - [ ] New lines only: existing ways change only with Shift + S
4. [ ] Slide: when a line is too long, slide the part in view, up to the 16 tiles, and say so
5. [ ] Tests for the popup, the icon menu and the overlay list
6. [ ] Slide: rough new lines. Points off the trail block the sections on both sides; ignoring them works but draws wrong lines, so it needs a single-heat check, and only for lines not uploaded yet. The drawing mode (item 3) may replace it
7. [ ] gpx.studio: send the palette swatches as icons, if gpxstudio/gpx.studio#411 is accepted (a PR was offered)
8. [ ] Personal heatmap (#53). tjasz suggested Weekly layers too (Premium, no athlete id needed, but coarse for OSM); answered 2026-12-08: Weekly layers left out for now (coarse for OSM), Personal layers after 0.17.0

## Small things

- [ ] Slide: one Flattop Sunnyside tip (way 332538430) bulges towards the shoulder of the bend
- [ ] Slide: Hunter Pass (way 1192973305) is slightly worse than in 0.15.4 beta.1
- [ ] Slide lab: South Fork Valley (way 239468111) needs too many tiles, let the lab slide a section
- [ ] Slide: way 450064350 makes a sharp V where its junction slides ~5 m up the fork, then a long straight chord
- [ ] Slide: way 311504885's free end moves ~10 m and the line ends in a hook through faint heat (pinned, it went straight)
- [ ] Login notification may not clear if Chrome stops the background worker (not reproduced)
