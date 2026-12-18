# Notes for Claude

## How to work
- Larger changes go on their own branch with a pull request, not directly on `main`.
- The repository is public. No private details about the family or their calendar process (names, place of
  residence, state, print shop, servers, credentials) in code, commits, pull requests or docs.
- The specification is deliberately not in the repository; the user pastes it into the session when needed. It is
  a guideline, not a fixed requirement: better ideas are welcome, and deviations and objections need a short reason.
- Reply to the user in English.
- Code, comments and docs are in English. App texts are English in the source and serve as the message id:
  `_t()` (app) or `_tc()` (printed calendar), plus `_tn` (plurals), `_tp` (context), `_N` (mark only). Translations
  are gettext PO files in `prototype/locales/` and `backend/calendear/locales/`. After changing texts, run
  `node tools/i18n.cjs extract` and fill in `de.po` (and any other language); `node tools/i18n.cjs check` and
  `node tools/i18n-check.cjs` find gaps.
- Do not compare other programs disparagingly in the README; only describe the experience of making a calendar.

## Product
- The goal is a tool for the yearly family photo calendar: assign photos to months, lay out the pages, and make a
  CMYK PDF for the print shop.
- Always think of a "wow feature": something that makes people marvel on first use that the app can do this.
  Ideas so far: flipping through the finished calendar on a wall, the calendar grid finding a calm spot in the
  photo with a matching text color by itself, an overview of who appears how often in the photos, picking the best
  shot from a burst.

## Local service (`backend/`)
- Python/FastAPI, the project folder is the data source, a lock with a lease, a journal for moves. Docs:
  `backend/README.md`.
- Before a push: `cd backend && pytest` (the lock tests run with several processes).

## App (`prototype/`)
- A single HTML file, built with `prototype/build.sh` from `prototype/src/` and the PO files (needs Node). After
  changes, rebuild and commit `prototype/dist/` as well.
- Two exports: the PDF draft in the browser (CMYK without an ICC profile, not print-ready) and the print PDF via
  the service (`backend/calendear/printing.py`: LittleCMS, PDF/X-1a, preflight). Do not call the print PDF
  "certified" either: it is checked with our own preflight. No ECI or Adobe profiles in the repository.
- Before a push, test in the browser (Playwright with Chromium), at desktop and phone size, and render the
  exported PDF.
- When the look changes noticeably: `node tools/screenshots.cjs` and `node tools/screenshots-service.cjs` renew the
  images in the README.
- The connection to the service is in `src/b1_service.js` (only active when the page comes from the service).
  After changes to the service or the connection, run `node tools/e2e-service.cjs` (starts the service with test
  photos).

## Open source
- Code under MIT; Jost under OFL; school holiday data (OpenHolidays API) under ODbL. Keep the attribution in the
  app, the photo index and the README.
- Keep README, CONTRIBUTING and the roadmap up to date when features are added.
