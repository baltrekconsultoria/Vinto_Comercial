# COM-04C — Acceso y navegación inicial

Pantalla de inicio de sesión, restauración y cierre de sesión, y vista de módulos asignados usando los endpoints de COM-04B. Las tarjetas son informativas: los módulos aún no están integrados. Los permisos reales se validan en el backend, nunca por la visibilidad del menú.

En desarrollo ejecutar `npm ci`, `npm run dev`, `npm test` y `npm run build`. Vite escucha en 127.0.0.1 y envía `/api` al backend local en 127.0.0.1:3001. El backend debe configurar `APP_ORIGIN` con el origen exacto del navegador; para ejecutar con cookies seguras se necesita HTTPS. La configuración de desarrollo del servidor backend con cookies no seguras debe usarse solamente en pruebas aisladas, nunca en producción. En producción, frontend y API deberán servirse bajo el mismo origen HTTPS; la configuración de proxy y las compuertas de COM-01A siguen pendientes.

Sin usuario ni contraseña de demostración. No guarda contraseñas o tokens en almacenamiento web. Esta interfaz no implementa recuperación de contraseñas ni gestión de usuarios.

Prueba de integración HTTP: instalar también dependencias de `../backend`, luego `npm run test:integration`. Usa puertos locales 3001 y 4173 y PGlite efímero; no prueba la interfaz en navegador ni PostgreSQL externo. Para uso operativo se requiere validar en navegador real, incluido móvil.
