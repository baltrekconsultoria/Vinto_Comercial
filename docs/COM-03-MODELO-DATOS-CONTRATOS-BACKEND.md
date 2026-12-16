# COM-03 — Modelo de datos y contratos del backend

**Estado:** diseño para revisión; sin implementación ni autorización de despliegue. Fecha: 16/12/2026. Documento de trabajo para revisión; repositorio actualmente público.

## Fuentes y precedencia

El [acta COM-02A](https://github.com/baltrekconsultoria/Vinto_Comercial/blob/b61909cbb99e968fcd5d59c410fcb7308e19318f/docs/COM-02A-ACTA-DECISIONES-FUNCIONALES.md) prevalece sobre el [diseño COM-02](https://github.com/baltrekconsultoria/Vinto_Comercial/pull/5) cuando se contradicen. Se contrastaron las seis decisiones del acta con las capturas aportadas. COM-02 y [COM-01B](https://github.com/baltrekconsultoria/Vinto_Comercial/pull/4) son PR abiertos. Las propuestas antiguas sobre migración histórica, reapertura y alcance territorial restringido del supervisor han sido sustituidas.

La plataforma inicia sin auditorías, observaciones, fotos ni estados operativos de Monday. Monday sirve de referencia y pruebas fuera de producción; el eventual catálogo inicial se aprueba aparte. Son tres módulos: Mercado, Auditoría Canal Moderno y Reposición Canal Moderno. Comparten usuarios y catálogos, sin suponer que sus auditorías estén vinculadas.

## Reglas aprobadas

- Operador, supervisor y administrador registran en sus módulos habilitados. Supervisor y administrador consultan todos los territorios dentro de esos módulos.
- Una auditoría enviada no se modifica, ni por administrador. Se usa borrador para revisión previa. No hay reapertura ordinaria.
- Solo supervisor y administrador cambian estados de gestión de reposición; el historial se mantiene aparte de la captura enviada.
- Los mínimos y máximos de inventario se diferencian por producto y departamento; total menor o igual al mínimo es crítico.
- Se admiten visitas de días anteriores; el servidor registra separadamente autor y fecha real de envío.
- Solo administrador gestiona productos, establecimientos, cadenas y salas. No se fusionan productos por simple semejanza de código o nombre.
- Fotografías opcionales en los tres módulos; se mantienen las reglas de envío existentes de Lovable para V1.
- Cada usuario edita y envía sus propios borradores; supervisor y administrador consultan borradores ajenos en módulos habilitados sin modificarlos. Al retirar acceso se conservan borradores y enviados; cualquier reasignación será explícita y trazable.
- Cuatro correos diarios quedan para un incremento posterior.

## Modelo propuesto

```mermaid
erDiagram
  USUARIO ||--o{ PERMISO_MODULO : tiene
  UBICACION ||--o{ ESTABLECIMIENTO : ubica
  CADENA ||--o{ ESTABLECIMIENTO : agrupa
  PRODUCTO ||--o{ PARAMETRO_INVENTARIO : configura
  USUARIO ||--o{ AUDITORIA : crea
  AUDITORIA ||--o{ LINEA_AUDITORIA : contiene
  PRODUCTO ||--o{ LINEA_AUDITORIA : identifica
  AUDITORIA ||--o{ EVIDENCIA : documenta
  LINEA_AUDITORIA ||--o{ EVENTO_GESTION : seguimiento
```

Propuesta dirigida a PostgreSQL: UUID como claves internas; timestamps UTC; fecha de negocio en America/La_Paz; moneda Bs en decimal; cantidades decimales sin redondeo intermedio. NULL significa sin dato, distinto de cero. Las entidades históricas se desactivan en lugar de borrarse; claves foráneas restringen borrado de datos usados.

| Tabla | Campos y restricciones propuestas |
|---|---|
| usuario | id, nombre, login normalizado único, hash de contraseña, rol, activo y fechas. No devolver hash. |
| permiso_modulo | usuario_id, módulo, habilitado; único por usuario y módulo. Acceso denegado por defecto. |
| sesion | id, usuario, hash de token opaco, expiración y revocación. Desactivar usuario invalida sesiones. |
| ubicacion | id, tipo departamento/provincia/municipio, padre, nombre, activo. Validar jerarquía. |
| cadena | id, nombre, activo y versión. |
| establecimiento | id, tipo mercado/distribuidor/sala, nombre, municipio, cadena opcional, activo. Sala requiere cadena; no confundir sala y mercado. |
| fabricante, marca, linea_producto | id, nombre, estado y vínculos validados; sus relaciones se precisan con el catálogo real. |
| producto | id, SKU opcional, fabricante, marca y línea, nombre, presentación, unidad, naturaleza propio/competidor/pendiente, activo y versión. SKU único solo si se valida su ámbito. |
| referencia_catalogo | origen, ámbito, código, etiqueta, entidad y estado propuesto/validado/rechazado, aprobador y fecha. Solo una equivalencia validada puede vincularse a una identidad; no unir automáticamente. |
| parametro_inventario | producto, departamento, packs_por_jaba > 0, mínimo >= 0, máximo >= mínimo, vigencia desde/hasta exclusiva, versión, autor. Sin vigencias solapadas por producto/departamento. Ubicación definitiva de packs_por_jaba pendiente de validar. |
| auditoria | id, módulo, estado BORRADOR/ENVIADA, fecha de visita, establecimiento, ubicación, observaciones, creador, enviado_por, enviado_en, versión. El servidor fija autor y hora reales. Borrador admite campos vacíos; envío exige campos definidos. |
| linea_auditoria | id, auditoría, producto, orden y snapshot del producto al enviar. Producto único por auditoría en Canal Moderno. |
| linea_mercado | línea base y precios mayorista, minorista y consumidor opcionales; no inferir el tipo de precio de Monday. |
| linea_canal | línea base, frentes entero >= 0, precio opcional > 0; frentes obligatorio al enviar y admite 0. |
| linea_reposicion | línea base, packs y jabas obligatorios al enviar y no negativos, precio opcional no negativo según Lovable y snapshots de divisor, mínimo, máximo, versión de parámetro y regla; resultado congelado cuando sea calculable. |
| evento_gestion | línea de reposición, secuencia, estado anterior y nuevo, actor, fecha servidor y motivo; obligatoriedad del motivo pendiente. Solo inserción; UNIQUE(linea, secuencia). |
| evidencia | auditoría, clave privada de objeto, nombre saneado, tipo validado, tamaño, hash, estado de carga y autor. Solo archivos listos se vinculan al enviar. |
| evento_admin | actor, acción, entidad, cambios sin secretos y fecha; append-only. |
| idempotencia | actor, operación, clave, hash de petición, estado, respuesta/referencia y vencimiento; UNIQUE(actor, operación, clave). |

No se copian binarios ni registros históricos de Monday. Los nombres y tipos de campos deben contrastarse con los formularios antes de crear migraciones.

## Captura confirmada para V1

- Mercado: ubicación, tipo de establecimiento, establecimiento y al menos un producto; precios opcionales, mayores que cero si se informan.
- Canal Moderno: auditor, fecha, ubicación, cadena, sala y al menos un producto; fabricante, línea, producto y frentes obligatorios; precio opcional mayor que cero. El actor real procede de la sesión.
- Reposición: fecha, responsable, ubicación, cadena, sala y al menos un producto; packs y jabas obligatorios y no negativos; precio opcional no negativo según Lovable. La propuesta anterior de precio mayor que cero no fue aprobada explícitamente.
- Fotografías opcionales en los tres módulos. Ver [COM-03A](COM-03A-DECISIONES-FUNCIONALES.md).

## Integridad y concurrencia

1. El borrador propio permite campos incompletos con formatos válidos. Una versión más `If-Match` impide sobrescrituras simultáneas; versión antigua devuelve 409.
2. Enviar bloquea la cabecera en una transacción; valida actor, módulo, versión, ubicación, detalles y evidencia; congela nombres y parámetros; fija fecha y autor del servidor; marca enviada y crea el estado inicial de gestión si corresponde. Todo se confirma o revierte junto.
3. Misma clave de idempotencia y contenido devuelve el resultado original; misma clave con contenido diferente devuelve 409. Dos envíos simultáneos no crean duplicados. Duración de idempotencia propuesta: 24 horas, por revisar.
4. API y restricciones de base impiden actualizar o borrar cabecera, detalles, snapshots y vínculos de evidencia enviados. El estado de gestión tiene eventos separados y no modifica la captura. Los privilegios de administración de base requieren controles operativos adicionales.
5. El cambio de gestión requiere rol, módulo y versión vigente; se registra en transacción. Estado inicial PENDIENTE; se admiten cambios entre estados, incluidos PENDIENTE a ATENDIDO y ATENDIDO a EN_GESTION. El motivo obligatorio para NO_PROCEDE y CLIENTE_NO_REQUIERE sigue pendiente de confirmación.
6. Se usa el parámetro vigente en la fecha de visita; el intervalo [desde, hasta) es una propuesta técnica. Los parámetros quedan congelados al enviar y no se recalculan automáticamente. El tratamiento administrativo de cambios retroactivos de vigencia queda pendiente.
7. Archivos privados: validar tipo/tamaño, autorizar carga y descarga y limpiar temporales huérfanos tras plazo definido. No eliminar evidencia asociada a una captura enviada.

## Reglas de cálculo

Reposición: con datos completos y divisor positivo, jabas_góndola = packs_góndola / packs_por_jaba; total = jabas_góndola + jabas_almacén. Total <= mínimo: CRÍTICO. Mínimo < total <= punto medio: BAJO; encima: SUFICIENTE. Si falta mínimo o máximo se permite enviar y se muestra SIN_PARÁMETROS; sin cantidad o divisor: SIN_DATOS y total NULL. Rechazar divisores no positivos al configurar. La precedencia de faltantes simultáneos y la precisión técnica requieren validación.

Canal: última observación enviada por fecha de visita/sala/producto, desempate por fecha de envío e ID; cero cuenta, ausencia no es cero. Participación propia es frentes propios / total; denominador cero produce NULL. Precio: último precio válido por producto y sala en el período y media simple por salas; se ordena por fecha de visita y, a igualdad, por fecha de envío e ID. Las fórmulas Lovable se validarán con ejemplos antes de implementar paneles; una visita más antigua enviada después no desplaza una más reciente.

Índices propuestos: auditoría por módulo/estado/fecha, creador/módulo/fecha y establecimiento/fecha; línea por auditoría/producto; evento por línea/secuencia; parámetros por producto/departamento/vigencia. Validar planes con datos sintéticos.

## Contratos HTTP propuestos

Base `/api/v1`, JSON UTF-8. Fechas ISO; decimales como cadenas; paginación por cursor con límites acotados. Validación de permisos y objeto siempre en servidor. Las rutas son diseño, no servicios existentes.

| Método y ruta | Operación / autorización |
|---|---|
| POST /auth/login | Credenciales; cookie opaca HttpOnly, Secure y SameSite, protección CSRF, límite de intentos y mensajes genéricos. |
| GET /auth/me; POST /auth/logout | Identidad y permisos efectivos; revocación de sesión. |
| GET /catalogs/{tipo} | Lectura autenticada según módulo. |
| POST /catalogs/{tipo}; PATCH /catalogs/{tipo}/{id} | Administrador; control de versión y bitácora. |
| GET /modules/{modulo}/audits | Propias para operador; supervisor/admin ven envíos de todos los territorios en módulos habilitados. Supervisor/admin también consultan borradores ajenos en módulos habilitados; solo el dueño edita y envía. |
| POST /modules/{modulo}/audits | Crea borrador propio con autor determinado por servidor. |
| GET /modules/{modulo}/audits/{id} | Verifica acceso a módulo y registro. |
| PATCH /modules/{modulo}/audits/{id} | Edita borrador propio con If-Match. |
| POST /modules/{modulo}/audits/{id}/submit | Envía con Idempotency-Key e If-Match; operación atómica. |
| POST /modules/{modulo}/audits/{id}/attachments | Carga privada a borrador propio. |
| GET /modules/{modulo}/audits/{id}/attachments/{evidence_id} | Descarga autorizada; enlace temporal si se usa almacenamiento de objetos. |
| GET /modules/reposicion/audits/{id}/lines/{line_id}/management | Consulta historial con acceso al registro. |
| POST /modules/reposicion/audits/{id}/lines/{line_id}/management | Solo supervisor/admin; If-Match e Idempotency-Key. |
| GET /modules/{modulo}/dashboards/{indicador} | Supervisor/admin habilitado; filtros por territorio y período. Indicadores concretos pendientes. |
| GET/POST/PATCH /admin/users y /admin/module-grants | Solo administrador; registrar cambios, no conceder módulos por defecto. |

Errores: 400 formato, 401 autenticación, 403 permisos, 404 recurso no visible, 409 concurrencia/estado/idempotencia, 413 tamaño, 415 tipo, 422 validación funcional, 429 límite, 500 error interno. Cuerpo estándar con code, mensaje, campos y requestId; nunca exponer SQL, tokens o datos ajenos.

Ejemplo sintético de borrador:

```json
{
  "businessDate": "2026-12-14",
  "establishmentId": "11111111-1111-4111-8111-111111111111",
  "lines": [{"productId":"22222222-2222-4222-8222-222222222222", "packsGondola":"8", "jabasAlmacen":"3", "precio":null}]
}
```

Con divisor 4 y mínimo 5, total = 5 y clasificación CRÍTICO. Autor y fecha real de envío provienen del servidor.

## Seguridad y operación

Autorización por módulo y registro en cada petición; UUID no sustituye permisos. Hash de contraseñas con algoritmo y parámetros apropiados, sesiones revocables, TLS, CSRF y control de intentos; recuperación por diseñar. Base, credenciales y almacenamiento separados del sistema industrial; secretos fuera del repositorio. Evitar registrar credenciales y datos sensibles en logs.

COM-01A sigue PARTIAL: antes de producción deben revisarse exposición y controles de red, privilegios de cuentas, SSH y respaldo/recuperación. Este incremento no crea respaldos ni aplica remediaciones. Capacidad disponible no supone aprobación de seguridad.

## Casos de aceptación futuros — no ejecutados

| Caso | Resultado esperado |
|---|---|
| Tres roles registran en módulo habilitado | Crean y envían; sin módulo se deniega. |
| Supervisor consulta otro departamento | Ve envíos de todos los territorios del módulo habilitado. |
| Reponedor modifica gestión mediante API | 403; no se genera evento. |
| Dos supervisores cambian estado a la vez | Una versión obsoleta recibe 409; historial íntegro. |
| Cualquier rol intenta editar envío o evidencia | Rechazo también por protección de base. |
| Dos envíos simultáneos y reintento | Un envío; reintento idéntico devuelve resultado; clave reutilizada con otro contenido recibe 409. |
| Visita de día anterior | Se conservan fecha declarada, autor y hora real del servidor. |
| Parámetros distintos por departamento | Selección correspondiente y snapshot inalterable después de cambios. |
| Stock inferior, igual y superior al mínimo | Inferior e igual CRÍTICO; superior al mínimo y hasta el punto medio BAJO; encima SUFICIENTE. |
| Cero, NULL, divisor cero, sin parámetros | Se distinguen cero y ausencia; no se divide por cero ni se inventa clasificación. |
| Dos capturas del mismo día/sala/producto | Última observación válida con desempate determinista; producto omitido no se vuelve cero. |
| Precios 10 y 20 en dos salas | Media 15; precio ausente excluido. |
| Dos productos similares | Permanecen separados salvo equivalencia validada. |
| Supervisor crea catálogo | 403; administrador autorizado deja bitácora. |
| Ubicación inconsistente o producto duplicado en Canal | Rechazo y transacción revertida. |
| Usuario inactivo o evidencia ajena | Sesión revocada o acceso denegado. |
| Inicio productivo | Cero registros operativos históricos Monday. |
| Fotografía omitida | Permite envío válido en los tres módulos. |
| Visita anterior y cambio de parámetros | Usa los parámetros de fecha de visita; conserva snapshot al cambiar catálogo. |
| Sin mínimo o máximo | Permite enviar con SIN_PARÁMETROS. |
| Estados de gestión | Inicia PENDIENTE; permite PENDIENTE a ATENDIDO y ATENDIDO a EN_GESTION con actor y hora. |
| Borrador de otro usuario | Supervisor y administrador habilitados leen, pero no editan ni envían. |
| Usuario pierde módulo | Borradores conservados; supervisor/admin habilitados mantienen acceso a envíos. |
| Visita antigua enviada después | No desplaza observación de visita más reciente en precios. |

## Pendientes para revisión

1. Confirmar obligatoriedad del motivo para NO_PROCEDE y CLIENTE_NO_REQUIERE.
2. Definir catálogos iniciales, fuentes y responsables de validar equivalencias.
3. Diseñar reasignación explícita y trazable de borradores y tratamiento de correcciones retroactivas de vigencia sin alterar envíos.
4. Validar con ejemplos los indicadores Lovable antes de implementar paneles, precisión y datos faltantes.
5. Precisar recuperación de cuentas, retención de datos/evidencias, cuotas y escaneo de archivos.
6. Resolver PR anteriores y preservar precedencia de COM-02A antes de fusionar documentos. Correos después.

**Resultado: COM_03=DESIGN_FOR_REVIEW.** No se aplicaron migraciones, se crearon APIs ni se desplegó nada.
