# COM-02 — Diseño funcional transversal e integración de módulos
**Proyecto:** Vinto Comercial · **Versión:** 0.1 · **Fecha:** 15-12-2026  
**Estado:** DISEÑO LISTO PARA REVISIÓN FUNCIONAL; no constituye implementación, aprobación de reglas ni despliegue.  
**Fuentes inspeccionadas:** tableros Monday 18422126474, 18437132113, 18436757154 y 18437148830, archivos de los tres repositorios Lovable, reunión del 10/12/2026 e hitos COM-01/01A/01B reportados por el operador.  
**Restricción:** `Vinto_Comercial` es público; no incluir datos de personas, contenidos de auditorías, fotos ni configuraciones sensibles.

## 1. Principios funcionales
1. **Una puerta de entrada, tres módulos**: Mercado, Auditoría Canal Moderno y Reposición Canal Moderno. Usuarios/sesiones compartidos; permisos, formularios y registros por módulo.
2. **Conservar UX existente** de Lovable en cuanto sea posible; no reemplazar pantallas de golpe ni perder funcionalidad de indicadores.
3. **Datos reales en backend**. Mercado usa `demo-audits.ts` y `demo-catalogs.ts`, Canal Moderno `auditoriasService.ts` persiste solamente en memoria, Reposición `store.ts` usa localStorage. Ninguno constituye repositorio central multiusuario.
4. **Monday es fuente histórica inicial**, con padre/subitems y evidencias; no escribir a Monday ni activar sincronización bidireccional en esta fase.
5. **No vincular registros operativos entre los módulos por defecto**. Solo compartir identidades y catálogos estandarizados; relaciones entre auditorías futuras requerirían regla de negocio autorizada.
6. Los 31 ítems del catálogo inventario Monday no reemplazan las extensas listas de productos propios/competidores en los tableros de auditoría. No equiparar por similitud de nombre.
7. Diseño y pruebas documentales solamente; sin cambios en VPS, DNS, Monday, fuentes Lovable ni bases.

## 2. Navegación objetivo
```
/login
/inicio
/mercado/nueva, /mercado/mis-registros, /mercado/consulta, /mercado/dashboard
/canal-moderno/nueva, /canal-moderno/mis-registros, /canal-moderno/consulta, /canal-moderno/dashboard
/reposicion/nueva, /reposicion/mis-registros, /reposicion/seguimiento, /reposicion/resumen, /reposicion/reportes
/administracion/usuarios, /administracion/catalogos, /administracion/permisos
```
La pantalla de inicio muestra solo módulos habilitados. La sesión es global dentro de Comercial, nunca compartida con el sistema industrial. Los menús ocultos NO sustituyen autorización de API y de registros. Redirección de sesión vencida y retorno seguro al módulo. Responsive móvil para captura; escritorio para análisis.

## 3. Matriz preliminar de acceso (pendiente de aprobación de usuarios comerciales)
| Capacidad | Operador / Auditor / Reponedor | Supervisor | Administrador |
|---|---|---|---|
| Ingresar a módulo | Solo módulos asignados | Solo módulos asignados | Según política |
| Crear y guardar borrador | Sí, en módulos habilitados | Propuesta: Sí | Propuesta: Sí |
| Ver registros propios | Sí, ámbito propio | Sí, ámbito asignado | Sí, ámbito autorizado |
| Consultar registros de terceros | No | Sí, territorios/equipos asignados | Sí, dentro de competencia |
| Dashboards | No por defecto | Sí, ámbito asignado | Sí, ámbito autorizado |
| Cambiar gestión de reposición | Pendiente: solo reponedor autorizado o supervisor | Propuesta: Sí | Propuesta: Sí |
| Gestionar catálogos | No | Solo lectura propuesta | Sí, con historial |
| Crear/desactivar usuarios, permisos | No | No | Sí, con bitácora |
| Enviar auditoría cerrada a edición | No | No por defecto | Reapertura excepcional pendiente |
El rol no concede automáticamente acceso a los tres módulos: usar `role + module_assignment + territory_scope`. Actor real viene de sesión, no de selector local ni campo libre. La responsabilidad de auditor/reponedor se debe mapear a identidad y su ámbito; los nombres en dropdown de Monday son referencias históricas, no cuentas creadas automáticamente.

## 4. Elementos transversales
**Identidad**: usuarios propios, estado activo, asignación de módulo, rol, territorios, alta/baja, bitácora. Contraseña segura y recuperación controlada se definen técnicamente en COM-03/04; nunca permitir usuarios demo en producción.

**Ubicaciones**: departamento > provincia > municipio; cadena > sala (municipio y cadena); mercado, cliente, establecimiento y distribuidor son entidades distintas donde corresponde. Mostrar solo combinaciones válidas, preservar nombres originales en histórico.

**Catálogo de productos**: SKU canónico cuando esté validado, fabricante, línea, familia, presentación, marca, `esVinto`, estado y referencias originales (board_id, label, código). Competencia puede carecer de código propio; soportar código nulo e ID interno. Inventario agrega packsPorJaba y parámetros mínimo/máximo por departamento con vigencia; nunca suponer que todo producto auditado tiene parámetro de inventario.

**Evidencia**: archivos con controles de tipo/tamaño, permisos por registro, metadatos y hash. Los vínculos protegidos Monday se migran como binarios si hay autorización; no hacerlos públicos. Borradores pueden conservar archivos pendientes hasta envío.

**Auditoría**: cabecera con fecha operativa de Bolivia, enviadoEn UTC, creadoPor, actualizadoPor, estado, ubicación, notas, adjuntos. Subitems en tabla propia vinculados por ID interno. Conservar ID original de Monday y código visible como referencias no únicas. `borrador` editable; `enviado` inmutable por defecto, correcciones vía flujo autorizado pendiente.

**Formato**: Español, zona horaria America/La_Paz para fechas de operación, timestamps UTC en BD, moneda Bs con decimales; diferenciar `NULL` de `0` en medidas.

## 5. Requisitos exclusivos por módulo
### Mercado
- Fuente Monday 18422126474 (150 padres al último inventario); campos: Supervisor, departamento/provincia/municipio, Cliente, Mercado, Cadena, Distribuidores, observaciones, fotos; subitems: fabricante, línea, producto observado, precio.
- Frontend prototipo: auditoría de establecimientos `Mercado` o `Distribuidor`, captura por producto, precio mayorista/minorista/consumidor opcionales. Los tres precios del prototipo no equivalen necesariamente al único precio por subitem de Monday: **mapear sin inventar valor ni tipo**. Propuesta de modelo flexible por tipo de precio y origen; registrar `sin_tipo` cuando no pueda inferirse.
- Mis auditorías y consulta por fecha, zona, establecimiento, producto, fabricante, línea, auditor; dashboard de cobertura/presencia/precios, fórmulas sujetas a prueba de paridad y aprobación.
- Módulo con mercado/distribuidor, sin imponer cadena/sala donde no aplique.

### Auditoría Canal Moderno
- Fuente Monday 18437132113 (8 padres); cabecera auditor/cadena/sala/ubicación/fotos; subitems fabricante, línea, producto, frentes, precio.
- Frontend `domain/formularioAuditoria.ts`: validación de cadena-sala-municipio, fabricante-línea-producto, frentes entero >=0 (0 es observación explícita), precio opcional >0 hasta 2 decimales, prohibición de producto duplicado dentro de misma auditoría, borrador vs enviada.
- `domain/frentes.ts`: consolidar última observación por (fecha,sala,producto), con desempate por timestamp e ID; omitir producto no equivale a 0. Matriz: suma de frentes por fecha/agrupación, promedio por días con registro (incluye ceros, excluye null). Participación Vinto = frentesVinto / totalFrentes *100, null cuando no hay frentes.
- `domain/precios.ts`: usar último precio válido por (producto,sala) dentro de período y calcular media simple de salas. No sustituir faltantes por cero. Requerir pruebas de regresión con casos de múltiples auditorías del mismo día.

### Reposición Canal Moderno
- Fuente Monday 18436757154 (80 padres) y catálogo 18437148830 (31 productos): reponedor/cadena/sala/ubicación/fotos/observaciones y subitems producto, packs góndola, jabas almacén, precio, estado gestión; relación catálogo y espejos.
- Frontend `lib/types.ts`: estados `PENDIENTE`, `EN_GESTION`, `EN_ESPERA`, `ATENDIDO`, `NO_PROCEDE`, `CLIENTE_NO_REQUIERE`; historial por línea con actor, timestamp, estado anterior y nuevo. No confundir estado de gestión con clasificación de inventario.
- `lib/inventory.ts`: `jabas_gondola = packs_gondola / packs_por_jaba` si divisor positivo; `total = jabas_gondola + jabas_almacen`; parámetros por `producto + departamento`. Sin parámetros => `SIN_PARAMETROS` (no asignar `SUFICIENTE`).
- **Discrepancia bloqueante de fórmula**: Monday define stock crítico `total < mínimo`, frontend `total <= mínimo`. Debe decidirse la igualdad. Propuesta conservadora `<=`, pero NO implementar hasta aprobación. Mantener cálculo sin redondeo intermedio (redondear solo presentación).
- Histórico: valores de packsPorJaba, mínimo y máximo se congelan en línea enviada para que cambios de catálogo no alteren auditorías históricas; nuevo cálculo solo con versión/regla explícita.
- `lib/reports.ts`: frontend actualmente implementa alertas 12:30 y cierre 17:30 Bolivia, con últimas observaciones por sala/producto para cierre. Usuario solicitó **cuatro correos al día**, pero ni horas, tipos ni destinatarios están aprobados; conservar lógica de reportes existente como referencia, NO crear programación ni enviar correos en COM-02.

## 6. Contratos funcionales preliminares (no rutas API definitivas)
- `AuthSession`: userId, roles/asignaciones, scopes; validación servidor.
- `CatalogItem`: id, tipo, nombre, estado, legacyRefs, versión; para producto SKU opcional y tipo propio/competencia.
- `AuditHeader`: id UUID, module, status, businessDate, createdBy, submittedAt, location, establishmentRef, notes, legacyId/legacyCode.
- `AuditLine`: id, auditId, productId, observed values nullable, snapshot of product label/reference at send-time.
- `InventoryLine`: packsGondola, jabasAlmacen, packsPorJaba, min/max, jabasGondola, jabasTotal, estadoInventario, estadoGestion.
- `Evidence`: id, parent, storageKey privado, MIME, bytes, checksum, createdBy.
- `StatusHistory`: observationId, from, to, actorId, time, note.
- `ImportMapping`: boardId, itemId, parentItemId, module, newId, checksum, anomaly and importBatch.
- Reglas comunes: idempotencia en envío/importación, cambios transaccionales, validación en cliente y servidor, paginación/filtrado server-side en históricos grandes; contratos versionados y errores legibles.

## 7. Catálogos: gobierno, equivalencias y migración
1. Extraer todos los valores de dropdown de padres/subitems y elementos del catálogo de 31, conservar origen y fechas.
2. Crear catálogo canónico con nomenclatura comercial y **tabla de alias/equivalencias** con estado `propuesto|validado|rechazado`, aprobador y motivo.
3. Solo fusionar cuando código y características (fabricante/línea/presentación/UM) coincidan o el responsable comercial valide. Normalizar acentos para búsquedas, no para asignar identidades automáticamente.
4. Mantener entidades inactivas para histórico y excluir de nuevas capturas por defecto; no eliminar registros de referencia.
5. Desduplicar cadenas y salas según relación real de ubicación, no por igualdad de texto aislada; en Mercado pueden existir establecimientos sin cadena.
6. Migración histórica en staging: padre/subitems, fotos, IDs de origen, conteos y checksums, anomalías trazables. Registros `ID Padre = 0` recuperables desde el `parent_item_id` real, no inventar vínculos. Decidir quién captura durante la coexistencia para prevenir doble escritura.

## 8. Criterios de aceptación COM-02
- Navegación unificada y matriz de permisos revisadas por comercial y TI.
- Matriz de campos origen Monday versus frontend con reglas de nulos, obligatorios, evidencia y contexto.
- Fórmulas con casos base y de borde aprobados para frentes, precios y stock.
- Tabla de diferencias detectadas y decisiones pendientes (ver anexo).
- La definición de catálogos distingue productos de competencia y catálogo inventario; no mapea 31=productos totales.
- No alterar frontends, VPS, datos de Monday ni activar correos; toda implementación posterior en PRs pequeños.
- Seguridad de COM-01A permanece parcial y bloquea despliegue hasta gates.

## 9. Decisiones abiertas (no asumir consentimiento)
- D01 ¿Quién puede crear, editar, enviar y consultar por cada módulo/territorio?
- D02 ¿Supervisor puede registrar y cambiar estados de reposición? ¿Administrador tiene lectura global por defecto?
- D03 ¿Correcciones de enviados requieren reapertura supervisada, anexos o nueva versión?
- D04 ¿En Reposición `total = mínimo` es crítico (`<=`) o bajo (`<`)?
- D05 ¿La configuración min/max puede variar por departamento y más adelante por cadena/sala? ¿Quién la mantiene?
- D06 ¿Cuáles son los identificadores maestros para SKU propio y cómo identificar productos competencia sin SKU?
- D07 ¿Precios históricos Mercado son de tipo conocido o no se debe interpretar el único precio Monday como mayorista/minorista/consumidor?
- D08 ¿Qué determina fecha de visita distinta a fecha de envío y cuál es regla de duplicados por sala/día?
- D09 ¿El histórico de Monday se importa completo, solo ventana temporal o queda archivado consultable?
- D10 ¿Cómo se realiza el corte de captura desde Monday y qué pasa con registros creados durante la transición?
- D11 ¿Qué paneles/reportes exactos son obligatorios V1? ¿Aprobar semántica de KPIs?
- D12 Correos 4/día: posponer horas, destinatarios, proveedor y disparadores al incremento COM-09.

## 10. Plan de siguientes incrementos
**COM-02A** validación con comercial de reglas D01–D12, muestras de casos frontera y equivalencias.  
**COM-03** esquema físico SQL y contratos API, migración histórica de Monday (dry-run en staging, sin tocar origen), QA de integridad.  
**COM-04** sesión/roles y shell compartido; **COM-05/06/07** backend e integración progresiva por módulo.  
**COM-01A** sigue PARTIAL en paralelo; su seguridad no queda resuelta por este documento.

**Veredicto:** `COM_02_DESIGN=READY_FOR_FUNCTIONAL_REVIEW`; no se declaran decisiones D01–D12 aprobadas.
