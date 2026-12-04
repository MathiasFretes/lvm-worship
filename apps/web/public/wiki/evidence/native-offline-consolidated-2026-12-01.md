# Consolidación del lector offline de Expo — 2026-12-01

Actualización posterior: [revalidación persistente con nuevo gate](native-access-journal-2026-12-01.md). La prueba física sigue pendiente.

Ensayo posterior: [cliente de paquetes contra PostgreSQL real](native-packages-postgres-2026-12-01.md). Amplía la evidencia de software; la prueba física sigue pendiente.

Rama candidata `claude/arrangement-selections-20261130`; SHA funcional final `5edfb8ddfafca1ba058f156d39db7858b4bdce67`. No es una integración en main ni una publicación.

## Procedencia y alcance

El lector que estaba en `claude/native-service-packages-20261130` se incorporó mediante cherry-pick: `995442638` → `086786a0f`; su documentación `a4d68f90d` → `e0ce271c6`. Después se conectaron herramientas compartidas en `c4339e9b2` y se corrigieron carga/revocación en `5edfb8ddf`. Se conservó la hidratación existente de preferencias de lectura y el resto del candidato de arreglos, filtros, importación y diagramas.

La ruta de paquetes usa el transporte autenticado existente y mantiene el contenido separado del diario de edición. La descarga incluye el manifiesto por cuenta/iglesia/anexo/culto, canciones, bosquejos y lecturas autorizadas. El almacenamiento por archivos evita el límite por fila de AsyncStorage y conserva el snapshot anterior ante una promoción fallida. El lector ofrece eliminación local y exportación Service 0.1; los capítulos suplementarios no se agregan como elementos adicionales de la proyección.

Las canciones descargadas ahora usan ChordChart y las opciones musicales existentes: letra/acordes, secciones, tamaño, grados, simplificación y diagramas de instrumentos/zurdos. El adaptador de Service a SongDoc conserva el orden de secciones ya expandido por Service: no vuelve a aplicar el arreglo. Tampoco convierte la letra a ChordPro; conserva texto literal, emoji e índices UTF-16. El tono propio de cada aparición alimenta los grados y los diagramas, sin modificar recursos, hashes o exportación.

Se agregó un aviso al confirmar el cierre de sesión VPS: se retiran paquetes privados, pero los cambios musicales sin enviar quedan localmente para su misma cuenta, sin envío ni descarte automático. La prueba conjunta construye una operación real del repositorio musical, retira el paquete y comprueba el UUID, la nota privada y los bytes originales al recuperar el diario, sin peticiones de envío.

La exportación temporal se elimina en finally al volver del diálogo nativo; un fallo de limpieza se muestra. Se corrigieron estados vacíos prematuros mientras se cargan descargas/cultos. Estas interacciones nativas todavía necesitan la prueba física.

## Revocación y concurrencia

Un 401/403/404 bloquea el paquete en la instancia antes de intentar su retirada. Si falla el almacenamiento, se conserva el estado HTTP y se informa el fallo adicional. La lista y las lecturas en curso respetan ese bloqueo; una respuesta exitosa anterior no puede deshacer un rechazo más reciente. Solamente una autorización nueva verificada o una preparación nueva completa pueden liberar el bloqueo de esa instancia.

Las pruebas cubren rechazo con fallo de borrado, respuesta de autorización atrasada y lectura de disco finalizada después del rechazo. El bloqueo de contingencia es de memoria: no acredita una marca de denegación persistente si el almacenamiento falla y el proceso termina. Ese caso, la limpieza física y las limitaciones de autorización offline siguen en el gate nativo; no se declara una garantía de revocación instantánea sin red.

## Evidencia

- Suite móvil final: **1.052 pruebas / 96 archivos**, aprobada.
- Regresión Web final: **657 pruebas / 106 archivos** con `--maxWorkers=2` y build preview QA aprobados. Logs `native-offline-consolidated-web-tests.log` y `native-offline-consolidated-web-build.log` bajo el directorio local de verificación.
- Pruebas específicas de paquetes, archivos y adaptación de canciones: aprobadas; incluyen fallos de disco, aislamiento, tombstones, interrupción/reanudación y recuperación del diario.
- TypeScript y paridad de locales móviles aprobados. El primer typecheck encontró declaraciones de rutas generadas desactualizadas para `/offline-service`; se regeneraron con el generador instalado de Expo, sin casts de rutas ni cambios a sus fuentes.
- Los nuevos avisos están en español/inglés; coreano/turco conservan placeholders ingleses pendientes de revisión.
- No se ejecutó una instancia nueva de API/PostgreSQL ni una prueba de interfaz RN en este paso. No se atribuye a este SHA el gate físico histórico de otro cliente.

Exportaciones Hermes finales seriales con un worker, `EXPO_NO_DOTENV=1` y `EXPO_PUBLIC_LVM_API_URL=https://lvm-qa.invalid/api`, ambas con código 0:

| Plataforma | Archivo bajo `C:/la-voz-misionera/.verification/` | SHA-256 |
|---|---|---|
| Android | `native-offline-5edfb8ddf-android/_expo/static/js/android/entry-9d933ef75fc6338f8f44f0cf348f2d81.hbc` | `15ab9e1b04798d779426222626ed88507be62fe38bd74ae5eb9a8d78aeb76b38` |
| iOS | `native-offline-5edfb8ddf-ios/_expo/static/js/ios/entry-516bb4a8a4d266040d9d3e8fb8e88650.hbc` | `c110f1addd4a4587cce4ea82d2ad5ce2457a85aa0211f44de4dc17ebf7b67080` |

Persistió la advertencia conocida de resolución alternativa `@noble/hashes/crypto.js`. Los bundles anteriores `native-offline-c4339e9b2-*` no incluyen las correcciones finales y no se consideran el candidato actual. Los logs finales están en `.verification/native-offline-consolidated-final-tests.log` y `native-offline-5edfb8ddf-{android,ios}.log`.

## Gate pendiente

El owner dejó aplazada la prueba física. Para aceptación nativa completa se requiere QA HTTPS/PostgreSQL activa y un build actual instalado: descargar/cancelar/reanudar, reiniciar sin red, leer bosquejos/capítulos/canciones, usar herramientas, cambiar cuenta/anexo, revocar permisos, probar fallos de archivo y compartir el Service exacto. También faltan los recorridos iOS físicos. Esta consolidación no cierra por sí sola la fase 1 ni el plan maestro.

No se fusionaron PR, no se modificó main, no se distribuyeron APK/IPA ni se tocó producción o su autenticación nativa.
