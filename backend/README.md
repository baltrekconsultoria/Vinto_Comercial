# COM-04B — Identidad y sesiones

Backend inicial de Vinto Comercial: autenticación con contraseña, sesiones en PostgreSQL y evaluación de acceso por módulo con la política COM-04A. No incluye interfaz de login, administración de usuarios por API, recuperación de contraseña ni integración de los tres módulos.

## Prueba local

Con Node 22 o superior: `npm ci` y `npm test`. La integración usa PGlite (PostgreSQL embebido en WebAssembly), sin conectarse a una base real externa. Además, antes de producción se requiere probar PostgreSQL real y conectividad de red, TLS, migración, concurrencia y proxy en entorno aislado.

## Configuración propuesta

Base exclusivamente de Comercial y credenciales separadas. Variables obligatorias `DATABASE_URL` y `APP_ORIGIN` (origen HTTPS exacto sin ruta, p. ej. `https://comercial.example`); opcionales `HOST` (127.0.0.1 por defecto) y `PORT` (3001). No publicar ni registrar valores de credenciales. `npm start` verifica conexión y arranca el servidor; no ejecuta migraciones. La migración `migrations/001_auth.sql` es un artefacto de revisión: debe aplicarse solo mediante procedimiento aprobado en una base aislada, nunca automáticamente.

Para un primer usuario existe `scripts/create-user.js`: recibe `DATABASE_URL`, `USER_LOGIN`, `USER_NAME`, `USER_ROLE` y contraseña por stdin, nunca por argumentos; exige mínimo 12 caracteres. No trae credenciales por defecto y crea usuario sin módulos. La administración de usuarios, asignaciones, recuperación y revocación por UI/API se implementará en incrementos posteriores; no exponer scripts como endpoint.

API propuesta: POST `/api/v1/auth/login` recibe JSON `{login,password}`; GET `/api/v1/auth/me` devuelve identidad y módulos actuales; POST `/api/v1/auth/logout` revoca sesión; GET `/api/v1/modules/{modulo}/access` prueba autorización por módulo. Cookies HttpOnly, Secure y SameSite Strict; POST requiere `Origin` igual al configurado. No se habilita CORS. El token opaco se guarda solo como hash, vence en 12 h y se revoca al desactivar usuario; los módulos se consultan en cada petición.

## Límites y compuertas

- El limitador de acceso es local a cada proceso y usa la IP de conexión, no cabeceras proporcionadas por el cliente. Detrás de un proxy todas las personas podrían compartir un límite. Ajustar un mecanismo distribuido, límites por cuenta y configuración segura del proxy antes de exponer a usuarios.
- Falta política de recuperación, cambio de contraseña y alta/asignación desde la interfaz. No hay usuarios demo ni secretos.
- Las políticas de auditorías del incremento anterior no están conectadas a endpoints de auditoría: esos recursos todavía no existen.
- No aplicar a producción hasta revisar seguridad, respaldo/recuperación y el estado COM-01A. No se realizó ningún despliegue ni cambio en VPS o Monday.
