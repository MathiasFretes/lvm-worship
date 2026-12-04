# Repertorio versionado probado en Presenter

Actualización posterior: [recuperación de borradores Web anteriores](legacy-draft-recovery-2026-11-30.md), probada en un gate propio. No certifica la recuperación del formato nativo anterior.

El ensayo Web/API/PostgreSQL real se repitió como `05e71144-21d4-4957-bd79-5af15ee93ba9`: Service/runner `7d0a567604e26158f6ad04ec744307b45ad94895`, Worship `6f17725020f331847990616a02d0d1f29faa7939`.

El WorshipPlan descargado desde el botón se comparó con la propuesta real de PostgreSQL. Service incorporó las tres apariciones musicales y mantuvo el anuncio manual. Su Service 0.1 completo se importó después en Presenter Electron real, mediante su acción de importación, dentro de un perfil QA nuevo.

Se comprobaron los archivos `.show` guardados: cuatro elementos únicos, tonos C/A/D, letras literales y emoji, acordes y posiciones exactos, anuncio manual conservado. Después de cerrar y reabrir Presenter, con solicitudes HTTP/HTTPS bloqueadas durante la verificación, el proyecto se recuperó y mostró su letra en la vista previa.

La evidencia identifica por hashes los binarios locales ejecutados. No se reconstruyó Presenter ni se modificaron sus fuentes; se conservó su modificación previa del worker PDF. Este resultado no certifica la marca de un binario nuevo, salida NDI/proyector/OBS, instalador firmado ni prueba física Expo.

Informe completo, archivos importados, resultados estructurados y captura: Service `docs/qa/versioned-repertoire-presenter-2026-11-30.md`. SHA-256 del Service importado: `f66185e555be5dfcbe1167971601f6d841191b294a6a6458c45b2fdf16431653`.

La prueba de importación del nuevo repertorio queda acreditada en ese alcance. Siguen pendientes el reinicio completo del proceso de Worship, la recuperación de borradores anteriores, paridad de herramientas del workspace y validación física de Expo. No hubo merge, distribución ni despliegue.
