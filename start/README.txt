CalenDear – family photo wall calendar
======================================

Start
-----
  macOS     Double-click "CalenDear.command".
            If macOS refuses to open it: System Settings > Privacy & Security > "Open Anyway",
            or in Terminal:  sh CalenDear.command
  Windows   Double-click "CalenDear.bat".
            If Windows SmartScreen warns: "More info" > "Run anyway".
  Linux     ./calendear.sh  (or double-click, depending on your file manager)

The first time, the script installs the helper program uv (by Astral, asks first) and downloads
Python and the required packages (about 150 MB) into your user folder. Nothing is installed
system-wide. Later starts take a few seconds.

CalenDear then opens in your browser at http://localhost:8470/. Keep the window open while you
work on the calendar; close it to quit.

From your phone on the home network:  ./calendear.sh --host 0.0.0.0  (Windows: CalenDear.bat --host 0.0.0.0)
The window then shows an address with an access key.

Update
------
Download the new ZIP from https://github.com/jandrioli/CalenDear/releases/latest and unpack it (it may replace
this folder). Close the window of the running CalenDear, then start the new script. Projects, print profiles
and access data stay where they are; the first start of a new version takes a moment longer.

Working on one calendar together
--------------------------------
Share the project folder (for example in Nextcloud, with edit permission). The other person starts CalenDear
and chooses "Open existing" with their own address of the shared folder. Only one person edits at a time; the
other can look at the calendar, sees changes live and can click "Request editing" to ask for it. Use the same
CalenDear version.

More: https://github.com/jandrioli/CalenDear


CalenDear – Familien-Fotokalender
=================================

Starten
-------
  macOS     „CalenDear.command“ doppelklicken.
            Falls macOS das Öffnen verweigert: Systemeinstellungen > Datenschutz & Sicherheit >
            „Dennoch öffnen“, oder im Terminal:  sh CalenDear.command
  Windows   „CalenDear.bat“ doppelklicken.
            Falls SmartScreen warnt: „Weitere Informationen“ > „Trotzdem ausführen“.
  Linux     ./calendear.sh  (oder je nach Dateimanager doppelklicken)

Beim ersten Mal richtet das Skript das Hilfsprogramm uv ein (von Astral, fragt vorher) und lädt
Python und die nötigen Pakete (etwa 150 MB) in deinen Benutzerordner. Systemweit wird nichts
installiert. Spätere Starts dauern wenige Sekunden.

CalenDear öffnet sich dann im Browser unter http://localhost:8470/. Das Fenster offen lassen,
solange du am Kalender arbeitest; zum Beenden schließen.

Vom Handy im Heimnetz:  ./calendear.sh --host 0.0.0.0  (Windows: CalenDear.bat --host 0.0.0.0)
Das Fenster zeigt dann eine Adresse mit Zugriffsschlüssel.

Aktualisieren
-------------
Das neue ZIP von https://github.com/jandrioli/CalenDear/releases/latest herunterladen und entpacken (es darf
diesen Ordner ersetzen). Das Fenster des laufenden CalenDear schließen, dann das neue Skript starten.
Projekte, Druckprofile und Zugangsdaten bleiben erhalten; der erste Start einer neuen Version dauert etwas länger.

Gemeinsam an einem Kalender
---------------------------
Den Projektordner teilen (zum Beispiel in Nextcloud, mit dem Recht zum Bearbeiten). Die andere Person startet
CalenDear und wählt „Vorhandenes öffnen“ mit ihrer eigenen Adresse des geteilten Ordners. Bearbeiten kann immer
nur eine Person; die andere kann den Kalender ansehen, sieht Änderungen live mit und kann mit „Bearbeitung
anfragen“ darum bitten. Beide dieselbe CalenDear-Version verwenden.

Mehr: https://github.com/jandrioli/CalenDear
