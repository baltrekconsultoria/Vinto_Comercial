# COM-04C — Acceso y navegación inicial

Pantalla de inicio de sesión, restauración y cierre de sesión, y vista de módulos asignados usando los endpoints de COM-04B. Las tarjetas son informativas: los módulos aún no están integrados. Los permisos reales se validan en el backend, nunca por la visibilidad del menú.

En desarrollo ejecutar `npm ci`, `npm run dev`, `npm test` y `npm run build`. Vite escucha en 127.0.0.1 y envía `/api` al backend local en 127.0.0.1:3001. El backend debe configurar `APP_ORIGIN` con el origen exacto del navegador; para ejecutar con cookies seguras se necesita HTTPS. La configuración de desarrollo del servidor backend con cookies no seguras debe usarse solamente en pruebas aisladas, nunca en producción. En producción, frontend y API deberán servirse bajo el mismo origen HTTPS; la configuración de proxy y las compuertas de COM-01A siguen pendientes.

Sin usuario ni contraseña de demostración. No guarda contraseñas o tokens en almacenamiento web. Esta interfaz no implementa recuperación de contraseñas ni gestión de usuarios.

Prueba de integración HTTP: instalar también dependencias de `../backend`, luego `npm run test:integration`. Usa puertos locales 3001 y 4173 y PGlite efímero; no prueba la interfaz en navegador ni PostgreSQL externo. Para uso operativo se requiere validar en navegador real, incluido móvil.

## COM-05D — Flujo inicial de Mercado

La navegación abre una implementación adaptada de los campos y flujo de captura del prototipo Lovable; **no reutiliza aún sus componentes originales ni replica sus pantallas de consultas, filtros o dashboards**. Usa las API COM-05A–C y no incluye datos de demostración. Permite crear y editar borradores propios, enviar, consultar registros autorizados, adjuntar imágenes y crear/editar/desactivar catálogos como administrador. Auditorías enviadas usan sus nombres congelados. La edición por supervisión de borradores ajenos está deshabilitada.

Pruebas: `npm test`, `npm run build`, y `npm run test:market-integration` con dependencias instaladas tanto aquí como en `../backend`. Esta última prueba usa HTTP, Vite y PostgreSQL embebido, no navega la UI. Pendientes: validar contra Lovable original y usuario en navegador/móvil, migrar/reutilizar pantallas originales y sus indicadores, implementar filtros/paginación y carga masiva, control de archivo reforzado, almacenamiento/capacidad y pruebas en PostgreSQL real. No habilitar para producción hasta resolver esos puntos y COM-01A.

COM-05E incorpora navegación paginada mediante «Cargar más auditorías». La pantalla existente sigue siendo una adaptación y no integra todavía los componentes originales de Lovable ni sus filtros o dashboards.

## COM-05F — Dashboard y consultas Lovable

Se adaptan los componentes originales de `auditor-a-de-mercado-vinto` en el commit `d092565530879c1c4fcce45ed5d4644146ddd28c`: dashboard, lista, filtros y detalle; sus fórmulas de participación y precios proceden del mismo origen. Los imports de router, sesión y controles se conectan mediante adaptadores al shell Comercial y a la API; las fotos usan descargas autorizadas. No se incluyen los datos ficticios. El listado de auditorías se pagina y los indicadores se calculan solo tras cargar todas las páginas; si una página falla no se muestran resultados parciales.

Los filtros se conservan durante la navegación entre dashboard, consulta y detalle de esta sesión; la restauración de filtros por URL al recargar todavía no está implementada. Se cargan en memoria todas las auditorías autorizadas: antes de grandes volúmenes deben implementarse filtros y agregación en servidor. Requiere validación en navegador real y móvil, revisión visual con Lovable y contraste funcional de indicadores. La captura y la administración visual permanecen como adaptación COM-05D: sus componentes originales Lovable no se han portado. No se ha desplegado.

## COM-05G — Formulario y administración de Mercado

El formulario de captura parte del componente `audit-form.tsx` original de Lovable (commit `d092565530879c1c4fcce45ed5d4644146ddd28c`) y conecta catálogos, borradores, envío y fotografías con la API Comercial. Se conservan secciones y flujo de selección; los controles de interfaz se adaptaron al shell. La navegación de grupos de catálogos parte del componente original `catalog-admin.tsx`, mientras que el panel de edición y persistencia se adaptó a la API ya existente. Los registros son reales de la base configurada; no se cargan datos de demostración.

Pendientes de paridad con Lovable: importación masiva Excel/CSV, filtros avanzados de catálogos, indicadores a escala, persistencia de filtros en URL y comparación visual y funcional en navegador/móvil. La carga de imágenes solo comprueba firma básica, sin análisis de contenido. Antes de producción se requieren PostgreSQL real, verificación de seguridad y las compuertas de COM-01A. No se aplica migración ni se despliega.


## COM-05H — Importación y filtros de catálogos

El panel de catálogos incorpora búsqueda por texto, estado y campos relacionados, listado paginado completo, columnas de identificación y acción Importar Excel/CSV. La importación muestra vista previa y pide confirmación; admite CSV UTF-8 y XLSX de una hoja, hasta 1 MB y 100 filas. El botón de plantilla CSV indica los nombres de campos aceptados. Las referencias (por ejemplo fabricante, línea o municipio) deben ser UUID existentes; no se infieren por nombre o código. Cada fila crea un registro independiente. Los encabezados y los identificadores deben tratarse como texto; no se admiten fórmulas. Los registros se procesan por lote atómico.

La navegación por grupos es la original adaptada; el contenido del panel y el diálogo de importación son adaptaciones, no una copia visual íntegra del prototipo. La carga masiva no actualiza registros existentes ni concilia equivalencias. Las opciones de filtros relacionados actualmente se basan en catálogos activos: las referencias inactivas pueden aparecer por su ID y requieren tratamiento adicional. Validar en navegador real y móvil, revisar archivos adversarios y ejecutar QA con PostgreSQL real antes de producción.
