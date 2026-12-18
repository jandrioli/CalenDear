# UX review of 10 October 2026

Two independent UX agents (skill: `.claude/skills/ux-review/SKILL.md`) used the app with three personas: desktop
(Sabine, Helga) and phone (Jonas, real touch gestures). The goal was an outstanding, innovative and easy-to-use UX;
accessibility was explicitly not a goal. In total 36 findings and 14 suggestions.

## Done
| Finding | Change |
|---|---|
| Photo lost after "Remove" + undo + reload (sev 4) | Image data is only cleaned up on load; the last 15 steps survive a reload |
| White calendar text on blank paper prints invisibly (sev 4) | The check detects text in the paper color; the cover title has a light backdrop by default |
| "Remove sample pictures" leaves empty layouts (sev 3) | Pages are reset |
| No "fill the whole year" (sev 3) | "Design the calendar automatically": layout per month by number and shape of photos, frames filled, calendar grids in calm spots; offered right after the import |
| Changing the layout leaves new frames empty | New frames are filled with unused photos of the month |
| Automatic filling picks blurry photos (sev 3) | Selection considers the resolution in the frame; the sidebar marks photos that are too small |
| Cover: photo choice empty (sev 3) | Without favorites the choice starts with all photos |
| Undo invisible (sev 3) | Message names the page and jumps there; messages with an "Undo" button |
| Birthdays hard to find (sev 3) | Quick entry in the "Calendar" tab, import from contacts (.vcf/.ics) |
| Phone: canvas disappears while editing (sev 3) | The page stays pinned at the top, tools and photos scroll below it |
| Phone: gestures clash with scrolling, accidental moving/cropping (sev 3) | Long press to move/swap, double tap for the crop, minimum pinch distance |
| Handles too small, resizing overlaps neighbors (sev 3) | Hit area about 40 px; neighbors on shared edges follow (Alt: alone) |
| Step "4 PDF" cut off on the phone (sev 3) | "On the wall" moved into the toolbar on the phone |
| Export question without details | Names the affected pages, "Go to …" jumps there; check with "Fill" buttons |
| dpi warnings too early | Thresholds 150 (borderline) and 100 dpi (blurry); dpi updates while zooming |
| Back button leaves the app, reload jumps to January | Steps in the browser history; the last page is restored ("Welcome back") |
| Import errors without file names | Card with file names and a hint about HEIC |
| "Really …?" flips back after 4 s | Questions as a dialog |
| Banner "Load your own photos" opens no file picker | Opens the file picker directly |
| Automatic placement changes the chosen shape | Shape is kept |
| Wall: swiping on the phone, quick clicks swallowed | Touch gestures in the scene, clicks are queued |
| Jargon in the PDF step | Simple facts first, technical details expandable |
| Small things | Singular/plural, hints for touch or mouse, fixed toolbar height, birthday fields |
| Finish | After the export a short celebration and "View on the wall" |

## Open / later
- ~~Face detection for crops and the calendar grid~~ – done (with the local service, since 1.0).
- Native share dialog for the PDF on the phone.
- Re-place the calendar grid automatically after a layout change (deliberately not automatic; the default spot
  takes precedence).
- Folder import with accented names failed only in the test browser; check in real browsers.
