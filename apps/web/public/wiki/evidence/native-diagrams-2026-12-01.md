# Diagramas compartidos en Expo — 2026-12-01

Actualización posterior: el lector se consolidó con las herramientas musicales en otra revisión de esta rama candidata. Ver [informe del 1 de diciembre](native-offline-consolidated-2026-12-01.md). Los SHA, límites y resultados siguientes describen su candidato histórico.

Candidato funcional `867d07c07fe68afec414696964dedba653f934e8`, rama `claude/arrangement-selections-20261130`. Continúa el [cambio Web de orientación](left-handed-diagrams-2026-12-01.md).

## Implementación

El visor de canciones y Performer ofrecen Diagramas de acordes desde Opciones de visualización cuando los acordes están visibles. El contenido cambia dentro de la misma hoja nativa y permite volver a sus opciones. La lista virtualizada y desplazable se mantiene fuera de ChordChart/AutoFit: no altera alturas, columnas ni la letra del culto.

Se reutiliza el motor de core para guitarra, ukelele, cavaquinho, viola caipira y teclado. Se reconocen los acordes posicionados e instrumentales y se transpone al tono de la aparición actual, incluyendo el bajo. Los diagramas conservan los acordes completos aunque la lectura esté simplificada. La afinación es estándar, sin aplicar capo; no se anuncia una reproducción de audio desde este panel. Calidades o posiciones no disponibles muestran un estado explícito, sin inventar otro acorde.

Las cuerdas y cejillas se reflejan para zurdos conservando números legibles y notas originales. En teclado se deshabilita esa preferencia sin borrarla. Hay descripciones accesibles de cuerdas/trastes y notas con octava; la geometría interna decorativa queda fuera del lector de pantalla. Estas descripciones no sustituyen el ensayo de TalkBack/VoiceOver pendiente.

Instrumento y orientación se guardan con AsyncStorage como preferencias locales del dispositivo, sin contenido musical ni credenciales. La hidratación es única; las escrituras están serializadas y una selección se activa al confirmar almacenamiento. Un fallo conserva la selección anterior y muestra error; una nueva elección permite reintentar. Un fallo de lectura muestra los valores predeterminados y el aviso correspondiente. No se reutiliza la cola de sincronización de repertorios para preferencias.

## Validación

- Suite móvil final: **1.024 pruebas / 93 archivos**, aprobada.
- Once casos nuevos de preferencias/entradas: recuperación, hidratación concurrente, guardado demorado, fallo y reintento, datos inválidos, suscripción, transposición/bajo/inmutabilidad y acordes instrumentales de sección.
- TypeScript y paridad de locales móviles aprobados. Español e inglés implementados; las claves nuevas de coreano/turco mantienen texto inglés pendiente de revisión.
- Regresión Web: **657 pruebas / 106 archivos**, aprobada con `--maxWorkers=2`; build preview QA aprobado. Las pruebas Web de geometría y persistencia siguen pasando.
- Los primeros checks detectaron nombres de tokens inexistentes y dos errores del harness (parser incorrecto y observación anticipada de una promesa). Se corrigieron antes de repetir las validaciones finales.

Exportaciones Hermes finales, `--max-workers 1`, `EXPO_NO_DOTENV=1`, API compilada `https://lvm-qa.invalid/api`; no constituyen un APK con QA activa ni una distribución:

| Plataforma | Archivo bajo `C:/la-voz-misionera/.verification/` | SHA-256 |
|---|---|---|
| Android | `native-diagrams-android/_expo/static/js/android/entry-c83b597d5b57d39d7ca875f51d814461.hbc` | `1acb73c8f7dfc7db0f30e36211ede2f80b7b7274b7bc099d749ccee1a0a3921c` |
| iOS | `native-diagrams-ios/_expo/static/js/ios/entry-54647d31a5789234d1cab6d487dc190d.hbc` | `764d52f0544c1050ca78342002e11b3e42cb431d59da8842760cf9d707d62edf` |

Ambas salieron con código 0 y la advertencia conocida de resolución alternativa `@noble/hashes/crypto.js`. Logs locales: `native-diagrams-tests-final.log`, `native-diagrams-web-regression.log`, `native-diagrams-web-build.log`, `native-diagrams-android.log` y `native-diagrams-ios.log` en el mismo directorio de verificación.

## Límites y siguiente gate

La prueba física continúa aplazada. Faltan comprobar hoja/scroll, texto grande, temas, volver/cerrar, varias digitaciones, selección de instrumento, cambios de tono y accesibilidad en dispositivo real. Las pruebas headless no renderizan las vistas RN ni certifican esas interacciones. Tampoco se ejecutó API/PostgreSQL para este cambio local de lectura, ni se modificó esquema, main, PR o producción.

La fase 2 completa sigue abierta. El lector del paquete offline nativo permanece en su rama separada hasta una consolidación y regresión explícitas; no queda integrado por estas exportaciones.
