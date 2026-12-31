# Changelog

## Versions

### `0.17.2` (2026-12-31)

- The right-click menu now groups Open in Strava with the account action. Reset Heatmap Login is only available in development builds.
- The login notification now clears after sign-in even if the background worker restarted (#62).
- Fixed missing styles in the popup and iD on older browsers (#64).

### `0.17.1` (2026-12-21)

- [iD] The new Follow Heatmap toolbar group lets you choose which activity to follow when drawing, continuing or sliding ways. It remembers your choice across sessions and is disabled when iD editing is unavailable.
- [iD] The Heatmap drawing button now explains why drawing is unavailable and how to enable it (#60).
- [iD] Slide better handles junctions and switchbacks, flags suspicious bends and reports how many protected nodes stayed in place (#43).
- [iD] Slide can now move nodes tagged only with `source` or `created_by`.
- Right-click the extension icon and choose Open in Strava to view the current iD or gpx.studio location on the Global Heatmap. Each selected activity opens in its own tab.

### `0.17.0` (2026-12-18)

- [iD] Heatmap button next to Point, Line and Area (or 4): draws a new line along the Strava heatmap. Continue along heatmap in the context menu of a line's end point (or Shift + A) continues that line along it. Each click close to a trail lands on its middle, and the line from the previous click follows the trail, even where it swings far from the straight line between them (routing along the heat from @tjasz's CalTopo work). One undo step per click; a click shows at once while its section is worked out, and heatmap tiles are loaded ahead around the pointer and reused between clicks; a click with no heatmap nearby, or with no heatmap trail from the previous point, adds no point and says so (Line and Continue draw off the heatmap). Slide (Shift + S) is unchanged. Dragging a point of a line drawn this way slides it again on both sides, in the same undo step. With several Strava overlays enabled, the first one is followed (#55)
- [iD] Shift + W hiding the OSM data now leaves Point, Line or Area before the first click, as iD's own data toggle does

### `0.16.1` (2026-12-04)

- Settings: clicking the Color button again closes the color list instead of reopening it. By @tjasz (#56, #57)

### `0.16.0` (2026-12-01)

- [iD] Shift + H hides or shows only the Strava heatmap, Shift + Q still toggles all overlays (#32)
- [iD] Fix the overlay list's visibility status and help text for iD's new layout
- [iD] The overlay list shows each Strava layer's palette as a swatch, and layer names no longer have an emoji (also in gpx.studio)
- [iD] Strava Slide dialog matches the extension's design and iD's light and dark themes
- Layer editor: a new layer's color or activity is no longer picked automatically
- Layer editor: Reset to Defaults is only saved with Apply changes
- Layer editor: colors are shown as swatches of their palettes
- Layer editor: shows whether you are logged in to Strava, with Sign out and Help, and the version
- Layer editor: clearer, more compact design that follows dark mode and works with the keyboard and screen readers
- Icon menu: Help, Log in to Strava when logged out, and Clear Strava Cookies renamed to Reset Heatmap Login
- Clearer "Log in to Strava" message on the map when logged out
- About page: dark mode, and a link to the forum discussion
- Icon: rounded corners, and the trail across the flame is easier to see
- Fix "Cannot create item with duplicate id" errors from the icon menu when Chrome starts after an update. Reported by @rene78 (#50)

### `0.15.4` (2026-11-22)

- [iD] Strava Slide follows the centre of the heatmap band much more closely, especially in bends and switchbacks:
  - Only fixed points stay in place: every other point moves onto the ridge of the raw heat, which the display colors hide on wide bands
  - Switchback tips reach into the end of the band instead of stopping short. Tip holding and rounding by @ChugachMTB (#49)
  - No closer to other mapped roads and paths than the line or its drawing already is, so it stays off a stronger neighbouring trail
  - Fewer points on the line, except at switchback tips
  - Junctions with other roads and paths, and the line's free ends, move onto the band too: a way ending there follows, one passing through keeps its course. Tagged nodes, relation members and junctions with other features still stay in place
- [iD] When a line is too long for Strava Slide, the message says to select two of its points and slide it in sections

### `0.15.3` (2026-11-11)

- [gpx.studio] Heatmap uses Strava's current grayscale tiles, colored in the browser like on strava.com, using gpx.studio's new extension API (v2)
- [gpx.studio] Remembers which heatmap overlays are shown between sessions (#26)

### `0.15.2` (2026-11-03)

- [iD] Strava Slide keeps more of the line's existing points: it moves them onto the trail instead of deleting them and adding new ones nearby

### `0.15.1` (2026-11-02)

- [iD] Fix faint heatmap tracks showing as dark lines in Firefox. By @tjasz (#47)
- [iD] Blue-red heatmap: faint tracks are now blue instead of dark gray
- Layer editor: colors follow the order of Strava's color picker, with Blue-Red last

### `0.15.0` (2026-10-26)

- [iD] New **Strava Slide**: press Shift+S, or right-click a line and choose Slide, to snap a roughly drawn line onto the heatmap trail. One Undo restores it. By @rene78 (#43, #45):
  - Local, dependency-free port inspired by Paul Mach's Slide and Strava's iD integration: traces the heatmap ridge between the line's points, so tight switchbacks are kept
  - Finds faint trails and lines drawn far from the trail, and handles missing heatmap tiles
  - Removes duplicate points, keeps tags and connections, and never edits a line changed while Slide was running
  - Activity picker when several Strava overlays are enabled, progress dialog with cancel, theme-aware icon, and support for Strava's new grayscale tiles
- [iD] Strava Slide improvements:
  - The line's ends, junctions, tagged nodes and relation members stay in place
  - Works on closed lines; sections without a usable heatmap trail are left as drawn instead of failing the whole line
  - Ignores the heat of other mapped roads and paths next to the line, including the bright edges of wide roads, so a stronger parallel trail does not pull it; tunnels under the line are not, as they have no heat of their own
  - Avoids running along other roads into a junction, folding back over itself, spikes and near-duplicate points; one Shift+S runs two smoothing passes
  - Follows the trail's curves, bends and hairpins more closely, adding points to round the turns and dropping needless ones on straight stretches; tight drawn switchbacks the heatmap cannot show are kept as drawn
  - Leaves parts with no heatmap trail exactly as drawn, and traces the trail into junctions instead of keeping the drawing's approach to them
  - Shift+S again on a line already on its trail leaves it unchanged
  - Shift+S works right after drawing a line; Slide sits after Straighten in the edit menu; clearer, colored messages
  - Downloads the missing OSM data around the line by itself, instead of asking you to pan along it first
- [iD] Show a one-time notice on mapping responsibly with the Strava heatmap
- [iD] List the extension's shortcuts (Shift+Q, Shift+W, Shift+S) in iD's keyboard shortcuts panel

### `0.14.0` (2026-10-12)

- [iD] Switch to Strava's new `grayscale` heatmap tiles (`v=20`), colorized in the browser with Strava's exact color palettes (#41)
- New color palettes matching Strava: Blue, Purple, Orange, Sunset, Pink, Contrast, Blue-Red
- Saved layers using removed colors are migrated automatically: Hot → Orange, Gray → Contrast
- [gpx.studio] Keep using the legacy pre-colored tiles for now, new palettes use the closest legacy color
- Validate Strava credentials against the `grayscale` tiles

### `0.13.8` (2026-09-09)

- Add more sport types to the Other Sports group (Badminton, Basketball, Cricket, Dance, Golf, Handcycle, Inline Skate, Padel, Physical Therapy, Pickleball, Rock Climb, Roller Ski, Skateboard, Football (Soccer), Tennis, Volleyball, Wheelchair)

### `0.13.7` (2026-08-12)

- [iD] Fix Shift+Q / Shift+W overlay shortcuts not re-binding reliably after iD 2.42.0

### `0.13.6` (2026-02-19)

- Enable missing redirect for strava.com/onboarding

### `0.13.5` (2025-12-09)

- Replace automatic new-tab opening on install/updates with a clickable notification.

### `0.13.4` (2025-12-07)

- Enabled clickable notifications

### `0.13.3` (2025-12-04)

- [iD] Fix issue where overlays were not automatically reselected after a refresh or update
- Enhance badge icon and context menus
- Add notifications to improve workflow
- Improve appearance of the About page
- Reset credentials automatically on Strava logout

### `0.13.2` (2025-11-29)

- Setup About page to display on installation, after updates, and via the context menu.
- Added a permissions check and notify the user if any required permissions are missing.
- [gpx.studio] Disabled SPA navigation workaround after GPX.studio update.

### `0.13.1` (2025-11-28)

- [gpx.studio] Fixed SPA navigation to “/app” that blocked browser from re-injecting content scripts.

### `0.13.0` (2025-11-28)

- [gpx.studio] Initial integration.
- Generalize the extension by removing all iD-specific references from the manifest, package, and documentation.

### `0.12.2` (2025-08-04)

- [iD] Fix crash when pressing Shift+W while drawing geometries.

### `0.12.1` (2025-07-22)

- [iD] Ensure the restore unsaved changes prompt appears after reload.
- [iD] Maintain non-Strava layers above Strava layers.

### `0.12.0` (2025-05-23)

- [iD] Preserve layer stacking order based on the popup configuration.
- [iD] Add the Shift+Q shortcut to the keyboard shortcuts help panel.

### `0.11.1` (2025-05-19)

- [iD] Fixed selection of previously used overlays.

### `0.11.0` (2025-05-12)

- Add popup with configurable Strava layers (activity type and color options).
- Remove unneeded check-updates mechanism.

### `0.10.1` (2025-05-07)

- [iD] Fixed Shift+Q overlay toggle keyboard shorcut conflicting with area squaring.

### `0.10.0` (2025-04-24)

- Extension Icon: Shows Strava authentication state with login on click
- Cookie Handling: Auto-refreshes cookies and prompts re-login when expired.
- Overlay Menu: Improved colors, Shift+Q toggles visibility, remembers last settings.
- Fallback UX: Adds login guidance on blurred tiles.
- Context Menu: Moved to the extension icon.

### `0.9.3` (2025-03-30)

- Updated Strava URLs and expanded cookie support.
- Fixed layer injection issue on editor load.
- Added update notification dialog on editor launch.
- Show hint on Heatmap tiles when user is not logged into Strava.

### `0.9.2` (2025-03-20)

- Fixed the issue with the context menu handler

### `0.9.1` (2025-03-20)

- Added support for right-click context menus, providing quick access to useful links
- Enabled notifications upon installation and update of the extension
