# Arrangement version selection — shared client candidate

Branch: `claude/arrangement-selections-20261130`, based on `main`. This is the shared client representation/transport for the Service arrangement candidate. **The picker and existing Web/Expo draft journals are not wired to it yet.** It does not close phase 2, create another mutation queue, activate native production auth or authorize a merge/deployment.

## Implemented core

`packages/core/src/setlists/arrangementVersions.ts` validates catalog/version documents and explicit church/annex scope, reads the authenticated catalog/history without caching API responses, and rejects late responses after an account/scope change. It copies the selected version's identifier, revision, name and complete structured song snapshot. Subsequent catalog updates cannot rewrite that copy.

Structured snapshots retain literal lyric brackets, repeated sections, labels and UTF-16 chord offsets without converting through ChordPro. The canonical transposer matches Service's resolver, including slash bass, flattened keys, and the difference between the extension `6/9` and a slash bass. It refuses to change a major arrangement into a minor one by transposition.

The pure command builder takes an operation UUID and expected revisions from its host. It returns the exact RPC command and expected song snapshots, preserving ordered repeated appearances and chosen version numbers. The host must persist that command in its existing journal before sending and reuse it for uncertain retries. This module does not send mutations automatically or choose the latest version on the musician's behalf.

## Validation

Thirteen new native headless tests cover copies independent of mutable catalog rows, literal lyrics, repeated occurrences, root/bass transposition, minor-mode rejection, offsets splitting a surrogate pair, invalid scope/links/documents, replayable commands and stale account responses. The complete baseline branch suite has 963 tests across 88 files. This is a different set of tests from the other native feature branches that happen to have the same total.

The shared module was bundled into Service's disposable official API/PostgreSQL integration. Its actual catalog reader selected version 1, then a later version with literal bracketed lyrics. Its command builder prepared versions 1 and 3 with independent tones; server output matched the client's expected structured songs exactly. Reusing the command returned the same proposal and retained the version provenance; the approved service stayed unchanged. The final pinned-SHA run is documented separately in Service.

Local logs/bundles: `D:/lvm-qa/arrangements-20261130/selection-*` and `joint-client-qa.log`. No device installation or interaction is claimed. Physical Expo validation remains deferred by the owner.

## Next integration

Wire the catalog/version picker into Worship and store selected snapshots in its existing per-account/annex/service journal. Preserve exact references during reordering, duplication, key changes, offline recovery and conflict resolution. Support existing non-versioned songs without silently discarding their content or claiming verified version provenance. Verify the combined UI/API/PostgreSQL path before reporting the feature complete.
