# Phase 2 — native chord reading candidate

Follow-up to [the Web reading checkpoint](phase2-reading-2026-11-30.md). These changes remain on `claude/musical-presentation-20261130`, independently of the native offline-service package branch. No merge, deployment, API activation or distribution is included.

## Native implementation

Song Viewer and Setlist Performer expose four shared device-local options: relative degrees, extension simplification, and separate sus/add simplification. They use the shared core rules from the Web implementation. Absolute key/capo labels and the original arrangement/export data are unchanged.

The current occurrence's effective key is passed explicitly, including songs whose source body lacks a key directive. Both positioned chords and instrumental rows use the same formatting inputs. Auto-fit's live render, settled offscreen measurement and fixed-width overflow check share these inputs. The measurement cache includes effective key and each reading flag, preventing heights measured for one presentation from being reused for another.

The preferences hydrate during the existing batched launch path. Writes are serialized, and a new choice becomes active only after storage commits. A failure retains the old choice and exposes a translated error in the reading sheet; a subsequent successful write clears it. The options contain no content, account credentials or institutional arrangement state.

English/Spanish labels are implemented; Korean/Turkish new labels remain English placeholders under their existing review metadata.

## Evidence

- Native suite: **963 tests across 88 files**, all passed, including 12 new preference/format/cache cases and one new launch-batch integration case.
- TypeScript and locale parity: passed.
- Android and iOS Hermes exports: passed serially after the final code changes.
- Logs: `D:/lvm-phase2-native-reading-*`; bundles: `D:/lvm-qa/phase2-native-reading/`.
- Metro reports an existing `@noble/hashes/crypto.js` export-path fallback warning. The builds succeeded; the warning is not a device-test result.

Tests exercise persisted recovery, concurrent choices, delayed commits, write/read failures, retry, malformed values, per-occurrence keys, slash bass, unchanged source arrangements and measurement-key invalidation. They do not simulate Android/iOS layout, Switch interactions or native sheet scrolling. The separate offline-package candidate also has a 963-test result, but it is a different branch/test set and must not be conflated with this one.

## Pending acceptance

The owner deferred the physical test. Validate the actual sheet on Android/iOS, including long labels, disabled sus/add switches, a storage failure, relaunch, transposition between repeated occurrences, minor-key notation and column reflow. Do not report the physical gate as approved from these exports.

Phase 2 as a whole remains open: institutional arrangement versions/history, preparation states, complete catalog filtering, validated bulk imports and the remaining diagram/tutorial parity still require implementation and acceptance. The master plan also retains its later phases and exclusions.
