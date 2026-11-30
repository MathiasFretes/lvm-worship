# Recuperar borradores Web anteriores en el editor por anexo

Implementación verificada: `3ee2991ea0d92ef41d78c0b893deeb1fd8d7a3cf`. Gate real `20ecc22a-a38a-4727-974e-9ef958a9b864`, Service/runner `f2bea3b8eb0b6334a1952cdf175e3497f8de9ef6`.

**Recuperar borrador anterior** lista únicamente borradores de la misma cuenta, iglesia y culto. Permite revisar canciones, tonos y notas antes de confirmar. La copia conserva el contexto actual y reemplaza el repertorio local, con aviso previo y opción de descargar el WorshipPlan actual. No modifica el original ni envía automáticamente una propuesta.

Los envíos pendientes del origen o destino bloquean la recuperación. Al confirmar se vuelve a leer el origen y se compara la generación del destino dentro de su sección exclusiva; los cambios posteriores a la vista previa impiden sobrescribir trabajo nuevo. Los controles de edición se deshabilitan durante el guardado. Ante fallo de almacenamiento se conserva el repertorio previo.

Las canciones recuperadas usan snapshots estructurados con tonos y orden de secciones independientes. No se reemplaza contenido faltante por canciones actuales del catálogo ni se inventa procedencia de arreglos. Las notas por canción quedan privadas en este navegador y no forman parte del contrato enviado a Service.

El gate de navegador/API/PostgreSQL real repitió el flujo conectado y después realizó la recuperación desde sus controles. Tras recargar se conservaron tono A, bajo A/C#, snapshot y notas. El origen quedó idéntico y la propuesta del servidor no cambió. La captura se inspeccionó en 390 px.

607 pruebas Web, 977 móviles, TypeScript, lint, i18n, build Web QA y exportaciones Hermes Android/iOS aprobados. Los bundles nativos verifican el cambio compartido del diario; no prueban una pantalla nativa de recuperación.

Informe, captura, hashes y limpieza: Service `docs/qa/legacy-draft-recovery-2026-11-30.md`. No hubo merge ni despliegue. La recuperación nativa anterior ya tiene implementación y pruebas locales posteriores: [informe nativo](native-draft-recovery-2026-11-30.md). El [reinicio completo del navegador](browser-restart-2026-11-30.md) también pasó un gate posterior. Sigue pendiente la paridad de las herramientas del workspace anterior. La validación física Expo sigue aplazada.
