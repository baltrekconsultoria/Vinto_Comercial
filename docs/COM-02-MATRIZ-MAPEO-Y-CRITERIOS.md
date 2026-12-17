# COM-02 — Matriz de mapeo, riesgos y casos de aceptación
**Alcance:** anexo de diseño; datos de Monday NO copiados, sin información sensible.

## A. Mapeo por grupo de campo
| Entidad / campo | Mercado Monday | Canal Monday | Reposición Monday | Modelo propuesto | Acción |
|---|---|---|---|---|---|
| Encabezado | Elemento padre | Elemento padre | Elemento padre | Cabecera independiente por módulo | Conservar ID/board original |
| Detalle | Subitem | Subitem | Subitem | Fila con FK al padre interno | Verificar parentesco real |
| Fecha | Date | Date | Date | Fecha operativa + enviadoEn UTC | Mantener origen y zona Bolivia |
| Responsable | Supervisor (dropdown) | Auditor (dropdown) | Reponedor (dropdown) | Actor autenticado + responsable histórico separado | Nunca dar login automáticamente |
| Ubicación | Departamento/Provincia/Municipio/Mercado | Departamento/Provincia/Municipio/Cadena/Sala | Departamento/Provincia/Municipio/Cadena/Sala | Ubicaciones canónicas + relaciones por módulo | Validación jerárquica |
| Empresa/cliente | Cliente, cadena, distribuidores | Cadena | Cadena | Establecimiento o cadena según caso | No mezclar semánticas |
| Producto | Fabricante/Línea/Producto | Fabricante/Línea/Producto | Producto con catálogo relacional | Producto canónico y alias original | Duplicados manuales |
| Precio | Precio en subitem Monday; frontend propone 3 clases | Precio consumo final | Precio consumo final | Campos precio nullable y tipo cuando conocido | No inferir precio |
| Frentes | No aplica | Número de frentes | No aplica | Int >= 0 explícito | Omitido != cero |
| Inventario | No aplica | No aplica | Packs góndola, jabas almacén, estado y catálogo | Snapshot y historial | Regla umbral pendiente |
| Evidencia | Archivos protegidos | Archivos protegidos | Archivos protegidos | Almacén privado con checksum | Validar descarga/exportación |
| Código visible | AUD de 4 cifras | AUD de 4 cifras | AUD de 4 cifras | Secuencia nueva por módulo + original | No usar legacy como PK |
| Estado | Formularios y auditorías | Borrador/Enviada en frontend | Seis estados de gestión por línea | Estado auditoría separado de gestión y stock | No colapsar |

## B. Casos obligatorios (especificaciones de prueba, no pruebas ejecutadas)
| ID | Escenario | Resultado esperado |
|---|---|---|
| T01 | Operador sin asignación intenta acceder a otro módulo | API 403 y menú ausente |
| T02 | Supervisor de un territorio consulta otro no asignado | API 403/no revela datos |
| T03 | Auditoría en borrador con campos incompletos | Guarda si no tiene formatos inválidos; no se envía |
| T04 | Auditoría enviada intenta edición normal | Rechazada/solo lectura; requiere política D03 |
| T05 | Provincia/municipio no pertenece a jerarquía seleccionada | Error con validación servidor |
| T06 | Producto duplicado en una auditoría Canal | Error, no permite envío |
| T07 | Frentes en blanco vs frentes 0 | Blank=null; 0 cuenta como observación |
| T08 | Dos envíos mismo día/sala/producto con diferentes frentes | Último gana por timestamp/ID |
| T09 | Auditoría posterior omite producto anteriormente observado | No convierte frentes a 0 |
| T10 | Precio nulo en Canal | No participa en promedio; cero tampoco |
| T11 | 2 salas con últimos precios 10 y 20 | Promedio 15 Bs |
| T12 | Reposición con packs 8, divisor 4 y jabas almacén 3 | Gondola 2; total 5 sin redondeo previo |
| T13 | Reposición sin parámetro producto/departamento | SIN_PARAMETROS; no SUFICIENTE |
| T14 | Total stock igual al mínimo | Resultado bloqueado hasta D04, test parametrizable |
| T15 | Cambio del catálogo después del envío | Histórico preserva snapshot original |
| T16 | Cambio de estado de gestión | Bitácora con anterior/nuevo, actor y fecha |
| T17 | Subitem legacy con columna ID Padre=0 y parent_item_id válido | Vincular por parent_item_id, registrar anomalía |
| T18 | Producto competencia sin SKU | ID interno y nombre/fabricante; no fabricar código |
| T19 | Código AUD-XXXX repetido en dos tableros | IDs internos distintos, origen conservado |
| T20 | Intento de leer evidencia sin permiso | Denegación backend, sin enlace permanente |
| T21 | Histórico de Mercado con único campo precio | Sin reclasificar automáticamente a mayorista/minorista/final |
| T22 | 2 reportes ya definidos por frontend vs 4 correos requeridos | Ningún envío programado; COM-09 diseña cadencia |
| T23 | Usuario desactivado con sesión vigente | Sesión revocada/control aplicada server-side |
| T24 | Reejecución de importación de mismo subitem | Idempotente; sin duplicados |

## C. Prioridad funcional recomendada
P0: roles y alcances, catálogo/alias, regla stock igualdad, precio legacy, carga histórica sin duplicados.
P1: identidad visual compartida, dashboards coherentes, gestión de adjuntos, bitácora.
P2: refinamientos cosméticos, capacidades adicionales y cuatro correos (COM-09).

## D. Compromiso
No tomar decisiones D01-D12 en nombre de Comercial. Validar D04 especialmente antes de migrar reglas de stock al backend. No fusionar ningún código ni publicar servicios durante COM-02.
