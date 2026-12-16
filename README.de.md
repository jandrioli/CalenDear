<div align="center">

# CalenDear

[English](README.md) · **Deutsch**

**Der Familien-Fotokalender – vom Fotoordner bis zum Druck-PDF.**

Fotos den Monaten zuordnen, Seiten gestalten, Kalendarium platzieren, an der Wand durchblättern
und ein CMYK-PDF für die Druckerei erzeugen. Im Browser, am Desktop wie auf dem Handy.

[![CI](https://github.com/jandrioli/CalenDear/actions/workflows/ci.yml/badge.svg)](https://github.com/jandrioli/CalenDear/actions/workflows/ci.yml)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/jandrioli/CalenDear)](https://github.com/jandrioli/CalenDear/releases/latest)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)

[**▶ Im Browser ausprobieren**](https://jandrioli.github.io/CalenDear/app/) ·
[Website](https://jandrioli.github.io/CalenDear/de/) ·
[**⬇ Herunterladen**](https://github.com/jandrioli/CalenDear/releases/latest) ·
[Schnellstart](#schnellstart) ·
[Funktionen](#was-calendear-kann) ·
[Roadmap](#roadmap) ·
[Mitmachen](CONTRIBUTING.md)

<br>

<img src="docs/images/de/wand.gif" alt="Der fertige Kalender hängt an einer Wand und wird umgeblättert" width="720">

</div>

---

## Warum CalenDear?

Viele Familien gestalten einmal im Jahr einen Wandkalender mit eigenen Fotos. Wer das schon gemacht hat,
kennt die Arbeit dahinter: Fotos von mehreren Leuten zusammentragen und den Monaten zuordnen, Kalendarien
setzen, Feiertage und Geburtstage nachschlagen, Bildausschnitte wählen, an Beschnitt und Bindung denken und
am Ende eine Datei liefern, die die Druckerei annimmt. Und weil das nur einmal im Jahr ansteht, fängt man
jedes Mal fast von vorn an.

CalenDear ist für genau diesen einen Ablauf gebaut:

1. **Fotos sammeln** – ein Ordner je Monat, gern von mehreren Leuten und über das ganze Jahr verteilt.
2. **Automatisch gestalten** – ein Klick verteilt Layouts, Fotos und Kalendarien. Danach ist alles frei änderbar.
3. **An der Wand ansehen** – den fertigen Kalender durchblättern, bevor er in Druck geht.
4. **PDF erzeugen** – mit Beschnitt, CMYK-Bildern, eingebetteter Schrift und ohne Transparenz.

Die Fotos bleiben bei dir: in einem ganz normalen Ordner auf deinem Rechner, mit einem Unterordner je
Monat. Es gibt kein Konto und keine Cloud, die man dafür braucht.

## Was CalenDear kann

<table>
<tr>
<td width="50%" valign="top">

### Automatisch gestalten

Layout je Monat nach Fotozahl und Seitenformat, Rahmen gefüllt mit den passenden Fotos des Monats
(Favoriten, Seitenverhältnis, genug Auflösung), Kalendarium an einer ruhigen Bildstelle.
Ein Ausgangspunkt in Sekunden statt in Stunden.

</td>
<td width="50%"><img src="docs/images/de/gestalten.webp" alt="Gestalten-Ansicht mit Seitenleiste, Seite und Layout-Vorlagen"></td>
</tr>
<tr>
<td valign="top">

### Rahmen frei setzen

23 Vorlagen als Start, bis zu Rastern mit neun und zwölf Fotos. Doppelklick auf eine freie Stelle legt einen Rahmen
an, der die Lücke bis zu den Nachbarn füllt; mit Strg (Mac: ⌘) zieht man einen auf, auch über anderen Rahmen. Jeder
Rahmen hat im Editor seinen eigenen Pastellton, so sieht man bei Überlappungen, was vorn liegt. Rahmen verschieben, an den Ecken
oder über die Kantenmitte in nur eine Richtung skalieren, überlagern, drehen und duplizieren – mit Einrasten an Rändern, Mitte und Nachbarrahmen. Ein
gelöschter Rahmen hinterlässt kein Loch: Die Nachbarn wachsen hinein, so kann man mit vielen Fotos anfangen und
ausdünnen. **Eigene Layouts:** Rahmen nebeneinander oder übereinander teilen, anordnen und die Seite als Layout
speichern. Es steht dann auf allen Seiten zur Auswahl und lässt sich auf alle Monate auf einmal anwenden; es liegt im
Projekt und passt sich anderen Formaten, Abständen und Außenrändern an. Doppelklick öffnet den Bildausschnitt:
Foto unter dem Rahmen schieben und zoomen; es füllt den Rahmen immer, ohne das Häkchen *Rahmen immer ganz füllen* lässt
es sich auch frei kleiner zoomen. „Füllen“ und „Ganz zeigen“ setzen es mit einem Klick. Breite, Höhe, Lage, Abstände
und Außenrand lassen sich auch als Zahlen in mm eintippen; Nachbarn gehen mit, damit die Abstände genau bleiben. Beim
Ändern von Abstand oder Einleger-Rand fragt CalenDear, ob frei gesetzte Rahmen mitgehen sollen. Jedes Foto merkt sich Ausschnitt und Drehung: ersetzt, getauscht oder herausgenommen, sieht es beim
Zurückholen wieder so aus wie vorher.

</td>
<td><img src="docs/images/de/rahmen.webp" alt="Ausgewählter Rahmen mit Griffen und Werkzeugleiste"></td>
</tr>
<tr>
<td valign="top">

### Das Kalendarium sucht sich seinen Platz

„Platz automatisch finden“ analysiert das Foto: Wo ist wenig Detail, wo ist die Helligkeit
gleichmäßig? Dort landet das Kalendarium, in passender Form (Leiste, Spalte, Raster, Doppelraster), mit lesbarer
Schriftfarbe und bei Bedarf einer Fläche dahinter – für eine Seite oder alle Monate auf einmal. Mit dem lokalen
Dienst weiß es auch, wo **Gesichter** sind: Das Kalendarium verdeckt keinen Kopf, automatische Ausschnitte
behalten alle im Bild, und die Prüfliste meldet Gesichter, die am Rand angeschnitten sind.

</td>
<td><img src="docs/images/de/platz.webp" alt="Analyse der ruhigen Bildbereiche mit vorgeschlagener Position"></td>
</tr>
<tr>
<td valign="top">

### Fotos und Monate

Import von Dateien, ganzen Ordnern oder per Drag & Drop. Der Monat kommt aus dem Ordnernamen, dem
EXIF-Aufnahmedatum oder dem Dateinamen. Jedes Foto gehört zu genau einem Monat; Umordnen ist ein Zug.

</td>
<td><img src="docs/images/de/fotos.webp" alt="Fotos nach Monaten sortiert"></td>
</tr>
<tr>
<td valign="top">

### Prüfen und drucken

Vor dem Export prüft CalenDear leere Rahmen, Auflösung, Lesbarkeit des Kalendariums, ungleiche Abstände zwischen Rahmen, Abstand zu
Schnitt und Bindung sowie fehlende Bildtexte – mit Sprung zur Seite und, wo möglich, direkter
Korrektur. Der Leuchttisch zeigt alle Monatsansichten oder die Druckbogen.

</td>
<td><img src="docs/images/de/druck.webp" alt="Druckansicht mit Prüfliste und Leuchttisch"></td>
</tr>
<tr>
<td valign="top">

### Auch auf dem Handy

Die eigentliche Arbeit passiert am großen Bildschirm, aber Ansehen, Fotos tauschen und
Durchblättern geht auch unterwegs – mit Wischen, Antippen und Zwei-Finger-Zoom.

</td>
<td><img src="docs/images/de/handy.webp" alt="Gestalten und Wandansicht auf dem Smartphone"></td>
</tr>
</table>

### Alle Funktionen im Überblick

- **Projektordner:** Mit dem lokalen Dienst ist der Kalender ein Ordner mit `Fotos/01 Januar` bis `12 Dezember`. Fotos legst du dort hinein, wann und womit du willst; die App gleicht automatisch ab. Monat wechseln verschiebt die Datei, gespeichert wird von selbst, das PDF landet in `Export/`. Bearbeiten kann immer ein Fenster, weitere sehen zu. Der Ordner kann auf dem Rechner liegen oder direkt in deiner [Nextcloud](#in-deiner-nextcloud).
- **Fotos aus Immich:** Mit dem lokalen Dienst übernimmt CalenDear Fotos von deinem eigenen [Immich](https://immich.app)-Server: unter *Fotos → Immich-Album importieren* einen Album-Link einfügen (die Fotos kommen in den Monat, in dem sie aufgenommen wurden), oder einen Rahmen auswählen und mit *Immich-Foto einsetzen* den Link zu einem Foto einfügen, auch direkt aus der Immich-Suche. Einmalig einrichten unter *Projekt → Immich-Verbindung* mit HTTPS-Adresse und einem API-Schlüssel mit `album.read`, `asset.read` und `asset.download`; der Schlüssel bleibt mit den anderen Zugangsdaten auf deinem Rechner. CalenDear kopiert die Originale ins Projekt und verändert nichts in Immich.
- **Formate:** 29,7 × 29,7 cm, DIN A3 quer und hoch, A4 quer, 30 × 30 cm, 21 × 21 cm oder eigene Maße. Formatwechsel auch später; die Seiten passen sich an.
- **Blätter:** 12 Monate, Titelblatt, Register am Ende und beliebig viele zusätzliche Blätter. Monate lassen sich verschieben oder tauschen: November in der Seitenleiste auf den Juli ziehen, und Juli bis Oktober rücken nach – mit Gestaltung, weiteren Motiven und Fotos (mit dem Dienst auch in die passenden Monatsordner).
- **Ein- oder beidseitig:** Rückseiten *aufgeklappt* (oben die Rückseite des vorigen Blatts, unten der Monat, ein gemeinsames Kalendarium), als zweites Motiv je Monat oder als freie Fotoseiten.
- **Kalendarium:** Leiste, Spalte, Raster oder Doppelraster (zwei Wochen nebeneinander, breit und flach, Monatsname mittig darüber), frei verschiebbar, Fläche dahinter mit einstellbarer Deckkraft. Vier Gestaltungen (Klassisch, Modern, Ruhig, Kräftig) als Vorschau des echten Monats, dazu Feinheiten: Monatsname, Wochentage, Wochentrennung, Stärke der Tageszahlen und bei der Leiste die ganze Seitenbreite. Was auch immer gewählt wird, das Layout folgt festen Regeln: gleich breite Ziffern, nie gedrängte Zellen, deutliche Wochentrennung, keine Schrift unter 6 pt, und es passt immer auf die Seite. Feiertage nach Bundesland, Schulferien als feiner Strich (unter dem Kalendarium beim Namen genannt oder nicht), Kalenderwochen, Geburtstage als Punkt, mit Namen oder beides (auch aus `.vcf`-Kontakten).
- **Schriften:** Standard ist Jost. Überschriften (Titel, Monatsnamen, Überschriften im Register) und das Kalendarium mit allen übrigen Texten bekommen auf Wunsch je eine eigene Schrift: jede freie Schrift von [Google Fonts](https://fonts.google.com), eigene Schriftdateien (TTF, OTF oder WOFF mit dem Dienst, ohne ihn TTF) oder eines der vorgeschlagenen Paare wie Playfair Display mit Lato. Der Dialog zeigt die Wahl gleich auf der aktuellen Seite. Der Dienst bereitet jede Schrift für den Druck auf (feste Schnitte, TrueType-Umrisse, nur die Zeichen, die der Kalender braucht), lehnt Schriften ab, deren Lizenz das Einbetten verbietet, und legt sie im Projektordner ab – so haben alle, die mitarbeiten, dieselben Schriften. Ohne Dienst kommen Google Fonts als fertige TrueType-Dateien von [Fontsource](https://fontsource.org) und bleiben im Browser; sie enthalten die westeuropäischen Zeichen, für andere wie Š oder Ž den Dienst nutzen.
- **Kompakte Ansicht:** Der Knopf neben dem Speicherstand in der Kopfleiste verkleinert Leisten, Seitenspalten, Abstände und Schrift, damit die Seite auf kleineren Bildschirmen mehr Platz bekommt (im Fenster mit 1280 × 720 rund ein Drittel größer). Alles bleibt bedienbar; der Browser merkt sich die Wahl.
- **Sprachen:** Die App gibt es auf Englisch und Deutsch; sie folgt der Sprache des Browsers und lässt sich jederzeit umschalten. Der gedruckte Kalender hat eine eigene Spracheinstellung für Monatsnamen, Wochentage, Feiertage und Register – so kann man in der einen Sprache arbeiten und in der anderen drucken. Feiertage und Schulferien gibt es bisher nur für Deutschland (je Bundesland).
- **Register:** Je Seite eine Miniatur mit einem Text zur Seite, Bildtexten zu den Fotos oder beidem – in jeder Kombination, auch nur ein Text zu einem einzelnen Foto; Nummern erscheinen nur an Fotos mit Bildtext. Sie folgen der Lesereihenfolge auf der Seite (oben nach unten, links nach rechts); Pfeile neben den Bildtexten ändern die Reihenfolge. Bei beidseitigem Druck können auch die Rückseiten der Registerblätter Fotos tragen; sie bekommen einen eigenen Eintrag. Bei zwei Motiven je Monat bestimmt man selbst, was hinter dem Monat steht („Januar, Motiv A“, „Januar A“ oder nur „Januar“). Oder freier Text. Spalten, Miniatur links vom oder über dem Text, Größe der Miniaturen, Schriftgröße, Abstand und der Rand zur Seitenkante lassen sich einstellen, auch als Zahl (oben reicht der Inhalt nie in die Lochung der Bindung). *Seiten fürs Register* passt alles auf genau die gewählte Seitenzahl ein: CalenDear sucht die größte Darstellung, die passt, verteilt die Zeilen gleichmäßig und bleibt nie unter 6 pt. Auf Wunsch mit Fotos hinter dem Text: eines der Seitenlayouts als Hintergrund des Registers wählen, die Fotos je Seite einsetzen und einen hellen oder dunklen Schleier darüberlegen, damit der Text lesbar bleibt – über die ganze Seite oder als Kasten hinter jedem Textblock. Schriftfarbe und Schriften lassen sich direkt im Reiter Register wählen; automatisch ist der Text dunkel auf hellem Grund und hell auf dunklem.
- **Druck-PDF:** PDF/X-1a oder PDF/X-4 mit dem Farbprofil der Druckerei, Prüfbericht und Ablage in `Export/` (mit dem lokalen Dienst, siehe [unten](#druck-pdf-und-farbmanagement)).
- **Bindung:** Ringbindung und Aufhänger-Ausschnitt als Richtwerte oder mit Maßen aus dem Datenblatt der Druckerei.
- **Bildabstand:** 0–10 mm, für alle Seiten oder pro Seite, auch als Zahl einzutippen.
- **Bild verbessern:** *Auto* korrigiert Belichtung, Tonwertumfang, Weißabgleich, Kontrast und Farbe mit einem Klick, mit einstellbarer Stärke; *Alle Fotos automatisch* macht das für den ganzen Kalender. Gerechnet wird in linearem Licht: Belichtung in Blenden mit weicher Schulter, und nur, wo ein Foto außerhalb des Bereichs gut belichteter Bilder liegt. Schnee bleibt hell, Kerzenlicht dunkel. Der Weißabgleich ist ein Mehrheitsentscheid aus vier veröffentlichten Schätzern (Cheng et al. PCA, Shades of Gray, Gray-Edge, hellste Pixel), angewandt nur so weit, wie sie sich einig sind. Gesichter geben nie eine Zielhelligkeit oder einen Hautton vor: Sie zählen in keiner Statistik und dienen nur als Grenzen (nicht ausfressen, Schatten im Gesicht bleiben druckbar). Damit ist die Automatik für jede Hautfarbe dieselbe; ein Test prüft das mit heller und dunkler Haut in derselben Szene. Sonnenuntergänge behalten ihre Wärme. Looks (Lebendig, Warm, Sanft, Film, Schwarzweiß, S/W kräftig) erscheinen als Kacheln des eigenen Fotos, jeweils mit eigener Stärke. Dazu Helligkeit, Kontrast, Wärme und Farbe, auf Wunsch auch Lichter, Tiefen und Tönung, direkt unter dem Bild; *Original* gedrückt halten zum Vergleichen.
- **Gegenlicht und Rauschen:** Mit dem lokalen Dienst misst CalenDear jedes Foto im Kalender. Ein Gesicht vor hellem Himmel wird per Belichtungsfusion aufgehellt: Der Dienst macht aus dem einen Foto fünf Belichtungen und mischt deren gut belichtete Teile, ein weißer Himmel bleibt dabei weiß. Bei dunklen Handyfotos wird Farbrauschen kräftig und Helligkeitsrauschen behutsam gemindert. Die Prüfliste nennt solche Fotos mit Knopf zum Beheben, *Auto* bezieht es ein, zwei Regler stimmen fein ab. Vorschau, Druckansicht, PDF-Entwurf und Druck-PDF zeigen dasselbe Ergebnis.
- **Lichter, Tiefen und Klarheit, örtlich:** Mit dem lokalen Dienst arbeiten diese Regler wie in professionellen Raw-Entwicklern: kantentreu statt als globale Kurve. Tiefen und Lichter folgen der Beleuchtung (kantentreue Basisschicht), Schattenbereiche öffnen sich, Oberflächen behalten ihre Helligkeit. Dunkle Haut, Haare und Kleidung werden nicht ausgewaschen, ein weißer Himmel bleibt weiß. Klarheit verstärkt oder glättet mittelgroße Details mit einem lokalen Laplace-Filter, ohne Lichthöfe. Ein Gesicht wird nie stärker aufgehellt als seine Umgebung; es entscheidet das Licht, nicht der Hautton. Ein Test prüft das mit heller und dunkler Haut.
- **Struktur und Rauschen in Druckgröße:** *Struktur* betont oder glättet feine Details wie Haare, Stoff und Laub in voller Auflösung; was kaum über dem gemessenen Rauschen liegt, bleibt unberührt, große Kanten bekommen keine Lichthöfe, Gesichter beim Betonen nur die Hälfte. Die Rauschminderung weiß, wo das Foto danach aufgehellt wird (Gegenlicht, Tiefen), und arbeitet dort kräftiger, damit aufgehellte Schatten nicht krisseln; der Rest bleibt fein.
- **Drucklupe:** Mit der Maus über ein Foto fahren (auf dem Handy antippen), und die Lupe zeigt diese Stelle so, wie sie gedruckt wird: vom Dienst aus dem Original in voller Größe gerechnet, mit allen Korrekturen, Druckausgleich und Ausgabeschärfung, in der Auflösung des Druck-PDFs, bei eingeschalteter Druckansicht als Softproof. *Papiergröße* zeigt sie so groß wie auf dem Papier, *100 %* einen Druckpixel je Bildschirmpixel, dazu die Auflösung in dpi.
- **Wer ist wie oft drauf:** Mit dem lokalen Dienst erkennt CalenDear Gesichter über die Fotos hinweg wieder und zeigt, wer auf wie vielen Fotos und wie oft im Kalender ist; wer noch fehlt, steht oben. Namen vergeben, alle Fotos einer Person zeigen, und die Prüfliste erinnert an Benannte, die noch nicht im Kalender sind. Alles läuft auf dem eigenen Rechner; das Erkennungsmodell (10 MB) wird beim ersten Gebrauch einmal geladen, die Gesichtsmerkmale bleiben im lokalen Zwischenspeicher des Dienstes – im Projekt stehen nur Namen.
- **Serienbilder:** Fünfmal fast dasselbe Motiv? CalenDear findet solche Serien (gleicher Monat und Tag, sehr ähnliches Bild) und schlägt das beste Foto vor: am schärfsten, gut belichtet, Gesichter gut sichtbar, Favoriten zählen mit. Die übrigen lassen sich mit einem Klick aussortieren; steht eines davon schon im Kalender, rückt das gewählte an seine Stelle.
- **Alle Monate angleichen:** Belichtung und Farbstimmung der zwölf Monate werden einander angenähert, so weit man möchte, mit allen Monaten nebeneinander und einer Vorher-Ansicht zum Gedrückthalten. Die Jahreszeiten bleiben erkennbar. Die Prüfliste meldet Monate, die deutlich dunkler oder heller sind als die anderen. Die Originale bleiben unverändert; dasselbe Rezept gilt für Vorschau, Druckansicht und PDF.
- **Groß ansehen und sichten:** Die Lupe an jedem Vorschaubild (oder lange mit der Maus drücken, oder die Leertaste) zeigt das Foto groß. Pfeiltasten blättern durch die Liste, F merkt einen Favoriten, X sortiert aus. So behält man auch in vollen Monaten den Überblick; Würfel und Automatik bevorzugen Favoriten.
- **Varianten würfeln:** 🎲 gestaltet die aktuelle Seite neu: anderes Layout, andere Fotos, Kalendarium an einer ruhigen Stelle – würfeln, bis es passt, Rückgängig geht zurück. Die Fotos dürfen aus einem anderen Monat kommen (Ereignisse ballen sich in manchen Monaten); sie gehören dann zum Monat der Seite und kehren zurück, wenn ein späterer Wurf sie nicht mehr nimmt.
- **Rückgängig/Wiederholen** mit Sprung zur geänderten Seite; der Verlauf übersteht ein Neuladen.
- **An der Wand:** Der Kalender hängt an einer Wand und wird über die Ringbindung umgeblättert – mit Klick, Wischen oder Pfeiltasten.

## Schnellstart

### Nur ausprobieren

Öffne die **[Online-Version](https://jandrioli.github.io/CalenDear/app/)**. Sie startet mit Beispielbildern.
Eigene Fotos bleiben im Browser (IndexedDB) und werden nirgendwohin hochgeladen.

Ohne Internet geht es genauso: Repository klonen und `prototyp/dist/index.html` im Browser öffnen.

### Auf dem eigenen Rechner (empfohlen)

Für den echten Kalender läuft auf deinem Rechner ein kleiner Dienst, der die App ausliefert und direkt in
einem Ordner arbeitet.

1. **`CalenDear-<version>.zip`** aus dem [aktuellen Release](https://github.com/jandrioli/CalenDear/releases/latest) herunterladen und entpacken.
2. **`CalenDear.command`** (macOS) oder **`CalenDear.bat`** (Windows) doppelklicken, unter Linux `./calendear.sh` starten.
3. CalenDear öffnet sich im Browser. Das Fenster offen lassen, solange du arbeitest; zum Beenden schließen.

Beim ersten Start richtet das Skript das Hilfsprogramm [uv](https://docs.astral.sh/uv/) ein (es fragt vorher),
dazu Python und alle Pakete in deinem Benutzerordner, etwa 150 MB; systemweit wird nichts installiert. Spätere
Starts dauern wenige Sekunden. Falls macOS das Skript nicht öffnet: Systemeinstellungen → Datenschutz &
Sicherheit → „Dennoch öffnen“. Unter Windows fragt eventuell SmartScreen: „Weitere Informationen“ →
„Trotzdem ausführen“.

**Aktualisieren:** das neue ZIP herunterladen, das Fenster des laufenden CalenDear schließen und das neue Skript
starten. Projekte, Druckprofile und Zugangsdaten bleiben erhalten; sie liegen im Projektordner und in deinem
Benutzerordner, nicht neben dem Skript.

**Voraussetzungen:** ein aktuelles macOS, Windows 10 oder 11 oder Linux; ein aktueller Browser (Chrome, Edge, Firefox
oder Safari); etwa 500 MB freier Speicher für Programm und Zwischenspeicher; Internet beim ersten Start. Unter Linux
braucht das Startskript `curl` oder `wget`.

**Entfernen:** Deine Projekte sind normale Ordner und bleiben, wo sie sind. Um CalenDear selbst zu entfernen, den
entpackten Ordner und die Daten- und Cache-Ordner von CalenDear löschen (siehe [Tabelle](backend/README.de.md#projektordner))
und `uv cache clean` ausführen. uv selbst lässt sich entfernen, wie in seiner
[Dokumentation](https://docs.astral.sh/uv/getting-started/installation/#uninstallation) beschrieben.

**Gemeinsam an einem Kalender:** den Projektordner teilen (in Nextcloud mit dem Recht zum Bearbeiten, oder über
Syncthing oder ein Netzlaufwerk). Die andere Person startet CalenDear und wählt *Vorhandenes öffnen* mit ihrer
eigenen Adresse des geteilten Ordners (in Nextcloud: die eigene WebDAV-Adresse plus der Name, unter dem der
geteilte Ordner bei ihr erscheint). Bearbeiten kann immer nur eine Person. Die andere kann Kalender, Wandansicht und Druckansicht durchsehen und sieht jede gespeicherte Änderung wenige Sekunden später live mit; Ändern ist gesperrt, damit keine Arbeit verloren geht. Zum Bearbeiten klickt sie auf *Bearbeitung anfragen*: Wer bearbeitet, bekommt *Übergeben*, *Noch 5 Minuten* oder *Ablehnen*. Sitzt dort niemand am Rechner, wird von selbst übergeben, sobald alles gespeichert ist; ist das andere Fenster nicht erreichbar, erscheint nach kurzer Wartezeit *Trotzdem übernehmen* mit einer Warnung. Den eigenen Namen in der Projektkarte eintragen, dann sieht die andere Person, wer anfragt. Alle sollten dieselbe CalenDear-Version verwenden.

<details>
<summary>Mit dem Terminal</summary>

Wer uv schon hat, braucht nur einen Befehl (die Versionsnummer steht im Release):

```sh
uvx --python 3.12 --with pillow-heif --from https://github.com/jandrioli/CalenDear/releases/download/v1.6.3/calendear-1.6.3-py3-none-any.whl calendear
```

Aus dem Repository, mit Python 3.11 oder neuer:

```sh
git clone https://github.com/jandrioli/CalenDear.git
cd CalenDear/backend
python3 -m venv .venv && . .venv/bin/activate
pip install -e .

calendear serve                                      # → http://localhost:8470/, öffnet den Browser
```

</details>

Beim ersten Öffnen legst du den Projektordner an, zum Beispiel `~/Bilder/Kalender-2027`. Danach Fotos in
die Monatsordner legen, auch nach und nach, von mehreren Leuten und mit anderen Programmen; beim Öffnen
der App sind sie da.

<img src="docs/images/de/projekt.webp" alt="Projektwahl beim Start und Projektordner-Karte" width="720">

Vom Handy im Heimnetz geht es mit dem Zusatz `--host 0.0.0.0` (zum Beispiel `./calendear.sh --host 0.0.0.0`, unter
Windows `CalenDear.bat --host 0.0.0.0`; die Firewall fragt eventuell, ob sie es erlauben soll); das Fenster zeigt dann
eine Adresse mit Zugriffsschlüssel. Mehr dazu in [`backend/README.de.md`](backend/README.de.md).

## Projektordner

```text
Kalender-2027/
├── calendear.json        Manifest: Fotos, Gestaltungsstand, Revision
├── Fotos/
│   ├── 01 Januar/        ein Ordner je Monat – das ist die eigentliche Zuordnung
│   ├── …
│   ├── 12 Dezember/
│   └── Ohne Monat/
├── Export/               fertige PDFs
└── .calendear/           Sperre, Journal, interne Daten
```

Der Ordner ist das Projekt: Er lässt sich kopieren, sichern und mit Syncthing oder einem Netzlaufwerk
teilen. Fotos werden über ihren SHA-256-Hash wiedererkannt, auch wenn sie umbenannt oder verschoben wurden.

### In deiner Nextcloud

Der Projektordner kann auch direkt in der **Nextcloud** liegen (oder auf einem anderen WebDAV-Server). Im
Projektwähler *Nextcloud / WebDAV* wählen und die WebDAV-Adresse des Ordners, den Benutzernamen und ein
**App-Passwort** eintragen (Nextcloud → Einstellungen → Sicherheit; jederzeit widerrufbar). Dann kann die
ganze Familie Fotos mit der Nextcloud-App vom Handy in die Monatsordner legen, und der Kalender übernimmt sie.

- Die Bearbeitungssperre hält auch zwischen Geräten, weil Nextcloud sie auf dem Server prüft (bedingte Anfragen mit ETags).
- Das App-Passwort bleibt auf dem Rechner, auf dem der Dienst läuft (`credentials.json`, nur für dich lesbar), nie im
  Projekt, in der Projektliste oder im Browser.
- Ein mit dem Nextcloud-Desktop-Client synchronisierter Ordner geht auch, dann ist die Sperre aber nur so verlässlich
  wie der Abgleich; die direkte WebDAV-Verbindung ist sicherer, wenn mehrere bearbeiten.

## Druck-PDF und Farbmanagement

Mit dem lokalen Dienst erzeugt CalenDear ein **Druck-PDF nach PDF/X-1a:2001 oder PDF/X-4**:

1. Die Oberfläche setzt die Seiten; Text, Kalendarium und Flächen sind CMYK-Vektoren, die Fotos gehen als sRGB an den Dienst.
   Fotos mit **größerem Farbraum** (Display P3 vom iPhone, Adobe RGB von der Kamera) rendert der Dienst stattdessen direkt
   aus dem Original, damit ihre kräftigen Farben nicht vorher auf sRGB beschnitten werden.
2. Der Dienst rechnet die Fotos mit **LittleCMS** über das ICC-Profil der Druckerei nach CMYK um (wahrnehmungsorientiert oder relativ farbmetrisch mit Tiefenkompensierung).
3. Er schreibt PDF/X-1a (PDF 1.3, am breitesten akzeptiert) oder PDF/X-4 (PDF 1.6 mit XMP-Metadaten, nimmt auch Profile der ICC-Version 4) mit Ausgabebedingung (OutputIntent samt eingebettetem Profil), Beschnitt- und Endformatrahmen.
4. Ein **Preflight** prüft die fertige Datei und zeigt den Bericht in der App; das PDF landet in `Export/`.

<img src="docs/images/de/druckpdf.webp" alt="Druck-PDF-Karte mit Druckprofil und bestandenem Prüfbericht" width="420" align="right">

| Der Preflight prüft | |
|---|---|
| PDF/X-Kennung (bei PDF/X-4 auch in den XMP-Metadaten), PDF-Version, Ausgabebedingung, Dokument-ID, Titel, Überfüllung | Pflichtangaben des gewählten Standards |
| Nur CMYK, keine RGB-Bilder oder -Farben | Fotos mit dem Profil umgerechnet |
| Gesamtfarbauftrag | gegen die Grenze des Druckprofils, z. B. 300 % |
| Beschnitt an allen Seiten | gegen die Vorgabe des Druckprofils |
| Schriften eingebettet, keine Transparenz | Transparenz ist bei PDF/X-4 nur ein Hinweis |
| Auflösung jedes Fotos | Hinweis, wenn es sichtbar unscharf wird |

**Druckprofile:** Mitgeliefert sind *Gestrichenes Papier · FOGRA39* (ISO Coated v2 300 %) und *Ungestrichenes Papier · FOGRA47*,
beide von basICColor unter zlib-Lizenz. Das Profil deiner Druckerei, etwa **PSO Coated v3 (FOGRA51)** von der
[European Color Initiative](https://eci.org/doku.php_id=en_downloads.html), fügst du als `.icc`-Datei hinzu; CalenDear
erkennt die Druckbedingung und übernimmt Farbauftrag, Beschnitt und Umrechnung aus deinen Angaben. Frei mitliefern
dürfen wir die ECI- und Adobe-Profile nicht, ins PDF einbetten schon.

**Ehrliche Grenzen:**
- Geprüft wird mit dem eigenen Preflight, nicht mit einem zertifizierten Prüfwerkzeug wie Acrobat Preflight.
- Format, Seitenzahl, Bindung und Papier legt die Druckerei fest; das gleicht CalenDear nicht ab.
- iPhone-Fotos im HEIC-Format gehen mit dem lokalen Dienst und seiner optionalen Erweiterung `heic`; RAW-Dateien vorher umwandeln. Fotos ohne Farbprofil gelten als sRGB.
- Die Druckansicht ist nur so genau wie der Bildschirm. Auf einem unkalibrierten Laptop zeigt sie die Richtung (stumpfer, dunkler, Papierton), nicht den exakten Farbton.

**Für den Druck angepasst:** Papier leuchtet nicht wie ein Bildschirm und hat weniger Kontrast. Mit *Fotos an Papier und Druck anpassen* (standardmäßig an) hebt der Dienst die Mitteltöne leicht an, öffnet die Tiefen und schärft die Fotos für den Druck: nur auf der Helligkeit, ohne was in der Größe des gemessenen Rauschens liegt, und mit begrenztem Überschwingen, damit Kanten klarer werden ohne helle oder dunkle Säume. Wie stark, hängt vom Druckprofil ab: auf Naturpapier mit seinem helleren Schwarz mehr als auf gestrichenem. Hintergrund und Flächen bleiben unverändert, die Druckansicht zeigt das Ergebnis. Eine automatische Bildkorrektur der Druckerei dann ausschalten, damit nichts doppelt korrigiert wird.

**Tiefschwarz:** Ein schwarzer Hintergrund soll tief schwarz drucken, nicht im dunklen Grau, das Schwarz allein ergibt. Mit einem Druckprofil berechnet CalenDear das dunkelste neutrale Schwarz, das das Profil der Druckerei innerhalb des Farbauftrags erlaubt (Schwarz mit 100 % plus Cyan, Magenta und Gelb, höchstens 280 % und 20 % unter dem Limit des Profils; unter fast gleich dunklen Mischungen die mit der wenigsten Farbe). Für ISO Coated v2 ist das C65 M55 Y40 K100. Die Werte stehen in der Druckkarte und bei der Hintergrundfarbe; Schrift bleibt reines Schwarz, damit kleine Schrift auch bei leichtem Passerversatz scharf bleibt. Ganz gezeigte oder gedrehte Fotos auf schwarzem Grund werden im PDF auf ihre Fläche beschnitten, damit kein etwas anders schwarzer Kasten um sie entsteht.

**Druckansicht am Bildschirm (Softproof):** Unter *Am Bildschirm prüfen* zeigen Gestaltung und Wandansicht die Fotos so,
wie sie aus der Druckmaschine kommen: mit dem Druckprofil umgerechnet und zurück auf den Bildschirm, auf Wunsch samt
Papierweiß. Leuchtendes Blau, Neonfarben und tiefe Schatten verlieren genau dort an Kraft, wo sie es auch im Druck tun.
Eine graue Schraffur markiert Stellen, die der Druck deutlich nicht wiedergeben kann – so lässt sich ein Foto noch
tauschen oder abmildern.

<br clear="right">

**Ohne Dienst** (Online-Version, Datei im Browser) gibt es den **PDF-Entwurf**: CMYK mit einer einfachen
Umrechnung ohne ICC-Profil, mit Beschnitt, eingebetteter Schrift und ohne Transparenz. Er eignet sich zum
Ansehen und Probedrucken, für die Druckerei ist das Druck-PDF gedacht.

## Was online geht

CalenDear hat keinen eigenen Server, kein Konto und kein Tracking. Deine Fotos verlassen deinen Rechner (oder deine
eigene Nextcloud) nicht. Andere Server werden nur in diesen Fällen angesprochen:

- **Erster Start des Downloads:** Das Startskript installiert [uv](https://docs.astral.sh/uv/) von astral.sh (nach
  Rückfrage), dann Python und die Pakete aus dem Python Package Index.
- **Google Fonts:** Wenn du die Liste der Google Fonts öffnest, holt der Dienst das Schriftenverzeichnis von
  fonts.google.com (eine Woche zwischengespeichert); wählst du eine Schrift, lädt er diese. Ohne Dienst lädt der
  Browser das Verzeichnis von api.fontsource.org und die gewählte Schrift von cdn.jsdelivr.net. Über deinen Kalender
  wird nichts übertragen.
- **Wer ist wie oft auf den Fotos:** Beim ersten Gebrauch wird das Erkennungsmodell (SFace, 10 MB) von GitHub geladen.
- **Immich:** Nur wenn du es einrichtest, spricht der Dienst mit deinem eigenen Immich-Server (Albumlisten und Originale).
- **Online-Version:** Die Seite kommt von GitHub Pages; danach bleibt alles in deinem Browser.

Alles andere ist dabei: die Schriften der App (Jost, IBM Plex), Feiertage und Schulferien, die Druckprofile und das
Modell zum Finden von Gesichtern.

## Aufbau

```mermaid
flowchart LR
  subgraph Browser["Browser (Desktop oder Handy)"]
    UI["Oberfläche<br/>prototyp/ – eine HTML-Datei"]
    IDB[("IndexedDB<br/>nur ohne Dienst")]
  end
  subgraph Rechner["Eigener Rechner"]
    API["Lokaler Dienst<br/>backend/ – FastAPI"]
    DIR[("Projektordner<br/>Fotos/01 Januar …<br/>calendear.json<br/>Export/")]
  end
  UI -- "HTTP: Sperre, Speichern,<br/>Fotos, Abgleich" --> API
  UI -. ohne Dienst .-> IDB
  API --> DIR
```

Die Oberfläche erkennt beim Start, ob sie vom Dienst ausgeliefert wird. Ohne Dienst (Datei, GitHub Pages)
arbeitet sie wie bisher nur im Browser.

| Ordner | Inhalt |
|---|---|
| [`prototyp/`](prototyp) | Die Oberfläche: Vanilla JavaScript ohne Framework und ohne Build-Abhängigkeiten. Seiten werden in Millimetern beschrieben und daraus als SVG (Editor) und als PDF (Export) gezeichnet. Eigener CMYK-JPEG-Encoder und PDF-Writer. |
| [`backend/`](backend) | Der lokale Dienst: Python, FastAPI, Pillow. Speicher-Adapter mit atomaren Operationen, Projektsperre mit Lease, Manifest mit Revision und ETag, Journal für Dateiverschiebungen. |
| [`docs/`](docs) | UX-Prüfung und die Bilder für dieses README. |
| [`tools/`](tools) | `screenshots.cjs` und `screenshots-dienst.cjs` erzeugen die Bilder in `docs/images/` (Englisch) und `docs/images/de/` (Deutsch), `e2e-dienst.cjs` testet Oberfläche und Dienst zusammen im Browser, `i18n.cjs` sammelt die Texte zum Übersetzen und prüft die PO-Dateien (auch in der CI), `i18n-check.cjs` findet fehlende Übersetzungen im Browser, `package.sh` baut das Download-ZIP und das Wheel (`--check` startet es einmal). |

<details>
<summary>Dateien des Prototyps</summary>

| Datei | Inhalt |
|---|---|
| `src/style.css`, `src/body.html` | Oberfläche |
| `src/i18n.js`, `locales/*.po` | Sprachwahl und Übersetzungen (gettext-PO-Dateien) |
| `src/a1_core.js` | Formate, Farben, Feiertage, Vorlagen, Zustand, Rückgängig, Speichern |
| `src/a2_photos.js` | Import, EXIF, Monatserkennung, Beispielbilder |
| `src/a3_render.js` | Geometrie in mm, Kalendarium, Register, SVG-Darstellung, Bindung |
| `src/a4_ui.js` | Ansichten Projekt, Fotos, Gestalten, Druck |
| `src/a5_actions.js` | Aktionen und automatisches Verteilen |
| `src/a6_editor.js` | Ziehen, Zoomen, Verschieben im Editor |
| `src/a7_export.js` | PDF-Export und Start |
| `src/a8_wall.js` | Ansicht „An der Wand“ |
| `src/a9_place.js` | Bildanalyse für „Platz automatisch finden“ |
| `src/b1_service.js` | Anbindung an den lokalen Dienst: Projektwahl, Sperre, Speichern, Abgleich, Hochladen |
| `src/b2_print.js` | Druck-PDF über den lokalen Dienst: Druckprofil, Export, Prüfbericht |
| `src/b3_faces.js` | Gesichter vom Dienst: Ausschnitt um Gesichter, Kalendarium meidet Köpfe, Hinweise |
| `src/b6_people.js` | Wer ist wie oft drauf: Gesichter zu Personen gruppieren, Namen, Filter, Prüfung |
| `src/b5_series.js` | Serienbilder: ähnliche Fotos (dHash, Farbe, Seitenverhältnis), bestes nach Schärfe, Belichtung, Gesichtern |
| `src/b4_adjust.js` | Bilder verbessern: Rezepte als Farbmatrix und Tonkurve, SVG-Filter, Pixel |
| `src/b7_loupe.js` | Drucklupe: eine Stelle eines Fotos so, wie sie gedruckt wird, vom Dienst gerechnet |
| `src/b8_fonts.js` | Schriften: Kennzahlen aus TrueType lesen, Schriften des Projekts laden, Auswahl-Dialog |
| `src/jpeg.js`, `src/pdf.js` | CMYK-JPEG-Encoder und minimaler PDF-Writer |
| `src/schoolholidays.js` | Schulferien 2025–2028 je Bundesland |
| `fonts/fonts.js` | Jost (Regular, SemiBold), auf Windows-1252 reduziert; erzeugt mit `prototyp/tools/mkfont.py` |
| `fonts/plex/` | IBM Plex Sans und Mono für die Oberfläche, von `build.sh` eingebettet |

</details>

### Selbst bauen und testen

```sh
prototyp/build.sh                         # → prototyp/dist/index.html
cd backend && pip install -e '.[dev]' && pytest
```

## Roadmap

- [x] Klickbarer Prototyp mit Gestaltung, Register, Wandansicht und PDF-Entwurf
- [x] Lokaler Dienst mit Projektordner, Sperre und Journal
- [x] UX-Prüfung durch unabhängige Agenten ([Ergebnis](docs/UX-PRUEFUNG.md))
- [x] Oberfläche an den lokalen Dienst angebunden (Projektwahl, Abgleich, Monatsordner als Quelle, Export in den Ordner)
- [x] Nextcloud/WebDAV als zweiter Speicherort (Sperre auf dem Server geprüft, App-Passwort nur lokal)
- [x] Druck-PDF im Dienst: ICC-Farbmanagement (LittleCMS), PDF/X-1a, Druckprofile, Preflight
- [x] Englische Oberfläche, eigene Spracheinstellung für den gedruckten Kalender
- [x] Softproof am Bildschirm mit Farbumfang-Warnung, PDF/X-4
- [x] Großer Farbraum (Display P3, Adobe RGB) direkt aus dem Original gedruckt
- [x] Gesichter: automatische Ausschnitte behalten sie im Bild, das Kalendarium meidet sie, angeschnittene werden gemeldet
- [x] Fotos für den Druck optimieren: Automatik, Looks, Regler, Monate angleichen, Druckausgleich
- [x] Gegenlicht (Belichtungsfusion) und Rauschminderung, vorgeschlagen von der Prüfliste
- [x] Wer ist wie oft auf den Fotos (lokale Gesichtserkennung)
- [x] Serienbilder: bestes Foto vorgeschlagen
- [x] Struktur, Rauschminderung, die dem Aufhellen folgt, Druckschärfung ohne Säume, Drucklupe
- [x] Version 1.0: Download mit Startskripten für macOS, Windows und Linux ([Änderungen](CHANGELOG.md), auf Englisch)
- [x] [Website](https://jandrioli.github.io/CalenDear/de/) auf Deutsch und Englisch, ohne Inhalte von Dritten
- [x] Schriften: Google Fonts und eigene Schriften für Überschriften und Texte, in jedes PDF eingebettet
- [ ] Feiertage für weitere Länder
- [ ] Echte Belichtungsreihen (mehrere Aufnahmen desselben Moments) zusammenführen statt künstlicher Belichtungen
- [ ] Optionale KI-Rauschminderung als eigener Download

Ideen und Wünsche gern als [Issue](https://github.com/jandrioli/CalenDear/issues).

## Mitmachen

Beiträge sind willkommen – vom Fehlerbericht über neue Layout-Vorlagen bis zum Code. Wie das Projekt
gebaut, getestet und geprüft wird, steht in [CONTRIBUTING.md](CONTRIBUTING.md) (auf Englisch).

## Lizenz und Quellen

- **Herkunft:** CalenDear ist ein Fork von [Lichtjahr](https://github.com/jo-tud/Lichtjahr) der Lichtjahr-Mitwirkenden.
- **Code:** [MIT-Lizenz](LICENSE)
- **Schrift:** [Jost](https://github.com/indestructible-type/Jost) von indestructible type\*, SIL Open Font License 1.1 ([`prototyp/fonts/OFL.txt`](prototyp/fonts/OFL.txt)). Schriften von Google Fonts behalten ihre eigenen Lizenzen (meist SIL OFL); sie werden erst geladen, wenn man die Schriftliste benutzt (über den Dienst oder ohne ihn über [Fontsource](https://fontsource.org)), und gehören nicht zu diesem Repository.
- **Schrift der Oberfläche:** [IBM Plex](https://github.com/IBM/plex) Sans und Mono von IBM, SIL Open Font License 1.1 ([`prototyp/fonts/plex/OFL.txt`](prototyp/fonts/plex/OFL.txt)), in die App eingebettet
- **Schulferien:** Contains information from [OpenHolidays API](https://www.openholidaysapi.org), which is made available here under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Der Auszug in `prototyp/src/schoolholidays.js` steht ebenfalls unter der ODbL. Alle Angaben ohne Gewähr.
- **Wiedererkennung:** [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) (OpenCV Zoo), Apache License 2.0; nicht im Repository, wird beim ersten Gebrauch geladen und gegen seine SHA-256-Prüfsumme geprüft.
- **Gesichtserkennung:** [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) von Shiqi Yu, MIT-Lizenz ([`backend/calendear/models/`](backend/calendear/models)); findet Gesichter, erkennt aber keine Personen. Die Testfotos in `backend/tests/data/` sind gemeinfreie NASA-Porträts.
- **ICC-Druckprofile:** `ISOcoated_v2_300_bas.icc` und `PSO_Uncoated_ISO12647_bas.icc` von basICColor GmbH, zlib/libpng-Lizenz ([`backend/calendear/icc/`](backend/calendear/icc))
- **Bibliotheken des Dienstes:** FastAPI, Uvicorn, Pydantic, Pillow mit LittleCMS, pikepdf/qpdf, fontTools, httpx, NumPy, OpenCV (Apache 2.0), jeweils mit eigener freier Lizenz; für HEIC-Fotos fügen die Startskripte pillow-heif mit libheif (LGPL) hinzu
- **Beispielbilder:** werden beim Start im Browser gezeichnet; es sind keine echten Fotos enthalten.
