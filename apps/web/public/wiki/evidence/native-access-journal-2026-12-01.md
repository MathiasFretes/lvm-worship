# Marca persistente de acceso offline — 2026-12-01

Cliente funcional `1c1620c56c36396524a0c3b09b69598e1907097b` en la rama candidata. Se registra una comprobación pendiente en el paquete antes de consultar la API. Una respuesta 401/403/404 no puede dejar el contenido accesible después de reiniciar si luego falla su borrado: la marca bloquea lista/lectura hasta una autorización nueva. Las escrituras del core la conservan y una operación antigua no puede retirar una marca posterior.

Ante una desconexión ordinaria completada, se restaura el acceso offline anterior. Si la app termina durante la comprobación, se requiere reconexión para resolverla. Si la marca inicial no puede guardarse, no se envía la consulta y se informa el fallo de revalidación/almacenamiento. No se cambian manifiestos, recursos, exportación ni el diario musical.

Validación: **1.064 pruebas móviles en 97 archivos**, TypeScript y paridad de idiomas aprobados. El gate real `41e6fa77-2d52-424b-8ab0-09cb12a78be4`, Service `f5b79ee`, pasó 12 grupos de PostgreSQL/API y archivos Node: incluye 403 por suspensión real, fallo controlado al escribir la eliminación y reapertura de instancias que mantiene 428, sin afectar el paquete de otra cuenta. Se retiró su clúster y recursos temporales.

[Informe y evidencia en Service](https://github.com/MathiasFretes/la-voz-misionera-platform/blob/c5902eb/docs/qa/native-access-journal-2026-12-01.md).

La evidencia resuelve el caso pendiente en software, no certifica una avería o reinicio físico de Android. El HONOR apareció autorizado por ADB, pero dejó de detectarse antes de compilar/instalar el APK. Se pidió reconexión. La prueba física actual sigue pendiente; no se utiliza un APK antiguo ni se anuncia una nueva exportación del código de esta revisión.

Sin merge, main, distribución ni cambios productivos. El plan completo permanece abierto.
