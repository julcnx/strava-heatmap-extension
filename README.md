# Strava Heatmap for CalTopo extension

This browser extension seamlessly integrates the [Strava Global Heatmap](https://www.strava.com/maps/global-heatmap) into [CalTopo](https://caltopo.com/), allowing users to visualize and trace popular routes and trails across Strava's 22 supported sports and 5 multi-sport categories directly on the CalTopo platform.

This repository also includes clients for the OpenStreetMap [iD editor](https://www.openstreetmap.org/edit?editor=id), [GPX Studio](https://gpx.studio/app), [Geotab](https://tjasz.github.io/geotab/), and [BRouter](https://brouter.de/brouter-web/). These are experimental and not part of the released CalTopo-focused extension and may have limited support.

The extension includes an implementation of [Strava Slide](#strava-slide-id). In iD, Slide snaps a roughly drawn line onto the heatmap trail. In CalTopo, Slide suggests continuations along the heatmap trails. In BRouter, the extension adds a mode which allows points to be joined by Slide paths.

<img src="./images/screenshot1.png" width="48%"/>&nbsp;<img src="./images/screenshot2.png" width="48%"/>

Note: the published version only supports CalTopo. See the [CalTopo-specific user guide](./doc/userguides/caltopo.md) for more information.

## Pre-requisites

### Strava account

If you don’t already have a Strava account, you’ll need to create one (free) to use the Strava Heatmap.

1. Go to https://www.strava.com/register/free
2. Sign up using Google, Apple, Facebook, or your email

## Installation

### Chrome/Edge

Open the [Chrome extension page](https://chromewebstore.google.com/detail/strava-heatmap-for-caltop/onkfebhamefccjmidebejlgngenfeoai) for the extension.

1. Click `Add to Chrome`.
2. Confirm permissions by selecting `Add extension`.
3. Chrome will briefly display a popup and show the new extension icon in the top-right toolbar.
4. Right-click the extension icon and choose `Pin` to keep it visible.
5. Alternatively, open the puzzle-piece Extensions menu and click the 📌 next to Strava Heatmap extension.

### Firefox

Requires Firefox 140 or later on desktop, or Firefox 142 or later on Android.
Firefox requests consent to transmit Strava authentication information and map
tile coordinates for heatmap access. See the [privacy policy](PRIVACY.md).

Open the [Firefox add-on](https://addons.mozilla.org/en-US/firefox/addon/strava-heatmap-for-caltopo) for the extension.

1. Click `Add to Firefox`.
2. Confirm permissions by selecting `Add`.
3. Firefox will briefly display a popup and show the new extension icon in the top-right toolbar.
4. Make sure `Pin extension to toolbar` is selected and click `OK`.
5. Alternatively, right-click the extension icon and choose `Pin` to keep it visible.

### Other browsers

The extension hasn't been tested or fully supported on other Chromium-based browsers like Brave and Opera.

### Versions

See the [Changelog](./CHANGELOG.md) for details.

### Building from source

With Node.js 20 or newer installed, run:

```sh
npm install
npm run build
```

The build works on Windows, macOS, and Linux without external shell or ZIP tools.
It creates Chrome and Firefox ZIP packages in `dist/` and an unpacked Chrome
extension in `dist/<version>-chrome/`. In Chrome's extension manager, enable
Developer mode and use **Load unpacked** to select that folder.

To build only the CalTopo integration, run:

```sh
npm run build -- --caltopo-only
```

This creates `dist/<version>-caltopo-only-chrome.zip`,
`dist/<version>-caltopo-only-firefox.zip`, and the unpacked Chrome extension in
`dist/<version>-caltopo-only-chrome/`, without replacing the full builds.
These packages omit the other client integrations, their site permissions, and
their "Try with" links on the about page. The about page's **Help & Instructions**
link opens the [CalTopo user guide](./doc/userguides/caltopo.md) instead of this README.
They retain Strava authentication, settings, and the shared snapping modules needed
by CalTopo.

### Built-in gradient test page

Run `npm run palette-lab`, then open [.palette-lab/index.html](./.palette-lab/index.html)
in a browser. This generates a self-contained, offline page from the current
built-in palettes, with a row per palette and columns for hue, saturation,
lightness, and opacity. Each line graph contains all 256 samples; hover to inspect
their values. Y axes are fixed at 0-360 degrees for hue and 0-100% for the other
properties so charts can be compared. Achromatic hue is shown as zero.
Rerun the command after changing palette data.

Below every gradient preview, the [sample tile](./images/foot-15-5304-11549.png)
is recolored using the same red-channel lookup and palette opacity as named
heatmap layers, displayed over a transparency checkerboard. Custom tile previews update live while
editing. The image is embedded in the generated page, so it still works offline.

The page also starts with an editable custom row; **Add custom palette** creates
more independent rows. Drag outlined control points to edit the HSL and opacity
curves, or focus a point and use arrow keys (Shift for larger steps).
Double-click a chart to add a point; Delete removes a focused interior point.
Endpoints remain at intensities 0 and 255. Custom charts show the intended curves
before RGBA byte rounding, including hue at white. **Copy ramp hex** copies all
256 RGBA entries as a 2048-character string; the text box also permits manual
copying. Custom edits are not saved across reloads.

Defaults are hue 180 to 270 degrees, saturation 75% to 100% at intensity 50,
lightness 50% to 100%, and opacity through intensity/percent points
0/0, 2/25, 7/50, 23/75, 80/100, and 255/100, all linearly interpolated.

### Icon artwork

The CalTopo fork's source icon is [icons/icon.svg](./icons/icon.svg): a flaming
compass designed for 48 x 48 and 128 x 128 pixels, in color or grayscale.
It is a self-contained SVG with a transparent background and no external fonts
or images. After editing the SVG, regenerate all four PNG icons with:

```sh
npm run icons
```

This replaces `icons/icon-48.png`, `icons/icon-128.png`, and their
`-grayscale.png` variants, preserving transparency. It uses Sharp on Windows,
macOS, and Linux without external image tools. PNG generation is separate from
`npm run build`; regenerate and commit the icons when the source artwork changes.

### Store promotional image

[images/promo-small.png](./images/promo-small.png) is the store's 440 x 280
small promo tile: a 24-bit RGB PNG without alpha. It pairs the source icon with
original illustrated contours and heatmap trails, not copied map imagery.

Run `npm run promo` to regenerate the PNG and its self-contained
[SVG](./images/promo-small.svg) from [scripts/promo.js](./scripts/promo.js)
and the current source icon. The SVG is also suitable for editing in a vector
editor; regeneration replaces both outputs.

### Instructions

### Weekly heatmap layers (Strava Premium)

In the extension's layer settings, choose **Global** (the default) or
**Weekly (Premium)** for each layer, then choose its sport and color and click
**Apply changes**. Both types offer the same sport and color options, and
you can configure multiple layers for the same sport, including layers of the
same heatmap type with different colors. Weekly tiles
require you to be a Strava Premium subscriber and authenticate through the
extension; the extension does not unlock subscription-only data.

### Personal heatmap layer (Strava Premium)

Choose **Personal (Premium)** as a layer's heatmap type to show your own
activities instead of the global heatmap. You can pick the same sports as for the
global heatmap, though Strava doesn't seem to serve personal tiles for every
sport. Each personal layer has checkboxes for activities visible to everyone,
followers, or only you, commutes, and whether to respect privacy zones. By
default, all activity visibility levels and hidden areas are included, while
commutes are left out. Enable **Filter by date** and choose start and end dates
to limit the layer to that range; when disabled, neither date is sent to Strava.
Strava serves personal tiles up to zoom 14, so closer
zoom levels enlarge the zoom 14 tiles. Slide, Snap and map sheets skip personal
layers, because they need the finer global or weekly tiles. You must be signed
in to Strava and a Premium subscriber; the extension reads your athlete ID from
your sign-in cookie.

### Custom gradients (experimental)

Custom gradient definition is hidden by default. Enable it in the extension's
developer-tools console with `browser.storage.local.set({ customgradients: true })`
(use `chrome.storage.local` in Chrome), then reopen settings. Set the key to
`false` to hide the tabs again. A missing key is initialized to `false`.
Existing saved custom palettes remain available in the layer color dropdown.

When enabled, settings have two tabs: **Layers** for heatmap type, sport, color, and layer order,
and **Gradients** for palettes. The built-in palettes always appear with a
256-by-10-pixel preview, name, and emoji.

In **Gradients**, click **Add Gradient** to create a custom palette with a name
and emoji. Its preview remains visible while editing and updates when stops change.
Edit, add, remove, and reorder its color and opacity stops, then click
**Done** to return to its preview. Use **Edit** to change it again. Select the
named palette from a layer's color dropdown, then click **Apply changes** to save.
Custom palettes work with both Global and Weekly layers; editing a palette updates
every layer using it. Existing saved per-layer gradients are preserved as separate
custom palettes. Resetting layers to defaults does not delete custom palettes.

## OpenStreetMap iD editor

To enable the Strava Heatmap in the iD editor:

1. Open the iD editor: https://www.openstreetmap.org/edit?editor=id
2. Press B or click Background settings, then scroll to Overlays.
3. Select a Strava Heatmap overlay from the list.
4. If you see the message "Click the Strava Heatmap extension icon to log into Strava…", click the red extension icon to authenticate.
5. After logging in, use the extension icon's **Layers** tab to choose activity type and color and manage layer order or deletion. Define custom palettes with ordered color and opacity stops in **Gradients**.
6. In the editor, press Shift + Q to toggle all overlays (including the heatmap), and Shift + W to toggle data visibility.

### Strava Slide (iD)

https://github.com/user-attachments/assets/0b53814f-94b8-4ed1-9380-0b048f3b9e37

With a Strava Heatmap overlay switched on and the extension signed in, an existing line can be snapped to the closest trace of that heatmap. Inspired by [Paul Mach's Slide](https://github.com/paulmach/slide/) and [Strava's iD integration](https://github.com/strava/iD).

1. Log into Strava with the extension and enable a Strava heatmap overlay.
2. Draw a rough line along the trail, or select an existing line. It can start and end on other roads or paths: the line is traced into those junctions.
3. Press **Shift + S** (also right after drawing), or right-click the selected line and choose **Slide**.
   To slide only part of a way, select two or more of its points instead.
4. If several Strava overlays are enabled, choose the activity to follow.
5. Review the result before saving. Use iD's normal **Undo** to restore the original line.

What Slide changes:

- Junctions with other roads and paths, and the line's free ends, move onto the middle of the heat band too. A road or path ending at the junction follows it; one passing through keeps its course, the junction only sliding along it.
- Tagged nodes (fords, gates, crossings…), relation members, junctions with anything other than a road or path (a stream, a boundary…), junctions connected to features hidden in iD and the ends of a partly selected way stay in place: to move one, disconnect it or move it by hand first.
- Where the line meets another road or path, it does not run along it. The heat of other mapped roads and paths is ignored, so a stronger parallel trail does not pull the line onto it.
- Sections with no usable heatmap trail are left as drawn, and the rest is slid. A message tells you how many.
- Near-duplicate points, tiny kinks and spikes are removed. Only untagged nodes not used by anything else are ever deleted.
- Bridges and tunnels themselves are not slid.

#### Known issues

Feedback and test cases are collected in [#43](https://github.com/julcnx/strava-heatmap-extension/issues/43). Always review the result before saving.

- **Parallel trails:** the heat within a few metres of other mapped roads and paths is ignored, and a section that would detour onto another heat trace is left as drawn. A point drawn closer to a stronger trail than to its own can still snap onto it. Workaround: Undo and slide only the sections around it (select two points: the selected end points stay in place), then fix that part by hand. Next step: snap to the closest trail rather than the strongest.
- **Tight switchbacks:** where the legs of a tight switchback merge into one band of heat, the heat cannot show the tip, so Slide places it from the band's shape, near the end of the band. It can still land a few metres off. Workaround: slide the line up to the switchback and from it (select two points), or move the tip by hand.
- **"Slide needs too many tiles":** the box around the line must fit in 16 heatmap tiles (about 4 × 4 km, less at high latitudes), so long or diagonal lines are refused. Workaround: select two points and slide the line in sections.

The extension's shortcuts are also listed in iD's keyboard shortcuts panel (**?**).

### GPX.studio editor

To enable the Strava Heatmap in GPX.studio:

1. Open GPX.studio: https://gpx.studio/app
2. Hover over the layers menu icon, then scroll to Overlays.
3. Choose a Strava Heatmap overlay from the list.
4. If you see the message "Click the Strava Heatmap extension icon to log into Strava…", click the red extension icon to authenticate.
5. Once logged in, use the green extension icon's **Layers** tab to configure, reorder, or delete heatmap layers by activity and color. Define custom palettes with ordered color and opacity stops in **Gradients**.

### CalTopo

For a standalone guide covering installation, layers, snapping, and map sheets, see the [CalTopo user guide](./doc/userguides/caltopo.md).

To enable the Strava Heatmap in CalTopo:

1. Open a map at https://caltopo.com/.
2. In the Map Layers panel to the right of the map, find **Strava Heatmap** immediately below **Route Discovery**. Each configured Strava heatmap has its own button. Toggle any combination of layers; each enabled layer expands to show its own opacity slider. Most recently enabled layers appear on top. Turning a layer off and on brings it to the top; adjusting opacity does not change the stacking order. The stacking order is saved with the layer settings.
3. Use the extension icon to log into Strava and configure the available heatmap layers in **Layers**. Define custom palettes with ordered color and opacity stops in **Gradients**.

Press **V** to toggle the first configured heatmap layer, marked with a **V** shortcut badge. The shortcut does not activate while typing in an input or text editor.

The live overlay is not shown in CalTopo's print preview because PDFs are rendered
server-side and cannot include it. To include a heatmap in a printed map, first
[save it as a map sheet](#save-a-caltopo-heatmap-map-sheet).

#### Snap drawing segments to Strava

1. Sign into Strava using the extension and select the activity layer in the Strava heatmap controls.
2. Choose **Add > Line**, **Polygon**, or **Buffer** (and enter its radius), then select **Strava** in the map's **Snap To** dropdown. The measure tool also supports Strava snapping.
3. Zoom to `z=15` or higher, then **click anywhere to begin**. Strava suggests paths from that exact point, shown in semitransparent yellow. A hovered option becomes wider and brighter and previews the path up to your cursor; click to confirm that draft.
   Click away from the highlighted options to add a straight segment, just as with CalTopo's other snap sources. Every confirmed point generates a fresh set of suggestions.
4. Use CalTopo's normal **Undo** (or **Esc**) to remove a segment, and finish or save normally. CalTopo still handles polygon closing and buffer geometry. To snap a polygon's final edge too, click back on its starting point before finishing.
   Double-click to finish.

Snapping uses the topmost enabled Strava layer, following the same activation
order as the display. Adjusting opacity does not change that order. Hiding the
top layer switches snapping to the next enabled layer; hiding all layers removes
suggestions and prompts you to enable a heatmap layer. Straight drawing remains
available. Each layer's visibility and opacity are saved separately.
The status beside **Snap To** names the layer currently used for Strava snapping.
Suggestions use Slide's locally normalized intensity surface and least-cost
pathfinding, rather than skeletonizing heat-band outlines. One shared search
finds paths toward 48 targets on a 7-by-7 grid centered on the anchor, excluding
the center. The grid spans 1 km east-west and north-south, with targets about
167 m apart. Sampling is independent of map zoom and uses the same unbiased
grid at every anchor, regardless of the previous drawing direction.
Sample endpoints can move onto nearby heat; clicked anchors remain exact.

Paths fully contained in a longer path are removed. Paths sharing at least
90% of **both** trajectories (within one `z=15` heatmap
pixel) merge into a common trunk ending at their branching point. Choosing that
point generates new options for the branches. Deduplication repeats after
truncation to remove newly redundant trunks. All remaining options are shown,
ordered by Slide cost per metre, not total cost.
Selected paths then use Slide's heat-guarded smoothing to remove pixel-grid
zigzags, with clicked anchors and branch points held in place. Smoothing backs
off at tight bends rather than leaving the heat ridge or crossing missing
imagery.

These are suggestions from heatmap imagery, not mapped trail data. Missing
coverage and long dark gaps are rejected; a short off-heat approach from a
clicked anchor is allowed. Always review the draft, especially at forks.
Missing tiles or expired login shows an error beside **Snap To** without
preventing straight drawing. Zoom in, click off the options to draw across a
gap, or choose **OSM** for mapped-trail routing.

### Save a CalTopo heatmap map sheet

This experimental feature is hidden by default. Power users can enable it in
the extension's developer-tools console with
`browser.storage.local.set({ mapsheetmaxsize: 100 })` (use
`chrome.storage.local` in Chrome), then reload CalTopo. The value must be a
positive integer and sets the maximum number of tiles per sheet; `0` hides the
menu item completely. A missing key is initialized to `0`.

With a CalTopo Pro account and the extension signed into Strava, enable the
heatmap layers you want under **Strava Heatmap**, immediately below **Route Discovery**,
and adjust their opacities.
The map sheet combines all enabled layers in the same order and at the same
opacities as the map. Open **Add > Map Sheet
from Strava Heatmap**, directly below **Map Sheet**, at any map zoom level.
If no heatmap layers are active, choosing this option turns on the most recently
enabled layer, or the first defined layer if none is remembered. The last enabled
layer is remembered across reloads. Strava sign-in is still required.
The selection form sits at the bottom left of the map. Finish or cancel any
other item you are creating first; CalTopo allows only one new item at a time,
including heatmap map sheets.
Use the **Resolution** dropdown to choose a tile zoom level from **3–15** (higher
values provide more detail). It defaults to your last selection saved in CalTopo's
local storage, or **15** if none has been saved.
A square of tiles at that resolution starts centered on your map view, using the largest
whole-tile square that fits with room for its handles, from 1-by-1 up to 10-by-10.
The initial square is also capped by `mapsheetmaxsize`.
If a single tile exceeds the view, zoom out to see all its handles. Drag the center
handle to move the box in whole-tile steps without changing its dimensions, or its
edge and corner handles to resize it. The center handle also supports arrow keys.
The **Sheet name** field suggests
a name containing the activity, color, resolution, and UTC date, such as
`All Foot Sports Sunset Z15 2026-11-05`. The suggested name follows resolution
changes unless you have customized it. Keep it or enter your own
non-empty name, then choose **Capture**.
The box stops growing before it would include more than `mapsheetmaxsize` tiles at
the selected resolution. Changing resolution snaps the current area to the new
tile grid and shrinks it if needed to stay within the limit.
A live tile count shows the selection size. Use CalTopo's
normal map controls to pan and zoom without changing the selected geographic
area. Only the selection handles intercept dragging; the map remains draggable
inside and outside the box.
Choose **Cancel** or press **Escape** to exit without downloading or uploading.

After confirmation, the extension stitches the full tiles intersecting your box,
applies the selected color (independent of the overlay opacity), and uploads and aligns the
image automatically. It saves the sheet privately to your CalTopo account and
adds it to the current map using your chosen name. **Share publicly is always
off.** Account map sheets can be used on mobile,
downloaded there, and included in printed PDFs using CalTopo's normal controls.

You can cancel while tiles are being prepared. Once uploading starts, wait for
the result. If a request times out, check your account before retrying to avoid
duplicates. If the current map cannot be edited, the account copy remains
available through **Map Sheet > From Account**. Views crossing the date line or
extending outside Web Mercator's latitude limits must be repositioned first.

### Geotab

To enable the Strava Heatmap in Geotab:

1. Open https://tjasz.github.io/geotab/.
2. Open the Leaflet layers control and select a configured Strava Heatmap overlay.
3. Use the extension icon to log into Strava and configure the available heatmap layers in **Layers**. Define custom palettes with ordered color and opacity stops in **Gradients**.

### BRouter

1. Open https://brouter.de/brouter-web/.
2. Open the Layers sidebar and select a configured Strava Heatmap overlay.
3. Use BRouter's overlay transparency slider to adjust opacity.
4. Use the extension icon to log into Strava and configure layers in **Layers**. Define custom palettes with ordered color and opacity stops in **Gradients**.

Click **Slide** directly below the straight-line button, or press **S** while
drawing, to toggle Slide mode. Like straight-line mode, the Slide button is
hidden when not editing. Each new segment follows the selected Strava
heatmap between your clicked points; the endpoints stay fixed. With several
overlays enabled, Slide follows the most recently enabled overlay.
If there is no usable trail, the segment stays straight. Tile, login, and
area-limit errors are shown beside the map controls and also leave the segment
straight. Slide and straight-line mode are mutually exclusive: turning one on
turns the other off, and toggling the active mode off restores normal routing.
Press **B** to switch to ordinary straight-line drawing.
Normal routed segments are solid, straight-line segments are dotted, and Slide
segments use long dashes, including when no trail is found.
The URL stores ordinary straight segments in `straight` and Slide segments in
`slide`, using zero-based segment indices. It also stores the selected heatmap
in `slide-layer`. Refreshing or opening the permalink with the extension
restores Slide segments and recalculates them from that heatmap; dragging a
middle point recalculates both adjacent Slide segments. The saved layer must
still be configured and Strava access must be available. Results can change
if the heatmap data changes.
Download the route with BRouter's normal **Export** to retain the exact slid
geometry. The deprecated server export does not support Slide.

### Troubleshooting

#### Blank or incomplete heatmap at low zoom levels

Strava's tile service has known low-zoom issues:

- **Tile zoom 0:** Strava returns a fully black image for `0/0/0`, with no heatmap data. The effective minimum tile zoom is therefore **1**.
- **Tile zoom 1:** All four tiles are requested, but Strava returns incomplete global coverage. Parts of Norway, South Africa, and the Pacific show heat, while North America and most of Europe do not.

These are upstream Strava issues, not CalTopo-specific rendering problems. They
also affect the other clients in the main fork. Zoom in further to view more
local heatmap data.

The zoom levels above refer to Strava tile URLs (`{z}/{x}/{y}`); a client's
displayed map zoom may differ if it uses a tile zoom offset. CalTopo uses
256-pixel display tiles with no offset, so its map and tile zoom levels match.

**Q: “Click the Strava Heatmap extension icon to log into Strava and enable the heatmap.” — What does this mean?**  
**A:** This message appears if you're not logged in to Strava AND haven’t visited the [Strava Global Heatmap](https://www.strava.com/heatmap). Just click the extension icon to sign in and authorize access.

### Feature and Bug Requests

Submit issues and feature requests in the [Issues](https://github.com/tjasz/strava-heatmap-extension/issues) section above.

## Extension Background

Previously, accessing Strava heatmap in OpenStreetMap iD editor required a tedious process of extracting Strava website cookies and generating a temporary URL that would expire after a week.

The [JOSM Strava Heatmap Extension](https://github.com/zekefarwell/josm-strava-heatmap) simplified this process, but due to the lack of support for custom overlays in the iD editor, users could only add the URL as a custom background.

With this extension, you can now automatically access all Strava activities as Heatmap overlays, eliminating the need for manual URL management.

To learn more about using the Strava Heatmap in OpenStreetMap, visit the [Strava wiki](https://wiki.openstreetmap.org/wiki/Strava).

### Support for Other Sites

This extension currently supports the iD editor, [gpx.studio](https://gpx.studio), [CalTopo](https://caltopo.com/), [Geotab](https://tjasz.github.io/geotab/), and [BRouter](https://brouter.de/brouter-web/). I'm not taking on additional sites at the moment. If you'd like to add support for another tool, feel free to fork the project.

- For JOSM, check out the [JOSM Strava Heatmap Extension](https://github.com/zekefarwell/josm-strava-heatmap).
- For RapidId, refer to the [RapId Power User Extension](https://github.com/emersonveenstra/rapid-power-user-extension/).
