# Native service packages — development candidate

Actualización posterior: el lector se consolidó con las herramientas musicales en otra revisión de esta rama candidata. Ver [informe del 1 de diciembre](native-offline-consolidated-2026-12-01.md). Los SHA, límites y resultados siguientes describen su candidato histórico.

This extends phase 1 of the master plan. The Web → Service → Presenter acceptance evidence is recorded separately in Service's `docs/qa/phase1-connected-2026-11-30.md`. It does not certify the new native screen.

## Candidate implementation

The `/offline-service` Expo route is linked from Offline & Downloads. It uses the existing VPS device transport and SecureStore session, selects explicitly authorized church/annex/service scopes and reads the same versioned manifest/resources as Web. The shared package core handles hashes, resource reuse, interrupted stages and atomic promotion. It does not introduce a second musical mutation queue.

Complete content is stored in an exclusive document-directory namespace. Serialized file transactions commit an immutable snapshot by renaming a temporary file to a previously unused name; the previous snapshot remains available until commit. Deletion commits a tombstone before cleanup. This avoids Android AsyncStorage's per-row limit for large chapters and services. The store allows 50 packages per account and a 128 MiB file budget. Tokens are never written there.

Account changes synchronously invalidate preparations, then remove prior-account packages. Errors are visible and reads wait for cleanup. The reader rechecks access after reconnect/foreground, removes rejected packages and keeps the offline authorization limitation explicit. It shares a Service 0.1 file without supplemental reference chapters. The editable musical journal remains separate.

## Validation and open gates

Headless native tests: 963 passed, including 13 new tests for package recovery, account changes, 403 removal, cancellation during a late response, storage failure, large records, serial updates, tombstones and file-scope validation. TypeScript and locale key parity passed. Spanish and English labels are implemented; Korean/Turkish new labels remain English placeholders under their existing needsReview metadata.

Android and iOS bytecode exports passed when run serially with one Metro worker. Initial parallel exports reached Metro but Hermes failed with Windows exception code 3765269347; this failure is preserved rather than erased from the record. The successful serial builds do not establish the root cause of that exception and do not substitute for a device run. The validation outputs are under `D:/lvm-qa/native-service-packages/` on the development machine.

ADB did not detect a device during preparation. The owner subsequently chose to leave physical validation pending. Android physical navigation, file persistence, sharing, account cleanup and real QA API/PostgreSQL acceptance remain required. iOS physical validation is also unperformed. No APK distribution, native API production activation, PR merge or deployment is authorized by this candidate.

## Required next gate

Use an isolated HTTPS API/PostgreSQL environment with native authentication explicitly enabled only there. Download a complete assigned service, cancel and resume, restart without network, read chords/outlines/chapters, change account/annex and verify no previous-scope content, reconnect for a real permission revocation and share the exact Service 0.1 export. Exercise full storage errors before claiming durable saves. Preserve the device/build SHA and checksums.

## Frozen candidate

Source commit: `995442638` on `claude/native-service-packages-20261130` (not merged). The final serial exports include the account-change guard and the current localized labels. SHA-256 of the Hermes bundles:

- Android: `c3853880c2546bc17def0a90d242ad6ddf81d107641c8fd8460aade7bbcd2cb5`.
- iOS: `13f47096664f30e9ae1f8a284c9ca7cea60a2131d7f149f1afb8b4dbf0627e57`.

The Web regression suite also passed (594 tests across 100 files), followed by a successful preview build. Exports are bundle validation, not APK/IPA installation evidence. The physical test remains explicitly deferred by the owner.
