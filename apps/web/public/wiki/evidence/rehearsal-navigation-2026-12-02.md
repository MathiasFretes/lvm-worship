# Navegación de ensayo web — 2026-12-02

Candidato funcional `4538317af97e4310815f0170e220d5c9f1818bce`. Incremento de la fase 3 aplicado al modo **Worship**, que ya navegaba canciones; no se añadió un segundo planificador ni se modificaron contratos, API o migraciones. [Reporte final y hashes](rehearsal-navigation-2026-12-02/report.json).

## Funciones

La configuración del modo Worship permite asignar teclas diferentes a canción anterior/siguiente, página anterior/siguiente y sección anterior/siguiente. Se conservan izquierda/derecha para canciones; inicialmente Re Pág/Av Pág cambian página y arriba/abajo cambian sección. Se puede dejar una acción sin tecla y desactivar los atajos. Las opciones usadas por otra acción se deshabilitan; la configuración persistida se valida antes de aplicarse.

Los atajos no se procesan en campos, botones, enlaces, contenido editable ni diálogos; tampoco con modificadores, IME, eventos ya consumidos o repetición automática. Solo actúan en el modo de ejecución con contenido disponible y la página visible. La lectura tiene una región enfocables y la sección seleccionada conserva foco e indicador visual. Rueda o interacción manual retiran la selección de sección anterior. Cambiar de aparición retira esa selección sin editar el repertorio.

Se pagina dentro de la lectura, verticalmente en una columna y horizontalmente en columnas. La navegación por sección conserva el orden documental aunque dos secciones compartan una columna. Las preferencias son del dispositivo y no cambian permisos, tonos, arreglos o notas. Un fallo al guardar se anuncia: no se promete persistencia que no se confirmó.

## Corrección encontrada en navegador

El [ensayo inicial](rehearsal-navigation-2026-12-02/layout-before.json) mostró que `column-count: 1` en el contenedor de altura fija generaba 25.784 px horizontales y ningún desbordamiento vertical. Se corrigieron escritorio, móvil y lecturas de una columna para usar flujo normal `auto`. El ensayo final midió 1.440 px de ancho sin desbordamiento y 12.564 px verticales para la misma canción larga de QA. Las dos columnas conservan su paginación horizontal.

Después de corregir el diseño, una aserción de Playwright trató una opción HTML con atributo disabled como habilitada. El harness se corrigió para comprobar la propiedad DOM `disabled`; no se retiró la restricción de teclas duplicadas. Los dos fallos quedaron detenidos y diagnosticados antes de repetir el recorrido.

## Evidencia

- **689 pruebas web / 109 archivos** aprobados sobre el código corregido: 17 de lógica compartida y 7 del adaptador de navegación.
- TypeScript móvil —incluida la exportación del core compartido— aprobado; esto no acredita un adaptador de teclado para Expo.
- Lint, paridad en/es/ko/tr y build web de preview aprobados. SEO/sitemap omitidos expresamente por rama QA. Las nuevas cadenas ko/tr quedan en inglés y pendientes de revisión.
- **7 comprobaciones de Chromium real**: páginas/secciones verticales; teclas personalizadas/colisiones/diálogos; columnas horizontales; apariciones repetidas y tonos propios; snapshot IndexedDB sin modificaciones; recarga y desactivación; panel móvil sin desbordamiento.

```sh
npm run test:rehearsal-navigation -w @lavozmisionera/web
```

El script levanta Vite en un puerto libre local, crea un repertorio original con el adaptador IndexedDB real y monta el modo Worship con sus providers. El acceso offline de QA es una fixture local; no es prueba de autenticación ni de permisos de servidor. Bloquea solicitudes a API y fuera del origen local, y retira la entrada temporal. Salida: `test-results/rehearsal-navigation/`, configurable con `LVM_REHEARSAL_OUTPUT_DIR`.

[Escritorio](rehearsal-navigation-2026-12-02/desktop.png) · [Configuración móvil](rehearsal-navigation-2026-12-02/mobile-settings.png).

Se inspeccionaron ambas capturas. Esta evidencia corresponde al componente real con fixture, no al sitio productivo ni a un pedal instalado. El pedal debe emitir una tecla de la lista y su conexión la gestiona el sistema; no se certifica Bluetooth, hardware físico ni todas las marcas.

## Pendientes del plan

La fase 3 no está cerrada: seguimiento manual de línea/acorde actual y siguiente, posición recuperable, paridad de ejecución nativa y gate con pedal físico siguen abiertos. El control optativo de pantalla encendida web tiene su [gate separado](rehearsal-screen-awake-2026-12-01.md). El lector individual y Expo no reciben automáticamente los nuevos atajos por compartir el core. Producción, main y PR no se modificaron.
