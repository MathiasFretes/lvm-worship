# Offline preparation increment — 29 November 2026

Branch: `claude/offline-preparation-20261129`, based on Worship main `71850c7f5`.

## Delivered behavior

- Cancel preparation while songs, readings or the service worker are pending.
- Discard late replies after cancellation; do not replace an existing rehearsal with partial content.
- Keep the local commit atomic; stop offering cancellation once the commit begins.
- List each downloaded rehearsal's saved date, number of musical appearances, readings and serialized content size. Include the total downloaded content size.
- Preserve existing account isolation, storage limits and the separation between downloads and pending edits.
- Add an isolated browser regression to PR Checks, with uploaded screenshots and a structured report.

## Local evidence

- Web regression suite: 581 tests across 99 files.
- A repeat run during concurrent build work hit the existing 10-second module-loading hook timeout; the unchanged complete suite passed when rerun without concurrent builds (53 seconds). No timeout or assertion was relaxed.
- Web lint and locale parity: passed.
- Web preview build: passed. The production-only SEO/sitemap steps were deliberately skipped through the existing `CF_PAGES_BRANCH` preview configuration; no production credentials were supplied.
- Expo Android and iOS JavaScript/Hermes exports: passed; mobile TypeScript: passed. These are build checks, not installed-device QA.
- Playwright with a fixture session and intercepted API: cancellation preserved the previous IndexedDB bytes, a delayed response did not overwrite them, and retry saved the full chart with the selected key. No server writes or page errors.
- Spanish layouts at 1440 and 390 px were captured and visually inspected. Output: `test-results/offline-preparation/` (CI artifact `offline-preparation-qa`).

The browser regression uses a local development server. Service-worker cancellation is separately tested with pending readiness, controller activation and message acknowledgement. This evidence does not certify offline startup of a production bundle.

## Relation to the approved expansion

This is a completed increment of phase 1, not completion of the entire offline service package or the suite expansion. The separate [draft PR #6](https://github.com/MathiasFretes/lvm-worship/pull/6), branch `claude/w2-ux-20261125` (`f8bfadbe6`), addresses Spanish Account labels and explicit native 401/403/404 feedback.

The following work remains open and must retain the approved product boundaries:

| Phase | Remaining delivery | Main owner |
| --- | --- | --- |
| 0 | Independent review of native QA evidence and installed validation of the UX correction | Service + Worship |
| 1 | Authorized institutional outlines and cited chapters; versioned package manifests/hashes, resumable resource downloads and explicit account/church/annex/service scope; atomic package updates | Service + Worship + Presenter |
| 2 | Audit existing music tools and complete missing arrangement versions, preparation states, filtering, chord-display parity and validated bulk import | Worship |
| 3 | Complete rehearsal/stage mode, current/next chord, reading highlight, auto-scroll interruption, Wake Lock, keyboard/pedal and section navigation | Worship |
| 4 | Institutional annexes, people, teams, invitations, availability, convocations, rotation, events, capacity, QR attendance/CSV and tasks | Service |
| 5 | Instrument profile and authorized tutorials linked to song/version/instrument/level | Worship |
| 6 | Authorized Bible versions/audio, study tools, private notes/outlines, reading plans, library formats/bookmarks and physical-book tracking | Mobile + Service |
| 7 | Private annex community, moderation/report/block, scoped prayer requests, polls, push, recordings and opt-in personal habits/activity | Mobile + Service |
| 8 | Complementary web projection/OBS, pairing and stale-response protection; institutional flyers/templates and optional local image cutouts | Presenter + Service/CMS |

Service remains the administration/API authority. Use explicit `annexId`; a musical `branchId` is not an annex. Global administrators may access institutional annex data, while personal private material remains author-only. Public publication always uses the CMS editorial flow. Formation excludes school, goals, recommendations by mastery, exercises, exams, certificates and auditions. Treasury and travel are excluded. Use original, verified public-domain or authorized content only.

Preserve the current Service 0.1 contracts, HttpOnly web sessions, native secure storage, server-side permissions and revision/UUID conflict handling. No source or assets from the reference repository were copied.

No migration, production deployment, native-auth activation or PR merge was performed by this increment. The canonical suite roadmap remains in the Service repository.
