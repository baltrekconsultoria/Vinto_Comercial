# AUD-COM-01 — Auditoría inicial de Vinto Comercial

> **Vigencia (consolidación):** auditoría inicial, anterior a las decisiones funcionales. Se corrigieron las referencias a importar histórico de Monday y a alcance territorial; ante cualquier diferencia prevalecen [COM-02A](COM-02A-ACTA-DECISIONES-FUNCIONALES.md), [COM-03](COM-03-MODELO-DATOS-CONTRATOS-BACKEND.md) y [COM-03A](COM-03A-DECISIONES-FUNCIONALES.md).
**Fecha:** 2026-12-15 (Lima)  
**Estado:** PARTIAL — lectura de repositorios y Monday verificada; VPS pendiente de comprobación directa.  
**Alcance:** diagnóstico documental, sin despliegues, migraciones, cambios de Monday ni alteraciones de los tres frontends.

## 1. Objetivo y acuerdos funcionales
Crear una plataforma comercial separada del sistema industrial Vinto, con dominio, autenticación, roles y despliegue propios. Incluir tres módulos independientes: Auditoría de Mercado, Auditoría Canal Moderno y Reposición Canal Moderno. Reutilizar la infraestructura VPS cuando sea técnicamente viable. Aplazar el canal de correo y los cuatro envíos diarios hasta una fase posterior. Referencia de reunión: 10/12/2026, Jesús Figueroa, Alexis y Jorge; el frontend de Lovable estaba concebido como prototipo y la definición del backend corresponde a TI.

Roles previstos: Operador (captura), Supervisor y Administrador (captura y consulta de todos los territorios en sus módulos habilitados); la administración de usuarios, permisos y catálogos es del Administrador.

## 2. Inventario Monday verificado vía MCP (lectura)
| ID | Tablero | Elementos padre | Estructura |
|---|---|---:|---|
| 18422126474 | Auditoria de Mercado Vinto | 150 | Cabecera + subitems; cliente/mercado/distribuidor, ubicación, supervisor y productos/precios/fabricantes |
| 18437132113 | Auditoria Canal Moderno Papelera Vinto | 8 | Cabecera + subitems; auditor, cadenas/salas y frentes/precios/productos |
| 18436757154 | Reposición Canal Moderno | 80 | Cabecera + subitems; reponedor, cadenas/salas y gestión/inventario |
| 18437148830 | Catalogo Inventario de Productos Vinto | 31 | Producto, línea, familia, packs por jaba, stock mínimo/máximo |
Cantidades de padres informadas por Monday; no equivalen al total de detalles ni validan integridad.

Reposición tiene una relación explícita desde subitems hacia el catálogo 18437148830, con columnas espejo y fórmulas; las otras dos auditorías no dependen funcionalmente de ese tablero. Los catálogos de productos de auditorías contienen listas extensas de opciones, no equivalentes automáticamente al catálogo de inventario de 31 productos.

### Anomalías detectadas en muestras
- Algunas columnas auxiliares ID Padre contienen 0 pese a existir parent_item_id real: reconstruir relaciones mediante la jerarquía de Monday.
- El código visible AUD-XXXX se deriva de últimos cuatro dígitos del ID: no usar como primary key ni asumir unicidad.
- Hay nombres divergentes de cadenas/salas y potenciales productos con códigos repetidos o denominaciones distintas: catálogo maestro y tabla de equivalencias con revisión humana.
- Hay fotos con enlaces protegidos en Monday. No se importan: la plataforma inicia sin histórico operativo.
- Reposición: algunas relaciones de catálogo estaban vacías en registros de ejemplo; columnas espejo no son plenamente interpretables desde la respuesta MCP. No inferir que todos los cálculos históricos se puedan reconstruir sin conciliación.
- Fórmula Monday de stock crítico en reposición usa `total < mínimo`; frontend Lovable usa `total <= mínimo`. Decisión funcional obligatoria para el caso total = mínimo.
- Se observan columnas auxiliares/fórmulas que devuelven vacío en algunas muestras; validar cobertura y calidad antes de migrar.

## 3. Repositorios GitHub consultados (main, lectura)
- https://github.com/baltrekconsultoria/auditor-a-de-mercado-vinto — TanStack Start + React 19 + TypeScript; rutas de nueva auditoría, mis auditorías, consultas, dashboard y administración. `src/lib/demo-audits.ts` genera registros de ejemplo; `demo-profiles.ts` define perfiles sin autenticación real.
- https://github.com/baltrekconsultoria/auditor-a-canal-moderno — misma base frontend; separación `src/domain`, `src/services`; rutas de auditoría, dashboard y catálogos. README explícitamente señala frontend independiente, sin base de datos/autenticación real.
- https://github.com/baltrekconsultoria/reposici-n-canal-moderno — misma base; rutas de auditoría, resumen, reportes y catálogos. `src/lib/store.ts` usa localStorage con datos de demostración, no persistencia compartida. `src/lib/inventory.ts` encapsula las fórmulas; `src/lib/email-templates.ts` contiene plantillas de reporte, sin implicar envíos ya configurados.
- https://github.com/baltrekconsultoria/Vinto_Comercial — repositorio de consolidación, inicialmente solo README. **Visibilidad pública** observada: no añadir secretos, capturas privadas ni datos personales aquí; considerar convertir a privado antes de subir datos o implementación.

Todos los orígenes usan package.json con react, @tanstack/react-start, vite, Tailwind, Radix, react-hook-form, zod, recharts, vitest y scripts build/lint/test. Falta ejecutar build/test/inspección funcional en runtime y verificar cobertura de pruebas, dependencias y rutas concretas.

## 4. Arquitectura recomendada (provisional)
- Una aplicación/portal de acceso con tres módulos y un backend API modular (monolito modular inicial), no tres servicios CRUD sin necesidad.
- Usuarios y contraseñas propios, hash robusto de contraseña, sesiones seguras, limitación de intentos y recuperación controlada. Autorización real en backend; tres perfiles con permisos por módulo, sin restricción territorial para supervisión.
- PostgreSQL aislado a nivel de **base de datos o esquemas dedicados**, usuario técnico de mínimos privilegios; no reutilizar las tablas industriales ni compartir usuario de base.
- Entidades comunes: usuario, rol/permiso, organización, departamento/provincia/municipio, establecimiento/cadena/sala, fabricante/línea/producto con equivalencias de Monday. Entidades separadas para mercado, auditoría de canal moderno y reposición, cada una con cabecera y detalle.
- Archivo de evidencia fuera de la base (almacenamiento con control de acceso, backup y checksum); referencias en la base.
- Caddy como candidato de reverse proxy y TLS, **solo tras confirmar qué proxy usa ya la VPS (Nginx/Caddy/Traefik) y cómo se gestionan certificados**. Evitar instalar un segundo proxy compitiendo en 80/443.
- Docker Compose o método del stack real, contenedor/red/volúmenes de aplicación independientes, límites de CPU/memoria, health checks, rollback y pipeline CI/CD.
- Dominio/subdominio exclusivo por acordar; DNS, TLS y secretos segregados.
- Sin sincronización con Monday ni importación de auditorías, observaciones, fotos o estados. Monday es solo referencia de reglas y pruebas fuera de producción.
- Reportes y correos 4 veces/día fuera de alcance de implementación; preservar plantillas y revisar posteriormente horario Bolivia, destinatarios, reintentos y auditoría de envío.

## 5. Bloqueos y preguntas de auditoría
1. **VPS no auditada directamente en esta fase**: inventariar proxies, puertos, dominio actual, Docker/Compose, redes, PostgreSQL, almacenamiento libre, recursos/uso, copias, certificados, DNS y permisos. La información de auditorías anteriores no reemplaza una comprobación actual.
2. Definir reglas definitivas de inventario (umbral exacto, niveles por territorio, redondeo, estados, cambios e historial), matriz de frentes y precios.
3. Definir productos maestros y equivalencias SKU incluyendo competencia; decidir cómo se vinculan los 31 productos del inventario con listas de más de 100/200 opciones de auditorías.
4. Preparar y validar los catálogos maestros iniciales (sin histórico operativo).
5. Validar en móvil y escritorio, ejecutar build/lint/test, revisar CVEs y secrets, y estimar esfuerzos por módulo.
6. Asegurar que el repositorio de integración tenga visibilidad apropiada; actualmente público.

## 6. Orden de trabajo propuesto
- **COM-01** Auditoría completa read-only: código/rutas/funciones/CI; Monday estructura y muestra; inventario VPS con operador autorizado.
- **COM-02** Matriz funcional de 3 módulos + roles/seguridad + decisiones de catálogos y cálculos.
- **COM-03** Modelo de datos, catálogos iniciales y validación/reversión.
- **COM-04** Portal/login/roles/infra aislada (staging).
- **COM-05** Auditoría Mercado con API, pruebas y entrega piloto.
- **COM-06** Auditoría Canal Moderno con matriz, API y pruebas.
- **COM-07** Reposición con inventario y seguimiento, API y pruebas.
- **COM-08** Integración final, controles end-to-end, despliegue seguro.
- **COM-09** Correo programado 4 veces al día (diseño/ejecución posteriormente).
Cada incremento: rama, PR, CI, revisión, validación funcional, migraciones idempotentes, aprobación de despliegue y documentación de rollback. Mantener el sistema industrial sin cambios.

## 7. Estado
**AUD-COM-01=PARTIAL.** Lectura Monday/GitHub verificada; no se declara compatibilidad con VPS, integración ni migración aprobadas. Este documento es el punto de partida, no una autorización de despliegue.
