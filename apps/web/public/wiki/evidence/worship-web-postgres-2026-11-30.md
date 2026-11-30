# Gate real del editor Web por anexo

Actualización posterior: [importación y reapertura del repertorio en Presenter](versioned-repertoire-presenter-2026-11-30.md), aprobada con los límites documentados del binario local.

Resultado aprobado en `9a6f55c7-0743-467c-ae08-9526dedb3875`: Worship `01404fdb95d42c6775ddd45471fd03ee367d8a3d`, Service/runner `634d3a8b989d96f7aeb1a2f384b1d2b758884ed3`.

La aplicación Web completa se probó con HTTPS, cookie Secure/HttpOnly, API y PostgreSQL 17 desechables. Desde sus controles se eligió una versión histórica mientras existía otra posterior, se duplicó, se cambió su tono y se agregó una canción común. Se conservaron letras con corchetes literales y emoji.

Se añadió **Preparar sin conexión**: prepara los recursos estáticos y concede el acceso local de reapertura después de que esa operación termine. No almacena tokens ni otorga permisos de servidor. Con Chromium sin red se recargó la página, se recuperaron las tres apariciones, se cambió otro tono y se intentó enviar. Al reconectar, el diario envió la propuesta real con tonos G/A/D y procedencia histórica exacta.

Un escritor concurrente provocó un 409 real. Cancelar el envío, actualizar y reenviar desde los controles conservó los cambios locales y las versiones, dejando la revisión 3 en C/A/D. La incorporación en Service conservó el anuncio manual y agregó las tres apariciones musicales.

La nueva regresión Web verifica la concesión explícita del acceso offline; la suite tiene 599 pruebas aprobadas en 101 archivos. Build de preview QA, lint e i18n aprobados. Los cambios nuevos son Web; las 975 pruebas móviles y exportaciones previas siguen documentadas con sus propios SHA.

El gate usó un certificado QA temporal y una excepción de Chromium limitada a su SPKI; no equivale a certificar una cadena pública. Los intentos fallidos por empaquetado CRLF, localizador de letra, confianza del worker y uso de una RPC no expuesta se documentan en Service. Se retiraron contenedores, redes, secretos y fuentes temporales. Producción permanece intacta.

Evidencia completa con capturas, hash del artefacto y solicitudes HTTP: Service `docs/qa/worship-web-postgres-2026-11-30.md`.

Esto cierra el pendiente **pantalla Web + API/PostgreSQL reales** del informe anterior. Sigue pendiente reiniciar el proceso completo del navegador, validar físicamente Expo, importar el nuevo repertorio en Presenter y completar la recuperación de borradores anteriores y paridad de las herramientas del workspace. No hubo merge ni publicación.
