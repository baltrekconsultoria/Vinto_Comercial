# COM-06 — Paridad con Lovable: Mis auditorías, catálogos, dashboard y fotografías

Estado: **pendiente de revisión**. No se desplegó ni se aplicaron migraciones. No hay migraciones nuevas.
Base: `main` en `e57347d`, el mismo SHA desplegado en la prueba al iniciar este trabajo.

## Limitación de acceso a Lovable

El repositorio `auditor-a-de-mercado-vinto` es privado y no estuvo accesible desde este entorno (sin credenciales). La comparación se hizo contra lo que ya está portado en `frontend/src/legacy` (importado del commit `d092565`: dashboard, consulta, filtros, detalle y formulario), contra las decisiones COM-02A/COM-03A y contra la lista de requisitos del encargo. **La pantalla original «Mis auditorías» y el panel original de catálogos no se pudieron ver**; lo recuperado de «Mis auditorías» sale de la lista pedida, reutilizando los componentes originales de periodo y selección.

## 1. Mis auditorías

Cambios:

- Filtro por rango de fechas (componente `PeriodField` original, con accesos rápidos), estado (borrador/enviada), búsqueda por establecimiento o municipio (sin distinguir mayúsculas ni tildes; `%` y `_` se buscan como texto), orden por fecha de visita ascendente/descendente y «Limpiar filtros».
- Filtros, orden y paginación se resuelven en el servidor (`GET /api/v1/modules/mercado/audits?from&to&status&q&order&scope&cursor`). La respuesta incluye `total`; la pantalla dice «Mostrando X de Y» y «Cargar más». Sin filtros ni `order`, el servidor conserva su orden anterior (creación), de modo que el dashboard no cambia.
- Paginación por cursor con el orden elegido; probada con 205 filas en ambos sentidos, sin repetidos ni omitidos.
- Los filtros, el orden, el alcance y las filas cargadas se conservan al abrir un detalle y volver.
- Supervisor y administrador tienen un selector «Solo las mías / Todas las del módulo». **Por omisión muestra «solo las mías»**, como la ruta original (`origen: "mis"` filtra al autor). Antes mostraban todas.
- Reglas intactas: cada usuario edita y envía solo lo suyo; supervisor y administrador ven borradores ajenos sin botón de edición; enviadas inmutables (trigger de base de datos); operador no amplía su alcance con `scope=all`.

No recuperado / diferente: no se pudo contrastar con la pantalla original; no hay búsqueda por producto ni por auditor porque no figuran en el requisito. Los borradores sin fecha no entran en ningún rango de fechas. Si cambia la fecha de un borrador mientras se pagina, una fila puede repetirse u omitirse (la interfaz evita duplicados).

## 2. Panel de catálogos

Coincide con lo portado: grupos y pestañas (Productos, Ubicaciones, Establecimientos), búsqueda, filtros por estado y por relación, alta, edición, activar/desactivar e importación CSV/XLSX.

Corregido:

- Los selectores y la tabla mostraban `nombre · UUID` y, para padres inactivos, el UUID en lugar del nombre. Ahora se leen los catálogos relacionados completos (incluidos inactivos). Solo se ofrecen activos al crear o editar (más el ya asignado). El distintivo aparece solo si dos registros se llaman igual. La tabla conserva el ID interno, que la importación necesita.
- La importación revisa **todas** las filas antes de insertar y devuelve `rows: [{row, code}]`. La pantalla lista cada fila con su motivo. Todo el lote es atómico: si una fila falla no se crea ninguna. Antes informaba solo la primera.
- La vista previa avisa de filas con nombre o código idéntico a uno existente o repetido en el archivo; se siguen creando como registros separados. No se fusiona nada.
- El formulario de captura distingue opciones homónimas (provincias, municipios, establecimientos, fabricantes, líneas y productos).

No verificado: importación real de un XLSX en navegador (las pruebas usan CSV; el XLSX tiene pruebas unitarias previas) y comportamiento exacto del panel original.

## 3. Dashboard y fórmulas

Recorrido revisado: instantánea (`submitAudit`) → `GET audits` → `adapt` → `hydrateCatalogs` → cálculos → vista.

Problemas encontrados y solución:

- La instantánea guardaba solo nombres de fabricante y línea. Las agrupaciones usaban el nombre y, para cada producto, el primer registro visto, de modo que un cambio de fabricante o de nombre reasignaba lo histórico.
- **Instantáneas nuevas** guardan además `manufacturerId`, `lineId` y, en el establecimiento, `departmentId`, `provinceId`, `municipalityId`.
- **Instantáneas anteriores** (sin identificadores): el servidor los completa al leer, sin tocar la auditoría guardada, con los valores que tenía cada entidad en la fecha de envío según `catalog_change_events`. No se compara por nombre. Si no hay evento, el grupo queda como `nombre:<texto>` y no se une a ningún otro.
- Fabricantes, líneas, productos, auditores, establecimientos, departamentos, provincias y municipios se agrupan y filtran por identificador. El auditor se identifica por `createdBy`.
- Cada observación usa el fabricante y la línea de **su** instantánea. Si el nombre cambia, el agregado muestra el de la instantánea enviada más reciente y cada detalle conserva el suyo. Los nombres repetidos llevan «· ID xxxxxx» (o municipio, código o usuario cuando sirve).
- Orden cronológico: fecha de visita, fecha de envío y finalmente el ID.

Fórmulas: sin cambios funcionales. Se conservan participación (observaciones únicas por producto en cada auditoría), participación dentro de línea, último precio por establecimiento y promedio simple. No se detectó contradicción con COM-03A. Una visita antigua enviada después no desplaza una posterior (prueba f).

Memoria: el dashboard descarga todas las auditorías enviadas por páginas de 100 (límite de seguridad: 10.000 páginas) y las procesa en el navegador. Es adecuado para miles de auditorías, no para cientos de miles. Propuesta: `GET /modules/mercado/dashboard` con agregación en PostgreSQL con los mismos filtros, y detalle bajo demanda. No se hizo en este incremento porque exige acordar las fórmulas en SQL y probarlas con los ejemplos aprobados.

### Ejemplos para aprobación del representante del cliente (no aprobados)

`frontend/src/legacy/formulas.test.js` contiene los casos con su cálculo explícito. Resumen con datos ficticios (4 visitas enviadas, 7 observaciones):

| Caso | Resultado esperado en la prueba |
|---|---|
| a. Dos fabricantes «Marca» con distinto ID | Dos filas: 6 obs. (85,7 %) y 1 obs. (14,3 %) |
| b. Productos con nombre parecido y distinto ID/código | Dentro de la línea: 4/6 = 66,7 % y 2/6 = 33,3 % |
| c. Participación por fabricante y línea | Igual que a, con dos líneas «Higiénico» distintas |
| d. Producto dentro de la línea | Denominador = observaciones de toda la línea (6) |
| e. Promedio por establecimiento | 10 (E1) y 14 (E2) → 12; E3 sin precio no se promedia |
| f. Visita antigua enviada después | E1 sigue en 10, no 99 |
| g. Sin precios y rangos | `Sin dato`; rango 01/12–01/12 da 99 |
| h. Dos auditores «Ana Pérez» | «Ana Pérez · ana1» y «Ana Pérez · ana2» |
| i. Cambio de nombres en catálogo | El agregado usa el último nombre; cada visita conserva el suyo |

La aprobación debe cubrir también el denominador de la participación, el promedio simple y el criterio de «último precio por visita».

## 4. Fotografías

- Se revisó: firma real del archivo, 3 MB máximo, máximo 5 por auditoría, solo el creador sube o borra y solo antes del envío; descarga con sesión, `Content-Disposition: attachment` y CSP restrictiva.
- Nuevo `backend/src/image-sanitize.js`, sin dependencias nuevas y sin recomprimir (los píxeles no cambian):
  - **JPEG:** elimina EXIF/GPS, XMP, IPTC, comentarios, miniaturas y todo dato posterior al final de la imagen (por ejemplo imágenes secundarias con su propio EXIF). Conserva perfil de color y la marca Adobe. Si la foto tenía orientación, escribe un EXIF mínimo con solo ese dato, para que no se vea girada.
  - **PNG:** conserva bloques de imagen y de color; elimina texto, EXIF, fecha y bloques desconocidos; revisa CRC y que los datos descompriman; descarta lo posterior a `IEND`.
  - Rechaza (415) archivos truncados, alterados, con bloques críticos desconocidos o de más de 100 megapíxeles. Se guarda y se resume (`sha256`) el archivo limpio, nunca el original.
- Pruebas: archivos válidos con metadatos sintéticos, truncados, alterados, de otro formato y limpieza idempotente.
- Limitaciones: no se decodifica el JPEG (no es un antivirus ni garantiza que decodifique en todos los visores); GPS embebido en bloques propietarios dentro de APP de otro tipo se elimina por ser APP desconocido, pero no se inspecciona el contenido; el EXIF de un PNG no se conserva. **Las fotografías ya almacenadas no se tocan**: conservan sus metadatos. Limpiarlas exigiría una autorización específica y un respaldo previo.
- No se verificó en un teléfono real con fotografías reales.

## 5. Comparación visual

No hubo acceso al Lovable en vivo ni a su código. Se revisó Comercial con WebKit (motor de Safari) en 1280 px y 390 px, con datos ficticios, en: inicio, lista de auditorías, detalle, nueva auditoría, continuar borrador, dashboard con filtros, consulta, detalle de consulta, administración e importación. Todas las pantallas cargaron sin errores de página.

Corregido: flechas de los selectores desprendidas, tarjetas de participación demasiado estrechas, tablas de precios cortadas en escritorio, tablas de dashboard ilegibles en celular (ahora apiladas), desborde horizontal de la cabecera en celular, nombres repetidos indistinguibles.

Pendiente para Alexis (lado a lado con Lovable): espaciados y tipografías, calendario del selector de fechas (aquí es un campo de fecha nativo), hoja de filtros del celular, formulario de captura en celular y la tabla de administración en celular (se desplaza horizontalmente). Chrome y Safari de iPhone reales no se probaron.

## Pruebas ejecutadas

Todas con datos sintéticos, en un PostgreSQL 17 efímero local:

- Backend: 43/43 con PostgreSQL 17; 36 y 7 omitidas con PGlite (las omitidas son las de concurrencia, que requieren PostgreSQL).
- Frontend: 33/33 y compilación correcta.
- Integración HTTP: dos escenarios correctos.
- CI de GitHub: **no ejecutada** en esta rama; no se declara resultado.

## Despliegue posterior (no realizado)

1. Revisar y fusionar el PR; no hay migraciones ni dependencias nuevas.
2. Construir con `npm ci` y `npm run build`; copiar `backend`, `web` y `SHA` a un nuevo directorio de `releases/` y mover el enlace `current`; reiniciar `vinto-comercial-test`.
3. Probar con la cuenta de operador y con la de administrador.

Reversión: volver el enlace `current` al release anterior. No hay cambios de datos.

## Riesgos pendientes

Comparación con Lovable incompleta; selector «Alcance» cambia el comportamiento previo de supervisor/administrador; carga completa en memoria del dashboard; fotografías anteriores con metadatos; fórmulas sin aprobación del cliente.
