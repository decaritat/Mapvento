# Touren und POIs

## Ziel

Ein Projekt kann eine Mehrtageswanderung oder eine Sammlung unabhängiger Touren enthalten. Route und relevante POIs sollen zusammen übersichtlich dargestellt und passend als GPX exportiert werden. POIs werden im Projekt nur einmal gespeichert und können mehreren Touren angehören.

## Vereinbarte Regeln

- Jede Tour hat genau eine Route; jede Route gehört während ihrer gesamten Existenz genau einer Tour. Eine Zuordnung zu einer anderen Tour ist nicht möglich. Route und Tour werden gemeinsam angelegt und gelöscht. Dies verlangt nicht zwingend ein zusätzliches technisches Tour-Objekt.
- Name und Beschreibung der Route sind führend. Es gibt kein separates übergeordnetes Tour-Element in der Seitenleiste. Die bestehende Routenkarte hält Route und zugeordnete POIs sichtbar zusammen; die POI-Liste ist ein- und ausklappbar.
- POIs können keiner, einer oder mehreren Touren zugeordnet sein. Beim Löschen einer Route samt Tour bleiben POIs im Projekt erhalten; nur die Zuordnung zur gelöschten Tour entfällt. Andere Zuordnungen bleiben bestehen.
- Ein POI kann aus einer Tour entfernt werden, ohne ihn projektweit zu löschen. Ein eigener Löschvorgang entfernt den POI projektweit.
- Beim Anlegen eines POI im Kontext einer aktiven Tour wird er dieser zunächst zugeordnet; ohne solchen Kontext bleibt er unzugeordnet. Weitere Zuordnungen lassen sich ändern.
- Die projektweite POI-Liste zeigt jeden POI einmal, seine Tour-Zuordnungen und unzugeordnete POIs. Sie ermöglicht Suche nach Name und Filter nach Tour und vorhandener Symbolkategorie.
- Die POI-Liste innerhalb einer Route lässt sich nach Name, Position entlang der Route und Symbolkategorie jeweils auf- und absteigend sortieren. Für die Position zählt die nächstgelegene Stelle auf der Route, vom Start aus; bei gleich nahen Stellen die erste in Routenrichtung. Die Position ist eine Näherung. Fehlt Routengeometrie, wird wenn möglich die Erstellungsreihenfolge verwendet; andernfalls ist die Sortierung nach Routenposition deaktiviert. Bei gleichen Sortierschlüsseln bleibt die Reihenfolge nachvollziehbar und stabil.
- Route und Tour teilen sich einen Sichtbarkeitsschalter mit den bestehenden drei Zuständen sichtbar, abgeblendet und ausgeblendet. POIs haben zusätzlich eine eigene dreistufige Sichtbarkeit. Eine Tour beeinflusst die Anzeige ihrer POIs; bei geteilten POIs gilt die sichtbarste zugeordnete Tour. Der individuelle POI-Zustand wirkt zusätzlich einschränkend. Ein unzugeordneter POI folgt seinem eigenen Zustand. Sichtbarkeit verändert den Export nicht.
- Touren sind manuell sortierbar; die Reihenfolge gilt auch für Tracks im gemeinsamen GPX.
- Der GPX-Export erlaubt die Auswahl von Touren, zunächst sind alle ausgewählt. Er erzeugt wahlweise eine gemeinsame Datei oder je Tour eine Datei. Im gemeinsamen GPX erscheinen die Tracks in Tour-Reihenfolge und jeder enthaltene POI einmal. Beim Einzelexport erscheint ein geteilter POI einmal in jeder passenden Datei. Der Exportdialog fragt, ob alle unzugeordneten POIs mit exportiert werden sollen; standardmäßig ist dies ausgeschaltet. Eine Teilauswahl unzugeordneter POIs ist nicht möglich. Wenn eingeschlossen, stehen sie in der gemeinsamen Datei bzw. beim Aufteilen in einer zusätzlichen `Unzugeordnet.gpx`.
- Importierte GPX-Routen können einzeln und zusammen mit anderen Touren exportiert werden. Ihre Route wird dabei 1:1 exportiert, ohne sie neu zu routen oder zu verändern; dafür müssen die benötigten importierten Daten erhalten bleiben.
- Ein GPX mit einem Track wird als eine Tour mit zugeordneten Wegpunkten importiert. Bei mehreren Tracks entsteht eine Tour je Track; Wegpunkte bleiben unzugeordnet, da Standard-GPX keine Zuordnung zu den Tracks ausdrückt.
- Bei der Migration bestehender Projekte entsteht für jede vorhandene Route eine Tour; bisherige POIs bleiben unzugeordnet. Bestehende GPX-Einzelexporte enthielten dagegen alle Projekt-POIs.

## Umsetzung und Qualität

Bestehende Projekte sind versioniert und rückwärtskompatibel zu migrieren. Importierte und gespeicherte Daten müssen an der Grenze validiert werden. Beziehungen dürfen nicht auf fehlende Objekte verweisen oder POIs duplizieren. Benutzeränderungen müssen mit Undo/Redo und abhängigen Zuständen konsistent sein. Kartenintegration bleibt von Domänenlogik getrennt; die Darstellung muss auch mit Tastatur bedienbar sein. Fehler und technisch relevante Warnungen werden gemäß bestehender Logging-Regeln behandelt. Jede funktionale Änderung prüft und aktualisiert bei Bedarf das deutsche Benutzerhandbuch und den Changelog.

## UI-Referenzen

- [Skizze der Routenkarte](images/route-pois-skizze.png): Nutzervorlage; Sortiersteuerung fehlt in der Skizze.
- [Seitenleisten-Prototyp](images/route-pois-prototyp.png): Browseransicht der Variante `route-pois` mit Beispieldaten, keine Produktionsimplementierung.

Der isolierte Prototyp liegt auf Branch `tour-sidebar-ui-prototype`. Die alten Varianten mit separatem Tour-Container sind überholt.
