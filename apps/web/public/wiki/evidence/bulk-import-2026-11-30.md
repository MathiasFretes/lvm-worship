# Importación masiva con revisión previa — Web

Implementación del motor y UI `1642f6c98`, validación de enlaces `65401fe9d`, ajuste final responsive `ab5a16fccbbb08953c951203d98b417735b56d6f`.

Actualización posterior: la [interfaz Expo ya tiene implementación y exportaciones verificadas](native-bulk-import-2026-11-30.md); su gate físico/API nativo continúa pendiente. Los resultados de este informe conservan el alcance Web original.

En el editor de canción nueva, **Importar varias canciones** acepta ChordPro o JSON de hasta 100 canciones / 2 MB. Presenta errores por fila, posibles duplicados contra catálogo/borradores propios/lote, selección explícita y vista de letra/acordes. Las filas inválidas se bloquean y los duplicados quedan desmarcados. La importación crea borradores personales privados para cualquier rol; la publicación o envío a revisión siguen en el editor individual.

El motor DOM/RN-free vive en `packages/core/src/songs/bulkImport.ts`. Guarda la selección antes de enviar y conserva IDs de borrador/operación para reintentos explícitos. Un fallo preserva confirmados y pendientes; Web Locks evita escrituras simultáneas entre pestañas. Se puede descargar un informe; descartar seguimiento pendiente exige confirmación y no elimina borradores ya creados. No hay publicación ni cola automática nueva.

Pruebas sobre la implementación inicial: **612 Web / 103 archivos**, con dos workers; **996 pruebas móviles de lógica / 90 archivos**. TypeScript, lint e i18n aprobados. La normalización posterior de YouTube y rechazo de esquemas peligrosos pasó las siete regresiones específicas. Los ajustes de presentación se verificaron con build y QA real final. El primer test de remount tenía una expectativa errónea del helper (elegir archivos en lugar del lote recuperado), corregida sin cambiar la condición de éxito funcional.

Gate final real `5c79e5d9-55d9-4edf-90ec-fa228869df8c`, Service/runner `6c175a60851c9897d69627b44dc4ac093b51630c`: carga desde controles reales, duplicado no seleccionado, error bloqueado, un único borrador privado en PostgreSQL, ausencia en catálogo publicado y recuperación del lote confirmado al recargar. La primera captura del gate anterior reveló contenido horizontal cortado: se corrigió la Card con una columna y el nuevo gate exige ausencia de desbordamiento en 390 px. Informe, ambas capturas y resultados: Service `docs/qa/bulk-import-2026-11-30.md`.

No hubo merge, migración ni despliegue. Cluster, red, fuentes temporales, perfil y clave TLS retirados. La ejecución real no simula pérdida de acuse después de commit ni certifica todos los roles; esa protección tiene prueba del motor y depende del RPC transaccional existente.

**Pendiente la interfaz Expo** y su validación física; las pruebas del motor bajo el harness móvil no son evidencia de una pantalla instalada. No se ofrece CSV ni edición de filas en la vista previa. El resto de la fase 2 permanece abierto.
