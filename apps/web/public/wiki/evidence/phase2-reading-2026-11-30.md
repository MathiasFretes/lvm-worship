# Phase 2 — chord reading candidate

This branch starts from `main`, independently of the native offline-package candidate. It does not close phase 2 of the master plan and does not authorize a merge or deployment.

## Implemented

- Shared display-only relative degrees for major and natural-minor keys, preserving written accidentals, chord quality and slash bass. Unknown symbols and missing/invalid keys pass through unchanged. This is relative numeric notation, not Roman-numeral harmonic analysis.
- Optional extension simplification keeps triad quality, altered fifths and bass. Removing `sus` or `add` requires separate opt-in choices.
- Web song reading applies these options to positioned chords and instrumental lines. Preferences survive reload. The key/capo labels remain absolute and useful for tuning.
- Saved charts and exports are unchanged. Diagrams and audio retain the original chord and its full label; the new controls affect chart reading only.
- English and Spanish labels; Korean/Turkish use English placeholders in their existing review workflow.

## Validation

Web: 631 tests across 102 files; build, lint and locale parity passed. The new cases cover major/minor keys, chromatic spelling, slash bass, transposition, triad preservation, unsupported text, explicit sus/add behavior, persistence and reset.

At the initial Web checkpoint, the existing 950-test native suite and TypeScript passed, as did serial Android/iOS Hermes exports. Those checks protected shared-code compatibility. [The native follow-up](phase2-native-reading-2026-11-30.md) subsequently wired the viewer controls and records its own tests. Its device gate remains deferred by the owner. The separate native offline-package branch has its own 963-test result; the counts are not interchangeable.

A local Chromium fixture used the real Workspace, InstrumentalLine and MeasuredLine components and Vite's normal module processing. It verified `Gmaj7/B → 1/3`, `D7sus4 → 5sus4`, `Emadd9 → 6madd9`, unchanged original lyrics, persisted choices after full reload and the mobile tools panel at 390 px. It did not use the deployed application or PostgreSQL.

Initial harness failures (CommonJS import shape, duplicate router module context, locale selector and Windows script encoding) were corrected in the local harness; they were not product fixes. One incorrect test expectation for B-double-flat in A-flat major was corrected from double-flat 2 to flat 2. No production data was involved.

Local artifacts: `D:/lvm-qa/phase2-presentation/`, including the retained fixture HTML, verification script, browser results and desktop/mobile screenshots. Logs: `D:/lvm-phase2-*`. No physical Android/iOS run is claimed.

## Still required by the full phase

Validate the native follow-up's persistence and layout on devices. Complete the catalog/filter and preparation-state inventory, institutional arrangement versions/history, bulk-import preview/validation/duplicate reporting, diagrams/left-handed parity and associated tutorials. Preserve immutable arrangement snapshots for approved service occurrences. These requirements remain open.
