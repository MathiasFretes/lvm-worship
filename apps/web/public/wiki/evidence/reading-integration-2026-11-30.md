# Lector musical consolidado con arreglos e importación

SHA funcional final `fb25519dd49c63b6648972575e2148f9873c3f92`. Se incorporaron los dos commits de lectura existentes en `claude/musical-presentation-20261130` a la rama candidata: `509ea899b` → `872b226cb`, `b96dc1404` → `ef14a6970`. No son nuevas fusiones de PR ni cambios a main.

Web y Expo/Performer comparten grados relativos al tono seleccionado y simplificación de lectura con `sus`/`add` optativos. Las preferencias nativas conservan escritura serializada y errores visibles. Web ahora avisa cuando no logra persistir una preferencia y esta solo aplica a la sesión.

Se corrigió además el tratamiento de barras: la extensión `6/9` y el bajo final se conservan en transposición y cifrado. Ejemplos verificados: `C6/9/E` → `D6/9/F#`, `Do6/9/Mi`, `1(6/9)/3`; simplificar explícitamente deja `C/E` o `1/3`. Los `add#11`, `addb5` y múltiples `add` se mantienen mientras no se pida retirarlos. Texto no reconocido como acorde no se reescribe. Las transformaciones son de visualización, no alteraciones de snapshots o fuente guardada.

El gate Web real `952dd713-4d96-4424-85ef-3fef5186af71`, runner Service `e799a753b22c67f812b16bf0994feeb55a8589e4`, comprobó los controles desde la biblioteca y visor, persistencia al recargar y ChordPro original idéntico en PostgreSQL. También pasó los recorridos anteriores de arreglos, importación y recuperación. Resultado/captura inspeccionada/limpieza: Service `docs/qa/reading-integration-2026-11-30.md`.

Las regresiones específicas cubren raíz/bajo, modos mayor/menor, alteraciones, instrumentales, inmutabilidad, preferencias concurrentes y fallo de almacenamiento. La primera prueba del aviso Web no interceptaba el objeto de almacenamiento usado por el harness; se corrigió su simulación y el aviso quedó verificado. Los informes originales de lectura conservan la evidencia de sus SHA anteriores, sin presentarlos como builds de esta rama.

Validación completa repetida sobre el candidato final: **652 pruebas Web / 105 archivos** con `npm run test:run -- --maxWorkers=2`, y **1.013 móviles / 92 archivos** con `npm test -w @lavozmisionera/mobile`, aprobadas. TypeScript, lint e i18n Web/móvil también pasaron durante la integración. Logs locales del ensayo final: `C:/la-voz-misionera/.verification/reading-assembled-fb25519dd-tests.log` para Web; las pruebas móviles precedieron esa ejecución en la misma sesión. No se mezclan estos resultados con las pruebas físicas históricas.

Exportaciones finales Hermes con `--max-workers 1`, bajo `C:/la-voz-misionera/.verification/`:

| Plataforma | Directorio | Bundle | SHA-256 |
|---|---|---|---|
| Android | `reading-integration-fb25519dd-android` | `entry-98ef61d9a71369c2d0354241ee7424c4.hbc` | `5c71af6bd4e174fc5a67e1fdfa832a45b6379f9ae5b6e39a73395240e737521e` |
| iOS | `reading-integration-fb25519dd-ios` | `entry-fe666e6f20fe5a98d7d69cda7f849d31.hbc` | `885cb83337a4541f346d73e60629afd6cc9a254e7476ade7fedd4e5247861976` |

Ambas terminaron con código 0 y la advertencia conocida de resolución alternativa de `@noble/hashes/crypto.js`. No se instaló APK ni se realizó un gate físico; continúa aplazado. Los diagramas no disponibles se indican como tales. No se anuncia cobertura universal de símbolos, toda la paridad de herramientas ni el cierre de fase 2.

Entorno API/PostgreSQL, red, perfil Chromium, fuentes y clave TLS retirados. Sin merge, despliegue ni activación nativa productiva.
