# Diario de arreglos y repertorios mixtos

Candidato funcional: `02bd9e17796fa522a80a26c69defb4e9bd9db7fe`. API candidata: `3a18b0b6f30109e56f0dacfbeebac79b9efaaca4`. Gate conjunto `0634c473-92a3-4934-bec2-04dd66f7269c`, PostgreSQL 17 aislado y API real: aprobado.

- Se amplió el constructor de comandos para mezclar canciones comunes con versiones institucionales, sin perder orden ni asignarles procedencia falsa.
- El diario existente conserva los snapshots, revisiones y UUID antes de enviar. No se añadió otra cola de sincronización.
- El ámbito opcional de anexo separa los nuevos diarios de los anteriores. Una versión de otra iglesia/anexo se rechaza.
- La recuperación del servidor conserva contenido estructurado y verifica la procedencia contra el historial exacto. Corrige el fallo reproducido de restauración de letras con corchetes literales, sin eliminar la comprobación de integridad.
- Las respuestas antiguas no sustituyen ediciones nuevas; una respuesta con otro contenido no se acepta. Los conflictos conservan el trabajo pendiente y los errores de almacenamiento impiden el envío.
- La exportación del borrador nativo reutiliza el constructor estructurado de Service 0.1.

La prueba real reinició la instancia del diario sin conexión y luego envió su operación pendiente a la API/PostgreSQL. Verificó igualdad musical, UUID persistido, procedencia por ordinal y conservación del culto aprobado. Las regresiones unitarias cubren además respuestas atrasadas, contenido de confirmación incorrecto, error de persistencia, cambio de anexo y procedencia inconsistente.

El selector visual de Worship Web/Expo **todavía no está conectado** a estas funciones. Este resultado no acredita una interacción física en Android ni la integración de las demás ramas de lectura musical. No se fusionó ni desplegó.

Evidencia completa en Service: `docs/qa/mixed-arrangement-journal-2026-11-30.md`, con informes del fallo inicial y de la repetición aprobada.

## Verificación del candidato

- Suite móvil: 971 pruebas, 88 archivos; TypeScript aprobado.
- Suite Web: 594 pruebas, 100 archivos; lint aprobado.
- Build Web de QA aprobado con `CF_PAGES_BRANCH=qa/arrangement-journal` y API `https://lvm-qa.invalid/api`. El modo preview omite los generadores SEO/sitemap productivos; no se utilizaron credenciales Supabase. La primera invocación sin esa configuración compiló Vite, pero terminó con error de configuración del generador SEO; no se reporta como build aprobado.
- Exportaciones Hermes Android e iOS aprobadas, secuenciales, con un solo worker. Directorios locales `D:/lvm-qa/arrangement-journal-02bd9e177-android` e `D:/lvm-qa/arrangement-journal-02bd9e177-ios`. No son APK instalados ni distribuciones firmadas.
- La consulta final por etiqueta Compose del proyecto `lvm-suite-lvm-suite-integration3pml7x` devolvió cero contenedores y cero redes; las fuentes temporales también habían sido retiradas.

Los resultados pertenecen a esta rama candidata. No certifican la suma de las demás ramas ni un CI nuevo de GitHub.
