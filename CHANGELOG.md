# Changelog

All notable changes to CalenDear (a fork of Lichtjahr; entries up to 1.6.3 use the old name). Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Birthdays and other yearly events can be imported from a plain text file (`.txt`), one event per line as
  `DD/MM Description` (for example `24/12 Christmas`). Blank lines and lines starting with `#` are skipped.

### Changed
- Translations: each language is its own file now (`prototype/dist/locales/<lang>.js`). The app loads only the UI
  language and the calendar language, so adding languages does not make the page bigger for visitors.
  `prototype/dist/calendear.html` stays a single file with all languages inline.
- Renamed from Lichtjahr to CalenDear, everywhere: the Python package and command are now `calendear`, a project
  folder holds `calendear.json` and `.calendear/`, the service keeps its data in `calendear` folders, the start
  scripts are `calendear.sh`, `CalenDear.bat` and `CalenDear.command`, and the HTTP headers are
  `X-CalenDear-Session` and `X-CalenDear-Box`. There is no migration: project folders and settings from Lichtjahr
  are not picked up.
- Translations: the texts in the code are English now, and translations are gettext PO files
  (`prototype/locales/`, `backend/calendear/locales/`). German is an ordinary translation. A new language needs no
  code changes: `node tools/i18n.cjs init <lang>`, translate, build. Plurals follow each language's rules.
- A language list replaces the English/German button; each language is named in its own language.
- Code, comments, docs, start scripts and issue templates are English only. The German READMEs, the German website
  and the German screenshots are gone (the app itself stays available in German). All paths, URLs (`?project=`,
  `#photos`, `#design`), browser storage names and default file names are English.
- Project folders are always English (`Photos/03 March`, `Photos/No month`); month words in folder names are
  recognized in English. There is no compatibility with projects or browser data from before the fork.

## [1.6.3] – 2026-12-10

A photo index that fits the photos behind it: numbers in the order you choose, text color and fonts in the index
tab, and a box behind the text instead of a veil over the whole page.

### Design
- Photo index: the order of the photo numbers is up to you. By default they follow the reading order on the page
  (top to bottom, left to right; before, it was the order of the frames in the layout). Arrows next to each caption
  under *Index* move a photo to an earlier or later number; "Order by position" goes back to the reading order.
- Photo index: text color and fonts can be chosen in the *Index* tab. "Automatic" keeps the text dark on a light
  background and light on a dark one.
- Photo index: with photos behind the index, the light or dark veil can cover the whole page or sit as a box behind
  each text block, so more of the photos stays visible.

### Fixed
- Photo index: the subtitle under the heading and the school-holiday source note no longer go below 6 pt on small
  formats.

## [1.6.2] – 2026-12-05

More room and a tidier index: a compact view for smaller screens, photos on the back of the index sheets in the
index, adjustable labels for two photos per month, a check for uneven gaps, and frames next to free frames without a
colored edge.

### Design
- Compact view: a button in the top bar shrinks bars, side panels, spacing and text so the page gets more room
  (about a third larger on a 1280 × 720 window). Fully usable; the browser remembers the choice. Desktop only, on
  phones the layout is already tight.
- Check list: gaps between neighboring frames that differ from the set gap are reported with the measured value;
  "Match" sets them exactly (template frames stay, free frames move).
- Photo index: with double-sided printing, photos on the back of the index sheets get their own entry ("Back of
  photo index") with thumbnail and captions.
- Photo index: with two photos per month, the text after the month is adjustable under *Index → Two photos per
  month*. "A" gives "January A" without a comma, an empty field just "January"; the default stays "January, photo A".

### Fixed
- Editor: photos that overlap another frame (typically next to a free frame) no longer show a colored outline all the
  time. The outline in the frame's tint now only appears while the pointer is over the frame or it is selected. It
  was never printed.
- The border of a free frame (in background color) only applies when the frame lies on top of another one, as an
  inset. Next to other frames it used to cover the neighbor's photo, so the gap looked wider than set (3 instead of
  2 mm with the default border). Such frames now count as normal frames for gaps and edge dragging.
- WebDAV: if the server or a proxy in front of it drops the connection, reading requests (folder listing, download)
  are retried once instead of reporting "server can't be reached". Writing requests are never repeated.

## [1.6.1] – 2026-12-05

Finer control over the details: edge handles and dividing lines for frames, gaps that also reach freely placed
frames, photos that fill their frame by default again, an adjustable margin for the photo index, and switches for
holiday names and the birthday dot.

### Design
- Frames have handles in the middle of each edge, to make them wider or taller in just one direction (neighbors
  move along, as with the corners).
- Resizing treats the dragged edge as a dividing line: frames on both sides of it move along, also around a corner
  (a tall frame on the left, two stacked on the right). Before, a neighbor could grow over a third frame. Alt still
  resizes just the one frame.
- Gap between photos and inset border now also reach freely placed frames (moved, split, set by numbers or grown
  into a gap): after a change, Lichtjahr asks how far it should go – also frames with the previous value (the
  default), all gaps between frames, or template frames only. Each gap keeps its middle, so both neighbors move
  evenly. Works for the global gap, a page's own gap and the inset border.
- Photos fill their frame again by default ("Always fill the frame" is ticked); untick it to zoom out freely. Photos
  placed with 1.5 or 1.6 that fill their frame get the tick back once; photos deliberately zoomed out stay as they are.

### Calendar grid
- School holidays can be just underlined: the new option "Name the school holidays" turns their names below the grid
  off. Projects without the setting keep following "Show holiday names".
- Birthdays "With names" can do without the dot at the day number ("Also a dot at the day number").
- "Show holiday names" now only switches public holiday names. Birthday names follow the birthday setting alone;
  before, they disappeared when holiday names were off.

### Photo index
- Adjustable margin to the page edge, for both kinds of index (photos and texts, free text). The top margin never
  goes into the binding holes; the panel says so when it keeps more space there.

### Fixed
- Selecting a photo no longer shrinks the page slightly on the desktop: the bar below the page now keeps the room it
  needs for a selected frame, so the page stays the same size. Only "Improve photo" with its sliders takes more.
- On the wall, the previous/next buttons stay in place: before, they moved with the length of the page name, so a
  quick series of clicks could miss.

## [1.6.0] – 2026-12-05

Rearrange the year and keep the overview: move or swap months, view photos large and sort them, roll page variants
with photos from other months, import from Immich, and a photo index you can lay out and fit onto a set number of
pages.

### Fixed
- Print view: the light table in "Month views" now also shows backs that belong to no month view, such as the back of
  the cover and of the photo index, marked "printed too". They were always in the PDF but only visible under
  "Print sheets".

### Photos
- Import from Immich (contributed by @johasjaguar): with the local service, paste an Immich album link under
  Photos (the photos go into the month they were taken) or a photo link for the selected frame. The connection
  (HTTPS address and an API key with `album.read`, `asset.read`, `asset.download`) is set up once under Project and
  kept in `credentials.json` next to the WebDAV credentials; originals are copied into the project, Immich is only
  read.

### Photo index
- Texts in any combination: "Photos and texts" replaces the separate kinds "photos per page" and "text per page".
  Each page can have a text for the page, captions for its photos, or both; a caption for just one of five photos
  works too. Numbers only appear on photos that have a caption (and only when the page has several photos).
  Switches show or hide page texts and captions; older projects with "text per page" keep their look.
- Arrangement: columns (auto or 1–5), thumbnail left of or above the text, and sliders with number fields for
  thumbnail size, text size and spacing.
- Pages for the index: choose 1–4 pages and Lichtjahr fits the index exactly: it finds the largest size of
  thumbnails, text and spacing that fits, spreads the rows evenly over the pages and never sets text below 6 pt.
  If it cannot fit, the panel and the check list say how many pages are needed.
- The check list now only warns about pages without any text, not about single photos without a caption.

### Design
- View photos large: a magnifier on every thumbnail (photo list and the photos in the design tab), a long mouse press
  or the space bar opens the photo large. Arrow keys (or swiping) go through the list, F toggles favorite, X sets an
  unused photo aside (with Undo); it shows month, date, size and the pages using it.
- Roll variants for a page: the 🎲 next to "Design automatically" (and "New variant" in the Layout tab) redesigns the
  current page with another layout, other photos and the calendar grid in a calm spot; Undo goes back. "Photos from"
  picks the source: the page's own month, another month, favorites or all photos, each with the number of free
  photos. Photos from another month join this page's month and return to their own when a later roll drops them.
- Move or swap months: "Move or swap November …" (Layout tab, under Sheet) moves a month to another place, and the
  months in between shift along (November to July: July to October become August to November), or swaps just the
  two. Faster still: drag a month onto another one in the page strip (on a phone: long-press, then drag). The whole
  month moves: design, crops, calendar settings, upper half or motif B, extra motifs and the month's photos, with
  the local service also into the matching month folders. The calendar grid then shows the days, holidays and
  birthdays of the new month. Undo brings everything back, files included.

## [1.5.1] – 2026-11-30

### Fixed
- Calendar on the wall with two motifs per month: flipping now shows both, motif A and then motif B of the same
  month (the sheet turns over), then the next month. Before, it only showed motif A, and motif B was hidden behind
  a small button.
- Windows: when two requests touch the same project file at once (for example two heartbeats of the lock), the
  service waits briefly and tries again instead of failing; Windows refuses to replace or open a file while another
  process has it open.
- The page strip no longer jumps when you change pages with Page Up/Page Down or by clicking a page: only the
  highlight moves, and the strip scrolls (smoothly) only when the current page is out of view. Page Up/Page Down
  no longer scroll the strip as a side effect.
- Start script on Linux: started without a terminal and without a graphical session (for example over SSH), it no
  longer tries to open a terminal window, which could not appear, and runs right there instead.

## [1.5.0] – 2026-11-30

Your own layouts, free zoom and exact sizes in mm: layouts with many photos, a layout creator, new frames by
double-click or Ctrl-drag, pastel tints for overlapping frames, photos that remember their crop, numbers for frames
and gaps, and fixes for crop mode and dragging frames.

### Fixed
- Crop mode works again: after "Edit crop", zooming, rotating or "Fill"/"Show whole", the page and the crop
  toolbar update right away instead of only after the next click. Drawing the crop view failed since 1.2
  because of a leftover name from a refactoring.
- With the local service, dragging a frame edge or moving a frame no longer blanks the page while dragging. The
  photo addresses from the service contain "&", which broke the redraw during the gesture.
- CI checks the built interface for undefined names, which would have caught the crop-mode error.

### Design
- Seven more page layouts with many photos: large top with four below, large left with four right, a mosaic of
  six and grids of six, eight, nine and twelve.
- Deleting a frame closes the gap: neighbors that together cover one of its edges grow into the space (a single
  neighbor first, otherwise a whole row). Start with many photos and thin them out; Undo brings the frame back.
- Each photo remembers its crop: when it leaves a frame (replaced, swapped, removed, frame deleted), its rotation,
  "Fill"/"Show whole", zoom and position are kept with the project. Put it back, by hand or with automatic design,
  and it looks as before. In a frame of a different shape only rotation and fit carry over (zoom and position stay
  remembered for the original shape). The memory is saved in the project, so it survives reloading.
- Layout creator: split a frame into two (side by side or on top of each other), arrange the frames, and save the
  page with "Save as your own layout". Your layouts appear above the built-in ones on every page, can be applied
  to all months at once, renamed and deleted (pages that use a deleted layout keep their frames). They are saved
  in the project, normalized to the picture area, so they adapt to other formats, gaps and margins; they can also
  be used as the photo index background.
- Free zoom in crop mode: zoom out below the frame size (down to 20 %) and move the photo freely. "Fill" and
  "Show whole" set the photo with one click; the checkbox "Always fill the frame" (or "Always show the whole
  photo") keeps it there while zooming and moving, as before. The check list warns when a photo leaves part of
  its frame empty.
- Numbers in mm: width, height and position of the selected frame can be typed in; with a new width or height
  the neighbors on that edge follow so the gap stays exact. Every slider (gaps, margin, border, zoom, rotation and
  more) has a number field next to it; typed values are not rounded to the slider's steps.
- New frames where you want them: double-click (or double-tap) an empty spot and a frame fills the free space up to
  the neighboring frames, with the usual gap; drag with Ctrl (Mac: ⌘) to draw a frame anywhere, snapping to edges
  and frames. Drawn over other frames it becomes an inset with a border.
- Each frame has its own pastel tint in the editor: empty frames are filled with it, and overlapping frames get an
  outline in their color, so you can see which one is in front. Print and PDF are unchanged.

## [1.4.1] – 2026-10-11

### Design
- Google Fonts without the local service: in the online version and the file opened in the browser, the font
  dialog now lists all Google Fonts too, and the suggested pairs work. The browser loads the chosen font as a
  ready-made TrueType file from Fontsource (Google itself only offers browsers WOFF2, which a PDF cannot embed)
  and keeps it in the browser. These files cover Western European characters; for others such as Š or Ž, the
  service prepares the complete font as before.

## [1.4.0] – 2026-10-11

Your own fonts, smoother previews, and a thorough review: Lichtjahr now runs on Windows as intended, contacts no
third-party server on its own, and the documentation says exactly what goes online.

### Design
- Fonts: headings (cover title, month names, index headings) and the calendar grid with all other texts can each
  get their own font. Pick any free Google Font (with the local service), upload your own TTF/OTF/WOFF file, or
  take one of the suggested pairs such as Playfair Display with Lato. The dialog shows the font on your current
  page right away. The service prepares each font for print (static weights, TrueType outlines, only the
  characters the calendar uses), refuses fonts whose license forbids embedding, and stores it in the project
  folder, so everyone working on the calendar has it. Both PDFs embed the chosen fonts. Without the service,
  your own TrueType files work too and stay in the browser.

### Privacy and security
- The app no longer loads its interface font from Google: IBM Plex is now embedded, so the app itself contacts no
  third-party server. The README has a new section on what goes online and when.
- The local service refuses changes sent by other websites open in the same browser, checks values from the
  project file that end up in file paths, and no longer keeps a user name and password written into a WebDAV address.

### Fixes
- Windows: the local service could not start, because a Unix-only module was imported. CI now runs all service
  tests on Windows as well.
- Many unclear "500" errors are now clear messages: a WebDAV address with a typo, a damaged photo, a photo that was
  deleted outside the app while being moved (which also left a permanent "unclear state" note), invalid months.
- Print PDF from a Nextcloud project: the download link works.
- `lichtjahr --data-dir … --no-browser` without `serve` works again; the command-line help is translated.
- App: a failed switch to another project no longer leaves the old calendar attached to the new one; keyboard
  shortcuts no longer act behind open dialogs or the wall view; sorting out a burst series can no longer place the
  same photo twice; *Match all months* keeps the last slider value when confirmed quickly; capture dates show the
  right day west of UTC; the resolution warning in the editor uses the same limits as the check list; older or
  hand-edited projects get missing settings filled in.
- Moving the strength slider of *Auto* (or other sliders the service computes, such as backlight, noise, local
  highlights and shadows, texture) no longer makes the photo flash blank or black. The current picture stays until
  the new one is ready and then fades over; the service only computes where the slider comes to rest.
- Print loupe: while the sharp picture was loading, the loupe briefly turned into a large white panel. It now keeps
  its size and shows the enlarged preview with a small spinner until the print version is there.
- Opening a project directly in the design view no longer throws an error when the print profiles load first.
- Opened view in the print preview: the other half (top or bottom) is shown as printed, no longer faded and without
  its name.
- Flipping on the wall ends smoothly: the shadows of the turning sheet and the page below no longer add up at the
  start and end of the turn, and the wire binding stays in front of the sheet.

## [1.3.1] – 2026-10-11

Working together: whoever only views can no longer lose work, and sees the other person's changes live.

### Working together
- *View only* now really means view only: you can browse the calendar, flip through it on the wall, use the print
  preview and the print loupe, and export a Draft PDF, but dragging, sliders, buttons and keys that would change the
  calendar are locked. Instead a hint appears with *Request editing* right next to it. Before, changes could be made
  but were never saved and were silently replaced when editing became yours.
- Watch live: while viewing, the other person's saved changes appear within a few seconds. Changed pages light up
  briefly in the page strip, and the bar shows what changed last.

### Fixes
- Opened view: switching off *Bleed* no longer hides the other half (top or bottom) of the opened calendar.
- An empty, narrow bar no longer shows below the top bar when there is no notice.
- Messages with a button use the full width on phones instead of a narrow column.

## [1.3.0] – 2026-10-11

Handing over editing when working together.

### Working together
- *Request editing*: whoever only views can ask the person editing, who gets *Hand over*, *5 more minutes* or
  *Decline*. Handing over saves first and passes the lock straight on. If nobody is at that computer (no input
  for a minute), it hands over by itself once everything is saved. If the other window does not answer at all,
  *Take over anyway* appears after 45 seconds, with a warning; the other side keeps its unsaved state as a draft.
- Your name instead of "Chrome on Linux": enter it once in the project card (or when asking); it shows in the
  read-only bar, in requests and in the lock.
- Heartbeats every 15 seconds, so requests arrive quickly.

### Fixes
- Double grid: *Separate weeks* had no effect. *None* now puts the 14 columns side by side, *Gap* leaves space
  between the two weeks of a row, *Line* draws a line there.

## [1.2.2] – 2026-10-11

Working together on two computers: the editing lock no longer depends on the computers' clocks.

### Fixes
- Working together on two computers: whether someone else's lock was abandoned used to be decided by comparing
  the waiting computer's clock with the times the other computer had written. If one clock was a few minutes
  off, the lock kept jumping between the two (and both saw "another window is editing"). Now only the clock of
  the storage counts (Nextcloud's own time, or the file's modification time): a lock is free once nobody has
  renewed it for two minutes. "Last active" in the read-only bar uses the same measure.

## [1.2.1] – 2026-10-11

Working on one calendar together.

### Fixes
- Joining a shared calendar: the project picker always offers *Open existing*. Before, someone without any
  project could only create one, and choosing the shared folder ended in "this folder already contains a project".
  Choosing *New* on a folder that already holds a calendar now simply opens it; nothing is overwritten.
- The hint under *Open existing* explains which WebDAV address to use for a shared Nextcloud folder.

### Documentation
- How to update, and how to work on one calendar together (also in the README.txt of the download).

## [1.2.0] – 2026-10-11

A deeper black for black backgrounds, a photo index with pictures behind the text, a calendar grid with two weeks
side by side, and fixes for the print preview and the editing lock.

### Design
- New calendar grid shape *Double grid*: two weeks side by side (14 columns, usually three rows), wide and flat,
  with the month name centered above. *Find a spot automatically* considers it too.
- The photo index can have photos behind its text: any page layout as background, photos per index page, a light
  or dark veil with adjustable strength (the text turns dark or light to match). *Fill empty frames* may use
  photos from the calendar for a look back at the year.

### Print
- Rich black from the print profile: a black background uses the darkest neutral black the print shop's profile
  allows within its ink limit (for ISO Coated v2: C65 M55 Y40 K100 instead of the fixed C50 M40 Y40 K100), also in
  the print preview. Text stays plain black.
- Photos shown in full or rotated are clipped to their own area in the PDF, so the background around them is the
  same vector color as the rest of the page instead of a slightly different box.

### Fixes
- With only one tab open, the app sometimes claimed another window was editing the project: when a tab came back
  to the foreground, two lock heartbeats could collide, and after sleep or a frozen background tab an expired lock
  of the same tab counted as lost. Both now keep the lock; only a real takeover by someone else ends editing.
- Print preview (also on the wall): the normal preview stays visible until the service has computed the print
  version of a photo. Before, a photo with detail edits vanished for a few seconds, and a black background made
  the page look empty.

## [1.1.0] – 2026-10-11

Photo quality: corrections that work locally, like in a raw developer, the same for every skin tone, and a print
loupe that shows a spot as it will be printed. Most of it needs the local service.

### Photos
- New automatic mode (auto-3), in linear light: exposure in stops with a soft shoulder and a range in which
  well-exposed photos stay untouched; white balance from a majority of four estimators, as strong as they agree;
  faces only as limits, never as a target, the same for every skin tone (tested). Earlier automatic settings keep
  their stored values.
- Highlights and shadows work locally with the service (edge-aware, by lighting), and there is a new Clarity
  slider (local Laplacian filter, no halos). Dark skin, hair and clothing keep their brightness, white stays white;
  a face is never lifted more than its surroundings. A test checks light and dark skin in the same scene.
- Backlight: with the local service, exposure fusion lifts a dark subject in front of a bright sky, while the sky
  stays white. Preview, soft proof, Draft PDF and Print PDF show the same result.
- Noise reduction for dark phone photos: color noise firmly, luminance noise gently. It measures noise per
  brightness level and works harder where the photo is brightened afterwards (backlight, shadows), so lifted
  shadows don't turn grainy.
- New *Texture* slider: fine detail brought out or smoothed at full resolution, without amplifying noise and
  without halos; faces get only half when strengthening.
- The service measures noise and backlight; the check list names photos that need it, with a one-click fix, and
  *Auto* includes the suggestion (and no longer darkens backlit photos). Two sliders under *Enhance photo* fine-tune it.
- Clicking *Auto* or a look no longer makes the slider bar taller, so the picture keeps its size and the
  difference is easy to see.

### Print
- Print loupe: hover over (or tap) a photo to see that spot as it will be printed, rendered by the service from
  the full-size original at Print PDF resolution, at paper size or 100 %.
- Print sharpening is noise-aware and limits overshoot, so edges get crisper without fringes.

## [1.0.0] – 2026-10-10

The first release: everything needed for the yearly family photo calendar, from the photo folder to the Print PDF.

### Start without a terminal
- Download `Lichtjahr-1.0.0.zip`, unpack it and double-click the start script (macOS, Windows, Linux).
  The first start sets up uv, Python and all packages in your user folder; nothing is installed system-wide.
- The service opens the browser by itself. Starting it twice just opens the browser again; if the port is
  taken by another program, Lichtjahr picks the next free one.
- Data and thumbnails live in the usual place for each system (Application Support on macOS, `%LOCALAPPDATA%`
  on Windows, XDG on Linux); an existing data folder from earlier versions keeps being used.
- One command for those who prefer a terminal: `uvx --from <wheel URL> lichtjahr` (see README).

### Design
- Automatic design: photos into frames, a calm spot for the calendar grid and a fitting text color.
- Layout templates, freely placed frames, crops that keep faces in the picture.
- Calendar grid with design rules (even cells, minimum sizes, always fits) and four designs.
- Birthdays, school holidays (OpenHolidays API, ODbL), calendar weeks.
- Photo index, cover, flipping through the finished calendar on a wall.

### Photos
- Photos stay in month folders of a project folder, also in Nextcloud/WebDAV; lock with lease and journal.
- Optimize photos for print: automatic mode, looks, manual sliders, matching all months, print adaptation.
- Burst series: the best photo is suggested.
- Who appears how often in the photos: local face recognition, names only in the project.
- HEIC from the iPhone (included in the start scripts).

### Print
- Draft PDF in the browser; Print PDF from the service with ICC color management (LittleCMS),
  PDF/X-1a or PDF/X-4 and its own preflight report.
- Soft proof with paper white and gamut warning; wide color (Display P3, Adobe RGB) printed from the original.

### Languages
- English and German, for the app and separately for the printed calendar.
