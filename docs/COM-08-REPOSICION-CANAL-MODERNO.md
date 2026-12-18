# COM-08 — Reposición Canal Moderno

Estado: **pendiente de revisión; sin desplegar**. Base: `main` en `6576977`. Requiere la migración `009_reposicion.sql` (solo agrega tablas y una secuencia).

## Fuentes

- Reglas aprobadas: COM-02A, COM-03 y COM-03A.
- Frontend de Lovable `reposici-n-canal-moderno` (commit `982a9dd`): se tomaron de `lib/inventory.ts`, `lib/types.ts` y `ControlSeguimiento.tsx` las fórmulas de inventario, los estados de gestión, el historial por línea y las pantallas de registro y seguimiento. Las pantallas se reescribieron en React con los estilos de Comercial (el original usa Tailwind, shadcn y TanStack Router).
- Tablero de Monday de Reposición: solo como referencia, sin importar registros, fotos ni estados.

## Qué incluye

**Registro** (`/modules/reposicion/audits`): fecha, ubicación, cadena, sala (debe pertenecer a la cadena y al municipio), observaciones y productos con packs en góndola, jabas en almacén y precio opcional. Fotos opcionales y saneadas, como en Canal Moderno. Al enviar se asigna el número `REP-0001`, `REP-0002`… (la secuencia puede saltar números si un envío se revierte).

| Regla | Dónde se aplica |
|---|---|
| Borrador puede estar incompleto; lo escrito debe tener formato válido | servidor y pantalla |
| Envío exige fecha, ubicación, cadena, sala y al menos un producto con packs y jabas (0 permitido) | servidor y pantalla |
| Packs y jabas: número no negativo, hasta 2 decimales | servidor y pantalla |
| Precio opcional, no negativo (el cero se acepta, como en Lovable) | servidor y pantalla |
| Producto único por registro; solo productos habilitados para Reposición | servidor y pantalla |
| El responsable es el usuario de la sesión (no se elige de una lista) | servidor |
| Cada usuario edita y envía solo sus borradores; supervisor y administrador los ven sin modificarlos | servidor |
| Enviado inmutable (incluido administrador); envío idempotente | servidor y trigger |

**Cálculo congelado al enviar** (en el servidor, con enteros, sin coma flotante ni redondeo previo):
- jabas en góndola = packs ÷ packs por jaba; total = jabas en góndola + jabas en almacén.
- total ≤ mínimo → **Crítico**; mínimo < total ≤ punto medio (mínimo + máximo) ÷ 2 → **Bajo**; por encima → **Suficiente**; sin mínimo o máximo para el departamento → **Sin parámetros** (nunca Suficiente).
- Se congelan en el registro: packs por jaba, mínimo, máximo, jabas en góndola, total y estado. Cambios posteriores del catálogo no alteran registros enviados.

**Parámetros** (administrador): el producto se habilita para Reposición con su divisor (packs por jaba) y se configuran mínimo y máximo en jabas **por producto y departamento** (una sola configuración vigente; el historial queda en la bitácora de catálogos). Cadenas y salas se comparten con Canal Moderno.

**Control y seguimiento** (supervisor y administrador): lista de registros enviados por fecha (hoy por defecto), departamento, cadena, sala, inventario, gestión y búsqueda; contadores por registro; cambio de gestión por línea o masivo y atómico (todo o nada), con observación. Cada línea empieza en **Pendiente**.

**Gestión:** estados Pendiente, En gestión, En espera, Atendido, No procede y Cliente no requiere; se permiten cambios entre cualquiera de ellos. Solo supervisor y administrador cambian (el operador recibe 403 aunque llame a la API). Cada cambio queda en una bitácora de solo inserción: línea, secuencia, estado anterior y nuevo, usuario, fecha y observación. La gestión nunca modifica el registro enviado ni su estado de inventario. Control de concurrencia: cada cambio indica la secuencia que vio y falla con 409 si otra persona cambió antes.

## Decisiones propias de Comercial

1. **Identidad por identificador**; la línea de gestión es registro + producto.
2. **Packs por jaba** vive en la configuración de Reposición del producto (no en el catálogo compartido), porque solo aplica a este módulo.
3. **Motivo obligatorio** para «No procede» y «Cliente no requiere»: sigue **pendiente de confirmación** (COM-03A), por lo que no se exige.
4. **Precio cero** aceptado como en Lovable, a la espera de aclaración.
5. **Resumen, reportes y correos** (alertas 12:30 y cierre 17:30) quedan fuera: no hay horarios, destinatarios ni plantillas aprobadas. No se programó ni se envía ningún correo.
6. **Seguimiento carga páginas de 100 registros**; los filtros de inventario, gestión y búsqueda se aplican sobre lo cargado (el botón «Cargar más» trae más).
7. No existe el estado «SIN_DATOS» de COM-03: al enviar, packs y jabas son obligatorios y el divisor es siempre positivo.

## Pruebas

| Capa | Resultado |
|---|---|
| Backend con PostgreSQL 17 | 58 de 58 (incluye `reposicion.test.js`, 9 escenarios) |
| Backend con PGlite | 51 y 7 omitidas (concurrencia, requiere PostgreSQL) |
| Frontend | 65 de 65 (`reposicion/domain.test.js`, `Reposicion.test.jsx`) |
| Compilación | correcta |
| Integración HTTP | cuatro escenarios (sesión, Mercado, Canal, Reposición) |
| CI de GitHub | pendiente de ejecutar |

Ejemplos de cálculo comprobados con pruebas (**el representante del cliente debe aprobarlos; no se consideran aprobados**):

| Packs | Jabas alm. | Packs/jaba | Mín / Máx | Góndola | Total | Estado |
|---|---|---|---|---|---|---|
| 8 | 3 | 4 | 2 / 10 | 2 | 5 | Bajo (medio = 6) |
| 12 | 0 | 12 | 1 / 3 | 1 | 1 | Crítico (total = mínimo) |
| 12 | 1 | 12 | 1 / 3 | 1 | 2 | Bajo (total = punto medio) |
| 12 | 1,01 | 12 | 1 / 3 | 1 | 2,01 | Suficiente |
| 10 | 1 | 12 | 1,8 / 6 | 0,8333 | 1,8333 | Bajo (sin redondeo previo) |
| 10,8 | 0 | 6 | 1,8 / 6 | 1,8 | 1,8 | Crítico (igualdad exacta) |
| 5 | 0 | 12 | sin parámetros | — | — | Sin parámetros |

## Revisión visual

WebKit en 1280 y 390 px con datos ficticios: lista, detalle, formulario con cálculo, seguimiento con detalle e historial, y parámetros. Corregidos: encabezados cortados y panel de detalle desbordado en seguimiento. **No se comparó con el Lovable en vivo** (solo código). En celular, las tablas de seguimiento se desplazan horizontalmente dentro de su caja; una versión en tarjetas queda como mejora.

## Despliegue posterior (no realizado)

1. Revisar y fusionar el PR.
2. Respaldo de la base de pruebas y aplicar `009_reposicion.sql` como propietario, con `GRANT SELECT, INSERT, UPDATE, DELETE` a la aplicación sobre las tablas nuevas y `USAGE, SELECT` sobre la secuencia `reposicion_audit_number`. No toca tablas existentes.
3. Release nuevo, cambiar `current` y reiniciar el servicio.
4. Habilitar el módulo `reposicion` a los usuarios de prueba.
5. Carga provisional **solo en prueba**: habilitar los productos con su divisor y cargar mínimos y máximos desde «Parámetros de inventario» (los valores del catálogo de Monday/Lovable requieren validación del cliente).

Reversión: volver `current` al release anterior; las tablas nuevas no afectan a los otros módulos.

## Pendiente y riesgos

- Aprobación de fórmulas por el cliente; comparación visual con el Lovable en vivo.
- Valores reales de packs por jaba, mínimos y máximos por departamento.
- Motivo obligatorio, precio cero, resumen, reportes y correos.
- El catálogo de productos es compartido con Mercado y Canal Moderno.
