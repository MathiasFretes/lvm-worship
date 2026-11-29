La Voz Misionera keeps the application shell in its service worker and explicitly downloaded rehearsal content in IndexedDB. API responses and web credentials are not stored in the service worker cache.

## At a glance
- JS, CSS and fonts are cached by the service worker; merely opening a song does not download it for rehearsal
- Cached files update when you revisit and a new version is available
- Offline mode excludes features that require live network requests
- Navigations use a network-first strategy. The VPS web client reads songs from the shared LVM API.

## Download a rehearsal

Sign in, open a repertoire and choose **Save rehearsal / Guardar ensayo**. The download includes complete chord charts, ordered song appearances, selected keys, notes, section order and the text of included Scripture readings. Repeated songs keep their separate positions and keys.

During preparation, **Cancel download preparation / Cancelar preparación de descarga** cancels the pending preparation, including waits for the offline application shell. A late response cannot save the cancelled rehearsal. If preparation fails or is cancelled, an earlier saved copy stays intact. Once the local transaction starts committing, cancellation is no longer offered.

**Saved on this device / Guardado en este dispositivo** lists the saved date, song appearances, readings and estimated content size in KiB. The total is the serialized rehearsal content, not the service worker cache or the browser's complete storage usage. Open a saved entry to rehearse from its downloaded copy; use **Delete saved rehearsal** to remove only that download.

Downloads are scoped to the signed-in account, with up to 50 rehearsals and a 16 MiB content budget. They do not replace the separate pending-edit journal. Signing out removes access to the previous account's downloads; it does not grant another user access to them or authorize server operations while offline.

This increment does not implement the full institutional service package: authorized sermon outlines, resource manifests/hashes, resumable resource downloads and explicit annex scope remain planned work. It does not change the Service 0.1 exchange contract.

## Developer verification

The regression suite covers cancellation before/during downloads, late replies, atomic preservation after errors, storage limits, account isolation, service-worker wait cleanup and the UI controls.

Start the local Vite development server on port 4183, then run `node apps/web/scripts/verify-offline-preparation.mjs` from the repository root. The browser script uses a fixture session, intercepts API requests, rejects server writes and blocks external hosts. It checks cancellation, a late response, retry, real IndexedDB contents and Spanish layouts at 1440 and 390 px. Evidence is written under `test-results/offline-preparation/`. This development-server test does not certify offline startup of a production bundle or Android installation.

## Tips & Troubleshooting
- Stale assets: hard refresh (Ctrl+Shift+R) to fetch the latest bundle
- Clear site data via browser settings or DevTools > Application > Clear storage
- Unregister the service worker if caching problems persist:
  ```js
  navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister()))
  ```
- Build with `VITE_COMMIT_SHA=$(git rev-parse HEAD) npm run build` so each deploy gets a fresh cache name and the worker invalidates the previous one.

[[Troubleshooting]]
