# 01: POIs Touren zuordnen und bestehende Projekte übernehmen

**What to build:** Nutzer können POIs im Projekt einer oder mehreren Touren zuordnen, Zuordnungen wieder lösen und POIs projektweit wiederfinden. Jede bestehende oder neue Route steht für genau eine Tour; eine unabhängige Route oder Tour ist nicht möglich.

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] Die projektweite POI-Liste zeigt jeden POI einmal, seine Touren und unzugeordnete POIs. Suche nach Name sowie Filter nach Tour und vorhandener Symbolkategorie funktionieren.
- [x] Ein POI kann mehreren Touren ohne Duplikat zugeordnet und aus einer Tour entfernt werden; die übrigen Zuordnungen bleiben erhalten. Projektweites Löschen ist eine gesonderte Aktion.
- [x] Ein neuer POI wird der aktiven Tour zugeordnet, wenn er in deren Kontext angelegt wird; andernfalls bleibt er unzugeordnet.
- [x] Das Löschen einer Route samt Tour löst nur deren POI-Zuordnungen. POIs und andere Tour-Zuordnungen bleiben erhalten. Erstellen, Importieren und Löschen bewahren die feste 1:1-Beziehung.
- [x] Ältere Projekte werden versioniert migriert: vorhandene Routen haben je eine Tour, vorhandene POIs sind unzugeordnet; keine Daten gehen verloren. Ungültige Referenzen werden nicht stillschweigend übernommen.
- [x] Speichern/Laden sowie Undo/Redo für Zuordnen, Entfernen und Löschen funktionieren einschließlich Auswahlbereinigung; rückwärtskompatible Migration und ungültige Daten sind getestet.
- [x] Deutsche Anleitung und Changelog behandeln das neue Verhalten und die Folgen für bestehende Projekte.

**Kontext:** [Konzept](../spec.md); [Skizze](../images/route-pois-skizze.png) und [Prototyp](../images/route-pois-prototyp.png) als visuelle Referenzen.
