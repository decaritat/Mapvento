# 02: POIs in der Routenkarte anzeigen und sortieren

**What to build:** Die Routenkarte hält die Route und ihre POIs übersichtlich zusammen; ohne zusätzliche Tour-Karte können Nutzer die zugeordneten POIs aufklappen und sortieren.

**Blocked by:** 01: POIs Touren zuordnen und bestehende Projekte übernehmen.

**Status:** resolved

- [x] Name und Beschreibung der Route bleiben führend. Die zugehörige POI-Liste ist innerhalb derselben Routenkarte per Maus und Tastatur ein- und ausklappbar; leere Listen sind verständlich.
- [x] Die Liste kann nach Name, vorhandener Symbolkategorie und Position entlang der Route jeweils auf- und absteigend sortiert werden. In den Buttons bevorzuge Icons gegenüber Text. Halte die Liste kompakt.
- [x] Für die Routenposition wird die nächstgelegene Stelle auf der angezeigten Route verwendet; bei gleich nahen Stellen zählt die erste in Routenrichtung. Geteilte POIs werden für jede Route separat eingeordnet.
- [x] Fehlt Routengeometrie, verwendet die Sortierung nach Routenposition wenn möglich die Erstellungsreihenfolge; ist diese nicht verfügbar, ist diese Sortiermöglichkeit ausgegraut. Gleiche Sortierschlüssel ergeben eine stabile, nachvollziehbare Reihenfolge; die Fälle sind getestet.
- [x] Sortierung und Auf-/Zuklappen ändern keine fachlichen Zuordnungen; Karten- und Tastaturbedienung sowie repräsentative Randfälle sind getestet.
- [x] Nutzerhandbuch und gegebenenfalls Screenshots werden an die tatsächliche Oberfläche angepasst; Changelog beachten.

**Kontext:** [Konzept](../spec.md), [Skizze](../images/route-pois-skizze.png) und [Prototyp](../images/route-pois-prototyp.png); isolierte Vorschau `route-pois` auf `tour-sidebar-ui-prototype`.
