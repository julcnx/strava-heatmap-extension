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

## 0.16.1: released 2026-12-04, store upload to do

- [x] Color picker button toggles the list (#56, PR #57 by tjasz merged into `v0.16.1`)
- [x] `npm test`, date in `CHANGELOG.md`, `npm run build`, push `master` and `v0.16.1`
- [ ] Upload both zips to the Chrome and Firefox stores (descriptions and screenshots unchanged)
- [ ] Once live: thank tjasz on #56 (GitHub closed it when `master` got the fix)

## Next versions

1. [ ] `slide-lab:check` with junctions moving, as in iD (it keeps them pinned, so it missed the 450064350 kink). Do it before any other Slide change
2. [ ] Slide: when a line is too long, slide the part in view, up to the 16 tiles, and say so
3. [ ] Tests for the popup, the icon menu and the overlay list
4. [ ] Slide: rough new lines. Points off the trail block the sections on both sides; ignoring them works but draws wrong lines, so it needs a single-heat check, and only for lines not uploaded yet
5. [ ] gpx.studio: send the palette swatches as icons, if gpxstudio/gpx.studio#411 is accepted (a PR was offered)
6. [ ] Slide while drawing (#55): may replace item 4. Also requested: personal heatmap (#53), more palettes (#54)

## Small things

- [ ] Slide: one Flattop Sunnyside tip (way 332538430) bulges towards the shoulder of the bend
- [ ] Slide: Hunter Pass (way 1192973305) is slightly worse than in 0.15.4 beta.1
- [ ] Slide lab: South Fork Valley (way 239468111) needs too many tiles, let the lab slide a section
- [ ] Login notification may not clear if Chrome stops the background worker (not reproduced)
