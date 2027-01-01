# Architecture and implementation

This document describes the current implementation of Mapvento. The code is
the source of truth when implementation details change.

## Application structure

Mapvento uses Tauri 2 for its desktop shell and React, TypeScript, and Vite for
its UI. `App` coordinates application state and features. Leaflet objects and
map lifecycle are confined to the map integration; route and project models
and calculations live in domain modules. File operations use an adapter that
supports Tauri and browser environments.

## Application logging

Optional application logging is controlled by the persisted developer setting
`developer.applicationLogging` and is off by default. In the browser, errors
and reported application problems are written to the developer console. On
Tauri, JavaScript records are sent to the Rust logging command, while native
Rust warnings and errors use the same file writer. The log is UTF-8 text with
ISO-8601 timestamps and one physical line per entry. Desktop logs are stored in
Tauri's application log directory, coordinated between processes with a file
lock, and rotated to one current file plus three older files of up to about
5 MiB. Export combines the retained files chronologically; deletion advances a
shared generation so active instances start new log sections on their next
entry.

The logger redacts common credential labels, URL query strings, decimal
coordinate pairs, and the current user's home directory where recognized.
This is best-effort sanitization, not a guarantee that exported logs contain no
sensitive data. A startup entry records the available operating-system,
runtime, build, and application-version information. Logging begins only once
the persisted setting has been loaded; earlier initialization failures and hard
process crashes are not guaranteed to be captured. Windows desktop builds
attach to an existing parent console when available; launching from a shortcut
does not open a new console.

## Map layers and tile cache

Base layers and overlays are configured in
[`src/domain/mapLayers.ts`](../src/domain/mapLayers.ts):

| Layer | Tile source | Attribution |
| --- | --- | --- |
| OpenStreetMap Carto | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | OpenStreetMap contributors |
| OpenTopoMap | `https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png` | OpenStreetMap contributors, SRTM, and OpenTopoMap |
| Waymarked hiking overlay | `https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png` | Waymarked Trails and OpenStreetMap contributors |
| Waymarked cycling overlay | `https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png` | Waymarked Trails and OpenStreetMap contributors |

Attribution is displayed by Leaflet. The configured native zoom limits are 19
for OpenStreetMap Carto, 17 for OpenTopoMap, and 18 for both Waymarked Trails
overlays. Layer selection and loading are managed by
[`useMapTileLayers`](../src/integrations/map/useMapTileLayers.ts).

When IndexedDB is available, `CachedTileLayer` loads tiles through
[`tileCache`](../src/integrations/map/tileCache.ts). The cache is stored in the
`mapvento-tile-cache` IndexedDB database and is limited to 100 MiB. Fresh
entries are served from storage; misses and expired entries are fetched from
the configured tile source. Successful image responses are stored according
to the response's `Cache-Control` and `Expires` headers. `no-store` responses
are not retained, and `no-cache` responses expire immediately. If neither
`max-age` nor `Expires` provides an expiry, entries use a seven-day fallback.
When the cache exceeds its size limit, least-recently-accessed entries are
evicted first.

If IndexedDB is unavailable or cache storage fails, tiles load directly and
Mapvento reports that the browser's HTTP cache is being used. Only requested
tiles are cached; this is not a full offline-map download, and uncached or
expired tiles require network access.

## External map links

The main map's context menu uses the clicked position, the focused map center
or a marker's anchor. The temporary target and menu are UI state only, outside
project history. Selecting a provider builds a keyless HTTPS link with the
center and zoom, using OpenStreetMap's `#map` fragment or the Google Maps
`map_action=map` URL. These are external views, not tile providers. Tauri
delegates to the system opener; the web app opens a separate tab without an
opener or referrer. A failed handoff exposes the URL for manual copying and
logs the provider but not the URL or coordinates. Page loading is not monitored.

## Routing and elevation

`App` passes the BRouter adapter to `useRouteRouting`. The hook supplies the
route type, coordinates and abort signal and receives geometry or a rejected
promise. It owns segment jobs, fallback, retries and opt-in error logging;
cancelled jobs are ignored. The domain has no routing provider or HTTP logic.

The adapter supplies the provider label, attribution URL and profiles used
by the UI. It sends requests to the public BRouter endpoint,
`https://brouter.de/brouter`. Each editable route segment is determined by its
end node: it either follows paths or connects the nodes directly. For routed
segments Mapvento sends the endpoint coordinates and selects the `hiking-beta`
profile for hiking or `trekking` for cycling. Straight segments are sampled
along a straight line in the map's Web Mercator projection and require no
routing request.

The adapter checks the first GeoJSON feature for a LineString with at least
two positions. One malformed position invalidates the whole segment rather
than silently joining its neighbours. Elevations are returned only if every
position has one.

Segment requests are cancelled when their own inputs change or the route is
removed; results for unchanged segments are reused. Completed segments appear
while other requests are still pending, with temporary direct connections for
unfinished segments. Elevation data is omitted until it is complete. Failed
routed segments use direct fallback geometry and expose the error while successful segments are
retained. A failed segment can be retried from its end node; the route-level
retry retries failed segments. Completed segment results are stored with the
project so successful segments can also be retained after reopening it.

On the working map, each route can be shown normally, muted in grey, or hidden.
Normally visible routes use their configured color whether active or inactive;
inactive lines retain their lighter weight and opacity.
Muted route nodes and distance markers are drawn at half opacity. Hidden routes
cannot be edited on the map; only the temporary analysis overlay can appear
for a hidden route. The same visibility setting applies to the tour.
Inactive routes do not intercept pointer or keyboard
interactions. Sidebar selection and fitting the map to a route are independent.
Image export renders its own route layers regardless of working-map visibility.

Project point markers use their displayed screen-space geometry to choose among
four marker rotations and four label sides when they overlap a visible route or
another point marker. The pictogram inside a rotated marker remains upright, and
the label stays outside the marker silhouette. Route overlap is minimized
before point-to-point overlap; point coordinates and project data are
unchanged. The layout is recalculated on zoom, movement, and resize, and returns
to the default when no collision remains.

POI selection is temporary UI state shared by both sidebar lists and the map.
Selecting a different list entry pans to the POI without changing zoom.
Selecting the same POI again in either list clears the highlight without
panning. Selecting a map marker opens the editor without changing the current
sidebar view. The project POI list marks a map-selected entry when that view is
open, clearing filters that hide it. Selection is also cleared on tool change,
when a new POI draft opens, when the POI editor closes, when the selected POI
disappears, or when the project is replaced. Selection does not modify project
history.

Each route card has a collapsed POI list containing that route's assignments.
Its sort mode and direction are temporary UI state. Route-position sorting
projects each POI onto the nearest segment of the displayed route; equal
distances choose the earliest position in route direction. If the displayed
path has no segment, the persisted project-point order is used. Equal sort keys
otherwise preserve that order, and shared POIs are positioned independently
for each route. These view operations do not change assignments or project
history.

Each POI has its own visible, muted or hidden setting in the project-wide POI
list. The most visible assigned tour determines the maximum visibility; an
unassigned POI follows only its own setting. Muted markers and labels appear
at half opacity; hidden markers are not rendered. Only the individual settings
are persisted, not the derived map visibility. Like route visibility, POI
visibility is outside edit history and is preserved when content edits are
undone or redone. Assignments and GPX and image export content are independent
of working-map visibility. Editable POIs can be dragged to change their
position. The marker moves locally until release; Escape restores its original
position.

The map measurement tool keeps its two points and preview in the Leaflet
integration, outside the project data. It calculates distance and initial
azimuth on a sphere with the same radius as route distances, and displays a
sampled great-circle arc and a start-point compass illustrating the azimuth.
Measurements are cleared when the tool or project changes or when Escape is
pressed.

[`routeEditing.ts`](../src/domain/routeEditing.ts) applies waypoint appends,
insertions, moves, deletions and incoming segment mode changes to the current
active, visible, editable route. Rejected edits and no-ops leave the project
unchanged. Accepted edits invalidate the route geometry while keeping cached
results for unchanged routing segments. App supplies history labels and
notifications; the Leaflet integration handles events, previews and focus.

Route-line insertion gestures are owned by the Leaflet map integration, not
the route line layers. At drag start they capture the project generation, route
ID and adjacent waypoint IDs. Routing updates can replace lines without
removing the preview. On release the target must still be editable and the
waypoints must still be adjacent in the same project. Only a successful
insertion creates a history step; cancellation clears the transient preview
and does not turn the release click into another edit.

Elevation calculations use route-provided values when they match the displayed
geometry in full. If a straight or failed segment has no elevations, or other
elevations are incomplete, the default provider supplies synthetic values for
the entire route;
there is currently no DEM-backed elevation service. Route metrics and profile
data are calculated from the displayed geometry and elevations.

The expanded elevation profile keeps one transient distance interval on the
active route, outside the project. Its endpoints are interpolated along the
displayed geometry and elevation series. The clipped series uses the same
gain smoothing and duration estimate as the whole route. Ordered GPX times
bracketing the interval take precedence; a stop on a boundary uses departure
at the start and arrival at the end. Selecting the entire route preserves
its original metrics. The detail plot uses section-relative distances and
times. Leaflet draws a non-interactive section in the route color with two
endpoint markers, even if the active route is hidden. The rest of the route
stays hidden or appears muted without changing stored visibility or the map view.

[`routeSplit.ts`](../src/domain/routeSplit.ts) splits the active, visible,
editable route by distance along its displayed track. The map and automatic
POI assignment use the same nearest-segment projection as the POI list;
ties prefer the earlier passage, and a POI at the cut goes to the first part.
Splitting is available from the map context menu only; the elevation profile
remains an analysis tool.
Each part gets fresh route and node IDs, a shared cut location, interpolated
height and (when bracketed) time, and a segment cache keyed to the new nodes.
Cached segment boundaries identify waypoints on loops; without a cache,
waypoints are matched to track samples in order. No routing is requested.
Synthetic heights remain marked as estimates through missing segment heights.
Subsequent waypoint edits reuse unchanged segments, including clipped straight
lines. Only POI references change, not the POI objects' identities.

Implementation: [`routing.ts`](../src/domain/routing.ts),
[`brouter.ts`](../src/features/route-routing/brouter.ts),
[`useRouteRouting.ts`](../src/features/route-routing/useRouteRouting.ts),
[`elevation.ts`](../src/domain/elevation.ts),
[`routeMetrics.ts`](../src/domain/routeMetrics.ts), and
[`routeSection.ts`](../src/domain/routeSection.ts).

## Project history

[`useProjectHistory`](../src/features/project-history/useProjectHistory.ts)
owns the live project and one linear, in-memory history. Use `editProject`
once for a completed user operation, `setProject` for view changes and
routing results, and `replaceProject` only for a successful project switch.
Waypoint edits use `applyProjectEdit` to validate against the latest live
project and record one step only on acceptance. A rejected or unchanged
operation leaves any redo steps available.
Splitting a route records both parts and all POI assignments in one edit.
If either direction exceeds the history budget, the split is rejected rather
than offering to clear history and proceed.
Saving does not clear history. The saved project, not the history position,
is the reference for unsaved changes.

App uses the same modal-dialog state to block project shortcuts, including
Ctrl+S during project-switch confirmation or image export. Otherwise Ctrl+S
saves the current project, including any open name and description draft.

[`projectHistory.ts`](../src/domain/projectHistory.ts) records inverse changes
to project fields, individual routes and contiguous blocks of points. Edits
preserve the order and identity of unaffected items. GPX insertion and its
waypoints form one operation. `ProjectFile.routes` defines tour order in the
sidebar and saved project. A reorder records only a permutation of indices,
so undo and redo move live routes without reverting visibility or routing
results. POI assignments continue to reference route IDs.
Metadata changes leave live routing data alone.
Replaying a geometry change captures the outgoing route with its latest results,
preserves current visibility, and resets routing jobs for the restored route.
Completed geometry is reused; missing segments can be requested again.
Selection stays on the current route when possible, then falls back to the
previous route or a non-hidden route. An empty active ID is valid when there
are no routes or all remaining routes are hidden.

Undo and redo share a limit of 100 steps and an estimated 32 MiB. The larger
side of an edit is budgeted, not a copy of the whole project. Old steps expire
first. A single oversized edit requires confirmation before clearing history;
cancelling keeps both the project and history. If an asynchronous result
outgrows the budget at replay, recalculable route data can be omitted from
the inverse step. Imported GPX data is never reduced this way.

## Projects and GPX files

The serializable project format is version 7. It stores project metadata,
routes and their visibility, segment modes and completed segment results,
points with their visibility and route (tour) assignments, the selected map layer, and
selected overlays. Each route is one tour; no separate tour object is stored.
Versions 1 through 6 are migrated. Points from versions 1 through 3 start
unassigned; assignments from version 4 onward are retained. Version 5 points
with `hidden: true` become individually hidden; all other older points default
to individually visible. Version 1 and 2 routes retain the existing
segment-mode migration; version 1 routes are visible by default. Invalid or
duplicate POI route references are rejected. Project data is
validated and normalized at import boundaries; unsupported versions and
invalid structures are rejected. The app starts with a new project rather
than restoring a browser copy. The file adapter confirms a successful
write; only then does the app adopt the file reference and mark the written
snapshot as saved. Edits made during the write remain unsaved. A browser
download only confirms that the download started, not that a file was written.

The app stores new-route defaults in `mapvento-settings`, outside project
files and project history. Older settings without this category retain the
built-in defaults. Manual creation copies the saved type, color and distance
marker options into the route as part of the existing single project edit.
Opening projects and importing GPX do not use these defaults.

GPX imports create a read-only route per track in file order and store each
valid top-level waypoint once as a read-only POI assigned to all routes from
that file. Standard GPX does not associate waypoints with individual tracks.
Invalid waypoints are reported and skipped; malformed files and tracks
without usable geometry reject the whole import. Each successful file import
is one history step.

Version 7 stores each newly imported track as standalone XML with its own
segments, point values (including missing elevations and times), metadata
and extensions, independently of the geometry and elevations used for
display. Project loading checks that this XML is a track and matches the
read-only route geometry. Earlier imports cannot recover original track data.
GPX 1.1 export uses the displayed geometry of editable routes, not their
segment modes. It embeds the preserved Track XML for read-only GPX 1.1
routes, and maps GPX 1.0 or namespace-less tracks to GPX 1.1 without
recalculating their point data. Older project imports without original
Track XML are reconstructed from available project data after a warning.
The export uses project tour order and matches POIs by tour assignment,
without filtering by visibility. A combined file includes each relevant POI
once; separate files include each tour's POIs, with an optional POI-only file
for unassigned points. Export does not modify the project or its history.
Each output uses the existing Tauri save dialog or browser file picker.
Without a browser picker, each explicit file action starts a download;
the application does not treat that as a confirmed local write.

On desktop, dialog locations are stored locally, separately from project
files. Project opening and GPX import each remember their last successful
directory. GPX and image exports remember separate directories per project
file path; an unsaved project keeps these in memory until its first save.
Save As copies the export locations to the new project path. Missing export
directories fall back to the project directory, then the user's home
directory; unsaved projects and first-use project-open and GPX-import dialogs
start in the home directory.

Implementation: [`project.ts`](../src/domain/project.ts),
[`gpx.ts`](../src/domain/gpx.ts),
[`useProjectFiles.ts`](../src/features/project-files/useProjectFiles.ts), and
[`projectFileAdapter.ts`](../src/features/project-files/projectFileAdapter.ts),
[`dialogHistory.ts`](../src/features/project-files/dialogHistory.ts), and
[`file_operations.rs`](../src-tauri/src/file_operations.rs).

## Image export

The route menu opens an image-export dialog with a live Leaflet preview. The
preview supports the current map extent and a route-fit extent without changing
the working map. The map integration owns both Leaflet instances. The dialog
receives a plain working-map view (center, extent, zoom and pixel dimensions),
and captures the preview's DOM container only when the adapter reports it ready.
Working-map resizes update the preview dimensions while the dialog is open.
The preview reuses the configured base layer and map overlays, and
renders the focused route, selected project POIs, already-loaded visible OSM
places, route markers, and distance markers according to the export options.
POI placement uses the same screen-space collision layout as the working map,
calculated for the preview's own zoom and dimensions; the image capture uses
that preview.
Attribution for active map layers and visible place data remains on the image.
The non-rotatable working map has a scale at the bottom left and no north
arrow. The export can independently show a compass-style north arrow at the
top left and a scale at the bottom left. The north arrow has a translucent
circular background, while the scale has a translucent background.

PNG is lossless; JPEG is available for opaque map imagery. The dialog offers
separate statistics and elevation-profile images. Export dimensions preserve
the preview aspect ratio and use an A4/300-DPI target where the currently
displayed tile detail allows it. Resolution is limited to that displayed
detail; larger print resolution requires an export-appropriate tile provider.
The preview loads only tiles for its visible viewport. Tile failures are shown
and an incomplete image requires explicit confirmation.

On Tauri, the user selects one destination folder for the batch. Browsers use a
directory picker when available, otherwise a save dialog per image, with a
download fallback where the browser has neither API. Existing filenames are
preserved by generating a numbered suffix.
