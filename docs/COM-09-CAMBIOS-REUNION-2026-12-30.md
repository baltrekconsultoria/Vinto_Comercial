# COM-09 — Cambios acordados en la reunión del 30/12/2026

Base: `main` en `1098083`. **No se desplegó, no se aplicaron migraciones en la base de la VPS y no se cambió su configuración.**

## Cambios

### A. Fotografías (Mercado, Canal Moderno, Reposición)

Diagnóstico reproducido en WebKit antes del cambio: en Canal Moderno y Reposición el selector no existía antes de guardar el borrador (en Mercado estaba deshabilitado), y una foto de más de 3 MB fallaba con un mensaje genérico.

- El selector se muestra y está habilitado antes y después de guardar.
- Si aún no hay borrador, al elegir una foto se guarda primero el borrador (se avisa en pantalla) y luego se adjunta. No se envía nada.
- Tipo, peso y cantidad se comprueban antes de subir, con mensaje claro. Los límites no cambian: PNG o JPEG, 3 MB, 5 por registro.
- Si la subida falla queda «Reintentar» / «Descartar». El reintento usa la misma clave (`Idempotency-Key`) y no duplica.
- Guardar, Enviar y adjuntar comparten un bloqueo contra pulsaciones dobles.

### B. Plantillas de catálogos `.xlsx`

La descarga es un libro XLSX real: una hoja, encabezados en la fila 1 con los nombres que espera la importación, celdas en formato texto (conserva códigos como `00123`), ayuda al seleccionar cada celda y lista desplegable en `kind` y `active`. La importación y sus validaciones no cambian (sigue aceptando CSV y XLSX).

### C. Semana actual en Control y seguimiento

Abre con lunes a domingo de la semana en curso según la hora de Bolivia (`America/La_Paz`). Las fechas se pueden cambiar o borrar como antes.

### D. Departamento

Columna antes de Cadena, tomada de la instantánea guardada al enviar (`snapshot.store.department`). Si un registro no la tiene se muestra «Sin dato»; no se deduce. En celular (hasta 700 px) cada registro se muestra como ficha; la tabla de productos desplegada sigue desplazándose en horizontal.

### E. «Mis reposiciones»

Cambian lista, encabezados, botones y mensajes del módulo Reposición. Mercado y Canal Moderno conservan «Mis auditorías».

### F. Anulación de registros enviados (los tres módulos)

- Solo administración con el módulo habilitado; `POST /api/v1/modules/{módulo}/audits/{id}/annul` con `If-Match` y `{ "reason": "…" }` (obligatorio, hasta 1000 caracteres).
- Estado nuevo `ANULADA`. Se guardan quién, cuándo y motivo, y una fila en `record_annulments` (solo inserción).
- No se borra ni se modifica lo enviado: datos, instantánea, fotografías e historial de gestión se conservan.
- La base impide reabrir, editar, borrar o volver a anular, también por SQL directo de la aplicación.
- Sale de listados por defecto, tableros, indicadores y seguimiento. Se ve con el filtro Estado → «Anulado», con su motivo.
- No existe «deshacer anulación».

## Decisiones de implementación que conviene confirmar con el cliente

1. **Quién ve los anulados:** se mantienen los permisos de lectura actuales. El autor ve sus anulados; supervisión y administración ven los del módulo.
2. **Borrador automático:** adjuntar antes de guardar crea un borrador.
3. **Fotos de celular de más de 3 MB:** son frecuentes y se rechazan (límite vigente). Reducirlas automáticamente es un cambio aparte que necesita aprobación.
4. **JPEG con datos después del fin de imagen** (algunas cámaras y «fotos en movimiento»): el servidor los sigue rechazando. No se cambió la validación; hay que probarlo con los teléfonos del cliente.

## Migraciones y despliegue (pendiente)

Sin dependencias nuevas. Migraciones: `011_attachment_upload_key.sql` (columna opcional e índice en las tres tablas de adjuntos) y `012_annulment.sql` (columnas, restricciones, triggers y tabla `record_annulments`). Requieren 001–010 aplicadas.

1. Revisar y fusionar el PR.
2. Respaldar la base de Comercial y comprobar que el respaldo se puede leer.
3. Aplicar como `comercial_owner`, cada una en una transacción:
   `psql --single-transaction -v ON_ERROR_STOP=1 -f backend/migrations/011_attachment_upload_key.sql`
   `psql --single-transaction -v ON_ERROR_STOP=1 -f backend/migrations/012_annulment.sql`
4. **Obligatorio:** `GRANT SELECT, INSERT ON record_annulments TO comercial_app;` Sin esto la anulación falla (no deja nada a medias).
5. Release nuevo (dependencias de backend y build de frontend), cambiar `current` y reiniciar el servicio.
6. Pedir a los usuarios que recarguen la página y hacer el QA manual.

Aplicar primero las migraciones y después la aplicación: la versión anterior funciona con el esquema nuevo (ensayado en Mercado), la nueva no funciona con el antiguo.

### Reversión

- **Aplicación:** volver `current` al release anterior; las migraciones pueden quedar. Si ya hay anulaciones, la versión anterior las lista por defecto y las rotula «Borrador», aunque la base impide editarlas. No anular registros hasta dar por bueno el release.
- **Base:** `backend/migrations/rollback/012_annulment.down.sql` y luego `011_attachment_upload_key.down.sql`. La 012 **se niega** si existe alguna anulación.

## QA manual pendiente

No verificado: teléfonos reales (Android/Chrome e iPhone/Safari), cámara real, ni las plantillas en Excel de escritorio. Con datos ficticios:

- [ ] En cada módulo, en teléfono: adjuntar desde cámara y desde galería, antes y después de guardar; consultar y quitar.
- [ ] Probar una foto grande de la cámara del equipo que usa el cliente.
- [ ] Con conexión lenta o cortada: reintentar y comprobar que no se duplica ni se pierde el formulario.
- [ ] Descargar cada plantilla, abrirla en Excel de escritorio (sin aviso de reparación), llenar una fila ficticia e importar.
- [ ] Seguimiento: semana actual, cambio de fechas, columna Departamento, escritorio y celular.
- [ ] «Mis reposiciones» en los tres perfiles.
- [ ] Anular un registro ficticio en cada módulo como administrador; comprobar que operador y supervisor no ven el botón, que sale de tableros y que aparece con el filtro «Anulado».

## Ajuste posterior: filtro de fecha común (30/12/2026)

Tras la prueba del usuario, los tableros de Mercado y Canal Moderno y Control y seguimiento de Reposición usan el mismo filtro (Día / Semana / Mes, flechas y fecha) y **abren en la semana actual** según la hora de Bolivia. Sustituye a «Desde/Hasta» y a los atajos («Últimos 7 días», etc.) en esas pantallas: ya no se puede pedir un rango libre ni ver todo el histórico a la vez. Las listas «Mis auditorías» y «Mis reposiciones» no cambian (decisión del usuario). El tablero de Canal Moderno antes abría en la semana de la última auditoría.

Sin migraciones ni dependencias nuevas.

## Ajuste posterior: cámara o archivo en las fotografías (31/12/2026)

En los tres formularios hay dos botones: **Tomar foto** (abre la cámara del celular o tableta) y **Elegir archivo** (galería o archivos). En computadora solo se muestra «Elegir archivo».

Las fotos de más de 3 MB, que antes se rechazaban, ahora se reducen en el navegador a JPEG (lado mayor de hasta 2560 px) antes de subir; las demás se suben sin cambios. El límite del servidor y de la base sigue en 3 MB. No se admiten videos.

Sin migraciones ni dependencias nuevas. Falta probar la apertura de la cámara en un Android y un iPhone reales.
