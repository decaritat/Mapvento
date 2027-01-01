# Changelog

All notable changes to Mapvento are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
Mapvento follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
once released versions are maintained.

## [Unreleased]

### Added

- Split an editable route from the map, keep or replace the original, and distribute its POIs.
- Copy routes with new route and waypoint IDs, preserved read-only state, and shared assigned POIs.

### Fixed

- Prevent native text selection when dragging tours in the sidebar.
- Clear POI highlights on reselection, tool changes, new POI drafts, and when closing the POI editor.

## [0.6.0] - 2026-12-28

### Added

- Reorder tours by dragging from a route card’s left edge or using the arrow, Home and End keys. The project saves the order and supports undo and redo.
- Export selected tours and their assigned POIs as one GPX or separate files, optionally including unassigned POIs.
- Show assigned POIs in collapsible route cards with sorting by name, symbol category, and route position.
- Assign project POIs to multiple tours, search and select them in a compact list, and show, dim, or hide them on the map.
  Each route controls its tour's visibility; shared POIs follow the most visible assigned tour, limited by their own setting.
  Migrate existing projects with POI assignments and visibility preserved where available.
  Import each GPX track as a separate tour in file order, preserve its original track data for re-export, and assign file-level waypoints to every imported tour without duplicating them.

## [0.5.0] - 2026-12-19

### Added

- Configure the default type, color, and distance markers for new routes.
- Open a map position in OpenStreetMap or Google Maps at the current zoom level.
- Undo and redo project, route and POI edits, including complete GPX imports.
- Move editable POIs by dragging them on the map.
- Analyze a route section in the elevation profile with live statistics and a zoomable detail view. The map highlights the section even when the route is hidden.

### Changed

- Match the sidebar and elevation profile toggles to the add-route button with fine panel icons and transparent backgrounds.
- Move the sidebar toggle above the project details so the name and description can use the full width.

### Fixed

- Use the direct fallback instead of skipping invalid points in BRouter responses.
- Keep route-line drags active while routing geometry updates.
- Prevent Ctrl+S from starting a project save behind modal dialogs, including image export.
- Report successful project file writes even when browser storage is unavailable.
- Keep the settings dialog the same size across categories and scroll its content in smaller windows.
- Let project descriptions grow without an inner scrollbar and move the dark route-list scrollbar into the sidebar margin.

## [0.4.0] - 2026-12-13

### Security

- Update desktop dependencies to address reported Rust dependency vulnerabilities.

### Added

- Add straight and path-following segments within the same editable route.
- Add opt-in application error logging, with rotating desktop log files,
  export, and deletion controls.
- Add per-route visibility and map fitting controls, with inactive routes shown in their own colors.
- Automatically orient POI markers and labels to reduce overlap with visible
  routes and other POIs on the map and in image exports.
- Show observation towers and castles among OpenStreetMap places.
- Measure great-circle distance and azimuth directly on the map, with a compass at the start point.

### Changed

- Remember desktop file-dialog locations for projects, GPX imports, and per-project exports.
- Darken OSM place details, unify dialog styling, and use switches for application settings.
- Select routes without automatically moving the map.

## [0.3.1] - 2026-12-03

### Fixed

- Allow desktop image exports and include route geometry in saved images.

## [0.3.0] - 2026-12-02

### Added

- Add a collapsible route sidebar with aligned project and route actions, paired route statistics, active-route identification, detail tooltips and accessible route menus.
- Export the route map as PNG or JPEG with visible route geometry, optionally with map overlays, route statistics, and an elevation-profile image.
- Document the current architecture and implementation details.
- Add a German user guide with screenshots and attach its PDF to final releases.

### Changed

- Use consistent German read-only labels and localized measurement formats.
- Support a 1024 × 600 minimum desktop window with scrollable content at larger text sizes.
- Keep project file and cache action problems visible and confirm cache deletions.
- Show unavailable route statistics as placeholders and identify estimated durations.
- Clarify icon states and make route color selection accessible.
- Consolidate action colors and states and remove symbols from text buttons.
- Harmonize keyboard navigation and dismissal behavior across menus and map panels.
- Declare the interface language and improve visible keyboard focus across controls.
- Improve text contrast and scalable typography in route details, editors and elevation profiles.
- Keep dialog focus and cancellation behavior consistent.
- Expand the elevation profile via a dedicated button and inspect it using clicks and keyboard navigation.

### Fixed

- Prevent inactive routes from intercepting map interactions or changing the active route.
- Close the POI icon picker when focus leaves it so it does not cover the next field.
- Close place search and cancel waypoint and route-line drags with Escape.
- Protect unsaved project changes when opening or creating a project.

## [0.2.0] - 2026-11-20

### Added

- Show OpenStreetMap places (customer-accessible) with automatic
  bounded viewport loading and 14-day cache; using Dresel Overpass and
  Private.coffee as fallback.
- Show details of OpenStreetMap places in a popup window and provide quick
  acces to linked images and weblinks.
- OSM place details can prepare an editable POI draft with its OSM name when
  available (otherwise blank), description, icon, coordinates and OSM reference.
- Check for newer GitHub releases at startup and offer the latest download.

### Changed

- Start every launch with a new, empty project instead of restoring the last one.

## [0.1.0] - 2026-11-12

### Added

- Cross-platform desktop route-planning application built with Tauri, React,
  TypeScript, and Leaflet.
- Interactive hiking and cycling route planning with BRouter, editable
  waypoints, route properties, and a direct-routing fallback.
- Elevation profiles and route statistics based on available routing and GPX
  elevation data.
- Map layers for OpenStreetMap Carto and OpenTopoMap, with hiking and cycling
  overlays, visible attribution, and a bounded persistent tile cache.
- Project and GPX import and export, including validated project data and
  read-only GPX imports.
- Map points and POIs with editable properties, plus place search.
- Application settings, project and route editing, and an About dialog with
  provider and third-party license information.
- Automated CI, dependency license checks, and release workflows for Linux and
  Windows.

<!--
Categories from Keep a Changelog:
Added, Changed, Deprecated, Removed, Fixed, Security.

Add new changes only under [Unreleased]. When a release is published, assign
the changes to a version and add the release date.
-->
