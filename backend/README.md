# COM-04A — Políticas de autorización

Implementación inicial de reglas puras y pruebas locales para usuarios activos, roles, módulos, borradores, lectura de envíos y seguimiento de reposición. La fuente funcional es COM-02A y COM-03/03A. Ejecutar con Node 22 o superior: `npm test`.

Este componente no implementa autenticación, sesiones, almacenamiento, endpoints ni interfaz. Por sí solo no protege ningún recurso. Al integrar, el backend debe construir el actor a partir de una sesión verificada y datos actualizados en servidor; jamás confiar en roles, módulos o dueño recibidos del cliente. Las consultas y mutaciones deben filtrar por recurso antes de responder; los controles de concurrencia e inmutabilidad en BD quedan para el backend. No usar como autorización de producción hasta integrar y probar el ciclo completo.

Al retirar acceso a un módulo, sus registros se conservan; un supervisor o administrador con acceso al módulo puede leerlos. Este incremento no modifica datos, no crea usuarios y no despliega. El motivo obligatorio en estados y la reasignación de borradores siguen pendientes.
