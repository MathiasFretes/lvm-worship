# Diagramas y orientación para zurdos — 2026-12-01

Candidato funcional `e2194d428` sobre `claude/arrangement-selections-20261130`.

El motor puro de digitaciones se trasladó a `packages/core/src/songs/practiceMusic.js`, conservando un reexport compatible en Web. Ahora utiliza el reconocimiento compartido de símbolos y reconoce la extensión 6/9 sin confundirla con el bajo final. Las calidades desconocidas muestran ausencia de diagrama; no se sustituyen por otro acorde.

La preferencia Web de zurdos se conserva en los ajustes locales y se aplica a la tira y al diálogo de acorde. Invierte posiciones de cuerdas, dedos y cejillas; no invierte números ni cambia las notas de audio o la canción. En teclado se deshabilita el control sin perder la elección para instrumentos de cuerdas.

Validación: 657 pruebas Web en 106 archivos aprobadas mediante `node ../../node_modules/vitest/vitest.mjs run --maxWorkers=2`; lint y paridad de locales aprobados. Build preview QA aprobado con API VPS y sin consultar Supabase. El primer build sin esas variables completó Vite pero falló en generación SEO por configuración antigua ausente: no se registra como aprobado.

Ensayo Chromium local del componente real a 390 px: reflejo de coordenadas comprobado, dos diagramas disponibles y estado explícito para símbolo desconocido, sin errores de página ni desbordamiento. Captura inspeccionada en `C:/la-voz-misionera/.verification/diagrams-left-mobile.png`. El primer ensayo tenía imports de dependencias precompiladas incorrectos; se corrigió el harness para usar imports normales. No fue un fallo funcional de la aplicación.

Las regresiones comprueban involución del reflejo, inmutabilidad de la digitación y sus notas, geometría SVG sin invertir texto, teclado idéntico, persistencia al remontar el workspace y desactivación/restitución al cambiar instrumento. El harness visual temporal fue eliminado y el servidor local detenido.

Pendiente: conectar diagramas y preferencias en Expo y validar su disposición real. Esta captura aislada no acredita la página completa, API/PostgreSQL nuevos, audio físico ni Android instalado. Sin cambios de esquema, merge, publicación o activación nativa de producción.
