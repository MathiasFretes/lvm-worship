# Importación de canciones en Expo — implementación y compilación

SHA funcional `b2e4180f6891d635aa93868569cd34ad7c9c1c78`, rama `claude/arrangement-selections-20261130`.

## Recorrido disponible

La biblioteca nativa muestra **Importar varias canciones** cuando el build tiene configurado el cliente VPS. La nueva ruta `/library/import` conserva el gate de sesión existente. No configura otro proveedor, no activa la API nativa productiva ni almacena credenciales en el diario de importación.

Se consultan catálogo y borradores propios para detectar posibles duplicados. Si no se pueden cargar, no se habilita una selección nueva, aunque se conserva el lote guardado. DocumentPicker acepta selección múltiple; antes de leer se comprueban extensión y tamaño local, y el motor compartido vuelve a comprobar el tamaño UTF-8 y los campos. Se admiten JSON/ChordPro, 100 canciones y 2 MB totales.

Una FlatList virtualizada muestra errores, advertencias de duplicados, selección accesible y previsualización explícita de letra/acordes. Se reutilizan tokens, botones e iconos SF/Material del proyecto; no se añade SDK ni dependencia. Los duplicados quedan desmarcados y las filas inválidas no se seleccionan.

El mismo motor de Web persiste IDs antes de escribir. El adaptador nativo envía `create_draft` por `deviceApiRequest`, que utiliza la sesión SecureStore existente. El resultado debe confirmar el ID esperado. No publica canciones ni propone automáticamente. Cada confirmado puede abrirse en el visor personal existente para continuar por su flujo editorial.

Se conservan pendientes para reintento explícito; no se envía nada al montar la pantalla. La importación se separa por cuenta y el adaptador consulta la identidad actual antes de leer/escribir/enviar. `401` y `403` tienen mensajes específicos. Se puede compartir un informe; su archivo temporal de exportación se elimina después de cerrar Sharing. El descarte del seguimiento requiere confirmación y explica que no elimina borradores del servidor ni garantiza que una fila incierta no haya llegado a guardarse.

## Evidencia ejecutada

- `npm test -w @lavozmisionera/mobile`: **999 pruebas en 91 archivos**, aprobadas.
- Siete regresiones del motor y tres del adaptador nativo: endpoint real del transporte, acción de borrador privado, ausencia de tokens/contraseñas en el diario, permiso 403 conservando los mismos IDs, reapertura, cambio de cuenta y cliente no configurado. Se inyectan almacenamiento, identidad y transporte en el adaptador RN-free; no se emulan módulos nativos para esta prueba.
- `npm run typecheck -w @lavozmisionera/mobile`: aprobado tras regenerar declaraciones de rutas con el generador instalado de Expo. La primera comprobación detectó la ruta aún ausente en `.expo/types/router.d.ts`; no se forzó el tipo ni se editaron declaraciones a mano. El archivo generado sigue fuera de Git.
- `npm run i18n:check -w @lavozmisionera/mobile`: cero diferencias en en/es/ko/tr. Ko/tr son placeholders ingleses, no traducciones revisadas.
- Exportaciones Hermes Android/iOS con `npx expo export --platform android|ios --max-workers 1`, aprobadas sobre el SHA funcional indicado. Metro conserva la advertencia conocida de resolución alternativa de `@noble/hashes/crypto.js`.

| Plataforma | Directorio bajo `C:/la-voz-misionera/.verification/` | Bundle | SHA-256 |
|---|---|---|---|
| Android | `native-bulk-import-b2e4180f6-android` | `entry-16b91538a17d0b1f09b466266f717b9c.hbc` | `99c3d1e13e78177857b8759ab3975daedcf44f2f2ca90ff567ba85e732914ef6` |
| iOS | `native-bulk-import-b2e4180f6-ios` | `entry-f7e23d143ccb4df33570650423644957.hbc` | `397e74b34f6abdc3745d5ae16276cd439367c468e801f34c068ac2ef30f39e24` |

## Límites y siguiente gate

**No hubo instalación ni prueba física**, aplazada por el usuario. La lógica y las exportaciones no certifican el render nativo, selección de archivos de proveedores Android/iOS, cierre/reapertura de la app, hoja Sharing ni navegación al visor personal. Tampoco se realizó un nuevo recorrido con Bearer nativo/API/PostgreSQL desde esta pantalla; el gate Web de borradores privados conserva [evidencia separada](bulk-import-2026-11-30.md).

Cuando se retome el dispositivo: escoger ChordPro/JSON válidos e inválidos, comprobar duplicados y selección, crear borradores en QA, interrumpir un envío y reabrir conservando IDs, resolver 401/403, cambiar de cuenta sin mostrar el lote anterior, abrir el confirmado y revisar exportación/descarte. No usar producción para ese ensayo ni certificar todos los roles con la cuenta administrativa del gate Web.

Los archivos que devuelve DocumentPicker son copias de la caché privada de la app; no se han añadido a un paquete institucional ni se garantiza su eliminación inmediata por el sistema. El informe exportado puede contener letras privadas y compartirlo es una acción explícita del usuario. CSV y edición de filas dentro de la previsualización siguen fuera de esta entrega; no se dan por requisitos cerrados si se incorporan posteriormente al plan.

No se fusionaron PR, desplegaron servicios, cambiaron migraciones ni habilitó autenticación nativa productiva. El resto de la fase 2 y las fases siguientes del plan permanecen abiertos.
