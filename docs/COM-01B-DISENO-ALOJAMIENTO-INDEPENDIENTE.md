# COM-01B — Diseño técnico de alojamiento independiente de Vinto Comercial

> **Vigencia (consolidación):** diseño preliminar de alojamiento. Se retiraron detalles de infraestructura y las propuestas de importar histórico; ante cualquier diferencia prevalecen [COM-02A](COM-02A-ACTA-DECISIONES-FUNCIONALES.md), [COM-03](COM-03-MODELO-DATOS-CONTRATOS-BACKEND.md) y [COM-03A](COM-03A-DECISIONES-FUNCIONALES.md).
**Versión:** propuesta 0.1 · **Fecha:** 2026-12-15 · **Estado:** DISEÑO PRELIMINAR (sin aprobación de despliegue)  
**Repositorio de consolidación:** `baltrekconsultoria/Vinto_Comercial`  
**Alcance de este incremento:** solo diseño y documentación. Cero comandos en VPS, cambios de DNS/proxy, migraciones, CI, backups o instalaciones.

## 0. Base factual y límites de evidencia
- Confirmado por revisión previa GitHub: tres frontends Lovable basados en React 19, TypeScript, TanStack Start, Vite y Tailwind. Mercado: `src/lib/demo-*`; Canal moderno: `src/domain` y `src/services`; Reposición: `src/lib/store.ts` (localStorage), `inventory.ts`, `email-templates.ts`.
- Confirmado por Monday: 3 tableros operativos (cabecera/subelementos) y un catálogo de inventario separado; reposición referencia el catálogo.
- COM-01A permanece **PARTIAL**: quedan controles de exposición de red, separación de privilegios, acceso administrativo y respaldo/recuperación por verificar. El detalle se gestiona por canal privado y no se publica aquí.
- El repositorio Vinto_Comercial figura PUBLICO; por tanto este documento es deliberadamente abstracto y no contiene IP, hosts reales, puertos internos específicos, usuarios reales, secretos, paths productivos, configuraciones particulares o diagramas de red explotables.

## 1. Decisiones de arquitectura (propuestas sujetas a gate)
| ID | Decisión | Justificación | Dependencia |
|---|---|---|---|
| ADR-01 | **Una aplicación comercial con tres módulos**, login común y backend modular (monolito modular inicial) | Evita triplicar auth, CI/CD, código de catálogos, sesiones y bases. | Validar contratos de los tres frontends. |
| ADR-02 | **Nginx existente** como único reverse proxy público | Ya está operativo; no añadir Caddy en paralelo ni competir por 80/443. | Confirmar virtual host/DNS/certificado con operador. |
| ADR-03 | **Servicio comercial aislado**, bajo cuenta de servicio sin privilegios administrativos y proceso/contenedor no privilegiado | Separación respecto del sistema industrial. | Diseño de orquestación y acceso por TI; sin tocar la cuenta industrial existente. |
| ADR-04 | **PostgreSQL comercial segregado** mediante base exclusiva, rol de mínimos privilegios y migrador distinto | Evita mezcla con MVP industrial; es separación lógica, NO aislamiento de instancia/host. | Verificar perímetro de PostgreSQL y modelo de operación antes de conectar. |
| ADR-05 | **Almacenamiento privado de adjuntos** con referencias y checksum en BD; streaming autenticado | Las fotografías no deben ser públicas. | Elegir volumen privado o almacén de objetos y definir retención. |
| ADR-06 | **Sesiones verificadas en servidor + RBAC** por rol y módulo | La selección de perfiles demo no es control de seguridad. Supervisor y Administrador consultan todos los territorios de sus módulos. | COM-02A/COM-03. |
| ADR-07 | **Sin integración con Monday ni importación de histórico operativo** | La plataforma inicia sin auditorías, fotos ni estados de Monday. | Aprobar catálogos iniciales por separado. |
| ADR-08 | **Correos 4/día fuera de COM-01B**; diseñar cola/canal posteriormente | Pedido explícito del usuario. | COM-09. |

## 2. Diagrama lógico (no topología física)
```mermaid
flowchart TB
    U[Usuarios comerciales / navegador] --> TLS[HTTPS + Nginx existente]
    TLS --> APP[Servicio Vinto Comercial / sin privilegios]
    APP --> AUTH[Autenticación / sesiones / RBAC]
    APP --> M1[Auditoría Mercado]
    APP --> M2[Auditoría Canal Moderno]
    APP --> M3[Reposición Canal Moderno]
    M1 --> API[Servicios de dominio y validaciones]
    M2 --> API
    M3 --> API
    API --> DB[(BD comercial exclusiva)]
    API --> FS[(Archivos privados)]
    INDUSTRY[Sistema industrial existente] -.- SEP[Sin credenciales, datos ni procesos compartidos]
    SEP -.- APP
```
Una sola puerta HTTPS no significa compartir auth ni datos con el MVP industrial. La separación es por hostname (por definir), servicio, credenciales, base, archivos, pipeline, observabilidad y autorización. Se comparte únicamente infraestructura subyacente y, si es necesario, el proceso host de Nginx.

## 3. Propuesta de implementación (sin desplegar)
### 3.1 Plataforma frontend y API
- Mantener el stack React/TypeScript/TanStack Start; integrar los tres prototipos a un árbol de rutas único con namespaces, p. ej. `/mercado/*`, `/canal-moderno/*`, `/reposicion/*`, además de `/login`, `/inicio`, `/administracion/*`.
- Implementar una **capa de servicios backend compartida**, con módulos de dominio separados y acceso transaccional a PostgreSQL desde runtime servidor. Las rutas/funciones de servidor verifican permisos; nunca confiar en ocultar botones frontend.
- Antes de extraer componentes: comparar dependencias, rutas, proveedores React, estilos globales, design tokens, tipos, cálculos y almacenamiento local. No fusionar carpetas `src` por copia ciega.
- Contratos API versionados y validados (Zod); validación también en base de datos y pruebas de paridad para fórmulas.
- Contemplar ejecución server-side Node compatible con TanStack Start, sin asumir que un build estático es suficiente.

### 3.2 Control de acceso
- Login por usuario/contraseña con hash de contraseña Argon2id (parámetros revisados al implementar), cookies de sesión HttpOnly + Secure + SameSite y rotación/invalidez de sesión; CSRF donde aplique, rate limiting, recuperación segura y bitácora.
- Perfiles iniciales Operador, Supervisor y Administrador; permisos por módulo. Sin restricción territorial para supervisión.
- Evitar usuarios compartidos; deshabilitar por defecto cuentas sin asignación explícita y no reutilizar identidades ni sesiones del MVP industrial.
- Acceso a fotos por API tras autorización; no almacenar URLs públicas permanentes.

### 3.3 Esquema de datos (borrador conceptual)
- `core`: usuarios, sesiones, roles, permisos, asignaciones por módulo, auditoría de cambios.
- `catalogo`: regiones/departamentos/provincias/municipios, cadenas/salas/establecimientos/mercados, fabricantes/líneas/familias/productos/SKU, equivalencias de nombres y códigos externos.
- `mercado`: auditorías (cabecera), observaciones de productos/precios, evidencias.
- `canal`: auditorías, observaciones de frentes, precios, evidencias.
- `reposicion`: auditorías, líneas de producto, cantidades/estados, parámetros mínimos/máximos (contexto territorial), cambios e historial de gestión.
- `catalogo_referencia`: equivalencias validadas de nombres y códigos externos (solo catálogos).
- Pueden implementarse como esquemas dentro de **una BD comercial** con cuentas técnicas diferenciadas; la estrategia definitiva de DDL corresponde a COM-03.
- Identificador interno estable UUID y código comercial visible con secuencia propia por módulo.
- Usar números decimales exactos para cantidades/precios cuando corresponda; zona horaria funcional `America/La_Paz`, almacenar timestamps UTC y presentar bolivianos (Bs) y formato local.

### 3.4 Reglas de negocio y calidad
- Mercado: mantener separación de precios mayorista/minorista/consumidor cuando existan; faltantes son NULL, no cero.
- Canal moderno: preservar matriz de frentes, participación, precios y filtros; comparar resultados frente al frontend y registros de Monday.
- Reposición: preservar packs por jaba, jabas góndola, almacén, total, umbrales y gestión; **total <= mínimo es CRÍTICO**, con parámetros por producto y departamento vigentes en la fecha de visita y congelados al enviar.
- Generar tabla de equivalencias de SKUs y cadenas, no fusionar etiquetas por similitud no aprobada.

## 4. Aislamiento de VPS y red: requisitos
1. Usar el Nginx existente como reverse proxy; nuevo nombre DNS diferente al industrial, ruta de salud propia, TLS gestionado por el método ya operante. No se elige aún hostname.
2. Instancia de app comercial como contenedor/proceso no privilegiado, rootfs de solo lectura si compatible, capacidades Linux reducidas, `no-new-privileges`, recursos CPU/RAM/PIDs acotados, `restart` bajo política y healthchecks.
3. NO montar socket Docker, carpetas sensibles del host ni llaves SSH; no añadir servicio comercial a grupo Docker ni utilizar credenciales industriales.
4. Publicar app solamente en loopback o red interna accesible desde Nginx; sin puerto directo de aplicación/BD expuesto públicamente.
5. Conexiones PostgreSQL TLS/autenticación según topología real; rol app solo DML autorizado en BD comercial, rol migrador separado y revocable. Revisar si exposición perimetral actual requiere un proyecto de remediación antes del despliegue.
6. Red comercial separada de redes internas industriales cuando técnicamente viable, con reglas explícitas de comunicación. No asumir que redes Docker constituyen frontera de seguridad suficiente con daemon privilegiado.
7. Archivos fuera de assets públicos, con límites de tamaño/tipo, verificación MIME/contenido, gestión de acceso y política de retención; revisar antivirus según amenaza y disponibilidad.
8. Límites de almacenamiento y logs, rotación y monitorización, para evitar saturar el disco compartido.
9. Mantener `staging` aislado de producción lógica, sin datos reales por defecto; establecer compuerta de promoción.

## 5. Desarrollo, pruebas y despliegue futuros
- GitHub `Vinto_Comercial` se convertirá en repositorio de código consolidado (preferiblemente privado antes de incorporar material sensible); orígenes Lovable se mantienen congelables/versionados como referencias de UX. Registrar SHAs de importación.
- Estructura sugerida: `apps/web` (TanStack Start), `packages/domain`, `packages/ui`, `packages/contracts`, `packages/db`, `infra`, `docs`, `tests`. Se puede simplificar a monorepo de una app si los paquetes agregan complejidad innecesaria.
- CI mínimo: instalaciones reproducibles, typecheck, lint, pruebas unitarias de dominio (frentes, inventario, precios), build SSR, smoke/API, pruebas RBAC y de migrations en BD efímera; escaneo de dependencias/secretos.
- CD futuro: imagen inmutable identificada por SHA, revisión de permisos de despliegue, staging, checks de salud y rollback a imagen previa; migraciones forward-compatible y versionadas. No escribir secrets en repositorios.
- Todo cambio real a Nginx, Docker, BD, DNS o SSL requiere incremento y aprobación por separado; COM-01B **no** autoriza ninguno.
- Observabilidad: logs de app sin PII, métricas de error y latencia, alertas, trazas/IDs de solicitud y auditoría de eventos sensibles.

## 6. Dimensionamiento (sin cifras prometidas)
- Las mediciones de capacidad se mantienen fuera del repositorio; no constituyen reserva de cuotas ni SLA.
- Antes de instalar: medir disco libre, volúmenes, I/O y concurrencia comercial estimada, adjuntos diarios, picos del sistema industrial, límites de Docker y capacidad de PostgreSQL. Dimensionar usando escenario piloto, crecimiento y margen de seguridad.
- Preferir una única app Node/API comercial al comienzo; evita tres contenedores frontend+backend y reduce coste operativo. Separar servicios solo si pruebas de carga y organización lo justifican.

## 7. Bloqueos y gates antes del primer despliegue
**G0 — Seguridad actual:** TI cierra los pendientes de COM-01A (red, privilegios, acceso administrativo) por canal privado antes de cualquier despliegue.
**G1 — Separación:** identidad de servicio sin privilegios, BD/rol exclusivos, red/puertos delimitados y archivos privados. Evidencia de que no se toca la instalación industrial.
**G2 — Protección de datos:** acordar con TI política de recuperación y continuidad. **No crear backups por este incremento**, pero ausencia de recuperación documentada es riesgo de aceptación explícita antes de alojar datos reales.
**G3 — Capacidad y TLS:** margen de disco/I/O, DNS propio, SSL, health y rollback, compatibilidad de runtime SSR.
**G4 — Funcional:** catálogos iniciales validados, paridad de cálculos comprobada y roles aprobados.
**G5 — Pruebas:** CI verde, pruebas de sesión/RBAC/API, no regresiones en industrial, validación en móvil, plan de reversión.

## 8. Siguiente incremento sugerido
COM-02, COM-02A y COM-03/03A ya cubren roles, contratos y modelo de datos. En paralelo TI debe cerrar G0 por canal privado.

## 9. Veredicto
`COM_01B_DESIGN=READY_FOR_REVIEW`. Arquitectura propuesta, no aprobada para infraestructura ni producción. No se ejecutó código ni se creó/restauró backup. `COM_01A=PARTIAL` permanece vigente y **G0 no está cerrado**.
