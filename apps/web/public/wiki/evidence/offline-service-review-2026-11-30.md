# Phase 1 review — November 30, 2026

Service #27 targets `main`. Worship #8 targets the branch of #7 and depends on its offline-shell and rehearsal changes; it must not be retargeted to `main` until #7 is integrated. The separate native UX PR #6 is not a dependency of this Web package reader.

## Findings corrected

1. Both Worship #7 and #8 were blocked before the Web checks by the release guard. The current read-only deployment manifest identifies Worship as `product: "worship"`; the guard only recognized the older `component: "worship-web"`. It now accepts either explicit format and rejects conflicting identities. Full SHA validation and Git ancestry checks remain required. Tests still reject older or divergent candidates, malformed/unavailable manifests and unknown commits. The production manifest was not modified.
2. Signing out in another tab deleted package storage but could leave the reader's in-memory contents and index visible. The reader/index now require the current local offline grant, cancel preparations when that grant disappears and hide content/export immediately. A stale tab cannot re-grant offline access after logout without successful fresh authorization from the server.

## Validation

- Release guard regression test passed; read-only inspection confirmed the deployed commit `71850c7f5e0037c928202a503d511e53a70d57f4` is an ancestor of the candidates.
- Service #27 at `a1151c6ff064feb9b07b1278c8c51de623d4731b`: `platform`, `church-planning` and `private-container` passed in [run 46417576996](https://github.com/MathiasFretes/la-voz-misionera-platform/actions/runs/46417576996).
- Worship #7 at `91e2de075507986261853842b011aae2e0e5ddb0`: all four checks passed, including the browser regression, in [PR Checks 46418113527](https://github.com/MathiasFretes/lvm-worship/actions/runs/46418113527) and its Service Contract workflow.
- Worship Web lint and preview build passed. The full suite reports 594 tests in 100 files.
- The complete package browser gate passed eleven groups using the compiled bundle, real service worker and IndexedDB, with fixture API responses. The additional group opens a reader and download index in other tabs, signs out in the first tab, verifies immediate removal of content/export/index, and checks that a retry from the stale tab does not restore the offline grant. No browser errors were recorded.
- The shared package core and server SQL/API were unchanged by these fixes. The prior joint PostgreSQL test remains traceable to its exact sources and is not represented as a new database run: [Service evidence](https://github.com/MathiasFretes/la-voz-misionera-platform/blob/a1151c6ff064feb9b07b1278c8c51de623d4731b/docs/qa/offline-service-2026-11-30.md).

The updated #8 must pass its own CI on the final HEAD; prior green runs do not certify later commits. This report does not authorize a merge, production migration or native authentication. Native CI steps retain their existing warn-only configuration and must be inspected individually.

## Dependency and release review

The migration is additive and preserves Service 0.1. Its wrappers enforce annex authorization on the existing planning and Worship exchange functions. Unassigned historical services keep their previous access, but require explicit annex assignment before package downloads. Supplementary chapters need attached authorized text and structured citations; no automatic third-party scraping is introduced.

Future publication order remains: reviewed backup/restoration → migration 013 → compatible API → Service/Worship interfaces. Migration rollback intentionally refuses to remove used annex assignments; use a reviewed forward correction when data exists. Production native authentication stays disabled. No PR was merged and no production resource was changed during this review.
