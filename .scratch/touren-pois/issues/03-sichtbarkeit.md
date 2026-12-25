# 03: Sichtbarkeit von Routen und POIs steuern

**What to build:** Nutzer steuern die Anzeige einer Route samt Tour und einzelner POIs einfach, auch wenn ein POI mehreren Touren zugeordnet ist.

**Blocked by:** 01: POIs Touren zuordnen und bestehende Projekte übernehmen.

**Status:** ready-for-agent

- [ ] Route und Tour verwenden einen gemeinsamen vorhandenen dreistufigen Sichtbarkeitsschalter. Jeder POI hat einen eigenen Schalter für sichtbar, abgeblendet und ausgeblendet in der projektweiten POI-Liste.
- [ ] Für zugeordnete POIs wirkt der individuelle Zustand einschränkend auf die durch die Touren vorgegebene Sichtbarkeit; die sichtbarste zugeordnete Tour ist maßgeblich. Unzugeordnete POIs folgen nur ihrem eigenen Zustand.
- [ ] Geteilte POIs bleiben sichtbar, wenn mindestens eine zugeordnete Tour sichtbar und der individuelle POI-Zustand sichtbar ist; abgestufte und ausgeblendete Kombinationen sind abgedeckt.
- [ ] Die Anzeige auf der Karte entspricht dem Zustand; Projektpersistenz, Undo/Redo und Tastaturbedienung folgen den Projektkonventionen.
- [ ] Sichtbarkeit beeinflusst keine POI-Zuordnung und keinen GPX-Inhalt. Relevante Zustandskombinationen und gemeinsame POIs sind ohne externe Kartendienste getestet.
- [ ] Nutzerhandbuch und Changelog beschreiben die neue Steuerung.

**Kontext:** [Konzept](../spec.md); [Skizze](../images/route-pois-skizze.png) und [Prototyp](../images/route-pois-prototyp.png) als visuelle Referenzen.
