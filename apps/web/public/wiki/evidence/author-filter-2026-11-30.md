# Filtro de autor del catálogo general Web y Expo

Implementación `c5f9ac3bf24993363300a8f95c249fce8db23ac0`. La lógica compartida de filtros acepta el formato nativo `artist` y el Web `authors`; ignora acentos/mayúsculas y permite palabras en otro orden dentro del mismo nombre. Se combina con tono, tempo, origen y etiquetas existentes. El panel Web y el formSheet nativo ofrecen **Autor o artista**, y el indicador móvil reconoce el nuevo filtro. Restablecer criterios musicales conserva la etiqueta seleccionada y la búsqueda general.

989 pruebas móviles, TypeScript, lint Web, i18n Web/móvil y build preview aprobados. El nuevo caso Web comprueba autor + etiqueta y restablecimiento. La primera suite Web completa tuvo dos timeouts de importación en hooks y 607 pruebas aprobadas; se conserva como intento fallido. La ejecución completa posterior con `--maxWorkers=2`, sin compilaciones simultáneas, aprobó **609 pruebas / 102 archivos**, sin modificar timeouts o descartar pruebas. No se presenta la ejecución por defecto como aprobada.

Gate real `dc7140bc-6c80-44d7-b671-caf5706cdb2b`, runner Service `fc53c52beee43ba0bbcc203befd3596f9c122b3f`. Con API/PostgreSQL aislados se verificaron autor real José Pérez, consulta `PEREZ jose`, exclusión por autor inexistente y restablecimiento desde controles reales. El flujo anterior de versiones y recuperación offline también pasó. Informe y captura inspeccionada: Service `docs/qa/author-filter-2026-11-30.md`.

Exportaciones Hermes del SHA funcional indicado, con `--max-workers 1`, bajo `C:/la-voz-misionera/.verification/`:

| Plataforma | Directorio | Bundle | SHA-256 |
|---|---|---|---|
| Android | `author-filter-c5f9ac3bf-android` | `entry-ff6d43f4f24ba1a26efd4c7e7e52d0ea.hbc` | `6fa02d97a218b6dd7668d953248e6a390e10c19315f5d65e55563c0279e47715` |
| iOS | `author-filter-c5f9ac3bf-ios` | `entry-f21f3875bdb3023f0869d65d28cfa1c3.hbc` | `a349ad61b96b4a05f3e58b9f623712cd712be50158d524f26a53b97681fb2590` |

Ambas terminaron con código 0, con la advertencia conocida de resolución alternativa de `@noble/hashes/crypto.js`. No se instaló APK ni se certificó la interacción física del formSheet. Ko/tr conservan placeholders en inglés y paridad de claves, no traducciones revisadas.

Entorno QA y secretos retirados. Sin merge, despliegue, cambios productivos ni migración. La preparación institucional sigue siendo propiedad del arreglo, no del catálogo general; importación masiva y paridad restante permanecen abiertas.
