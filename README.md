<div align="center">

# CalenDear

**The family photo calendar – from photo folder to Print PDF.**

Assign photos to months, design the pages, place the calendar grid, flip through the result on a wall
and create a CMYK PDF for the print shop. In the browser, on desktop and phone alike.

[![CI](https://github.com/jandrioli/CalenDear/actions/workflows/ci.yml/badge.svg)](https://github.com/jandrioli/CalenDear/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/jandrioli/CalenDear)](https://github.com/jandrioli/CalenDear/releases/latest)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB.svg)

[**▶ Try it in your browser**](https://jandrioli.github.io/CalenDear/app/) ·
[Website](https://jandrioli.github.io/CalenDear/) ·
[**⬇ Download**](https://github.com/jandrioli/CalenDear/releases/latest) ·
[Quick start](#quick-start) ·
[Features](#what-calendear-can-do) ·
[Roadmap](#roadmap) ·
[Contributing](CONTRIBUTING.md)

<br>

<img src="docs/images/wall.gif" alt="The finished calendar hangs on a wall and its pages are being turned" width="720">

</div>

---

## Why CalenDear?

Many families make a wall calendar with their own photos once a year. If you have done it before, you know
the work behind it: gathering photos from several people and sorting them into months, setting up calendar
grids, looking up holidays and birthdays, choosing crops, keeping bleed and binding in mind, and in the end
delivering a file the print shop will accept. And because it only comes around once a year, you start almost
from scratch every time.

CalenDear is built for exactly this one workflow:

1. **Collect photos** – one folder per month, contributed by several people and spread across the whole year.
2. **Design automatically** – one click distributes layouts, photos and calendar grids. After that, everything can be changed freely.
3. **See it on the wall** – flip through the finished calendar before it goes to print.
4. **Create the PDF** – with bleed, CMYK images, an embedded font and no transparency.

Your photos stay with you: in an ordinary folder on your computer, with one subfolder per month. No account
and no cloud required.

## What CalenDear can do

<table>
<tr>
<td width="50%" valign="top">

### Automatic design

A layout for each month based on the number of photos and the page format, frames filled with the month's
best-suited photos (favorites, aspect ratio, enough resolution), and the calendar grid placed on a calm area
of the picture. A starting point in seconds instead of hours.

</td>
<td width="50%"><img src="docs/images/design.webp" alt="Design view with sidebar, page and layout templates"></td>
</tr>
<tr>
<td valign="top">

### Place frames freely

23 templates to start with, up to grids of nine and twelve photos. Double-click an empty spot for a new frame that
fills the free space up to its neighbors, or drag one out with Ctrl (Mac: ⌘), also on top of other frames. Each frame
has its own pastel tint in the editor, so overlaps are easy to read. Move frames, scale them by their
corners or in one direction by the middle of an edge, overlap, rotate and duplicate them – snapping to edges, the center and neighboring frames. Deleting a
frame leaves no hole: its neighbors grow into the space, so you can start with many photos and thin them out.
**Your own layouts:** split frames side by side or on top of each other, arrange them, and save the page as a
layout. It appears in the layout choice on every page and can be applied to all months at once; it is saved in the
project and adapts to other formats, gaps and margins. Double-click to adjust the crop: slide the photo under the
frame and zoom; it always fills the frame, and without the checkbox *Always fill the frame* you can also zoom out
freely. "Fill" and "Show whole" set it with one click. Width, height, position, gaps and margins can also be typed in
as numbers in mm; neighbors follow so the gaps stay exact. When you change the gap or the inset border, CalenDear asks
whether freely placed frames should follow too. Each photo
remembers its crop and rotation: replace it, swap it or take it out, and when it comes back it looks as before.

</td>
<td><img src="docs/images/frames.webp" alt="Selected frame with handles and toolbar"></td>
</tr>
<tr>
<td valign="top">

### The calendar grid finds its own spot

"Find a spot automatically" analyzes the photo: where is there little detail, where is the brightness even?
That is where the calendar grid goes, in a fitting shape (strip, column, grid, double grid), with a legible text color
and a backdrop if needed – for one page or all months at once. With the local service it also knows where the
**faces** are: the calendar grid never covers a head, automatic crops keep everyone in the picture, and the
check list points out faces cut off at the edge.

</td>
<td><img src="docs/images/placement.webp" alt="Analysis of calm image areas with the suggested position"></td>
</tr>
<tr>
<td valign="top">

### Photos and months

Import single files, whole folders or by drag and drop. The month comes from the folder name, the EXIF
capture date or the file name. Every photo belongs to exactly one month; moving it to another is a single step.

</td>
<td><img src="docs/images/photos.webp" alt="Photos sorted by month"></td>
</tr>
<tr>
<td valign="top">

### Check and print

Before exporting, CalenDear checks for empty frames, resolution, legibility of the calendar grid, uneven gaps between frames, distance
to the trim and binding, and missing captions – with a jump to the page and, where possible, a direct fix.
The light table shows all month pages or the print sheets.

</td>
<td><img src="docs/images/print.webp" alt="Print view with checklist and light table"></td>
</tr>
<tr>
<td valign="top">

### On your phone, too

The real work happens on a big screen, but viewing, swapping photos and flipping through also work on
the go – with swiping, tapping and pinch-to-zoom.

</td>
<td><img src="docs/images/phone.webp" alt="Design view and wall view on a smartphone"></td>
</tr>
</table>

### All features at a glance

- **Project folder:** With the local service, the calendar is a folder containing `Photos/01 January` through `12 December`. Put photos in there whenever and with whatever you like; the app syncs automatically. Changing a photo's month moves the file, saving happens on its own, and the PDF ends up in `Export/`. One window can edit at a time; others can watch. The folder can be on your computer or directly in your [Nextcloud](#in-your-nextcloud).
- **Photos from Immich:** With the local service, CalenDear imports photos from your own [Immich](https://immich.app) server: paste an album link under *Photos → Import Immich album* (the photos go into the month they were taken), or select a frame and paste a photo link with *Place Immich photo*, also straight from the Immich search. Set it up once under *Project → Immich connection* with the HTTPS address and an API key with `album.read`, `asset.read` and `asset.download`; the key stays on your computer with the other credentials. CalenDear copies the originals into the project and changes nothing in Immich.
- **Formats:** 29.7 × 29.7 cm, A3 landscape and portrait, A4 landscape, 30 × 30 cm, 21 × 21 cm or a custom size. You can change the format later; the pages adapt.
- **Sheets:** 12 months, a cover, a photo index at the end and as many extra sheets as you like. Months can be moved or swapped: drag November onto July in the page strip and July to October move along, with their design, extra motifs and photos (with the service also into the matching month folders).
- **Single- or double-sided:** Back sides *unfolded* (the back of the previous sheet on top, the month below, one shared calendar grid), as a second picture per month or as free photo pages.
- **Calendar grid:** Strip, column, grid or double grid (two weeks side by side, wide and flat, with the month name centered above), freely movable, with a backdrop of adjustable opacity. Four designs (Classic, Modern, Calm, Bold), shown as previews of the actual month, plus details: month name, weekday labels, week separation, day number weight and, for the strip, full page width. Whatever you pick, the layout follows fixed rules: equal-width figures, never-crowded cells, clear week breaks, no text below 6 pt, and it always fits on the page. Public holidays by German state, school holidays as a fine line (named below the grid or not), week numbers, birthdays as a dot, with names, or both (also from `.vcf` contacts, `.ics` calendars or a plain text file with one `DD/MM Description` event per line).
- **Fonts:** Jost by default. Headings (cover title, month names, index headings) and the calendar grid with all other texts can each get their own font: any of the free [Google Fonts](https://fonts.google.com), your own font files (TTF, OTF or WOFF with the service; TTF without it), or one of the suggested pairs such as Playfair Display with Lato. The dialog shows the choice on your current page right away. The service prepares each font for print (static weights, TrueType outlines, only the characters the calendar uses), refuses fonts whose license forbids embedding, and keeps them in the project folder, so everyone working on the calendar has the same fonts. Without the service, Google Fonts come as ready-made TrueType files from [Fontsource](https://fontsource.org) and stay in your browser; they cover Western European characters, for others such as Š or Ž use the service.
- **Compact view:** The button next to the save status in the top bar shrinks the bars, side panels, spacing and text, so the page gets more room on smaller screens (on a 1280 × 720 window about a third larger). Everything stays usable; the browser remembers the choice.
- **Languages:** The app is available in English and German, and more languages can be added as translation files without touching the code (see [CONTRIBUTING](CONTRIBUTING.md#languages-and-translations)). It follows your browser's language and can be switched at any time. The printed calendar has its own language setting for month names, weekdays, holidays and the photo index – so you can work in one language and print in the other. So far, only German public holidays and school holidays (for each of Germany's states) are supported.
- **Photo index:** For each page a thumbnail with a text for the page, captions for the photos, or both – any combination, even a caption for just one photo; numbers only appear on photos with a caption. They follow the reading order on the page (top to bottom, left to right); arrows next to the captions change the order. With double-sided printing the back of the index sheets can carry photos too; they get their own entry. With two photos per month, what follows the month is up to you ("January, photo A", "January A" or just "January"). Or free text. Columns, thumbnails left of or above the text, thumbnail size, text size, spacing and the margin to the page edge are adjustable, also as numbers (the top margin never reaches into the binding holes). *Pages for the index* fits everything onto exactly the number of pages you choose: CalenDear finds the largest size that fits, spreads the rows evenly and never goes below 6 pt. Optionally with photos behind the text: pick one of the page layouts as the index background, choose the photos per page and lay a light or dark veil over them so the text stays readable, either over the whole page or as a box behind each text block. Text color and fonts can be chosen right in the index tab; automatically the text is dark on a light background and light on a dark one.
- **Print PDF:** PDF/X-1a or PDF/X-4 with the print shop's color profile, a check report and storage in `Export/` (with the local service, see [below](#print-pdf-and-color-management)).
- **Binding:** Wire binding and hanger cut-out as guideline values or with measurements from the print shop's data sheet.
- **Photo spacing:** 0–10 mm, for all pages or per page, also typed in as a number.
- **Enhance photo:** *Auto* corrects exposure, tonal range, white balance, contrast and color with one click, with an adjustable strength; *All photos automatically* does it for the whole calendar. It works in linear light: exposure in stops with a soft shoulder, and only where a photo falls outside the range of well-exposed pictures. Snow stays bright and candlelight dark. White balance is a majority of four published estimators (Cheng et al. PCA, Shades of Gray, Gray-Edge, brightest pixels), applied only as far as they agree. Faces never set a target brightness or skin tone: they are left out of all statistics and only act as limits (no clipped faces; facial shadows stay printable). Auto is therefore the same for every skin tone, which a test checks with light and dark skin in the same scene. Sunsets keep their warmth. Looks (Vivid, Warm, Soft, Film, Black & white, B&W strong) appear as tiles of your own photo, each with its own strength. On top, brightness, contrast, warmth and color, and on request highlights, shadows and tint, right below the picture; press and hold *Original* to compare.
- **Backlight and noise:** With the local service, CalenDear measures every photo in the calendar. A face against a bright sky gets lifted by exposure fusion: the service builds five exposures from the one photo and blends their well-exposed parts, while a white sky stays white. Dark phone photos get their color noise reduced firmly and their luminance noise gently. The check list names such photos with a one-click fix, *Auto* includes it, and two sliders fine-tune it. Preview, soft proof, Draft PDF and Print PDF all show the same result.
- **Highlights, shadows and clarity, done locally:** With the local service these sliders work like in professional raw developers: edge-aware instead of a global curve. Shadows and highlights follow the lighting (an edge-aware base layer), so shadowed areas open up while surfaces keep their brightness. Dark skin, hair and clothing are not washed out, and a white sky stays white. Clarity strengthens or softens mid-sized detail with a local Laplacian filter, without halos. A face is never lifted more than its surroundings, so the decision depends on the light, not on skin tone; a test checks this with light and dark skin.
- **Texture and noise at print size:** *Texture* brings out or smooths fine detail such as hair, fabric and leaves at full resolution; anything barely above the measured noise is left alone, large edges get no halos, and faces only get half when strengthening. Noise reduction knows where the photo will be brightened afterwards (backlight, shadows) and works harder there, so lifted shadows don't turn grainy, while the rest stays fine.
- **Print loupe:** Hover over a photo (or tap it on a phone) and the loupe shows that spot as it will be printed: computed by the service from the full-size original with all corrections, the print adaptation and output sharpening, at the resolution of the Print PDF, as a soft proof when the print preview is on. *Paper size* shows it as large as on paper, *100 %* one print pixel per screen pixel, together with the resolution in dpi.
- **Who appears how often:** With the local service CalenDear recognizes faces across photos and shows who is in how many photos and how often in the calendar, with whoever is still missing listed first; give names, show all photos of a person, and the check list reminds you of anyone named who isn't in the calendar yet. Everything runs on your computer; the recognition model (10 MB) is downloaded once when you first use it, and face features stay in the service's local cache – the project only stores names.
- **Burst series:** Five nearly identical shots of the same moment? CalenDear finds such series (same month and day, very similar picture) and suggests the best one: the sharpest, well exposed, faces clearly visible, favorites count. The rest can be set aside with one click; if one of them is already in the calendar, the chosen photo takes its place.
- **Match all months:** Exposure and color mood of the twelve months are brought closer together, as much as you like, shown side by side with a press-and-hold before view. The seasons stay recognizable. The check list points out months that are noticeably darker or brighter than the rest. The originals stay untouched; the same recipe drives the preview, the soft proof and the PDF.
- **View large and sort out:** The magnifier on any thumbnail (or a long mouse press, or the space bar) shows the photo large. Arrow keys go through the list, F marks a favorite, X sets a photo aside. A quick way to get an overview of a busy month; dice and automatic design prefer favorites.
- **Roll variants:** 🎲 redesigns the current page: another layout, other photos, the calendar grid in a calm spot – roll until you like it, Undo goes back. Photos can come from another month (events cluster in some months); they then belong to this page's month and go back if a later roll drops them.
- **Undo/redo** with a jump to the changed page; the history survives a reload.
- **On the wall:** The calendar hangs on a wall and its pages turn over the wire binding – by click, swipe or arrow keys.

## Quick start

### Just try it

Open the **[online version](https://jandrioli.github.io/CalenDear/app/)**. It starts with sample pictures.
Your own photos stay in the browser (IndexedDB) and are never uploaded anywhere.

It works just the same without internet: clone the repository and open `prototype/dist/index.html` in your browser (it loads its language files from `prototype/dist/locales/`). The single file `prototype/dist/calendear.html` contains everything, including all languages.

### On your computer (recommended)

For the real calendar, a small service runs on your computer. It serves the app and works directly in a
folder.

1. Download **`CalenDear-<version>.zip`** from the [latest release](https://github.com/jandrioli/CalenDear/releases/latest) and unpack it.
2. Double-click **`CalenDear.command`** (macOS), **`CalenDear.bat`** (Windows) or run `./calendear.sh` (Linux).
3. CalenDear opens in your browser. Keep the window open while you work; close it to quit.

The first start sets up the helper program [uv](https://docs.astral.sh/uv/) (it asks first), Python and all
packages in your user folder, about 150 MB; nothing is installed system-wide. Later starts take a few seconds.
If macOS refuses to open the script: System Settings → Privacy & Security → “Open Anyway”. On Windows,
SmartScreen may ask: “More info” → “Run anyway”.

**Updating:** download the new ZIP, close the window of the running CalenDear and start the new script. Projects,
print profiles and access data stay; they live in the project folder and in your user folder, not next to the
script.

**Requirements:** a recent macOS, Windows 10 or 11, or Linux; a current browser (Chrome, Edge, Firefox or Safari);
about 500 MB of free disk space for the program and its caches; internet for the first start. On Linux the start
script needs `curl` or `wget`.

**Uninstalling:** your projects are ordinary folders and stay where they are. To remove CalenDear itself, delete the
unpacked folder and CalenDear's data and cache folders (see the [table](backend/README.md#project-folder)), then run
`uv cache clean`. uv itself can be removed as described in its
[documentation](https://docs.astral.sh/uv/getting-started/installation/#uninstallation).

**Working on one calendar together:** share the project folder (in Nextcloud with edit permission, or via
Syncthing or a network drive). The other person starts CalenDear and chooses *Open existing* with their own
address of the shared folder (in Nextcloud: their own WebDAV address plus the name the shared folder has in their
files). Only one person edits at a time. The other can look through the calendar, the wall view and the print preview, and sees every saved change live a few seconds later; changing anything is locked, so no work gets lost. To edit, they click *Request editing*: the person editing gets *Hand over*, *5 more minutes* or *Decline*. If nobody is at that computer, it hands over by itself once everything is saved; if the other window is unreachable, *Take over anyway* appears after a short wait, with a warning. Enter your name in the project card so the other person sees who is asking. Everyone should use the same CalenDear version.

<details>
<summary>With a terminal</summary>

If you already have uv, one command is enough (the version number is in the release):

```sh
uvx --python 3.12 --with pillow-heif --from https://github.com/jandrioli/CalenDear/releases/download/v1.6.3/calendear-1.6.3-py3-none-any.whl calendear
```

From the repository, with Python 3.11 or newer:

```sh
git clone https://github.com/jandrioli/CalenDear.git
cd CalenDear/backend
python3 -m venv .venv && . .venv/bin/activate
pip install -e .

calendear serve                                      # → http://localhost:8470/, opens the browser
```

</details>

The first time you open it, you create the project folder, for example `~/Pictures/Calendar-2027`. Then put
photos into the month folders – bit by bit, from several people and with other programs; they will be there
when you open the app.

<img src="docs/images/project.webp" alt="Project selection at startup and project folder card" width="720">

To use it from your phone on your home network, start it with `--host 0.0.0.0` (for example
`./calendear.sh --host 0.0.0.0`, on Windows `CalenDear.bat --host 0.0.0.0`; the firewall may ask whether to allow
it); the window then shows an address with an access key. More in [`backend/README.md`](backend/README.md).

## Project folder

```text
Calendar-2027/
├── calendear.json        Manifest: photos, design state, revision
├── Photos/
│   ├── 01 January/       one folder per month – this is the actual assignment
│   ├── …
│   ├── 12 December/
│   └── No month/
├── Export/               finished PDFs
└── .calendear/           lock, journal, internal data
```

The folder is the project: you can copy it, back it up and share it via Syncthing or a network drive.
Photos are recognized by their SHA-256 hash, even after they have been renamed or moved.

### In your Nextcloud

The project folder can also live directly in **Nextcloud** (or on another WebDAV server). In the project
picker, choose *Nextcloud / WebDAV* and enter the folder's WebDAV address, your user name and an
**app password** (Nextcloud → Settings → Security; revocable at any time). Everyone in the family can then
drop photos into the month folders from the Nextcloud app on their phone, and the calendar picks them up.

- The editing lock works across devices because Nextcloud checks it on the server (conditional requests with ETags).
- The app password stays on the computer running the service (`credentials.json`, readable only by you), never in
  the project, the project list or the browser.
- A folder synced by the Nextcloud desktop client works too, but then the lock is only as reliable as the sync;
  the direct WebDAV connection is the safer choice when several people edit.

## Print PDF and color management

With the local service, CalenDear creates a **Print PDF conforming to PDF/X-1a:2001 or PDF/X-4**:

1. The app lays out the pages; text, calendar grid and backdrops are CMYK vectors, and the photos go to the service as sRGB.
   Photos with a **wider color space** (Display P3 from an iPhone, Adobe RGB from a camera) are rendered by the service
   straight from the original instead, so their vivid colors are not clipped to sRGB first.
2. The service converts the photos to CMYK with **LittleCMS** using the print shop's ICC profile (perceptual, or relative colorimetric with black point compensation).
3. It writes PDF/X-1a (PDF 1.3, the most widely accepted) or PDF/X-4 (PDF 1.6 with XMP metadata, also takes ICC version 4 profiles) with an output condition (OutputIntent including the embedded profile), bleed box and trim box.
4. A **preflight** checks the finished file and shows the report in the app; the PDF ends up in `Export/`.

<img src="docs/images/printpdf.webp" alt="Print PDF card with print profile and a passed check report" width="420" align="right">

| The preflight checks | |
|---|---|
| PDF/X identifier (for PDF/X-4 also in the XMP metadata), PDF version, output condition, document ID, title, trapping | Required entries of the chosen standard |
| CMYK only, no RGB images or colors | Photos converted with the profile |
| Total ink coverage | Against the print profile's limit, e.g. 300 % |
| Bleed on all sides | Against the print profile's requirement |
| Fonts embedded, no transparency | Transparency is only a note for PDF/X-4 |
| Resolution of every photo | A note when it will look visibly blurry |

**Print profiles:** Included are *Coated paper · FOGRA39* (ISO Coated v2 300 %) and *Uncoated paper · FOGRA47*,
both by basICColor under the zlib license. You add your print shop's profile, such as **PSO Coated v3 (FOGRA51)** from the
[European Color Initiative](https://eci.org/doku.php_id=en_downloads.html), as an `.icc` file; CalenDear
recognizes the printing condition and takes ink coverage, bleed and conversion from your settings. We may not
redistribute the ECI and Adobe profiles, but embedding them in the PDF is allowed.

**Honest limits:**
- Checking is done by CalenDear's own preflight, not by a certified tool such as Acrobat Preflight.
- Format, page count, binding and paper are set by the print shop; CalenDear does not verify them against its requirements.
- iPhone photos in HEIC work with the local service and its optional `heic` extension; RAW files need converting first. Photos without a color profile count as sRGB.
- The soft proof is only as accurate as your screen. On an uncalibrated laptop it shows the direction (duller, darker, paper tint), not the exact shade.

**Adapted for print:** Paper doesn't glow like a screen and has less contrast. With *Adapt photos to paper and print* (on by default) the service lifts the midtones slightly, opens up the shadows and sharpens the photos for print: on luminance only, ignoring anything at the level of the measured noise and with limited overshoot, so edges get crisper without bright or dark fringes. How much depends on the print profile: more on uncoated paper with its lighter black than on coated paper. Background and panels stay untouched, and the print preview shows the result. Switch off any automatic image correction at the print shop so nothing gets corrected twice.

**Rich black:** A black background should print deep black, not the dark gray that black ink alone gives. With a print profile, CalenDear computes the darkest neutral black the print shop's profile allows within its ink limit (black at 100 % plus cyan, magenta and yellow, at most 280 % and 20 % below the profile's limit; among almost equally dark mixes the one with the least ink). For ISO Coated v2 that is C65 M55 Y40 K100. The values appear in the print card and next to the background color; text stays plain black so small type stays sharp even with slight misregistration. Photos shown in full or rotated on a black background are clipped to their own area in the PDF, so no slightly different black box appears around them.

**Print preview on screen (soft proof):** Under *Check on screen*, the editor and the wall view show the photos as they
will come out of the press: converted with the print profile and back to the screen, optionally including the paper
white. Bright blues, neon colors and deep shadows lose punch exactly where they will in print. A gray hatching marks
areas that the printing process clearly cannot reproduce, so you can still swap a photo or tone it down.

<br clear="right">

**Without the service** (online version, file opened in the browser) you get the **Draft PDF**: CMYK with
a simple conversion without an ICC profile, with bleed, an embedded font and no transparency. It is good for
viewing and test prints; the Print PDF is the one meant for the print shop.

## What goes online

CalenDear has no server of its own, no account and no tracking. Your photos never leave your computer (or your own
Nextcloud). Other servers are contacted only in these cases:

- **First start of the download:** the start script installs [uv](https://docs.astral.sh/uv/) from astral.sh (after
  asking), then Python and the packages from the Python Package Index.
- **Google Fonts:** when you open the Google Fonts list, the service fetches the font directory from fonts.google.com
  (kept for a week); when you pick a font, it downloads that font. Without the service, the browser loads the
  directory from api.fontsource.org and the chosen font from cdn.jsdelivr.net. Nothing about your calendar is sent.
- **Who appears how often:** the first use downloads the recognition model (SFace, 10 MB) from GitHub.
- **Immich:** only if you set it up, the service talks to your own Immich server (album lists and originals).
- **Online version:** the page is loaded from GitHub Pages; after that, everything stays in your browser.

Everything else is included: the app's fonts (Jost, IBM Plex), holidays and school holidays, the print profiles
and the face detection model.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (desktop or phone)"]
    UI["User interface<br/>prototype/ – a single HTML file"]
    IDB[("IndexedDB<br/>only without the service")]
  end
  subgraph Computer["Your own computer"]
    API["Local service<br/>backend/ – FastAPI"]
    DIR[("Project folder<br/>Photos/01 January …<br/>calendear.json<br/>Export/")]
  end
  UI -- "HTTP: lock, saving,<br/>photos, sync" --> API
  UI -. without the service .-> IDB
  API --> DIR
```

At startup, the app detects whether it is being served by the service. Without the service (local file,
GitHub Pages), it works in the browser only, as before.

| Folder | Contents |
|---|---|
| [`prototype/`](prototype) | The user interface: vanilla JavaScript with no framework and no build dependencies. Pages are described in millimeters and drawn from that as SVG (editor) and as PDF (export). Its own CMYK JPEG encoder and PDF writer. |
| [`backend/`](backend) | The local service: Python, FastAPI, Pillow. Storage adapter with atomic operations, project lock with lease, manifest with revision and ETag, journal for file moves. |
| [`docs/`](docs) | UX review and the images for this README. |
| [`tools/`](tools) | `screenshots.cjs` and `screenshots-service.cjs` create the images in `docs/images/`, `e2e-service.cjs` tests the app and the service together in the browser, `i18n.cjs` collects the texts for translation and checks the PO files (also in CI), `i18n-check.cjs` finds missing translations in the browser, `package.sh` builds the download ZIP and the wheel (`--check` starts it once). |

<details>
<summary>Prototype files</summary>

| File | Contents |
|---|---|
| `src/style.css`, `src/body.html` | User interface |
| `src/i18n.js`, `locales/*.po` | Language selection and the translations (gettext PO files); the build writes one catalog file per language to `dist/locales/` |
| `src/a1_core.js` | Formats, colors, holidays, templates, state, undo, saving |
| `src/a2_photos.js` | Import, EXIF, month detection, sample pictures |
| `src/a3_render.js` | Geometry in mm, calendar grid, photo index, SVG rendering, binding |
| `src/a4_ui.js` | Project, Photos, Design and Print views |
| `src/a5_actions.js` | Actions and automatic distribution |
| `src/a6_editor.js` | Dragging, zooming and moving in the editor |
| `src/a7_export.js` | PDF export and startup |
| `src/a8_wall.js` | "On the wall" view |
| `src/a9_place.js` | Image analysis for "Find a spot automatically" |
| `src/b1_service.js` | Connection to the local service: project selection, lock, saving, sync, upload |
| `src/b2_print.js` | Print PDF via the local service: print profile, export, check report |
| `src/b3_faces.js` | Faces from the service: crop around faces, keep the calendar grid off heads, warnings |
| `src/b6_people.js` | Who appears how often: group faces into people, names, filter, check |
| `src/b5_series.js` | Burst series: similar photos (dHash, color, aspect), best one by sharpness, exposure, faces |
| `src/b4_adjust.js` | Enhance photos: recipes compiled to color matrix and tone curve, SVG filter, pixels |
| `src/b7_loupe.js` | Print loupe: a spot of a photo as printed, rendered by the service |
| `src/b8_fonts.js` | Fonts: reading TrueType metrics, loading the project's fonts, the font picker |
| `src/jpeg.js`, `src/pdf.js` | CMYK JPEG encoder and minimal PDF writer |
| `src/schoolholidays.js` | School holidays 2025–2028 for each German state |
| `fonts/fonts.js` | Jost (Regular, SemiBold), reduced to Windows-1252; created with `prototype/tools/mkfont.py` |
| `fonts/plex/` | IBM Plex Sans and Mono for the app's interface, embedded by `build.sh` |

</details>

### Build and test it yourself

```sh
prototype/build.sh                         # → prototype/dist/index.html (loads locales/*.js) and dist/calendear.html (single file)
cd backend && pip install -e '.[dev]' && pytest
```

## Roadmap

- [x] Clickable prototype with design, photo index, wall view and Draft PDF
- [x] Local service with project folder, lock and journal
- [x] UX review by independent agents ([results](docs/UX-REVIEW.md))
- [x] App connected to the local service (project selection, sync, month folders as the source, export into the folder)
- [x] Nextcloud/WebDAV as a second storage location (lock checked on the server, app password stored locally)
- [x] Print PDF in the service: ICC color management (LittleCMS), PDF/X-1a, print profiles, preflight
- [x] English user interface, with a separate language setting for the printed calendar
- [x] On-screen soft proof with gamut warning, PDF/X-4
- [x] Wide color (Display P3, Adobe RGB) printed straight from the original
- [x] Faces: automatic crops keep them in the picture, the calendar grid avoids them, cut-off faces are flagged
- [x] Optimize photos for print: automatic mode, looks, manual sliders, matching months, print adaptation
- [x] Backlight (exposure fusion) and noise reduction, suggested by the check list
- [x] Who appears how often in the photos (local face recognition)
- [x] Burst series: best photo suggested
- [x] Texture, noise reduction that follows brightening, print sharpening without fringes, print loupe
- [x] Version 1.0: download with start scripts for macOS, Windows and Linux ([changelog](CHANGELOG.md))
- [x] [Website](https://jandrioli.github.io/CalenDear/) without third-party resources
- [x] Fonts: Google Fonts and your own fonts for headings and texts, embedded in every PDF
- [ ] Public holidays for more countries
- [ ] Real exposure brackets (several shots of the same moment) merged instead of synthetic exposures
- [ ] Optional AI noise reduction as a separate download

Ideas and wishes are welcome as an [issue](https://github.com/jandrioli/CalenDear/issues).

## Contributing

Contributions are welcome – from bug reports to new layout templates to code. How the project is built,
tested and reviewed is described in [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credits

- **Origin:** CalenDear is a fork of [Lichtjahr](https://github.com/jo-tud/Lichtjahr) by the Lichtjahr contributors.
- **Code:** [MIT License](LICENSE)
- **Font:** [Jost](https://github.com/indestructible-type/Jost) by indestructible type\*, SIL Open Font License 1.1 ([`prototype/fonts/OFL.txt`](prototype/fonts/OFL.txt)). Fonts you pick from Google Fonts keep their own licenses (mostly SIL OFL); they are downloaded only when you use the font list (via the service, or via [Fontsource](https://fontsource.org) without it) and are not part of this repository.
- **App font:** [IBM Plex](https://github.com/IBM/plex) Sans and Mono by IBM, SIL Open Font License 1.1 ([`prototype/fonts/plex/OFL.txt`](prototype/fonts/plex/OFL.txt)), embedded in the app
- **School holidays:** Contains information from [OpenHolidays API](https://www.openholidaysapi.org), which is made available here under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The extract in `prototype/src/schoolholidays.js` is also licensed under the ODbL. No guarantee of accuracy.
- **Face recognition:** [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) (OpenCV Zoo), Apache License 2.0; not included in the repository, downloaded on first use and checked against its SHA-256.
- **Face detection:** [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) by Shiqi Yu, MIT license ([`backend/calendear/models/`](backend/calendear/models)); it finds faces, it does not recognize people. Test photos in `backend/tests/data/` are NASA portraits in the public domain.
- **ICC print profiles:** `ISOcoated_v2_300_bas.icc` and `PSO_Uncoated_ISO12647_bas.icc` by basICColor GmbH, zlib/libpng license ([`backend/calendear/icc/`](backend/calendear/icc))
- **Service libraries:** FastAPI, Uvicorn, Pydantic, Pillow with LittleCMS, pikepdf/qpdf, fontTools, httpx, NumPy, OpenCV (Apache 2.0), each under its own free license; for HEIC photos the start scripts add pillow-heif with libheif (LGPL)
- **Sample pictures:** drawn in the browser at startup; no real photos are included.
