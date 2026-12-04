# Pantalla encendida durante ensayo web — 2026-12-01

Candidato funcional: `3524b92849ee5e0aefd5f02172e29bc36b98e1cf`. Avance parcial de la fase 3, sin cambios en API, esquema o producción. [Reporte del navegador y hashes de fuente](rehearsal-screen-awake-2026-12-01/report.json).

## Comportamiento

En Herramientas → Desplazar aparece «Mantener la pantalla encendida durante el ensayo». Es una preferencia optativa del dispositivo, desactivada inicialmente. Solo solicita un bloqueo mientras se desplaza automáticamente o el lector está en pantalla completa y visible. Pausar, salir, desactivar la preferencia o enviar la página al fondo libera la solicitud. Volver a la página permite recuperarla si el ensayo sigue activo; no reinicia un desplazamiento que ya se pausó.

Una adquisición que termina después de salir se libera; no puede sustituir otra solicitud nueva. Si el navegador revoca o rechaza el bloqueo, el estado se anuncia y ofrece Reintentar, sin bucles de adquisición ni pérdida de lectura. Un navegador sin esta API mantiene el control deshabilitado. Reiniciar el lector conserva la preferencia, pero no activa por sí solo el ensayo ni adquiere el bloqueo.

## Validación

- 665 pruebas web en 107 archivos aprobadas; 8 casos específicos del ciclo de vida.
- Lint completo y paridad en/es/ko/tr aprobados. Las nuevas cadenas de ko/tr quedan en inglés y pendientes de revisión, sin presentarlas como traducciones verificadas.
- Build web de preview aprobado. La generación de SEO/sitemap fue omitida expresamente por rama de QA; no hubo publicación.
- 6 comprobaciones de navegador aprobadas: adquisición real para desplazamiento y liberación al pausar; preferencia persistente sin adquisición anticipada; adquisición/liberación de pantalla completa; liberación al desmontar; control móvil sin desbordamiento; y recorrido alternativo de permiso denegado.

El comando reproducible desde la raíz es:

```sh
npm run test:screen-awake -w @lavozmisionera/web
```

Requiere las dependencias y Chromium de Playwright instalados. Levanta Vite en un puerto local libre, usa el componente real con providers y contenido original de QA, bloquea solicitudes fuera del origen local y retira su entrada temporal al terminar. El reporte queda en `test-results/screen-awake/`; se puede cambiar con `LVM_SCREEN_AWAKE_OUTPUT_DIR`. No usa sesiones, credenciales, catálogo ni PostgreSQL de producción.

## Fallo inicial y diagnóstico

El primer recorrido se detuvo al exigir una adquisición que Chromium rechazó. Un [diagnóstico separado](rehearsal-screen-awake-2026-12-01/screen-awake-diagnostic.json) comprobó que Playwright había creado el contexto con el permiso `screen-wake-lock` denegado: `NotAllowedError: Wake Lock permission request denied`. En el mismo navegador, un contexto con ese permiso concedido adquirió y liberó la API real. Se corrigió el contexto del harness, sin simular el resultado de la API ni relajar el cliente. El ensayo final prueba los dos permisos por separado.

## Inspección visual y límites

[Escritorio](rehearsal-screen-awake-2026-12-01/desktop.png) · [Móvil](rehearsal-screen-awake-2026-12-01/mobile.png).

Se revisaron ambas capturas del componente con fixture original: estado visible, etiqueta completa y panel móvil sin desbordamiento horizontal. No son capturas del sitio productivo completo. Chromium headless acredita la API del navegador, no una pantalla física que permanezca encendida, todos los navegadores, un pedal ni Android instalado.

La fase 3 sigue abierta: seguimiento manual de línea/acorde actual y siguiente, navegación/configuración de teclado y pedal, posición recuperable y prueba con pedal físico. La prueba instalada del lector y administrador de paquetes actuales sigue pendiente: el HONOR no aparece en ADB. No hubo fusiones, nuevos PR, distribución ni despliegues.
