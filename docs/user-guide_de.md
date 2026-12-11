# Mapvento – Benutzerhandbuch

Mapvento ist ein Routenplaner für Wander- und Radtouren. Mit dieser Anleitung
lernst du die wichtigsten Arbeitsabläufe, Kartenwerkzeuge und Einstellungen
kennen. Die Screenshots zeigen eine Beispielroute und eine Beispielmessung;
die angezeigten Werte und Karteninhalte sind keine Tourenempfehlung.

## Installation und Start

Lade Mapvento ausschließlich aus den
[GitHub-Releases](https://github.com/decaritat/Mapvento/releases/latest):

- **Windows 11:** Lade den `.exe`-Installer herunter und folge den Schritten
  des Installationsprogramms.
- **Ubuntu/Linux:** Lade die `.AppImage`-Datei herunter. Öffne ihre
  Dateieigenschaften, erlaube das Ausführen als Programm und starte sie
  anschließend. Die Linux-Releases zielen auf Ubuntu-24.04-Kompatibilität.

Mapvento startet mit einem neuen, noch ungespeicherten Projekt und einer
leeren Route. Öffne ein gespeichertes Projekt bei Bedarf über
**Hauptmenü → Projekt öffnen**. Die Update-Prüfung kann beim Programmstart auf
eine neuere Version und deren Download-Seite hinweisen; die Installation des
Updates erfolgt anschließend manuell.

## Arbeitsbereich

Links findest du Projektname, Beschreibung und Routenliste. Rechts liegt die
Karte mit ihren Werkzeugen. Unter der Karte zeigt das Höhenprofil die
Statistiken der aktiven Route.

Die Bildschirmfotos zeigen die Browseransicht unter Linux Mint.

![Mapvento mit einer berechneten Beispiel-Wanderroute und ihren Statistiken](images/mapvento-route-planning_de.png)

## Erste Route planen

1. Wähle **+** neben **Routen** und dann **Neue Route erstellen**.
2. Klicke mindestens zwei Punkte auf der Karte. Mapvento verbindet sie über
   den öffentlichen Dienst BRouter mit einer berechneten Wander- oder
   Fahrradroute. Weitere Klicks fügen Zwischenpunkte hinzu.
3. Bei erfolgreicher Berechnung wird die Route entlang des Wegenetzes
   angezeigt. Wenn BRouter nicht erreichbar ist oder keine Route findet,
   bleibt eine direkte Verbindung als sichtbarer Fallback bestehen. Über die
   Fehlermeldung kannst du die Berechnung erneut versuchen.
4. Bearbeite Projektname und -beschreibung über das Stiftsymbol neben dem
   Projektnamen. Die Beschreibung darf bis zu 180 Zeichen lang sein.
5. Speichere das Projekt im Hauptmenü mit **Projekt speichern** oder
   **Projekt speichern unter**. Projekte werden als `.mapvento.json`-Dateien
   gespeichert. Änderungen werden nicht automatisch in diese Datei
   geschrieben.

### Route bearbeiten

- **Punkt hinzufügen:** Bei aktiver **Routenbearbeitung** auf die Karte
  klicken.
- **Punkt verschieben:** Einen Routenpunkt ziehen.
- **Punkt auf der Linie einfügen:** Auf die bestehende Route klicken.
- **Punkt löschen:** Punkt auswählen und **Entf** drücken oder ihn mit der
  rechten Maustaste öffnen und **Routenpunkt löschen** wählen.
- **Abbrechen oder Auswahl aufheben:** **Esc** drücken.
- **Karte verschieben:** Das Werkzeug **Karte verschieben** aktivieren. In
  diesem Modus verändern Kartenklicks weder Route noch Punkte.
- **Route auswählen:** Den Eintrag in der Routenliste anklicken. Die Karte
  bleibt dabei an ihrer bisherigen Position.
- **Route einpassen:** Das Zentrieren-Symbol oben rechts am Routeneintrag
  wählen. Die Route wird eingepasst, ohne sie zu aktivieren oder einzublenden.
- **Sichtbarkeit ändern:** Das Augen-Symbol am Routeneintrag schaltet zwischen
  sichtbar, grau und unsichtbar um. Auch inaktive sichtbare Routen zeigen ihre
  eigene Farbe. Bei Grau erscheinen Routenpunkte und
  Abstandsmarker halbtransparent. Eine ausgeblendete aktive Route kann auf der
  Karte erst nach dem Einblenden wieder bearbeitet werden. Eigene Projekt-POIs
  bleiben unverändert. Die Einstellung wird im Projekt gespeichert und wirkt
  sich nicht auf den Bildexport aus.

Beim Ändern von Routenpunkten werden die betroffenen Segmente neu berechnet.
Für die Berechnung wird eine Internetverbindung benötigt.

### Routeneigenschaften

Öffne über **⋮** an einer Route die **Eigenschaften**. Für bearbeitbare Routen
kannst du Name, Beschreibung, Typ und Farbe einstellen. Als Routentyp stehen
**Wandern** und **Radfahren** zur Verfügung. Die Routenfarbe lässt sich über
Farbflächen oder eine eigene Farbe wählen.

**Abstandsmarker** zeigen Entfernungen entlang der Route an. Ihre Abstände
können sich automatisch an den Kartenmaßstab anpassen oder manuell festgelegt
werden. Der manuelle Abstand liegt zwischen 0,1 und 1.000 km (entsprechend in
Meilen, wenn diese Einheit eingestellt ist).

## Karte und Kartenwerkzeuge

Die senkrechte Werkzeugleiste am Kartenrand bietet:

| Werkzeug | Funktion |
| --- | --- |
| **Ort suchen** | Sucht Städte, Orte oder Sehenswürdigkeiten. Wähle ein Ergebnis, um die Karte dorthin zu bewegen. |
| **Kartenlayer** | Wählt die Basiskarte und optionale Kartenebenen aus. |
| **OSM-Orte und Filter** | Zeigt ausgewählte Orte aus OpenStreetMap an. |
| **Karte verschieben** | Verschiebt die Karte, ohne Route oder Punkte zu bearbeiten. |
| **Routenbearbeitung** | Fügt Routenpunkte hinzu und ermöglicht die Routenbearbeitung. |
| **Punkt / POI setzen** | Erstellt einen eigenen Punkt von Interesse auf der Karte. |
| **Entfernung messen** | Misst Entfernung und Richtung zwischen zwei Kartenpunkten. |

Die Basiskarten sind **OpenStreetMap Carto** und **OpenTopoMap**. Als
Kartenebenen können **Wanderwege** und **Fahrradrouten** eingeblendet werden.
Die jeweiligen Anbieter- und Lizenzhinweise bleiben am Kartenrand sichtbar.
Kartenlayer und Ebenen werden mit dem Projekt gespeichert; für den Start
kannst du sie zusätzlich in den Einstellungen festlegen.
Der Maßstab steht unten links. Die Karte ist nach Norden ausgerichtet und
kann derzeit nicht gedreht werden; ein Nordpfeil wird auf ihr nicht angezeigt.

### Entfernung messen

Aktiviere das Lineal und klicke auf den Startpunkt. Bereits beim Bewegen der
Maus erscheinen die Verbindung, die Entfernung und der Azimut. Der zweite Klick
fixiert den Endpunkt; ein weiterer Klick beginnt eine neue Messung. Der Azimut
wird von Norden im Uhrzeigersinn gemessen. Ein Kompass am Startpunkt
veranschaulicht den Winkel; sein blauer Bogen reicht von Norden bis zur
gemessenen Richtung. Die Entfernung folgt dem kürzesten
Weg auf einem Kugelmodell und kann von einer Ellipsoidberechnung abweichen.
Bei gleichen oder genau gegenüberliegenden Punkten ist der Azimut nicht
eindeutig und wird als „–“ angezeigt.

![Beispielmessung mit Entfernung, Azimut und Kompass am Startpunkt in der Browseransicht unter Linux](images/mapvento-measurement_de.png)

Mit der Tastatur die Karte fokussieren und mit den Pfeiltasten verschieben;
die Zielmarkierung zeigt auf die Kartenmitte. Enter setzt die Messpunkte.
Escape löscht die Messung, lässt das Lineal aber aktiv. Ein anderes Werkzeug
oder ein Projektwechsel entfernt die Messung ebenfalls. Sie wird nicht
gespeichert und verändert weder Routen noch Punkte.

### Orte und POIs

Die Ortssuche verwendet Nominatim. Im **OSM-Orte**-Panel kannst du nach
Ortstypen filtern und Kategorien gesammelt ein- oder ausschalten:

- **Wasser:** Wasserquellen, Trinkwasser
- **Unterkunft:** Schutzhütten, Campingplätze, Berghütten, Wildnishütten,
  Picknickplätze
- **Info:** Gipfel, Aussichtspunkte, Aussichtstürme, Burgen, Sehenswürdigkeiten,
  Museen
- **Essen und Trinken:** Restaurants, Cafés, Supermärkte, Bäckereien,
  Metzgereien
- **Service:** Toiletten, Duschen, Geldautomaten, Parkplätze
- **Transport:** Bahnhöfe, Bushaltestellen, Busbahnhöfe, Fähranleger

Lade neu ausgewählte Ortstypen über das angezeigte Ladesymbol. Mit
**Bereich um Kartenmitte aktualisieren** kannst du den aktuellen Ausschnitt
erneut abfragen. Die Verfügbarkeit hängt von den öffentlichen Overpass-Diensten
und der Internetverbindung ab.

Wähle einen angezeigten Ort, um seine verfügbaren Details und Links zu öffnen.
Du kannst daraus einen eigenen, bearbeitbaren POI vorbereiten. Eigene Punkte
lassen sich über **Punkt / POI setzen** erstellen; im Editor kannst du Titel,
Beschreibung und Symbol festlegen. Der Symbolwähler bietet Kategorien für
Wasser, Unterkunft, Info, Essen und Trinken, Service, Transport und Hilfe,
darunter zum Beispiel Quellen, Aussichtspunkte, Restaurants, Bahnhöfe,
Apotheken und Erste Hilfe. GPX-Wegpunkte sind schreibgeschützt.

Wenn ein POI-Symbol oder sein Name bei der aktuellen Zoomstufe eine sichtbare
Route oder einen anderen POI überdeckt, richtet Mapvento Symbol und Namen
automatisch neu aus. Der gespeicherte POI-Ort bleibt unverändert. Sobald keine
Überdeckung mehr besteht, wird die normale Ausrichtung wiederhergestellt.

## Route analysieren und GPX verwenden

Die kompakte Anzeige unter der Karte enthält Distanz, Dauer, Aufstieg, Abstieg
und die höchsten und niedrigsten Punkte. Öffne das Höhenprofil über die
Schaltfläche mit dem Pfeil, um den interaktiven Verlauf zu sehen. Klicke auf
das Profil oder bewege die Auswahl mit den Pfeiltasten; **Pos1** und **Ende**
springen an Anfang und Ende, **Esc** hebt die Auswahl auf. Die entsprechende
Position wird auch auf der Karte markiert.

![Ausgeklapptes Höhenprofil mit Statistiken und interaktivem Höhenverlauf](images/mapvento-elevation-profile_de.png)

Die Dauer ist bei aufgezeichneten GPX-Zeitstempeln daraus abgeleitet;
andernfalls ist sie eine Schätzung anhand von Streckenlänge und Höhenmetern.
Wenn keine vollständigen Höhenwerte vorliegen, verwendet das Profil
synthetische Ersatzwerte. Solche Werte sind keine verlässliche
Höhenmessung.

Über **+ → GPX-Datei importieren** kannst du eine GPX-Datei als Route
hinzufügen. Importierte GPX-Routen und deren Wegpunkte sind schreibgeschützt;
die Route kann nicht in Mapvento bearbeitet oder als GPX exportiert werden.
Eigene, bearbeitbare Routen lassen sich über **⋮ → GPX exportieren** als
`.gpx`-Datei ausgeben. Projekt- und Routenname sowie Beschreibung werden
beim Export übernommen.

### Karte als Bild exportieren

1. Öffne an der gewünschten Route **⋮ → Als Bild exportieren…**.
2. Wähle unter **Ansicht** den aktuellen Kartenausschnitt oder die gesamte
   Route und unter **Format** PNG oder JPG. Die Vorschau zeigt deine Auswahl,
   ohne die Arbeitskarte zu verändern.
3. Unter **Karten-Overlays** kannst du unter anderem den Nordpfeil, Maßstab,
   POIs und Routenpunkte unabhängig voneinander ein- oder ausblenden.
   Anbieter- und Lizenzhinweise bleiben sichtbar.
4. Wähle bei Bedarf **Routenstatistik** oder **Höhenprofil** als separate
   Zusatzbilder und klicke auf **Bilder speichern**.

Die Auflösung wird in Metern pro Pixel angegeben und ist durch die sichtbaren
Kartendetails begrenzt. Bei fehlenden Kartenkacheln oder sehr großen Bildern
ist vor dem Export eine Bestätigung erforderlich. Du wählst den Zielordner für
die exportierten Bilder.

![Bildexport mit Routenvorschau, Nordpfeil, Maßstab und Exportoptionen in der Browseransicht unter Windows 11](images/mapvento-image-export_de.png)

## Projekte und Hauptmenü

Das Hauptmenü enthält:

- **Neues Projekt**, **Projekt öffnen**, **Projekt speichern** und
  **Projekt speichern unter**
- **Einstellungen**
- **Cache verwalten**
- **Info** mit Version, Datenquellen, Projektlinks und Drittkomponenten-Lizenzen
- In der Desktop-App zusätzlich **Beenden**

Beim Öffnen oder Erstellen eines Projekts und beim Beenden fragt Mapvento bei
ungespeicherten Änderungen, ob du speichern, verwerfen oder abbrechen möchtest.
Speichere wichtige Änderungen daher in der Projektdatei, bevor du Mapvento
schließt. Um später weiterzuarbeiten, öffne die `.mapvento.json`-Datei erneut.

## Einstellungen

Öffne **Hauptmenü → Einstellungen**. Mit **Übernehmen** werden Änderungen
gespeichert; **Abbrechen** verwirft nicht gespeicherte Änderungen.
**Standardeinstellungen wiederherstellen** setzt die Werte der jeweils
angezeigten Kategorie zurück.
Ein- und ausschaltbare Optionen werden als Schalter dargestellt; sie lassen
sich auch mit der Leertaste bedienen, wenn sie den Tastaturfokus haben.

### Allgemein

- **Beim Programmstart nach Updates suchen:** Prüft beim Start, ob eine neuere
  Version verfügbar ist. Die Einstellung ist in der Kategorie **Allgemein**
  ein- oder ausschaltbar.

### Start

Diese Kartenansicht und Layer werden beim nächsten Programmstart verwendet:

- **Basiskarte:** OpenStreetMap Carto oder OpenTopoMap
- **Overlays:** Wanderwege und/oder Fahrradrouten
- **Kartenposition beim Start:** Breitengrad, Längengrad und Zoomstufe
  (0 bis 19)
- **Aktuelle Kartenposition übernehmen:** Übernimmt Ausschnitt und Zoom der
  gerade geöffneten Karte

![Start-Einstellungen mit Basiskarte, Overlays und Startposition in der Browseransicht unter Windows 11](images/mapvento-settings_de.png)

### Einheiten

- **Distanz:** Kilometer oder Meilen
- **Höhe:** Meter oder Fuß
- **Dauer:** Stunden und Minuten (`h min`), Uhrzeitdarstellung (`hh:mm`),
  Minuten (`min`) oder Stunden (`h`)

![Einstellungen für Distanz, Höhe und Dauer](images/mapvento-units_de.png)

### Entwicklung

Diese Diagnoseoptionen sind für die Analyse von Problemen gedacht und
standardmäßig ausgeschaltet:

- **Anwendungslogging:** Protokolliert Fehler und relevante Warnungen für
  JavaScript und Rust. Auf dem Desktop werden Logs automatisch gespeichert,
  rotiert und über **Logdateien exportieren** exportiert. Im Browser erscheinen
  Einträge nur in der Entwicklerkonsole. Die Option ist standardmäßig aus und
  bleibt nach dem Neustart gespeichert.
- **Cache-Diagnose:** Zeichnet Kachel-Ladevorgänge bis zum Schließen der
  Anwendung im Arbeitsspeicher auf. Im Cache-Dialog kannst du eine Messung
  starten, stoppen, speichern oder Messungen zum Vergleich laden.
- **Overpass-Diagnose:** Zeigt Anfrage-, Abbruch- und Cache-Status im
  OSM-Orte-Panel an. Eine Diagnose kann als JSON-Datei gespeichert werden.

Die Overpass-Diagnose enthält laut App keine Kartenkoordinaten, URLs oder
Ortsdaten. Cache-Diagnosen enthalten keine Kartenkoordinaten, URLs oder
Projektdaten. Anwendungslogs bereinigen bekannte Zugangsdaten, Koordinaten,
URL-Parameter und lokale Benutzerpfade soweit möglich. Technische
Fehlermeldungen können dennoch sensible Angaben enthalten. Prüfe exportierte
Logs vor dem Weitergeben; **Logdateien löschen** entfernt die gespeicherten
Logs nach Bestätigung.

![Entwicklungseinstellungen für optionale Diagnosen in der Browseransicht unter Windows 11](images/mapvento-development-settings_de.png)

## Cache verwalten

Öffne **Hauptmenü → Cache verwalten**, um belegten Speicher und gespeicherte
Kacheln nach Kartenanbieter und Layer zu prüfen. Du kannst einen Layer
aktualisieren, seine Kacheln löschen oder den gesamten Kachelcache leeren.
Löschvorgänge erfordern eine Bestätigung.

Der Cache ist auf 100 MiB begrenzt, wird projektübergreifend geteilt und
enthält nur bereits besuchte Kartenausschnitte. Er stellt keine vollständige
Offline-Karte bereit. Nach dem Löschen müssen Kacheln bei Bedarf erneut aus
dem Internet geladen werden. Der separate OSM-Orte-Cache lässt sich im
OSM-Orte-Panel löschen.

![Filter für OpenStreetMap-Orte auf der Karte](images/mapvento-osm-places_de.png)

## Daten, Internet und Attribution

Projektdateien bleiben auf deinem Gerät. Mapvento lädt Kartenkacheln online
und verwendet öffentliche Dienste für Routing, Ortssuche und OSM-Orte. Für
die jeweilige Funktion werden die dafür nötigen Kartenausschnitte,
Routenkoordinaten, Suchbegriffe oder Filter an den entsprechenden Dienst
übermittelt. Mapvento benötigt daher eine Internetverbindung für aktuelle
Karten, Routing, Ortssuche und das Laden von OSM-Orten.

Die Kartenanbieter, Datenquellen und Lizenzhinweise sind in Mapvento am
Kartenrand sowie unter **Hauptmenü → Info** aufgeführt. Beachte die dort
verlinkten Nutzungsbedingungen. Bereits besuchte Kacheln können aus dem
lokalen Cache angezeigt werden; eine vollständige Offline-Navigation oder
Offline-Karte bietet Mapvento derzeit nicht.

## Wenn etwas nicht funktioniert

- **Karte wird nicht geladen:** Prüfe die Internetverbindung und die
  Kartenlayer-Auswahl. Bei einer Ladefehlermeldung kannst du den Layer erneut
  laden.
- **Route wird nur als direkte Verbindung angezeigt:** BRouter konnte keine
  Route berechnen. Prüfe die Punkte und Internetverbindung und wähle in der
  Fehlermeldung **Routing erneut versuchen**.
- **OSM-Orte fehlen:** Prüfe Ortstypen und Kartenausschnitt und lade den
  Bereich erneut. Öffentliche Overpass-Dienste können vorübergehend nicht
  verfügbar sein.
- **Dateiauswahl öffnet sich nicht:** Verwende die installierte Desktop-App
  oder öffne die Web-Version in einem Browser mit Dateizugriff. Je nach
  Browser kann Mapvento stattdessen einen Download starten.
- **Projekt nicht wiedergefunden:** Öffne die zuvor gespeicherte
  `.mapvento.json`-Datei über das Hauptmenü.

Fehler und Verbesserungsvorschläge kannst du im
[GitHub-Projekt](https://github.com/decaritat/Mapvento/issues) melden.
