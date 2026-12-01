# Administración de paquetes offline — 2026-12-01

Implementación funcional: `a4d7ffca8c476630d6b34253862edca5fc5df6e4`. El inventario local permite retirar descargas incompletas, ilegibles o pendientes de revalidación sin exponer su contenido, sin tocar el culto institucional y sin borrar borradores musicales. La retirada impide que respuestas atrasadas restauren el paquete y respeta el aislamiento de cuentas y ámbitos.

Validación: **1.069 pruebas móviles / 97 archivos**, TypeScript y paridad de idiomas aprobados; exportaciones Hermes de Android e iOS aprobadas. Los bytes mostrados son los registros locales confirmados, no todo el espacio ocupado por el sistema de archivos.

Gate real con API/PostgreSQL aislados: `7f96f4af-cc37-487d-a4e8-c4883e6dd2e9`, servidor `58e2779161ca979c0179390f4cf585aeb2ef6095`, **12 grupos aprobados**. Se verificaron tamaños contra archivos reales, aislamiento y conservación del manifiesto institucional después de retirar la copia local. Recursos QA retirados. La integración opcional del cliente de arreglos figura SKIP, no aprobada.

[Informe y evidencia reproducible en Service](https://github.com/MathiasFretes/la-voz-misionera-platform/blob/claude/arrangement-versions-20261130/docs/qa/native-package-manager-2026-12-01.md).

Android: `e1a2d7c1f618d34beaac1b57b1531d0b9475309a27f1abf8566412b66d05825e`.

iOS: `a9e6d3323ea88194c0a2102823f04dadbf1378b1b670fddd85a5a60237d488c8`.

La prueba física sigue pendiente: el HONOR desapareció de ADB antes de reconstruir e instalar el APK. Estas exportaciones y pruebas Node no certifican archivos Expo, navegación, compartir, TLS ni Keystore en Android. No hubo cambios en producción, main, fusiones ni nuevos PR.
