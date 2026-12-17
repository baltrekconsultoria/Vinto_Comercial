# COM-03A — Decisiones funcionales para implementación

Fecha: 16/12/2026. Fuente: respuestas del responsable del proyecto a las consultas COM-03. Este anexo actualiza las reglas funcionales del diseño COM-03 cuando haya diferencias; la edición del documento principal quedó pendiente. Los casos descritos son criterios propuestos, no pruebas ejecutadas.

## Captura

Se mantienen las reglas actuales de los formularios Lovable para V1. Las fotografías son opcionales en los tres módulos. Se mantienen las reglas anteriores de identidad autenticada y auditorías enviadas inmutables.

- Mercado: ubicación, tipo de establecimiento, establecimiento y al menos un producto; precios opcionales mayores que cero si se informan.
- Canal Moderno: auditor, fecha, ubicación, cadena, sala, al menos un producto y frentes por producto (0 permitido); precio opcional mayor que cero. La identidad del usuario que envía procede de la sesión.
- Reposición: fecha, responsable, ubicación, cadena, sala y al menos un producto; packs y jabas no negativos y obligatorios; precio opcional. Lovable acepta precio cero: mantenerlo siguiendo la aprobación de reglas existentes, salvo aclaración posterior. La sugerencia anterior de exigir mayor que cero no se dio por aprobada.

## Inventario

Se usa el mínimo y máximo vigentes en la fecha de visita, incluso si se envía después. Al enviar se conservan los parámetros utilizados y los registros enviados no se recalculan automáticamente por cambios de catálogo. Si falta mínimo o máximo se permite enviar y se muestra SIN_PARÁMETROS. Con datos y parámetros válidos: total <= mínimo es CRÍTICO; por encima del mínimo y hasta el punto medio inclusive BAJO; superior al punto medio SUFICIENTE. Cantidad ausente no se convierte en cero.

## Gestión de reposición

Cada observación empieza PENDIENTE. Se permiten cambios entre estados, incluidos PENDIENTE a ATENDIDO y ATENDIDO a EN_GESTIÓN. Solo supervisor y administrador cambian gestión y se conserva quién y cuándo, además del estado anterior y nuevo. La obligación de motivo para NO PROCEDE y CLIENTE NO REQUIERE queda **pendiente de confirmación**: la respuesta la presenta como «sujeto a confirmación».

## Borradores y acceso

Cada usuario edita y envía sus propios borradores. Supervisor y administrador pueden consultar borradores de otros usuarios dentro de sus módulos, sin editarlos ni enviarlos. Al retirar el acceso a un usuario se conservan sus borradores y los envíos permanecen visibles a supervisores y administradores habilitados. Cualquier reasignación debe ser una operación explícita y trazable; su procedimiento queda por diseñar.

## Indicadores

Las fórmulas actuales de Lovable se toman como punto de partida y se validarán con ejemplos antes de construir dashboards. Una visita antigua enviada hoy no debe desplazar automáticamente una visita de fecha más reciente. Para precios de Canal, Lovable ordena por fecha de visita y desempata el mismo día por fecha de registro e ID; utiliza el último precio válido por sala y promedio simple de salas.

## Pendientes

1. Confirmar motivo obligatorio para NO PROCEDE y CLIENTE NO REQUIERE.
2. Definir catálogos iniciales, fuentes, responsable y validación de equivalencias; no se importará histórico operativo.
3. Precisar el procedimiento de reasignación de borradores y el tratamiento administrativo de vigencias retroactivas sin alterar registros enviados.
4. Validar fórmulas de cada indicador con ejemplos. Definir detalle de recuperación de cuentas, conservación de datos y adjuntos, límites y análisis de archivos.
5. Aclarar el precio cero de Reposición si se desea apartarse de las reglas actuales de Lovable; la recomendación anterior no fue aceptada expresamente.

Estos puntos no implican habilitar correos, importar historia ni desplegar.