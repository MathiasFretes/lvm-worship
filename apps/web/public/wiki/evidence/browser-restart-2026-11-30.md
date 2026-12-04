# Reinicio completo de Worship y continuidad hasta Presenter

Ensayo real aprobado `ebf31738-df96-4185-b731-94836fabaa2e`: Worship `c86b17f009e4d29c22f52b06e8a4a96529be2a2f`, runner Service `76b8e893560341c4b6583a3f418a353bd343e439`.

Se corrigió la base del build QA a `https://lvm-qa.invalid:5195/api`. El runner comprueba la petición JSON real de la aplicación a `/api/auth/session`; el intento anterior sin `/api` se conserva como fallido, no como prueba de una regresión de la sesión productiva.

Chromium se cerró completamente y se abrió un proceso nuevo dos veces con un perfil exclusivo. El contexto nuevo se puso offline antes de navegar, sin inyectar cookies ni recrear almacenamiento:

- Primera apertura: sesión Secure/HttpOnly persistente, pantalla preparada y diario pendiente íntegro, con el mismo UUID, generación y snapshots. Al reconectar se conservó la procedencia histórica y no se duplicaron las canciones.
- Conflicto 409 real, resolución explícita e incorporación en Service mantuvieron tres apariciones musicales y un anuncio manual.
- Segunda apertura: el borrador recuperado, sus notas privadas, tono A y original intacto persistieron sin crear un envío ni modificar la propuesta aprobada.

El Service 0.1 exportado en ese mismo gate se importó en Presenter Electron Windows real. Los archivos guardados conservaron tonos C/A/D, textos literales, emoji y posiciones de acordes. Presenter se cerró/reabrió con HTTP/HTTPS bloqueados y mostró la letra en la vista previa. SHA-256 del archivo importado: `543471021537736a13c7490e701455969a8e599d31336befd4279dfe9efb5be9`.

Informe y evidencia: repositorio Service, `docs/qa/browser-restart-2026-11-30.md` y su subdirectorio. Incluyen solicitudes, resultados Electron, hashes de binarios, capturas y limpieza. No se reconstruyó Presenter ni se probaron proyector, NDI, OBS o distribución.

Se eliminaron el cluster PostgreSQL/API, redes, fuentes temporales, perfil Web y clave TLS de QA. No hubo merge ni despliegue. La autenticación nativa productiva sigue sin cambios. El reinicio completo Web queda comprobado en este flujo musical; los lectores del paquete y roles reducidos conservan su evidencia separada. La prueba física del lector/recuperador Expo sigue aplazada y la paridad musical restante continúa abierta.
