# COM-02A — Acta de decisiones funcionales confirmadas

**Fecha de consolidación:** 2026-12-16. **Origen:** cuatro capturas de conversación WhatsApp entregadas por responsable del proyecto, con respuestas de Jesús Figueroa (representante funcional). **Ámbito:** Vinto Comercial; Mercado, Auditoría Canal Moderno y Reposición. **Estatus:** decisiones funcionales confirmadas por interlocutor; pendiente implementación y pruebas.  
**Privacidad:** las capturas originales no se publican en el repositorio público; este documento contiene solo reglas anonimizadas.

## A. Decisiones ya aportadas por el usuario antes de las capturas
- **Inventario:** crítico cuando total de jabas **es menor o igual al mínimo**: `total <= minimo` (frontend Lovable). Mantener reglas de bajo/suficiente ya propuestas, sujetas a pruebas de borde. No tomar la comparación estricta `<` que existe en Monday como regla futura.
- **Productos:** conciliar catálogos de producto propio, competencia e inventario; no fusionar códigos ni nombres solo por semejanza.
- **Histórico Monday:** **NO importar auditorías, observaciones, fotos o historiales operativos a la plataforma final**; usar datos y reglas Monday como referencia para pruebas **en entornos no productivos**, con datos ficticios o controlados. La plataforma se lanza sin registros operativos y crea su historia a partir del primer uso. Evaluar catálogos iniciales sin asumir importación de operaciones.
- **Registro:** Operador, Supervisor y Administrador pueden crear auditorías en módulos habilitados.

## B. Seis decisiones ratificadas por representante funcional vía WhatsApp
| ID | Tema | Decisión confirmada | Consecuencia técnica |
|---|---|---|---|
| D03 | Auditoría enviada | **No se puede modificar**. El borrador es el mecanismo para revisar antes de enviar. No habilitar corrección ni reapertura ordinaria tras envío. | Borrador editable, envío definitivo e inmutabilidad de negocio; eventuales rectificaciones futuras requerirían proceso nuevo autorizado. |
| D01/D02 | Visibilidad Supervisor/Administrador | **Supervisor puede consultar todos los territorios** y filtrar por ubicación; Administrador también puede consultar globalmente. | No restringir supervisión por territorio en consultas/dashboards; mantener autorización por módulo/rol. |
| D02/DG | Cambio de estados de Reposición | **Solo Supervisor y Administrador**. El Reponedor únicamente registra. | Endpoint de cambios de estado protegido; bitácora de usuario, fecha, estado anterior/nuevo y motivo si aplica. |
| D05 | Parámetros de inventario | **Mínimos y máximos diferenciados por departamento** por su dinámica comercial. | Parametrizar por producto + departamento, con vigencia e historial, manteniendo snapshot en la observación. |
| D08 | Fechas anteriores | **Se permite registrar auditorías de fechas anteriores**; conservar **fecha real de envío y auditor**. | Separar fecha declarada de visita, timestamp real del servidor y usuario autenticado. No permitir cambiar la fecha/hora real de envío desde cliente. |
| D-CAT | Administración de catálogos | **Solo Administrador** da de alta/actualiza productos, establecimientos, cadenas y salas. Si un supervisor requiere esa función, asignar formalmente perfil Administrador. | RBAC: supervisor no edita catálogos; control y auditoría de cambios administrativos. |

## C. Matriz de roles revisada
| Operación | Operador / Reponedor | Supervisor | Administrador |
|---|---|---|---|
| Registrar auditorías en módulos habilitados | Sí | Sí | Sí |
| Guardar y editar borradores propios | Sí | Sí | Sí |
| Enviar auditoría | Sí | Sí | Sí |
| Editar auditoría enviada | No | No | No |
| Ver auditorías propias | Sí | Sí | Sí |
| Consultar auditorías de todos los territorios | No por defecto | Sí, de módulos habilitados | Sí |
| Dashboard de módulos habilitados | No por defecto | Sí, todos los territorios | Sí |
| Cambiar estado de gestión en Reposición | No | Sí | Sí |
| Crear/editar catálogos | No | No | Sí |
| Crear usuarios/asignar roles | No | No | Sí |

Notas: los roles no conceden acceso automáticamente a un módulo no habilitado. Para operador/reponedor, acceso a registros distintos de los propios sigue por política de módulos (diseño por defecto: solo propios). No confundir `enviada` (auditoría inmutable) con `estadoGestion` de líneas de reposición: los cambios permitidos por supervisor/admin se registran como eventos aparte, **sin reescribir datos capturados**.

## D. Reglas de aceptación derivadas
- **AT-01** Guardar borrador, revisarlo y enviarlo; tras enviar, modificación de campos de visita/productos/adjuntos rechazada a todos los perfiles.
- **AT-02** Supervisor ve todo el territorio dentro del módulo habilitado, aplica filtros por departamento/provincia/municipio.
- **AT-03** Reponedor no puede cambiar estados de atención, aunque intente llamar a la API directamente; supervisor y administrador sí y queda historial.
- **AT-04** Stock igual a mínimo resulta **CRITICO**; stock por encima de mínimo y hasta punto medio resulta **BAJO**; sin parámetros resulta **SIN_PARAMETROS**.
- **AT-05** Parámetros mínimo/máximo pueden diferir para el mismo SKU entre departamentos y se reflejan según ubicación de la auditoría.
- **AT-06** Registro con fecha de visita anterior guarda separadamente timestamp real del servidor y actor autenticado.
- **AT-07** Supervisor no puede crear catálogo; administrador sí, con registro de cambios.
- **AT-08** Producción inicia sin registros operativos de Monday; ambiente de pruebas usa datos de referencia sin contaminar producción.

## E. Diferencias respecto al diseño anterior
- Sustituir sugerencia de corrección supervisada por **inmutabilidad completa de auditoría enviada**.
- Sustituir supervisor territorial por **consulta global con filtros** (siempre limitado a módulos autorizados).
- Quitar permisos de modificación de gestión a Reponedor.
- Eliminar del alcance COM-03 el ETL/migración histórica de auditorías y fotos de Monday; mantener solo pruebas y preparación de catálogos maestros.
- No habilitar correos: se define después, en COM-09.

## F. Precisiones de implementación que no reabren las decisiones
1. Cómo proceder si un auditor detecta error después del envío: por ahora no hay mecanismo de modificación; un procedimiento excepcional de anulación/nueva auditoría debe definirse solamente si el negocio lo solicita (no bloquear la regla acordada).
2. Definir quién administra permisos de módulo y cómo manejar operadores reasignados; el administrador es el candidato técnico por defecto.
3. Definir campos obligatorios, validaciones específicas y nombres canónicos de catálogo por cada formulario, siguiendo UX Lovable y con validación de frontend/backend.
4. Para el stock, confirmar cómo se comportan productos con parámetros faltantes y vigencia de mínimos/máximos; la regla de igualdad ya está resuelta.
5. Controlar que datos sintéticos de Monday/Lovable no aparezcan como auditorías reales en producción.

**Veredicto funcional:** `COM_02A_DECISIONS=CONFIRMED`. La fase de diseño está lista para la siguiente especificación técnica COM-03; **no significa que exista implementación ni autorización de despliegue**. COM-01A sigue PARTIAL.
