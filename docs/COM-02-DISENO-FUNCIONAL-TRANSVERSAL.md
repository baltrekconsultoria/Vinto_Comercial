# COM-02 — Diseño funcional transversal e integración de módulos

> **Vigencia (consolidación):** actualizado con las decisiones posteriores; ante cualquier diferencia prevalecen [COM-02A](COM-02A-ACTA-DECISIONES-FUNCIONALES.md), [COM-03](COM-03-MODELO-DATOS-CONTRATOS-BACKEND.md) y [COM-03A](COM-03A-DECISIONES-FUNCIONALES.md).
**Proyecto:** Vinto Comercial · **Versión:** 0.1 · **Fecha:** 15-12-2026  
**Estado:** DISEÑO LISTO PARA REVISIÓN FUNCIONAL; no constituye implementación, aprobación de reglas ni despliegue.  
**Fuentes inspeccionadas:** tableros Monday 18422126474, 18437132113, 18436757154 y 18437148830, archivos de los tres repositorios Lovable, reunión del 10/12/2026 e hitos COM-01/01A/01B reportados por el operador.  
**Restricción:** `Vinto_Comercial` es público; no incluir datos de personas, contenidos de auditorías, fotos ni configuraciones sensibles.

## 1. Principios funcionales
1. **Una puerta de entrada, tres módulos**: Mercado, Auditoría Canal Moderno y Reposición Canal Moderno. Usuarios/sesiones compartidos; permisos, formularios y registros por módulo.
2. **Conservar UX existente** de Lovable en cuanto sea posible; no reemplazar pantallas de golpe ni perder funcionalidad de indicadores.
3. **Datos reales en backend**. Mercado usa `demo-audits.ts` y `demo-catalogs.ts`, Canal Moderno `auditoriasService.ts` persiste solamente en memoria, Reposición `store.ts` usa localStorage. Ninguno constituye repositorio central multiusuario.
4. **Monday es solo referencia de reglas y pruebas fuera de producción**; no se importa histórico operativo, no se escribe en Monday ni se sincroniza.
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

## 3. Matriz de acceso (según COM-02A)
| Capacidad | Operador / Reponedor | Supervisor | Administrador |
|---|---|---|---|
| Ingresar a módulo | Solo módulos habilitados | Solo módulos habilitados | Solo módulos habilitados |
| Crear, guardar y enviar borradores propios | Sí | Sí | Sí |
| Ver registros propios | Sí | Sí | Sí |
| Consultar registros de terceros (incluidos borradores, sin editarlos) | No | Sí, todos los territorios | Sí, todos los territorios |
| Dashboards | No | Sí | Sí |
| Cambiar gestión de reposición | No | Sí | Sí |
| Gestionar catálogos | No | No | Sí, con historial |
| Crear/desactivar usuarios, permisos | No | No | Sí, con bitácora |
| Editar o reabrir una auditoría enviada | No | No | No |
El rol no concede acceso automático a los módulos: se usa rol + módulo habilitado. El actor procede de la sesión, no de un selector ni de un campo libre.

## 4. Elementos transversales
**Identidad**: usuarios propios, estado activo, módulos, rol, alta/baja y bitácora. Contraseña segura y recuperación controlada; nunca usuarios demo en producción.

**Ubicaciones**: departamento > provincia > municipio; cadena > sala (municipio y cadena); mercado, cliente, establecimiento y distribuidor son entidades distintas donde corresponde. Mostrar solo combinaciones válidas, preservar nombres originales en histórico.

**Catálogo de productos**: SKU canónico cuando esté validado, fabricante, línea, familia, presentación, marca, `esVinto`, estado y referencias originales (board_id, label, código). Competencia puede carecer de código propio; soportar código nulo e ID interno. Inventario agrega packsPorJaba y parámetros mínimo/máximo por departamento con vigencia; nunca suponer que todo producto auditado tiene parámetro de inventario.

**Evidencia**: fotografías opcionales, con controles de tipo/tamaño, permisos por registro, metadatos y hash. Sin enlaces públicos. Los borradores pueden conservar adjuntos hasta el envío.

**Auditoría**: cabecera con fecha de visita de Bolivia, envío en UTC, autor, estado, ubicación, notas y adjuntos opcionales; detalle en tabla propia. `borrador` editable por su autor; `enviado` inmutable, sin reapertura.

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
- **Umbral decidido (COM-02A)**: total <= mínimo es CRÍTICO (no se adopta el `<` estricto de Monday). Sin redondeo intermedio.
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
- `CatalogReference`: origen, código, etiqueta, entidad y estado de validación (solo catálogos).
- Reglas comunes: idempotencia en envío e importación de catálogos, cambios transaccionales, validación en cliente y servidor, paginación en servidor y errores legibles.

## 7. Catálogos: gobierno, equivalencias y migración
1. Preparar los catálogos iniciales a partir de fuentes aprobadas, conservando su origen.
2. Crear catálogo canónico con nomenclatura comercial y **tabla de alias/equivalencias** con estado `propuesto|validado|rechazado`, aprobador y motivo.
3. Solo fusionar cuando código y características (fabricante/línea/presentación/UM) coincidan o el responsable comercial valide. Normalizar acentos para búsquedas, no para asignar identidades automáticamente.
4. Mantener entidades inactivas para histórico y excluir de nuevas capturas por defecto; no eliminar registros de referencia.
5. Desduplicar cadenas y salas según relación real de ubicación, no por igualdad de texto aislada; en Mercado pueden existir establecimientos sin cadena.
6. No hay migración histórica de auditorías, fotos ni estados.

## 8. Criterios de aceptación COM-02
- Navegación unificada y matriz de permisos revisadas por comercial y TI.
- Matriz de campos origen Monday versus frontend con reglas de nulos, obligatorios, evidencia y contexto.
- Fórmulas con casos base y de borde aprobados para frentes, precios y stock.
- Tabla de diferencias detectadas y decisiones pendientes (ver anexo).
- La definición de catálogos distingue productos de competencia y catálogo inventario; no mapea 31=productos totales.
- No alterar frontends, VPS, datos de Monday ni activar correos; toda implementación posterior en PRs pequeños.
- Seguridad de COM-01A permanece parcial y bloquea despliegue hasta gates.

## 9. Decisiones (estado actualizado)
- D01/D02 resueltas (COM-02A): ver matriz de la sección 3.
- D03 resuelta: lo enviado no se modifica ni se reabre.
- D04 resuelta: total <= mínimo es CRÍTICO.
- D05 resuelta: mínimos y máximos por producto y departamento; el Administrador gestiona catálogos.
- D06 abierta: identificadores maestros de SKU propio y de competencia.
- D07 sin efecto para histórico (no se importa).
- D08 resuelta en parte: se admiten visitas anteriores con fecha real de envío del servidor; la regla de duplicados por sala/día sigue abierta.
- D09 resuelta: no se importa histórico operativo.
- D10 abierta: corte de captura desde Monday.
- D11 abierta: paneles y reportes obligatorios V1.
- D12 Correos 4/día: posponer horas, destinatarios, proveedor y disparadores al incremento COM-09.

## 10. Plan de siguientes incrementos
**COM-02A** y **COM-03/03A** registran las decisiones y el modelo de datos; sin migración histórica.
**COM-04** sesión/roles y shell compartido; **COM-05/06/07** backend e integración progresiva por módulo.  
**COM-01A** sigue PARTIAL en paralelo; su seguridad no queda resuelta por este documento.

**Veredicto original:** `COM_02_DESIGN=READY_FOR_FUNCTIONAL_REVIEW`. Las decisiones posteriores constan en COM-02A y COM-03A.
