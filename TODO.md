# TODO

What's next, in order. Update it whenever something is done, added or postponed.

## 0.17.0: released 2026-12-18 (drawing along the heatmap, #55)

- [x] No beta feedback on #55 or #43 since beta.1 (checked 2026-12-18)
- [x] Date in `CHANGELOG.md`, `npm test`, `npm run slide-lab:check` (only South Fork Valley, too many tiles, as before), `npm run build`, push `master` and `v0.17.0`
- [ ] Upload both zips to the Chrome and Firefox stores
- [ ] Paste the descriptions in `store/` into the store listings (changed for drawing), and the new `manifest.json` description into the Firefox summary
- [ ] Once live: announce on #43 and #55; close #55 (later items stay in item 3 below)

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
3. [ ] Drawing along the heatmap (#55), `slide/draw.js`: built 2026-12-08/09, being tested in iD by the user. README, store descriptions, manifest summary and shortcuts list updated 2026-12-09
   - How it works: Heatmap button next to Point/Line/Area (key 4) starts a new line; "Continue along heatmap" in a line end's context menu (Shift + A) continues one. Each click snaps to the middle of the nearest heat within 50 screen pixels (20 to 60 m, first click included; threshold half the brightest heat within reach, 0.03 to 0.12), then Slide runs on the section from the previous click (endsAsJunctions, so other ways ending on it count as junctions). When Slide finds nothing (trail beyond its 80 m corridor), it routes with tjasz's `slidePaths()` (vertex every 15 m) and slides that. No heat near a click: no point, a message (user 2026-12-11: the mode is for following the heat, Line and Continue draw elsewhere; first click included, so no line starts; clicks on existing features need no heat under them). 2026-12-11, user's screenshot: a click on another trail got a straight segment (the route crossed ~500 m of dark ground, Slide left it as drawn); now a section whose slid line crosses over 50 m with no heat (`longestDarkMeters`) adds no point either. Lab, sections between clicks 150 m apart: slid 2/410 over 40 m (max 63 m), routed 0/38, the 12 with no trail 9 over 40 m. Shift + S unchanged (user: keep it so; snapshots match). 2026-12-11, latency: decoded tiles kept between clicks (32, `keep` option of loadSlideTiles, drawing only), clicks being worked on marked at once, timings per click logged to the console (tiles, raster, slide, route): waiting for the user's numbers. User's numbers: tiles 400–775 ms in a new area, 0 after; slide 100–400 ms, 600–1500 ms when routed (routing itself 30–95 ms). Then tiles loaded ahead around the pointer (in-flight requests shared). Route vertex spacing 15/30/45 m: same time in the lab (~330 ms median), so kept at 15. Profile: maskOtherWays 25%, trackingSurface 15%, blur 11%, bandDepth 10%. Postponed by the user ("later"): speed up maskOtherWays (same output, snapshots), or Slide in a Web Worker; and two "entity undefined not found" errors from iD's sidebar seen while testing, cause unknown (ask when they appear) One undo step per click (final graph precomputed, applied only if the graph is unchanged), clicks queued. Dragging a point of a new line drawn this way slides both sides again in the drag's edit. Pending segment drawn as an SVG line. Switching with Point/Line/Area before the first click works both ways
   - Decisions (user): snap each click, then Slide (not routing first); a separate button, not a remembered toggle; iD's Line and Continue stay normal; existing lines change only with Shift + S
   - Lab (`npm run slide-lab -- --clicks=steps`): click by click equals the whole line, except no-heat sections; straight sections 79 → 49 (junction masking) → 12 (routing fallback). Click snap, clicks 15–45 m off: 78% on trail, 1% no heat, 20% onto other heat; with heat ×0.2, placed as clicked 33% → 3%
   - [x] User testing of the last changes: Shift + A / context menu, faint-trail snap, pending segment, mode switching: done 2026-12-15
   - [x] User testing of intersections: click onto an existing path (junction made, line follows the trail into it, the other way keeps its shape), cross a road between clicks (no node added; iD's crossing-ways warning and its Connect fix), start or end on an existing node, cross the line being drawn (no self-intersection check yet): done 2026-12-15. No beta.2 (user): tiles loaded ahead ship with the release on 2026-12-18
   - [x] Demo video for the drawing section of the README (the Slide video stays: Shift + S is unchanged): added 2026-12-14, new Heatmap line and continuing an existing one
   - Later: a choice between several enabled heatmaps (the first is followed); self-intersection checks; clicks snapping onto a nearer other trail (20%); the pending segment shows the straight line, not the snapped route; drag re-slide forgotten on reload
4. [ ] Slide: when a line is too long, slide the part in view, up to the 16 tiles, and say so
5. [x] Tests for the popup, the icon menu and the overlay list: done 2026-12-11 (`tests/settings.test.mjs`, `context-menu.test.mjs`, `overlays.test.mjs`, on hand-made fakes in `tests/fakes.mjs`, no new dependency). Each test checked against a deliberate break of what it covers
6. [x] Slide: rough new lines: closed 2026-12-11 (user), the drawing mode (item 3) covers new lines and Shift + S stays unchanged. Was: points off the trail block the sections on both sides; ignoring them draws wrong lines without a single-heat check
7. [ ] gpx.studio: send the palette swatches as icons, if gpxstudio/gpx.studio#411 is accepted (a PR was offered)
8. [ ] Personal heatmap (#53). tjasz suggested Weekly layers too (Premium, no athlete id needed, but coarse for OSM); answered 2026-12-08: Weekly layers left out for now (coarse for OSM), Personal layers after 0.17.0
9. [ ] Ride with GPS (#58): overlays through their Browser Extension Map API, which they made for this extension. Same raster-dem + color-relief as gpx.studio; make the site opt-in so existing users get no permission prompt. After 0.17.0. William (Ride with GPS) wrote ~100 lines of support, code not found yet: ask Roman for the link
10. [ ] Opacity slider per layer (#59), suggested by Roman: popup slider, `color-relief-opacity` on MapLibre sites, iD needs a way to match tiles to their layer in CSS

## Small things

- [ ] Slide: one Flattop Sunnyside tip (way 332538430) bulges towards the shoulder of the bend
- [ ] Slide: Hunter Pass (way 1192973305) is slightly worse than in 0.15.4 beta.1
- [ ] Slide lab: South Fork Valley (way 239468111) needs too many tiles, let the lab slide a section
- [ ] Slide: way 450064350 makes a sharp V where its junction slides ~5 m up the fork, then a long straight chord
- [ ] Slide: way 311504885's free end moves ~10 m and the line ends in a hook through faint heat (pinned, it went straight)
- [ ] Login notification may not clear if Chrome stops the background worker (not reproduced)
