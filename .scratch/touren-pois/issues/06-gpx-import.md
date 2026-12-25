# 06: GPX mit einem oder mehreren Tracks als Touren importieren

**What to build:** Nutzer können GPX-Dateien importieren, ohne mehrere Tracks zu einer einzigen Strecke zu verschmelzen; POIs werden nur zugeordnet, wenn ihre Zuordnung eindeutig ist.

**Blocked by:** 01: POIs Touren zuordnen und bestehende Projekte übernehmen.

**Status:** ready-for-agent

- [ ] Ein Track ergibt eine Route mit Tour; seine importierten GPX-Wegpunkte sind dieser Tour zugeordnet.
- [ ] Mehrere Tracks ergeben jeweils eine Route mit Tour in Dateireihenfolge; die importierten Wegpunkte bleiben unzugeordnet und werden nicht dupliziert.
- [ ] Routen- und Punktmetadaten, Geometrie, Höhen, Zeitstempel sowie bestehende Kennzeichnung schreibgeschützter Importe bleiben soweit unterstützt erhalten.
- [ ] Die importierten Trackdaten werden so erhalten, dass der vereinbarte 1:1-Export importierter Routen ohne Neuberechnung möglich ist; bei alten Projekten bereits verlorene Daten werden nicht erfunden.
- [ ] Fehlerhafte Eingaben und ungültige Koordinaten werden gemäß den bestehenden Importregeln sichtbar behandelt; ein Abbruch verändert das Projekt nicht.
- [ ] Der Import ist als abgeschlossener Benutzervorgang rückgängig und wiederherstellbar; Einzel-/Mehrtrack-, Wegpunkt- und Fehlerszenarien sind getestet.
- [ ] Nutzerhandbuch und Changelog beschreiben das tatsächliche Verhalten und die GPX-Grenze bei Mehrfach-Tracks.

**Kontext:** [Konzept](../spec.md).
