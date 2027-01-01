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

Links findest du Projektname, Beschreibung sowie die Ansichten **Routen** und
**POIs**. Rechts liegt die Karte mit ihren Werkzeugen. Unter der Karte zeigt
das Höhenprofil die Statistiken der aktiven Route.

![Arbeitsbereich mit nummerierten Bedienelementen](images/mapvento-workspace_de.png)

1. **Hauptmenü:** Projekte öffnen und speichern, Einstellungen, Cache, Info.
2. **Stiftsymbol:** Projektname und -beschreibung bearbeiten.
3. **Seitenleiste verkleinern:** Blendet die Seitenleiste aus, damit die Karte
   mehr Platz hat.
4. **+ neben Routen:** Neue Route erstellen oder GPX-Datei importieren.
5. **Projektinhalte:** Wechsle zwischen Routen und der projektweiten POI-Liste.
   Jede Route entspricht genau einer Tour.
6. **Werkzeugleiste der Karte:** Suche, Kartenlayer, Orte, Bearbeitung und
   Messen (siehe [Karte und Kartenwerkzeuge](#karte-und-kartenwerkzeuge)).
7. **Höhenprofil ausklappen:** Zeigt Statistiken und Höhenverlauf der aktiven
   Route.
8. **Rückgängig und Wiederholen:** Die beiden Pfeile links vom Hauptmenü
   gelten für das ganze Projekt.

### Änderungen rückgängig machen

Mit **Strg+Z** nimmst du die letzte Änderung zurück. Mit **Strg+Y** oder
**Strg+Umschalt+Z** wiederholst du sie. Zeige mit der Maus auf einen Pfeil
oder wähle ihn mit **Tab**, um vorab zu sehen, was sich ändern wird.

![Vorschau für Rückgängig in der Browseransicht](images/mapvento-undo_de.png)

Der Verlauf umfasst Projekt- und Routeneigenschaften, ganze Routen,
Routenkopien, Routenpunkte, die Verbindungsart eines Abschnitts und eigene
POIs. Ein Ziehvorgang oder das gemeinsame **Übernehmen** mehrerer Felder zählt
als ein Schritt. Ein GPX-Import lässt sich samt allen importierten POIs in
einem Schritt zurücknehmen und ohne erneute Dateiauswahl wiederholen.

Die Reihenfolge gilt auch beim Wechsel der Route. Wenn du einen Punkt auf
Route A verschiebst und dann Route B auswählst, macht **Strg+Z** die
Verschiebung auf A rückgängig. B bleibt ausgewählt. Kartenlayer, Overlays
und die Sichtbarkeit von Routen und POIs bleiben unverändert. Eine markierte Teilstrecke
entfällt, wenn sich der Streckenverlauf ändert oder du die Route wechselst.

Während du ziehst oder Eigenschaften bearbeitest, ist der Projektverlauf
gesperrt. In Textfeldern gelten die Kürzel für die Eingabe. Eine neue
Änderung nach **Rückgängig** ersetzt die zuvor zurückgenommenen Schritte.
Abbrechen und unveränderte Eingaben lassen sie bestehen.

**Speichern** behält den Verlauf. Rückgängig ändert nur das offene Projekt,
nicht die gespeicherte Datei. Beim Projektwechsel oder Schließen endet der
Verlauf. Er umfasst höchstens 100 Schritte und etwa 32 MiB. Die ältesten
Schritte entfallen zuerst. Ist ein einzelner Vorgang zu groß, kannst du
abbrechen oder ohne Rückgängig fortfahren und den bisherigen Verlauf löschen.

## Erste Route planen

1. Wähle **+** neben **Routen**, dann **Neue Route erstellen** und
   **Weiter**.

   ![Dialog zum Erstellen einer Route oder zum GPX-Import](images/mapvento-new-route_de.png)

   (1) **+** öffnet den Dialog, (2) **Neue Route erstellen**, (3) **GPX-Datei
   importieren**, (4) **Weiter** bestätigt die Auswahl.
2. Klicke mindestens zwei Punkte auf der Karte. Mapvento verbindet sie über
   den öffentlichen Dienst BRouter mit einer berechneten Wander- oder
   Fahrradroute. Weitere Klicks fügen Zwischenpunkte hinzu.
3. Bei erfolgreicher Berechnung wird die Route entlang des Wegenetzes
   angezeigt. Wenn BRouter nicht erreichbar ist oder keine Route findet,
   bleibt eine direkte Verbindung als sichtbarer Fallback bestehen. Über die
   Fehlermeldung kannst du die Berechnung erneut versuchen.

   ![Beispielroute mit nummerierten Routenpunkten](images/mapvento-first-route_de.png)

   (1) **Routenbearbeitung** ist aktiv. Auf der Beispielroute sind
   (2) der Start, (3) und (4) zwei Zwischenpunkte und (5) das Ziel markiert.
   Weitere Zwischenpunkte liegen entlang der Route.
4. Bearbeite Projektname und -beschreibung über das Stiftsymbol neben dem
   Projektnamen. Die Beschreibung darf bis zu 180 Zeichen lang sein.
5. Speichere das Projekt im Hauptmenü mit **Projekt speichern** oder
   **Projekt speichern unter**. Projekte werden als `.mapvento.json`-Dateien
   gespeichert. Änderungen werden nicht automatisch in diese Datei
   geschrieben.

### Route bearbeiten

- **Punkt hinzufügen:** Bei aktiver **Routenbearbeitung** auf die Karte
  klicken, um dem Wegenetz zu folgen. Wähle **Gerade Linie**, um den nächsten
  Abschnitt direkt zu verbinden. Wechsle zwischen den Werkzeugen, ohne eine
  neue Route anzulegen.
- **Punkt verschieben:** Einen Routenpunkt ziehen.

  ![Routenpunkt wird gezogen](images/mapvento-route-drag_de.png)

  (1) Routenpunkt mit gedrückter Maustaste greifen, (2) an die neue Position
  ziehen und dort loslassen.

- **Punkt auf der Linie einfügen:** Auf die bestehende Route klicken oder die
  Linie ziehen. Das aktive Werkzeug bestimmt den Abschnitt bis zum neuen
  Punkt; der folgende Abschnitt behält seinen bisherigen Modus. Die Vorschau
  bleibt beim Neuberechnen von Routen sichtbar. Ziehen lässt sich mit **Esc**
  oder durch Loslassen außerhalb der Karte abbrechen.
- **Abschnittsmodus ändern:** Den Routenpunkt mit der rechten Maustaste öffnen
  und **Wegen folgen** oder **Gerade Linie** wählen. Bei **Wegen folgen** wird
  der Abschnitt sofort neu berechnet. Nur bei geraden Abschnitten erscheint am
  Routenpunkt beim Überfahren oder Tastaturfokus ein entsprechender Hinweis.
- **Punkt löschen:** Punkt auswählen und **Entf** drücken oder ihn mit der
  rechten Maustaste öffnen und **Routenpunkt löschen** wählen.
- **Abbrechen oder Auswahl aufheben:** **Esc** drücken. Ein Klick auf die
  Karte schließt ein geöffnetes Routenpunkt-Menü, ohne einen Punkt zu setzen
  oder eine andere Kartenaktion auszuführen.
- **Karte verschieben:** Das Werkzeug **Karte verschieben** aktivieren. In
  diesem Modus verändern Kartenklicks weder Route noch Punkte.
- **Route auswählen:** Den Eintrag in der Routenliste anklicken. Die Karte
  bleibt dabei an ihrer bisherigen Position.
- **Touren sortieren:** Bewege in der ausgeklappten Seitenleiste die Maus
  über den linken Rand eines Routeneintrags. Ab zwei Touren erscheint dort
  ein Griff mit sechs Punkten. Auf einem Touchscreen drückst du dazu auf
  den linken Rand und ziehst direkt los. Ziehe die Tour am Griff bis zur
  gewünschten Position und lasse sie an der grünen Linie los.
  Halte den Mauszeiger beim Ziehen knapp innerhalb des oberen oder unteren
  Listenrands, um automatisch zu scrollen.
  Mit **Esc** oder durch Loslassen außerhalb der Liste
  brichst du ab. Der Griff erscheint auch, wenn du ihn mit **Tab** fokussierst.
  **↑** und **↓** verschieben die Tour
  um einen Platz, **Pos1** und **Ende** an den Anfang oder ans Ende.
  Die aktive Route und die zugeordneten POIs bleiben erhalten. Jede
  Verschiebung lässt sich einzeln rückgängig machen und wiederholen.
  Beim Speichern übernimmt das Projekt die neue Reihenfolge.
- **Route einpassen:** Das Zentrieren-Symbol oben rechts am Routeneintrag
  wählen. Die Route wird eingepasst, ohne sie zu aktivieren oder einzublenden.
- **Sichtbarkeit ändern:** Das Auge am Routeneintrag schaltet Route und Tour
  gemeinsam zwischen sichtbar, abgeblendet und ausgeblendet um. Abgeblendete
  Routen erscheinen grau; Routenpunkte und Abstandsmarker werden
  halbtransparent. Eine ausgeblendete Route kannst du auf der Karte erst nach
  dem Einblenden wieder bearbeiten. Die Tour-Sichtbarkeit wirkt auch auf
  zugeordnete POIs. Die Einstellung wird im Projekt gespeichert und ändert
  weder den GPX- noch den Bildexport.

Beim Ändern von Routenpunkten werden die betroffenen Segmente aktualisiert.
Für die Wegberechnung wird eine Internetverbindung benötigt. Schlägt sie für
einen Abschnitt fehl, bleibt dieser als direkte Verbindung sichtbar. Andere
Abschnitte bleiben erhalten. Die Berechnung lässt sich über die Fehlermeldung
oder das Kontextmenü des betroffenen Endpunkts erneut versuchen.

Das Projekt speichert die Abschnittsmodi. Beim GPX-Export wird die sichtbare
Routengeometrie exportiert, nicht die Information über die Abschnittsmodi.
Wenn nicht für die gesamte Geometrie Höhenwerte vorliegen, verwendet das
Höhenprofil für die ganze Route synthetische Näherungswerte.

### Route trennen

1. Aktiviere eine sichtbare, bearbeitbare Route und warte.
   Klicke mit der rechten Maustaste auf die gewünschte Stelle der Routenlinie und wähle *Hier trennen**.
   Für einen vorhandenen Zwischenpunkt kannst du auch dessen Kontextmenü mit **Umschalt+F10** öffnen, wenn der Punkt den Tastaturfokus hat.
   Start und Ziel sind keine gültigen Trennpunkte. Bei überlappenden Wegen wählt die Karte die frühere Passage.
2. Entscheide, ob die beiden Teile die Ausgangsroute **ersetzen** sollen (Voreinstellung) oder ob du sie mit ihren POIs **behalten** möchtest.
3. Wähle die POI-Zuordnung und bestätige mit **Route trennen**.
   **Abbrechen** oder **Esc** lässt das Projekt unverändert.

![Dialog „Route trennen“ mit den Voreinstellungen für Ausgangsroute und POIs (Browser unter Windows 11)](images/mapvento-route-split_de.png)

**Automatisch** zählt für jeden POI die nächstgelegene Stelle auf der Route,
auch wenn er neben dem Weg liegt. Bei gleicher Entfernung gilt die frühere
Passage. POIs bis einschließlich zum Trennpunkt gehören zu Teil 1, danach
zu Teil 2. Alternativ ordnest du alle POIs einem der beiden Teile zu.
Andere Zuordnungen bleiben bestehen. Es entstehen keine POI-Kopien.

Der letztee Wegpunkt von Teil 1 ist zugleich der Start von Teil 2.
Beide Teile behalten den bisherigen Verlauf ohne Neuberechnung der Wege.
Höhen und vorhandene Zeiten werden am Schnitt nach Möglichkeit interpoliert.
Das Höhenprofil und die Statistik gelten jetzt für die jeweilige
Etappe.
Mit **Strg+Z** machst du die gesamte Trennung rückgängig.
Reicht der Verlaufsspeicher dafür nicht aus, bleibt die Route unverändert.

### Routenmenü und Eigenschaften

Über **⋮** an einer Route öffnest du das Routenmenü.

![Geöffnetes Routenmenü mit nummerierten Einträgen in der Browseransicht](images/mapvento-route-menu_de.png)

(1) **Eigenschaften**, (2) **Als Bild exportieren…**, (3) **GPX exportieren**,
(4) **Route kopieren**, (5) **Route entfernen**.

Mit **Als Bild exportieren…** speicherst du den aktuellen Kartenausschnitt
oder die gesamte Route als PNG oder JPG. Welche Karten-Overlays du einblenden
kannst, steht unter [Karte als Bild exportieren](#karte-als-bild-exportieren).

**GPX exportieren** speichert den Track dieser Tour und ihre zugeordneten POIs
in einer GPX-Datei für andere Karten- oder Navigations-Apps. Wie du mehrere
Touren exportierst, steht unter
[GPX importieren und exportieren](#gpx-importieren-und-exportieren).

**Route kopieren** fügt eine nummerierte Kopie direkt unter dem Original ein
und wählt sie aus. Der Schreibschutz bleibt erhalten, und zugeordnete POIs
werden mit der Kopie geteilt statt dupliziert.

Mit **Eigenschaften** öffnest du den Dialog zur Route:

![Dialog Routeneigenschaften](images/mapvento-route-properties_de.png)

Im Dialog stellst du (1) Name, (2) Beschreibung, (3) Routentyp, (4) Farbe und
(5) Abstandsmarker ein; (6) **Übernehmen** speichert die Eingaben.

Für bearbeitbare Routen kannst du Name, Beschreibung, Typ und Farbe einstellen.
Als Routentyp stehen **Wandern** und **Radfahren** zur Verfügung. Die
Routenfarbe lässt sich über Farbflächen oder eine eigene Farbe wählen.

**Abstandsmarker** zeigen Entfernungen entlang der Route an. Ihre Abstände
können sich automatisch an den Kartenmaßstab anpassen oder manuell festgelegt
werden. Der manuelle Abstand liegt zwischen 0,1 und 1.000 km (entsprechend in
Meilen, wenn diese Einheit eingestellt ist).

## Karte und Kartenwerkzeuge

Die senkrechte Werkzeugleiste am Kartenrand bietet:

![Werkzeugleiste der Karte mit Nummerierung](images/mapvento-map-tools_de.png)

| Nr. | Werkzeug | Funktion |
| --- | --- | --- |
| 1 | **Ort suchen** | Sucht Städte, Orte oder Sehenswürdigkeiten. Wähle ein Ergebnis, um die Karte dorthin zu bewegen. |
| 2 | **Kartenlayer** | Wählt die Basiskarte und optionale Kartenebenen aus. |
| 3 | **OSM-Orte und Filter** | Zeigt ausgewählte Orte aus OpenStreetMap an. |
| 4 | **Karte verschieben** | Verschiebt die Karte, ohne Route oder Punkte zu bearbeiten. |
| 5 | **Routenbearbeitung** | Fügt Routenpunkte hinzu und ermöglicht die Routenbearbeitung. |
| 6 | **Gerade Linie** | Fügt Routenpunkte mit einer geraden eingehenden Verbindung hinzu. |
| 7 | **Punkt / POI setzen** | Erstellt einen eigenen Punkt von Interesse auf der Karte. |
| 8 | **Entfernung messen** | Misst Entfernung und Richtung zwischen zwei Kartenpunkten. |

### Ort suchen

![Ortssuche mit Ergebnisliste](images/mapvento-search_de.png)

1. **Ort suchen** öffnen.
2. Stadt, Ort oder Sehenswürdigkeit eingeben.
3. **Suchen** wählen.
4. Ein Ergebnis anklicken: Die Karte springt dorthin.
5. **×** schließt die Suche.

### Kartenlayer

![Kartenlayer-Panel](images/mapvento-layers_de.png)

1. **Kartenlayer** öffnen.
2. **Basiskarte** wählen (immer genau eine).
3. Optionale **Kartenebenen** einblenden.
4. **×** schließt das Panel.

Die Basiskarten sind **OpenStreetMap Carto** und **OpenTopoMap**. Als
Kartenebenen können **Wanderwege** und **Fahrradrouten** eingeblendet werden.
Die jeweiligen Anbieter- und Lizenzhinweise bleiben am Kartenrand sichtbar.
Kartenlayer und Ebenen werden mit dem Projekt gespeichert; für den Start
kannst du sie zusätzlich in den Einstellungen festlegen.
Der Maßstab steht unten links. Die Karte ist nach Norden ausgerichtet und
kann derzeit nicht gedreht werden; ein Nordpfeil wird auf ihr nicht angezeigt.


### Orte und POIs

Die Ortssuche verwendet Nominatim. Im **OSM-Orte**-Panel kannst du nach
Ortstypen filtern und Kategorien gesammelt ein- oder ausschalten:

![OSM-Orte-Panel mit Kategorien](images/mapvento-places_de.png)

1. **OSM-Orte und Filter** öffnen.
2. Kategorie (z. B. **Wasser**) mit ihren Ortstypen.
3. **Alle auswählen** schaltet die ganze Kategorie ein.
4. Einzelne Ortstypen per Kontrollkästchen ein- oder ausschalten.
5. **Orte laden** lädt die ausgewählten Ortstypen. Dafür muss mindestens ein
   Ortstyp ausgewählt sein.
6. **×** schließt das Panel.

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

![Dialog POI anlegen](images/mapvento-poi_de.png)

Aktiviere **Punkt / POI setzen** und klicke auf die Karte. Wähle ein Symbol,
gib Titel und Beschreibung ein und bestätige mit **Übernehmen**. Wenn eine
Route aktiv ist, wird der neue POI zunächst dieser Tour zugeordnet; ohne aktive
Route bleibt er unzugeordnet.

In der Seitenleiste unter **POIs** erscheint jeder Projekt-POI einmal. Dort
öffnest du mit **Suche**, **Filter** und **Sortieren** die jeweilige
Bedienung direkt über der Liste. Suche nach Namen und filtere nach Tour oder
Symbolkategorie; eine Zahl am Filter zeigt aktive Filter an. Sortiere nach
Name, Tour oder Symbolkategorie auf- oder absteigend. Bei mehreren Touren
zählt für die Sortierung die alphabetisch erste; unzugeordnete POIs stehen
dabei zuletzt.

**POI-Sichtbarkeit:** Das Auge neben jedem POI schaltet zwischen sichtbar,
abgeblendet (halbtransparent) und ausgeblendet um. Bei geteilten POIs zählt
die sichtbarste zugeordnete Tour: Ist mindestens eine Tour sichtbar, erscheint
auch der POI normal, sofern sein eigener Schalter auf sichtbar steht. Der
eigene Schalter kann den POI weiter abblenden oder ausblenden, aber nicht
sichtbarer machen als seine Touren. Für POIs ohne Tour zählt nur der eigene
Schalter. Beide Augenschalter sind mit **Tab** erreichbar und lassen sich
mit **Enter** oder der **Leertaste** bedienen. Die Einstellungen werden im
Projekt gespeichert; sie ändern weder Tour-Zuordnungen noch GPX- oder Bildexporte.

In der Ansicht **Routen** kannst du in jeder Routenkarte den Bereich **POIs**
aufklappen. Dort erscheinen die dieser Tour zugeordneten POIs; geteilte POIs
stehen in jeder zugeordneten Route. Sortiere mit den Symbolschaltflächen nach
Name, Symbolkategorie oder Position auf der angezeigten Route, jeweils auf-
oder absteigend. Für die Routenposition zählt die nächstgelegene Stelle; bei
gleichem Abstand die erste in Routenrichtung. Ist keine nutzbare Route
vorhanden, bleibt die gespeicherte Projekt-Reihenfolge maßgeblich. Sortieren
und Aufklappen ändern keine Zuordnungen.

Über **Touren** in der Liste oder die Tour-Schaltflächen in den
POI-Eigenschaften kannst du einen POI mehreren Touren zuordnen oder einzelne
Zuordnungen lösen. Änderungen im Dialog gelten erst mit **Übernehmen**;
das gilt auch für die Tourzuordnung schreibgeschützter GPX-POIs.
Beim Löschen einer Route bleibt der POI erhalten und verliert
nur die Zuordnung zu dieser Tour. Das projektweite Löschen bleibt eine eigene
Aktion im POI-Editor. Beim Öffnen älterer Projekte bleiben Routen und POIs
erhalten; POIs aus Projekten vor Version 4 starten zunächst unzugeordnet.

**POI auswählen:** Wähle den Eintrag in der projektweiten POI-Liste oder in
der POI-Liste einer Tour per Klick oder mit der Tastatur. Die Karte zentriert den
POI ohne Änderung der Zoomstufe und markiert ihn orange, sofern er eingeblendet
ist. Wählst du einen anderen POI, wechselt die Markierung. Wählst du denselben
Eintrag erneut, verschwindet sie, ohne dass sich die Karte bewegt.

Ein Klick auf einen POI in der Karte öffnet den Editor, ohne die aktuelle
Seitenleistenansicht zu wechseln. Ist die projektweite POI-Liste geöffnet,
markiert sie den ausgewählten Eintrag. Verbergen Suche oder Filter den POI,
werden nur die widersprechenden Einstellungen zurückgesetzt. Die Markierung
in der Karte und in den Listen verschwindet auch beim Werkzeugwechsel,
beim Öffnen eines neuen POI-Entwurfs und beim Schließen der POI-Eigenschaften.

**POI bearbeiten:** Öffne den POI per Klick oder mit **Tab** und **Eingabe**.
Im Dialog kannst du Symbol, Titel und Beschreibung ändern.

**POI verschieben:** Halte die linke Maustaste auf dem POI gedrückt, ziehe
ihn auf der Karte an die neue Stelle und lasse los. **Esc** bricht das Ziehen
ab. Beim Messen und im Modus **Karte verschieben** ist das Ziehen gesperrt.

Wenn ein POI-Symbol oder sein Name bei der aktuellen Zoomstufe eine sichtbare
Route oder einen anderen POI überdeckt, richtet Mapvento Symbol und Namen
automatisch neu aus. Der gespeicherte POI-Ort bleibt unverändert. Sobald keine
Überdeckung mehr besteht, wird die normale Ausrichtung wiederhergestellt.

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

### Stelle in einer Onlinekarte öffnen

Klicke mit der rechten Maustaste auf die Karte oder eine Routenlinie und
wähle **In OpenStreetMap öffnen** oder **In Google Maps öffnen**. Bei einem
Punktsymbol zählt die Position des Punkts, auch wenn du auf den Rand des
Symbols klickst. Liegen mehrere Symbole übereinander, gilt das oberste.
Am Routenpunkt stehen die beiden Einträge unter den Bearbeitungsaktionen.

Mit **Umschalt+F10** oder der **Kontextmenütaste** öffnest du das Menü für
den fokussierten Punkt oder, wenn die Karte den Fokus hat, für die Kartenmitte.
Ein Ring zeigt das Ziel, solange das Menü offen ist. **Esc** oder ein
Linksklick auf die Karte schließt das Menü, ohne einen Punkt zu setzen.
Das funktioniert auch beim Messen und auf schreibgeschützten Routen.

Erst bei der Auswahl übergibt Mapvento die Koordinaten und die aktuelle
Zoomstufe an den gewählten Dienst, keine Namen oder Routendaten. Die
Desktop-App öffnet den Standardbrowser, die Webversion einen neuen Tab.
Die Stelle liegt in der Mitte der Onlinekarte, ohne zusätzlichen Pin.
Falls Mapvento den Browser oder Tab nicht öffnen kann, kopiere den Link
aus der Fehlermeldung in die Adresszeile.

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

### Teilstrecke analysieren

1. Ziehe im aufgeklappten Höhenprofil mit gedrückter linker Maustaste über
   den gewünschten Abschnitt. Die Richtung ist egal. Schon beim Ziehen zeigt
   **Teilstrecke** die Grenzen, Distanz, Dauer, Aufstieg, Abstieg sowie den
   höchsten und niedrigsten Punkt in Routenrichtung.
2. Verschiebe die beiden grünen Griffe, um die Grenzen anzupassen. Auf der
   Karte bleibt der Abschnitt zwischen den beiden Markierungen in Routenfarbe,
   der Rest der aktiven Route wird grau. Ist die Route ausgeblendet, siehst du
   nur die ausgewählte Teilstrecke in Routenfarbe. Sobald du die Auswahl
   aufhebst, ist die Route wieder vollständig ausgeblendet.
3. Wähle **Detailansicht**, um etwa einen kurzen Anstieg zu vergrößern.
   Im großen Profil beginnen Entfernung und Zeit bei null. Die Höhen bleiben
   absolut. Ziehe darin erneut, um den Ausschnitt weiter einzugrenzen, oder
   erweitere ihn über die Griffe in der schmalen Übersicht. **Gesamtprofil**
   bringt dich zurück, ohne die Auswahl zu löschen.

![Detailansicht der Teilstrecke mit verschiebbaren Grenzen in der Übersicht (Browser unter Windows 11)](images/mapvento-route-section_de.png)

**Ohne Ziehen:** Wähle einen Punkt per Klick oder Pfeiltasten und dann
**Start setzen** oder **Ende setzen**. Die andere Grenze liegt zunächst am
entsprechenden Routenende. Mit **Tab** erreichst du die Griffe. Die
Pfeiltasten verschieben sie um 10 m, mit **Umschalt** um 100 m (bei Meilen:
0,01 bzw. 0,1 mi). **Pos1** und **Ende** springen zur jeweils möglichen Grenze.

Die Analyse funktioniert auch bei schreibgeschützten GPX-Routen. Pausen
innerhalb des Abschnitts zählen mit, Pausen genau an einer Grenze nicht.
Bei Auswahl der ganzen Route gilt die Gesamtdauer. Lassen sich die Zeiten
an den Grenzen nicht zuverlässig bestimmen, wird die gesamte Abschnittsdauer
geschätzt.

**Esc** bricht einen laufenden Ziehvorgang ab. Andernfalls löst **Esc** zuerst
eine fixierte Position und danach die Bereichsauswahl. **Auswahl aufheben**,
Einklappen, Routenwechsel oder eine Änderung des Streckenverlaufs beenden
die Analyse. Die Auswahl wird nicht im Projekt gespeichert.

### GPX importieren und exportieren

Über **+ → GPX-Datei importieren** fügst du pro Track eine Tour hinzu.
Die Touren erscheinen in der Reihenfolge der Datei. Standard-GPX speichert
Wegpunkte auf Dateiebene, nicht pro Track. Mapvento legt jeden gültigen
Wegpunkt daher einmal als POI an und ordnet ihn allen Touren aus dieser Datei
zu. Die Zuordnung kannst du später ändern.

Enthält ein Track keine Punkte oder ungültige Koordinaten, wird die gesamte
Datei abgelehnt. Ungültige Wegpunkte werden dagegen mit einem Hinweis
übersprungen. Du kannst den gesamten Import mit einem Schritt rückgängig machen.
Importierte Strecken und Wegpunkte sind schreibgeschützt. Die ursprünglichen
Trackdaten bleiben in der Projektdatei erhalten.

- Für eine einzelne Tour wählst du an der Routenkarte **⋮ → GPX exportieren**.
  Die Datei enthält den Track und die dieser Tour zugeordneten POIs.
- Über **Hauptmenü → GPX Export** kannst du Touren abwählen
  und eine gemeinsame Datei oder eine Datei pro Tour ausgeben. Die gemeinsame
  Datei übernimmt die Tour-Reihenfolge und enthält geteilte POIs nur einmal.
  In Einzeldateien steht ein geteilter POI in jeder passenden Datei.
- **Alle unzugeordneten POIs exportieren** ist standardmäßig aus. Aktivierst
  du die Option, landen diese POIs in der gemeinsamen Datei oder separat in
  `_unassigned-poi.gpx`. Ausgeblendete Touren und POIs werden genauso exportiert
  wie sichtbare.

Importierte Tracks werden nicht neu berechnet. Fehlen in einem älteren
Projekt die Original-Trackdaten, warnt Mapvento vor dem Export und verwendet
nur die noch gespeicherten Daten.

Unter Windows und Ubuntu öffnet die Desktop-App pro Datei einen
Speicherdialog. Im Browser erscheint je nach Unterstützung ein Dateidialog
oder ein Download startet. Beim getrennten Export bestätigst du jede Datei
einzeln; bereits gespeicherte Dateien bleiben beim Abbruch erhalten.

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

![Bildexport mit Routenvorschau, Nordpfeil, Maßstab und Exportoptionen in der Browseransicht unter Linux](images/mapvento-image-export_de.png)

## Projekte und Hauptmenü

![Hauptmenü mit nummerierten Einträgen](images/mapvento-main-menu_de.png)

Die Abbildung zeigt das Hauptmenü vor Einführung des GPX-Mehrfachexports:
(1) Neues Projekt, (2) Projekt öffnen, (3) Projekt
speichern, (4) Projekt speichern unter, (5) Einstellungen, (6) Cache
verwalten, (7) Info.

- **Neues Projekt**, **Projekt öffnen**, **Projekt speichern** und
  **Projekt speichern unter**
- **GPX Export**, wenn das Projekt Touren enthält
- **Einstellungen**
- **Cache verwalten**
- **Info** mit Version, Datenquellen, Projektlinks und Drittkomponenten-Lizenzen
- In der Desktop-App zusätzlich **Beenden**

Beim Öffnen oder Erstellen eines Projekts und beim Beenden fragt Mapvento bei
ungespeicherten Änderungen, ob du speichern, verwerfen oder abbrechen möchtest.
Speichere wichtige Änderungen daher in der Projektdatei, bevor du Mapvento
schließt. Um später weiterzuarbeiten, öffne die `.mapvento.json`-Datei erneut.
**Strg+S** speichert das aktuelle Projekt einschließlich eines offenen
Entwurfs für Projektname und Beschreibung.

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

![Start-Einstellungen mit Basiskarte, Overlays und Startposition in der Browseransicht unter Linux](images/mapvento-settings_de.png)

### Einheiten

- **Distanz:** Kilometer oder Meilen
- **Höhe:** Meter oder Fuß
- **Dauer:** Stunden und Minuten (`h min`), Uhrzeitdarstellung (`hh:mm`),
  Minuten (`min`) oder Stunden (`h`)

![Einstellungen für Distanz, Höhe und Dauer](images/mapvento-units_de.png)

### Neue Routen

Wähle den Routentyp (**Wandern** oder **Radfahren**), eine Farbe aus der
Palette oder eine eigene Farbe sowie die Vorgaben für Abstandsmarker. Wenn
die Marker eingeschaltet sind, kannst du den Abstand automatisch an den
Kartenmaßstab anpassen lassen oder eine feste Schrittweite in Kilometern
bzw. Meilen eingeben. Die letzte gültige manuelle Schrittweite bleibt
beim Ausschalten der Marker oder beim Wechsel auf **Automatisch** erhalten.

Mit **Übernehmen** werden die Vorgaben lokal in der App gespeichert. Sie
gelten in allen Projekten, aber nur für Routen, die du anschließend über
**Neue Route** anlegst. Vorhandene Routen und GPX-Importe bleiben unverändert.
Die Standardwerte sind **Wandern**, **Hellgrün**, ausgeschaltete
Abstandsmarker, **Automatisch** und **1 km** als manuelle Schrittweite.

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

![Entwicklungseinstellungen für optionale Diagnosen in der Browseransicht unter Linux](images/mapvento-development-settings_de.png)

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
  Browser kann Mapvento stattdessen einen Download starten. Prüfe, ob die
  Datei im Downloadordner angekommen ist. Mapvento kann das nicht bestätigen
  und betrachtet die Änderungen weiterhin als ungespeichert.
- **Projekt nicht wiedergefunden:** Öffne die zuvor gespeicherte
  `.mapvento.json`-Datei über das Hauptmenü.

Fehler und Verbesserungsvorschläge kannst du im
[GitHub-Projekt](https://github.com/decaritat/Mapvento/issues) melden.
