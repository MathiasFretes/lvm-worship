# Recuperación explícita de borradores anteriores en Expo

Implementación: `841c0deffcd80775a54fb08abf55f80a49c0ea06`, rama `claude/arrangement-selections-20261130`.

El editor conectado con anexo incorpora **Recuperar borrador anterior**. Permite elegir entre el borrador manual de la cuenta y el diario conectado anterior del mismo usuario, iglesia, culto y rama, todavía sin clave de anexo. Presenta canciones, tonos y notas antes de confirmar el reemplazo local; recomienda exportar primero el repertorio actual.

La fuente se vuelve a leer al confirmar. Un cambio de sus bytes, una operación pendiente, una cuenta inactiva, datos inválidos o un culto/repertorio distinto impiden la copia. El destino usa `replaceEntries` con la generación capturada antes de abrir la previsualización: no sobrescribe ediciones nuevas ni operaciones pendientes. Un error al persistir conserva el destino anterior. El modal bloquea confirmaciones dobles y su cierre durante el guardado; la lista de canciones está virtualizada.

Se conservan contenido, tonos, snapshots y notas con nuevos identificadores de ocurrencia. El contexto del destino permanece actual. El origen nunca se modifica ni se cancela su cola. La recuperación no realiza peticiones a la API ni crea un envío pendiente. Las notas son privadas del dispositivo y no forman parte del WorshipPlan compartido.

## Límites de procedencia

El formato manual antiguo solamente tiene clave de cuenta y contexto de culto/repertorio: **no permite certificar su iglesia o anexo de origen**. No se inventa esa procedencia ni se realiza migración automática; la persona decide copiarlo al destino actual. El diario conectado sí valida su iglesia y rama originales. Un anexo conocido diferente o un arreglo versionado de otro anexo se rechazan. Se consulta la rama actual, no todas las ramas históricas del dispositivo.

## Validación ejecutada

- `npm test -w @lavozmisionera/mobile`: **986 pruebas, 89 archivos**, aprobados.
- Nueve regresiones específicas cubren original intacto, notas privadas, transposición, modificación de la previsualización, claves consultadas, fuentes pendientes, cambio de cuenta incluso durante lectura, culto/repertorio/anexo distintos, corrupción, tamaño, IDs duplicados, fallo de almacenamiento y cambios concurrentes del destino.
- `npm run typecheck -w @lavozmisionera/mobile`: aprobado.
- `npm run i18n:check -w @lavozmisionera/mobile`: cero diferencias; en/es/ko/tr. Ko/tr conservan textos provisionales en inglés.
- `npm run lint`: aprobado; este comando comprueba Web, no es un lint nativo.
- `git diff --check`: aprobado.
- Exportaciones Hermes con `npx expo export --platform android|ios --max-workers 1`, desde `apps/mobile`, aprobadas sobre el SHA indicado.

| Plataforma | Directorio local | Bundle | SHA-256 |
|---|---|---|---|
| Android | `D:/lvm-qa/native-draft-recovery-841c0deff-android` | `entry-83567c15ba022035cf068dc0117a4e43.hbc` | `b4fbf0855cfef158cb523d52d652e709b6cdd16e809bcb2f5009b28b55bc183b` |
| iOS | `D:/lvm-qa/native-draft-recovery-841c0deff-ios` | `entry-428b4568e338ea5b88ce89d9c4214220.hbc` | `5e3389c32a44f30746c11b4231986e67d4cd5546b186eb68a10b8091517f3e16` |

Metro mantiene la advertencia de resolución alternativa de `@noble/hashes/crypto.js`; ambas exportaciones terminaron con código 0. No se modificaron dependencias para ocultarla.

Estas pruebas verifican lógica local y compilación. **No certifican la interacción del modal en un teléfono ni un nuevo recorrido contra PostgreSQL**. No se instaló APK; la prueba física continúa aplazada por decisión del usuario. No hubo merge, cambios de API/esquema ni acceso a producción.

Actualización: el [reinicio completo del navegador y continuidad hasta Presenter](browser-restart-2026-11-30.md) ya pasó un ensayo separado. Siguen pendientes la recuperación física en Expo, consolidación de ramas y paridad restante de herramientas musicales. El recorrido Web no se presenta como una ejecución de esta nueva interfaz nativa.
