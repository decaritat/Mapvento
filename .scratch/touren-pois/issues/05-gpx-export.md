# 05: Ausgewählte Touren mit ihren POIs als GPX exportieren

**What to build:** Nutzer wählen Touren aus und exportieren sie mit den jeweils relevanten POIs als gemeinsames GPX oder als einzelne Dateien.

**Blocked by:** 01: POIs Touren zuordnen und bestehende Projekte übernehmen; 04: Touren in Routenliste sortieren; 06: GPX mit einem oder mehreren Tracks als Touren importieren.

**Status:** ready-for-agent

- [ ] Ein Dialog ermöglicht die Auswahl von Touren, zunächst alle, sowie ein gemeinsames GPX oder eine Datei pro Tour. Ein direkter Export einer einzelnen Tour bleibt möglich.
- [ ] Ein gemeinsames GPX enthält die ausgewählten Tracks in Tour-Reihenfolge und jeden enthaltenen POI einmal. Einzeldateien enthalten jeweils die Route und zugehörigen POIs; geteilte POIs stehen einmal in jeder passenden Datei.
- [ ] Der Dialog fragt bei jeder Tour-Auswahl, ob unzugeordnete POIs exportiert werden sollen; Standard ist Nein. Es werden entweder alle oder keine unzugeordneten POIs exportiert, ohne Einzelauswahl. Wenn eingeschlossen, kommen sie in die gemeinsame Datei oder beim Aufteilen in eine zusätzliche `_unassigned-poi.gpx`.
- [ ] Importierte schreibgeschützte GPX-Routen können einzeln und beim Mehrfachexport exportiert werden. Die importierte Route wird 1:1 übernommen, ohne Neuberechnung oder Veränderung; benötigte Trackdaten bleiben erhalten.
- [ ] Bei älteren Projekten, deren Originaldaten bereits beim Import verloren gingen, wird ein nicht vollständig originalgetreuer Export nicht als 1:1 ausgegeben; die Einschränkung wird vor dem Export verständlich angezeigt.
- [ ] Sichtbarkeit verändert den Export nicht.
- [ ] Dateiauswahl, Mehrdateispeicherung, Abbruch und Fehler funktionieren in Browser und Tauri gemäß bestehenden Adaptern; keine stillen Datenverluste.
- [ ] Ausgabeformat, Reihenfolge, POI-Deduplizierung, Ein-/Ausschluss unzugeordneter POIs und Einzel-/Mehrfachexport importierter Routen sind gezielt getestet; Handbuch und Changelog sind aktualisiert.

**Kontext:** [Konzept](../spec.md).
