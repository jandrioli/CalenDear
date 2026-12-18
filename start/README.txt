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

