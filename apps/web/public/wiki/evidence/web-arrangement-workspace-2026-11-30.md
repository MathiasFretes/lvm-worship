# Preparación Web de arreglos por anexo — candidato

Actualización posterior: el [gate conjunto de navegador/API/PostgreSQL](worship-web-postgres-2026-11-30.md) fue aprobado. Los pendientes indicados en este informe corresponden a su candidato anterior; los límites de reinicio completo del navegador, Expo físico y paridad siguen vigentes.

Implementación: `a3a494859579dae534bb24d65b86b5f521b79c56`. Ajustes de mensajes y acceso a borradores anteriores: `57c72c82a`.

## Comportamiento

Un enlace de preparación con `churchId`, `serviceId` y `annexId` válidos abre el editor Web de repertorios mixtos. Usa el mismo diario compartido, snapshots estructurados y constructor de comandos que Expo. El editor permite cargar arreglos del anexo, buscar, elegir explícitamente una revisión, revisar una muestra y agregar el contenido completo. También permite añadir canciones comunes, duplicar/reordenar/quitar apariciones, cambiar tonos independientes, enviar a revisión y descargar WorshipPlan 0.1.

Las revisiones elegidas no siguen automáticamente la última versión del catálogo. El envío pendiente conserva UUID y revisión antes de despachar; el conflicto conserva el borrador y requiere cancelar, actualizar, revisar y reenviar. Una respuesta antigua no sustituye una edición nueva.

Las operaciones de lectura/modificación del diario usan Web Locks en contextos seguros para coordinar pestañas. Los eventos `storage` actualizan la vista de las demás pestañas. Si el navegador no permite esa coordinación, se muestra un mensaje y no se habilita la edición. La exportación no contiene credenciales.

Los enlaces anteriores sin anexo mantienen su editor y sus borradores. **Abrir borradores anteriores** permite volver a ellos; no hay migración automática ni sustitución de su contenido. Este candidato no declara paridad completa con las herramientas PDF/PPTX/Performer del workspace anterior.

## QA de interfaz

`apps/web/scripts/verify-annex-workspace.mjs` levanta una entrada temporal en Vite, importa el componente real con sus estilos y usa Chromium. Requiere la instalación hermana de `LVM Service` para reutilizar su Playwright; no descarga otro runtime.

- Selección de versión, duplicación y cambios de tono recuperados al recargar.
- Dos pestañas editan el mismo diario simultáneamente: ambas conservan las dos duplicaciones, con tres apariciones finales y tonos `G/A/G`.
- El envío conserva el UUID persistido y el orden de las selecciones.
- Capturas de escritorio y 390 px inspeccionadas. Se corrigió el recorte del contenedor original con desplazamiento vertical; el ensayo comprueba que el buscador inferior es alcanzable y que no hay desbordamiento horizontal.
- Cuatro regresiones de interfaz con el diario real y transporte simulado: repertorio mixto, recuperación tras remount, conflicto explícito, permisos, almacenamiento fallido con reintento y bloqueo si falta Web Locks.
- Suite Web: 598 pruebas en 101 archivos. Suite móvil: 975 en 88 archivos. TypeScript, lint e i18n aprobados.
- Build Web de preview QA aprobado; omite SEO/sitemap productivos. No se utilizaron credenciales Supabase ni se apuntó al VPS de producción.
- Exportaciones Hermes Android/iOS aprobadas con un worker, sin instalación ni distribución. Hashes SHA-256: Android `ec55a9f8a6b218fdadb67cec8384fe8a13b9b66e730edefb057f9cfcb7dde209`; iOS `b31c03f6d1efbd885eeb7f0b1946e582590f97b3ddc206b5330479ae8c18ee95`. El único cambio compartido es el ejecutor exclusivo opcional; las correcciones Web posteriores no modifican los bundles nativos.

[Captura de escritorio](web-arrangement-workspace-2026-11-30/desktop.png) · [móvil](web-arrangement-workspace-2026-11-30/mobile.png) · [catálogo inferior alcanzable](web-arrangement-workspace-2026-11-30/mobile-catalog.png) · [resultado de Chromium](web-arrangement-workspace-2026-11-30/results.json).

El primer ensayo Chromium falló por una ruta CSS inexistente en la entrada del harness; se corrigió únicamente el harness y se repitió. La prueba inicial de cuota interceptaba un prototipo que el almacenamiento de happy-dom no usaba; la regresión final intercepta la instancia real, comprueba que la selección siga visible y reintenta correctamente.

## API/PostgreSQL reales, en ensayo separado

Runner de Service `scripts/run-arrangement-client-isolated.mjs`; ejecución `2faabbdb-6672-46c0-a4e6-df4a0f3f7ce2`, Service `21acac4698bba9e3781738398995b2a8d4f1aa14`, cliente `a3a494859579dae534bb24d65b86b5f521b79c56`.

El núcleo de catálogo/selección y el diario actualizado pasaron contra PostgreSQL 17 desechable: contexto de anexo, rechazo de otro anexo, versiones y canciones comunes, reinicio offline de la instancia, UUID, procedencia y conservación del culto aprobado. La integración oficial pasó en los tres modos nativos y mantuvo las ocho comprobaciones offline. La inspección posterior confirmó cero contenedores y redes del proyecto `lvm-suite-lvm-suite-integrationq5rrdv` y la retirada de las fuentes temporales.

**La nueva pantalla Web todavía no tiene un gate conjunto de navegador + API/PostgreSQL reales.** El ensayo Chromium usa una API simulada. Tampoco acredita un reinicio completo del navegador Web sin red, revisión de todo el flujo de migración de borradores anteriores ni prueba física de Expo. No se deben sumar esos resultados como si acreditaran un recorrido de usuario real de punta a punta.

La evidencia local del navegador está en `test-results/annex-workspace`; el informe PostgreSQL se conserva en Service bajo `docs/qa/web-arrangement-workspace-2026-11-30`. Las ramas siguen siendo candidatas: no hubo merge, distribución ni despliegue.
