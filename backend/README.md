# COM-04B — Identidad y sesiones

Backend inicial de Vinto Comercial: autenticación con contraseña, sesiones en PostgreSQL y evaluación de acceso por módulo con la política COM-04A. No incluye interfaz de login, administración de usuarios por API, recuperación de contraseña ni integración de los tres módulos.

## Prueba local

Con Node 22 o superior: `npm ci` y `npm test`. La integración usa PGlite (PostgreSQL embebido en WebAssembly), sin conectarse a una base real externa. Además, antes de producción se requiere probar PostgreSQL real y conectividad de red, TLS, migración, concurrencia y proxy en entorno aislado.

## Configuración propuesta

Base exclusivamente de Comercial y credenciales separadas. Variables obligatorias `DATABASE_URL` y `APP_ORIGIN` (origen HTTPS exacto sin ruta, p. ej. `https://comercial.example`); opcionales `HOST` (127.0.0.1 por defecto) y `PORT` (3001). No publicar ni registrar valores de credenciales. `npm start` verifica conexión y arranca el servidor; no ejecuta migraciones. La migración `migrations/001_auth.sql` es un artefacto de revisión: debe aplicarse solo mediante procedimiento aprobado en una base aislada, nunca automáticamente.

Para un primer usuario existe `scripts/create-user.js`: recibe `DATABASE_URL`, `USER_LOGIN`, `USER_NAME`, `USER_ROLE` y contraseña por stdin, nunca por argumentos; exige mínimo 12 caracteres. No trae credenciales por defecto y crea usuario sin módulos. La administración de usuarios, asignaciones, recuperación y revocación por UI/API se implementará en incrementos posteriores; no exponer scripts como endpoint.

API propuesta: POST `/api/v1/auth/login` recibe JSON `{login,password}`; GET `/api/v1/auth/me` devuelve identidad y módulos actuales; POST `/api/v1/auth/logout` revoca sesión; GET `/api/v1/modules/{modulo}/access` prueba autorización por módulo. Cookies HttpOnly, Secure y SameSite Strict; POST requiere `Origin` igual al configurado. No se habilita CORS. El token opaco se guarda solo como hash, vence en 12 h y se revoca al desactivar usuario; los módulos se consultan en cada petición.

## Límites y compuertas

- El limitador de acceso es local a cada proceso y solo cuenta intentos fallidos en ventanas de 15 minutos: 5 por cuenta e IP de conexión y 50 por IP. No confía en cabeceras del cliente: detrás de un proxy la IP es común, así que alguien puede bloquear temporalmente una cuenta conocida y el tope por IP es compartido. Antes de exponer a usuarios, definir la IP de confianza del proxy y un mecanismo que sobreviva a reinicios.
- Falta política de recuperación, cambio de contraseña y alta/asignación desde la interfaz. No hay usuarios demo ni secretos.
- Las políticas de auditorías del incremento anterior no están conectadas a endpoints de auditoría: esos recursos todavía no existen.
- No aplicar a producción hasta revisar seguridad, respaldo/recuperación y el estado COM-01A. No se realizó ningún despliegue ni cambio en VPS o Monday.

## COM-05A — Catálogos para Auditoría de Mercado

`migrations/002_mercado_catalogs.sql` propone catálogos vacíos de ubicaciones, establecimientos, fabricantes, líneas y productos. No carga datos de Lovable ni Monday. `GET /api/v1/modules/mercado/catalogs` requiere sesión activa y habilitación de Mercado; devuelve únicamente registros activos y relacionados con padres activos. El código comercial es opcional y no se usa para fusionar productos. Ejecute las migraciones 001 y 002 solo en una base de pruebas aislada y autorizada. Los catálogos deben aprobarse antes de cargarse.

Este incremento no registra auditorías, no proporciona administración o importación de catálogos y no conecta todavía el formulario Lovable. Las respuestas completas carecen de paginación y deben dimensionarse o paginarse antes de uso a escala. Pruebas con PGlite no sustituyen pruebas con PostgreSQL real ni autorización de producción.

## COM-05B — Persistencia de auditorías de Mercado

Migración `003_mercado_audits.sql` crea borradores, envíos y claves de idempotencia, con trigger que impide actualizar o eliminar registros enviados. No se aplica automáticamente. Las rutas `/api/v1/modules/mercado/audits` usan sesión, permiso de módulo y comprobación del origen para cambios; GET lista por páginas de hasta 100 registros, POST crea borrador, GET `/{id}` consulta, PUT `/{id}` reemplaza datos de borrador y POST `/{id}/submit` envía. PUT y envío requieren `If-Match` con versión entera; envío requiere `Idempotency-Key` con 16–100 caracteres alfanuméricos, guion o guion bajo. Un reintento con la misma clave y versión devuelve el envío anterior; otra petición con la misma clave da conflicto. Los borradores de otros usuarios se pueden consultar por supervisor/administrador, pero no editar o enviar.

Envío valida fecha, jerarquía geográfica, establecimiento y productos activos; guarda instantánea con los nombres de catálogo. Los precios son opcionales y, si se proporcionan, mayores a cero con hasta dos decimales. No se aceptan ni almacenan fotos en este incremento. Falta implementar archivos privados, conciliación de catálogos, paginación, pantalla de Mercado y conexión del prototipo Lovable. Pruebas con PGlite no sustituyen pruebas de concurrencia y migración en PostgreSQL real. No se desplegó ni se aplicaron migraciones en bases externas.

## COM-05C — Adjuntos y gestión de catálogos (backend)

Migraciones 004 y 005 agregan archivos privados y bitácora de cambios de catálogo. API de adjuntos bajo `/api/v1/modules/mercado/audits/{id}/attachments`: GET lista metadatos, POST sube binario PNG o JPEG, GET `/{fileId}` descarga como adjunto y DELETE `/{fileId}` elimina en borrador. POST/DELETE requieren propietario, origen válido y versión en `If-Match`; cada cambio incrementa la versión del borrador. Límite inicial de 5 archivos de 3 MiB por auditoría. La base impide cambios de adjuntos en auditorías enviadas.

API de catálogo `POST /api/v1/admin/catalogs/{tipo}` y `PATCH /api/v1/admin/catalogs/{tipo}/{id}` para administrador activo con módulo Mercado; tipos: departments, provinces, municipalities, establishments, manufacturers, lines, products. Se validan referencias, se registran cambios en bitácora y no se fusionan productos por código/nombre. Los catálogos se crean vacíos; no hay importación masiva ni interfaz administrativa aún. No se aplican migraciones automáticamente.

Las comprobaciones de archivos son de tamaño y firma básica, no son un decodificador seguro ni análisis antimalware: se requieren validaciones adicionales antes de producción. Los binarios se almacenan en PostgreSQL comercial y se deben evaluar cuotas, retención, recuperación y capacidad antes del uso real. Falta conectar la UI Lovable, carga masiva, paginación y probar PostgreSQL externo, concurrencia y navegador. Sin migración ni despliegue externo.

## COM-05D — Lectura administrativa de catálogos

`GET /api/v1/admin/catalogs/{tipo}` permite listar, por páginas de hasta 200, los registros activos e inactivos para usuarios administradores con acceso a Mercado. Se mantienen las rutas de alta y modificación de COM-05C. No incluye paginación ni importación masiva; no sustituye la aprobación de catálogos iniciales.

## COM-05E — Paginación de auditorías

`GET /api/v1/modules/mercado/audits` devuelve hasta 100 registros y `nextCursor`; pasar `cursor` para la página siguiente. El cursor es validado dentro del alcance del actor. Esta paginación no implementa aún filtros o indicadores en servidor; un dashboard no debe calcularse solo sobre la primera página. No se integra en este incremento el dashboard original Lovable.

## COM-05F — Autor en consultas

La lista paginada incorpora `creatorName`, procedente del usuario asociado, para identificar al autor en filtros y detalles. El nombre se consulta de la cuenta actual; si cambia no representa un nombre congelado al envío. Las pruebas permanecen en PGlite y hace falta verificación con PostgreSQL real.


## COM-05H — Importación de catálogos

La migración `006_catalog_import.sql` registra claves de importación; no se aplica automáticamente. `POST /api/v1/admin/catalogs/{tipo}/import` requiere administrador activo, módulo Mercado, origen permitido y `Idempotency-Key`; acepta `{rows:[...]}` de 1 a 100 filas. La carga crea registros nuevos en una sola transacción, registra eventos y revierte todo si una fila falla. La misma clave y carga devuelve el resultado previo; una clave repetida con datos diferentes devuelve 409. No se fusionan productos ni se importan auditorías de Monday. `GET /api/v1/admin/catalogs/{tipo}` entrega `items` y `nextCursor` para paginación.

## Pruebas y límites de solicitud

`npm test` usa PGlite y omite los casos de concurrencia. Con `TEST_DATABASE_URL` apuntando a un PostgreSQL **desechable**, la misma batería (incluida la concurrencia) se ejecuta allí, con un esquema temporal por caso. Las dos pruebas de integración del frontend aceptan la misma variable. La CI ejecuta ambas modalidades.

Límites del cuerpo: 64 KiB por borrador de auditoría, 128 KiB por lote de importación, 3 MiB por fotografía y 4 KiB en el resto. El exceso responde 413.

## Administración de usuarios y módulos

Requiere la migración `007_user_admin.sql` (después de 001–006). El primer administrador se crea con `npm run create-user`; desde la interfaz se crean las demás cuentas y se asignan módulos (incluidos los propios).

Rutas (solo rol ADMIN): `GET`/`POST /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}` (con `If-Match`; nombre, rol, estado y módulos) y `POST /api/v1/admin/users/{id}/password`. Cualquier persona cambia su contraseña con `POST /api/v1/auth/password`. Las asignaciones de módulo van en la propia cuenta, en lugar de la ruta `/admin/module-grants` propuesta en COM-03.

Restablecer una contraseña cierra las sesiones de esa cuenta; cambiar la propia cierra las demás. Un administrador no puede desactivarse ni quitarse el rol. Los cambios quedan en `user_change_events`, sin contraseñas ni hashes. No hay recuperación por correo ni cambio obligatorio en el primer ingreso.

## COM-09 — Reintento de fotografías y anulación

`POST …/audits/{id}/attachments` admite `Idempotency-Key` (16–100 caracteres): repetir la misma clave y archivo devuelve el adjunto existente. `POST …/audits/{id}/annul` (solo administración, `If-Match`, `{reason}`) anula un registro enviado sin borrarlo. Migraciones 011 y 012; detalle en `docs/COM-09-CAMBIOS-REUNION-2026-12-30.md`.
