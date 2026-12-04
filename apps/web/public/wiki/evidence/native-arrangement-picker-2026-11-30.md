# Selector nativo de versiones por anexo

Código candidato: `ea1232f54241a597118e56270c9af56c4767db2f`. API candidata: Service `0a8b063c4a9d35577e574dd9969324fa8a4ff3b5`.

El editor conectado de Expo incorpora **Arreglos de este anexo** cuando su enlace incluye `annexId` explícito. El catálogo consulta el anexo asignado al culto antes de mostrar arreglos. Se puede buscar canción/arreglo/género, abrir versiones históricas, elegir una revisión concreta, consultar una muestra breve y guardarla como una aparición independiente. El cierre tras agregar espera la persistencia del diario existente.

La selección conserva snapshot, nombre y revisión. Se pueden duplicar y ordenar apariciones, cambiar tonos conservando modo mayor/menor y compartir el contrato 0.1 estructurado. Desmarcar una canción común no quita arreglos versionados de esa misma canción. Las operaciones inciertas y conflictos siguen en el mismo diario; no se añadió otra cola.

La API 014 devuelve el anexo con el contexto. Una respuesta de otro anexo se rechaza antes de guardarse. El identificador del anexo y el de la rama local del borrador son diferentes. Los enlaces anteriores sin anexo conservan sus diarios; todavía no hay migración automática entre ellos.

## Verificación

- 975 pruebas móviles, 594 Web; TypeScript, i18n y lint aprobados.
- Build Web de preview QA aprobado; omite SEO/sitemap productivos.
- Exportaciones Hermes Android/iOS aprobadas, sin instalación ni distribución.
- Gate conjunto `de133d87-dd2c-4a94-9a35-20598df2147b`: catálogo vinculado al culto, fábrica de apariciones usada por la pantalla y diario real contra API/PostgreSQL aislados; recuperación offline, rechazo de otro anexo, UUID y procedencia verificados.
- Service tiene 74 pruebas y build/lint/formato aprobados; su enlace conserva el anexo recibido.

Las etiquetas nuevas están en español e inglés. Las nuevas claves coreanas y turcas conservan texto inglés como placeholder, con revisión pendiente.

## Pendiente

La nueva pantalla **no está validada en Android físico ni en simulador**. Las pruebas del núcleo y las exportaciones no certifican su interacción. La prueba física continúa aplazada por decisión del propietario. Falta conectar el selector equivalente en el workspace Web y completar la recuperación explícita de borradores anteriores entre los dos ámbitos.

Evidencia, hashes y límites: Service `docs/qa/native-arrangement-picker-2026-11-30.md`. No hubo fusiones ni despliegues; producción conserva su autenticación nativa desactivada.
