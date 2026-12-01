# Paquetes nativos contra PostgreSQL real — 2026-12-01

Actualización posterior: [revalidación persistente con nuevo gate](native-access-journal-2026-12-01.md). La prueba física sigue pendiente.

Se ejecutó el cliente de Worship `aad0cf99f29970197af55c9c4ea26143a3e7c064` con Service/runner `3ba7996cb6fc0de1046b199f11dcd7d7c3730e09` en un clúster Compose efímero. El gate `934d5a95-b152-457a-b801-c24fde95b1cf` aprobó 12 grupos: manifiesto/recursos reales, reanudación, lectura desde archivos sin red, dos cuentas/anexos, revisión de servicio, revocación y exportación Service 0.1 validada, además de los controles SQL/API existentes.

El cliente usa su transporte de sesiones nativas real y las reglas compartidas de paquetes. Se inyectan credenciales en memoria y operaciones de archivo Node en lugar de SecureStore y expo-file-system; el mapper interno HTTP no constituye una prueba TLS. Se verificó que los archivos no contengan el token nativo. El rechazo de acceso y la limpieza de A conservaron el paquete real de B.

El primer ensayo se detuvo por un error del mapper: exponía su URL interna HTTP a un cliente configurado para HTTPS, que rechazó correctamente la respuesta. Solo se corrigió el adaptador QA, sin alterar la protección del cliente. La repetición utilizó otro clúster. Se verificó la ausencia de contenedores/redes de ambos proyectos y la retirada de sus fuentes temporales y alias de imágenes QA.

[Informe, resultados, hashes y limpieza en Service](https://github.com/MathiasFretes/la-voz-misionera-platform/blob/f989ae0325b2d3c0bec211154bb7184c508d8c40/docs/qa/native-offline-integration-2026-12-01.md).

No se ejecutó GitHub Actions de esta revisión ni se instaló un APK. La prueba física sigue aplazada; quedan por certificar RN, TLS, Keystore, archivos y compartir en Android/iOS reales. La contingencia de denegación si falla el borrado y termina el proceso sigue abierta. No se cierra por esta evidencia la fase 1 completa ni el resto del plan. Sin merges, distribución, cambios en main o producción; la autenticación nativa productiva no se modificó.
