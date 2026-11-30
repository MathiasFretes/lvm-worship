# Filtros de preparación y género compartidos por Web y Expo

Implementación `e418f930df81b77b8196b294fc2e1ed2de813fc9`. Los selectores de arreglos del anexo permiten combinar búsqueda con preparación y género. La búsqueda común omite diferencias de acento/mayúsculas y los géneros disponibles se deduplican; no modifica datos del catálogo ni versiones ya usadas en el culto. La vista de versiones históricas conserva su elección explícita, independiente del filtro de descubrimiento. Los filtros se reinician al cambiar de ámbito.

Pruebas aprobadas: **608 Web en 102 archivos y 988 móviles en 89**, TypeScript, lint Web, i18n de ambos clientes y build Web preview. Los nuevos casos verifican combinación de criterios, coincidencia exacta normalizada de género, opciones sin duplicados, contenido intacto y ausencia de escrituras al filtrar en la interfaz Web.

Gate real `6417a215-7a05-49c1-b31a-3694f1bff35f`, runner Service `368e4e2489b1a64712dfd6e7769facc9f639cc7d`: controles de preparación/género contra catálogo de API/PostgreSQL aislado, seguidos de selección histórica, dos reinicios offline, reconexión, conflicto 409, incorporación y recuperación de borrador anterior. Informe, captura móvil inspeccionada, solicitudes y limpieza: Service `docs/qa/arrangement-filters-2026-11-30.md`. Este ensayo no volvió a ejecutar Presenter; su evidencia anterior sigue separada.

Exportaciones Hermes sobre el SHA funcional indicado, con un worker:

| Plataforma | Directorio local bajo `C:/la-voz-misionera/.verification/` | Bundle | SHA-256 |
|---|---|---|---|
| Android | `arrangement-filters-e418f930d-android` | `entry-57b581bbad7f6ba1d75e522e1e4fd636.hbc` | `9d36005bed04e3abf7172fcd61af6f2b6f8bc3a28f1935192236ad338f2ec8e8` |
| iOS | `arrangement-filters-e418f930d-ios` | `entry-992ef80edaf3853c2599c2b14f4bf703.hbc` | `0069894a59c8a7508239221e925f409711349972ab2fa3e2594b406e1cab561b` |

Ambas exportaciones terminaron con código 0. Metro conserva la advertencia conocida de resolución alternativa de `@noble/hashes/crypto.js`. No se cambió SDK ni se instalaron dependencias para esta capacidad. No hubo APK instalado: la prueba física continúa aplazada.

Se retiraron contenedores, redes, fuentes temporales, perfil Web y clave TLS del ensayo. No hubo merge, nueva migración ni despliegue. El alcance es **arreglos por anexo**, no todos los filtros del catálogo general por autor/etiquetas. Esos filtros, importación masiva y paridad restante del lector siguen abiertos en la fase 2. Ko/tr mantienen placeholders en inglés y paridad de claves; no se presentan como traducciones revisadas.
