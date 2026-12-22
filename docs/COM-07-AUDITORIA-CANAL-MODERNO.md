# COM-07 — Auditoría Canal Moderno

Estado: **pendiente de revisión; sin desplegar**. Base: `main` en `0d3d9ee`. Requiere la migración `008_canal_moderno.sql` (solo agrega tablas).

## Fuentes

- Reglas aprobadas: COM-02A, COM-03 y COM-03A (sección «Canal Moderno»).
- Frontend de Lovable `auditor-a-canal-moderno` (commit `a9554c5`): se portaron **sin cambios de regla** el dominio (`frontend/src/canal/domain/*`: filtros, consolidación de frentes, matriz, resumen, precios, fechas, formato y validación del formulario). Las pantallas se reescribieron en React con los estilos de Comercial, porque el original usa Tailwind, shadcn y TanStack Router, que Comercial no usa.
- Tablero de Monday «Cochabamba Auditoria Canal Moderno» (solo lectura): estructura cadena → sala, producto, fabricante, línea, frentes y precio.

## Qué incluye

**Registro** (`/modules/canal_moderno/audits`): fecha, departamento, provincia, municipio, cadena, sala (debe pertenecer a la cadena y al municipio elegidos), observaciones y productos con fabricante, línea, producto, frentes y precio. Fotografías opcionales (mismo saneamiento de metadatos de COM-06).

| Regla | Dónde se aplica |
|---|---|
| Borrador puede estar incompleto; lo escrito debe tener formato válido | servidor y pantalla |
| Envío exige fecha, ubicación, cadena, sala y al menos un producto | servidor y pantalla |
| Frentes: entero ≥ 0, obligatorio al enviar, 0 permitido | servidor y pantalla |
| Precio opcional, > 0, hasta 2 decimales; un precio vacío no es 0 | servidor y pantalla |
| Un producto una sola vez por auditoría | servidor y pantalla |
| El auditor es el usuario de la sesión (no se captura) | servidor |
| Cada usuario edita y envía solo sus borradores; supervisor y administrador los ven sin modificarlos | servidor |
| Enviada inmutable (incluido administrador); el envío es idempotente | servidor y trigger de base de datos |
| La instantánea congela nombres e identificadores de sala, cadena, ubicación, producto, fabricante (con su tipo) y línea | servidor |

**Mis auditorías:** mismos filtros que Mercado (fechas, estado, búsqueda por cadena, sala o municipio, orden, alcance, «Cargar más» con total).

**Dashboard** (supervisor y administrador): período día/semana/mes con navegación, filtros de departamento, provincia, municipio, cadena, sala y auditor; tarjetas (auditorías, salas, frentes, participación de Papelera Vinto); matriz de frentes por día agrupada por producto, fabricante o línea; precios al consumidor consolidados y por sala.

**Catálogos:** nuevos «Cadenas» y «Salas» (cada sala con cadena y municipio) en el panel de administración, con importación CSV/XLSX y errores por fila. Fabricantes, líneas y productos son los de Mercado (se comparten, sin fusionar por semejanza).

## Fórmulas (las del original, sin cambios)

- Una observación por producto, sala y día: prevalece la **última registrada**; un producto omitido en una auditoría más reciente conserva la anterior (omitido ≠ 0).
- Matriz: cada celda suma las salas auditadas ese día; TOTAL = suma de los días; PROMEDIO = TOTAL ÷ días con registro (un 0 cuenta).
- Participación de Vinto = frentes de fabricantes propios ÷ frentes totales; sin frentes se muestra «—», no 0 %. No es cuota de mercado.
- Precio por producto: promedio simple del último precio válido de cada sala (todas las salas pesan igual). Una visita antigua enviada después no desplaza a una más reciente.

## Decisiones propias de Comercial

1. **Identidad por identificador.** Fabricante, línea, producto, cadena, sala y auditor se agrupan por ID. Si dos tienen el mismo nombre se distinguen en pantalla (código, cadena, usuario o ID) y nunca se unen.
2. **Auditor.** Se identifica por el usuario que creó la auditoría; dos personas con el mismo nombre se muestran con su usuario.
3. **Cambio de nombres.** El tablero usa el nombre vigente del catálogo; cada auditoría enviada conserva el de su instantánea. Un producto retirado o inactivo sigue contando por su ID gracias a la instantánea.
4. **Fabricante «propio».** Se determina por el tipo `PROPIO` del fabricante (atributo explícito), no por su nombre. La instantánea guarda el tipo vigente al enviar.
5. **«Presentación» (6×8, 4×12…):** el original la usa como agrupación y columna. Comercial no tiene ese atributo en los productos y no se infiere del nombre. Queda fuera de este incremento (propuesta: agregar un campo opcional «presentación» al producto).
6. **Carga del tablero:** descarga todas las auditorías enviadas por páginas de 100 (máximo 20.000) y calcula en el navegador, como en Mercado. Si se supera el límite se informa en pantalla. Propuesta: agregación en PostgreSQL.

## Pruebas

| Capa | Resultado |
|---|---|
| Backend con PostgreSQL 17 | 49 de 49 (incluye `canal-moderno.test.js`: 6 escenarios) |
| Backend con PGlite | 42 y 7 omitidas (las de concurrencia, que requieren PostgreSQL) |
| Frontend | 54 de 54 (`canal/formulas.test.js` con ejemplos calculados a mano; `canal/Canal.test.jsx`) |
| Compilación | correcta |
| Integración HTTP | tres escenarios (sesión, Mercado, Canal Moderno) |
| CI de GitHub | pendiente de ejecutar |

Ejemplos de fórmulas (4 visitas, 16 frentes): frentes por producto en un día = última visita de cada sala (5 + 3 = 8); promedio de la fila = 10 ÷ 2 días = 5; participación = 10 ÷ 16 = 62,5 %; precio = 12 (visita del día 8, no 10 del día 7); con una visita antigua enviada después sigue en 12; cinco salas con precios 12, 16 y 14 promedian 14.

**Estos ejemplos los debe aprobar el representante del cliente; no se consideran aprobados.**

## Revisión visual

WebKit en 1280 y 390 px con datos ficticios: lista, detalle, formulario con errores, dashboard y administración. Corregidos: matriz y tablas que desbordaban en celular (ahora se desplazan dentro de su caja), encabezado de la matriz mal alineado y texto «campo(s)». **No se comparó con el Lovable en vivo** (solo código). Pendiente para Alexis: espaciados, tipografías, colores y orden de filtros frente al original; el formulario en un teléfono real; los filtros del dashboard en celular ocupan mucho alto.

## Despliegue posterior (no realizado)

1. Revisar y fusionar el PR.
2. Aplicar la migración `008_canal_moderno.sql` (solo `CREATE TABLE/FUNCTION/TRIGGER`; no toca tablas existentes). Hacer antes un respaldo según el procedimiento del entorno.
3. Construir release nuevo (sin dependencias nuevas), cambiar `current` y reiniciar `vinto-comercial-test`.
4. Habilitar el módulo `canal_moderno` a los usuarios de prueba desde «Administrar usuarios».
5. Cargar catálogos provisionales (8 cadenas y 10 salas del tablero; los municipios deben existir) desde el panel o con importación.

Reversión: volver `current` al release anterior; las tablas nuevas no afectan a Mercado y pueden quedar vacías.

## Catálogo «Formatos» y confirmaciones (incremento posterior, sin desplegar)

- Catálogo `formats` (tabla `canal_formats`), administrable e importable como los demás (columnas `name`, `active`). Mismos permisos: ADMIN con algún módulo habilitado.
- Cada producto observado lleva un formato: opcional en borrador, obligatorio y activo al enviar. La instantánea guarda identificador y nombre.
- Un borrador conserva un formato desactivado después de elegirlo y lo muestra como «(desactivado)»; no puede elegirse de nuevo ni enviarse con él.
- Las auditorías anteriores muestran «Sin formato». El dashboard no agrupa ni filtra por formato.
- «Formato» no reemplaza a «Presentación» (punto 5): falta que el cliente confirme si son el mismo concepto.
- Guardar y enviar en Canal Moderno y Reposición confirman con un cuadro igual al de Mercado.

Despliegue: 1) respaldo; 2) aplicar `010_canal_formats.sql` como `comercial_owner`; 3) `GRANT SELECT, INSERT, UPDATE ON canal_formats TO comercial_app;` (sin esto fallan los catálogos de Canal Moderno **y de Reposición**); 4) release nuevo y reinicio; 5) cargar al menos un formato antes de que se audite: sin formatos activos no se puede enviar; 6) pedir a los usuarios que recarguen la página. Reversión: volver al release anterior; la tabla puede quedar. El release anterior rechaza editar borradores que ya tengan formato.

## Pendiente y riesgos

- Comparación visual con el Lovable en vivo y aprobación funcional de las fórmulas.
- «Presentación» y su agrupación.
- Reporte y correos programados (fuera de alcance).
- El catálogo de productos es compartido con Mercado: un cambio en un producto lo ve también el otro módulo.
- Sala = cadena + municipio: una sala solo puede existir en un municipio.
