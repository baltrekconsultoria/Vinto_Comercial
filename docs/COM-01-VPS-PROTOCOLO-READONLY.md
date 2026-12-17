# COM-01-VPS — Protocolo de auditoría de solo lectura

> **Vigencia (consolidación):** protocolo, no resultados; los informes detallados no se publican. No autoriza cambios ni despliegues.
Fecha: 2026-12-15. Estado: PREPARADO / NO EJECUTADO. Responsable de ejecución: operador autorizado en VPS (Claude Code o TI).
Alcance: determinar si Vinto Comercial puede desplegarse con dominio, proceso, almacenamiento, base de datos, credenciales y ciclo de vida separados del sistema industrial existente.

## REGLAS INNEGOCIABLES
1. Solo lectura; no ejecutar sudo, apt, docker pull/build/up/down/restart, systemctl start/stop/restart, certbot renew, caddy reload, nginx reload, ALTER/INSERT/UPDATE/DELETE, migraciones, git checkout/reset, cambios de permisos ni escrituras en producción.
2. No mostrar ni copiar contenido de .env, claves, tokens, contraseñas, variables de entorno, bases, dumps, certificados privados, credenciales ni datos personales. No usar comandos que impriman env vars, inspect completo, compose config sin sanitización ni logs con payloads; mostrar solo nombres de variables si es imprescindible.
3. Si una lectura requiere privilegios, marcar SIN ACCESO y recomendar una ejecución posterior autorizada. No cambiar privilegios.
4. No acceder a HTTP externos ni sondear servicios de terceros; salud local solo si puede hacerse sin efectos secundarios, de lo contrario omitir.
5. No subir capturas de infraestructura privada, IPs, rutas internas sensibles, cuentas ni detalles de seguridad al repo público Vinto_Comercial. Reporte en GitHub únicamente sanitizado. Anexos detallados: canal seguro privado.
6. Si falta una herramienta o su consulta amenaza afectar el rendimiento, omitirla e indicar motivo.
7. Priorizar comando y salida breves, con límites/timeout; verificar si los servicios se gestionan por Docker, systemd o mezcla; nunca asumir que Caddy está instalado.

## INSTRUCCIÓN PARA CLAUDE CODE / OPERADOR VPS
Eres auditor de infraestructura de Vinto Comercial. Ejecuta COM-01 en SOLO LECTURA, sin cambios sobre producción y sin exponer secretos. Debes identificar: arquitectura de entrada web (Nginx/Caddy/Traefik), listeners/puertos, enrutamiento y certificados TLS (solo metadatos públicos), DNS esperado sin modificar, inventario de contenedores y servicios, redes/volúmenes existentes (solo nombres anonimizados cuando corresponda), PostgreSQL (versión y capacidad aproximada sin consultar tablas comerciales), rendimiento RAM/CPU/disco, backups (existencia/programación sin abrir contenido), jobs y recursos compartidos, seguridad de exposición y posibilidad de aislamiento comercial. Incluye hallazgos de optimización solo como PROPUESTAS, sin ejecutarlas. Usa primero los comandos seguros del apartado siguiente, y registra SIN ACCESO cuando proceda.

## Comandos de referencia (ejecutar selectivamente; solo metadatos)
```sh
date -Is
uname -a
cat /etc/os-release
uptime
nproc
free -h
df -hT
df -i
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT
command -v docker || true
command -v podman || true
command -v nginx || true
command -v caddy || true
command -v traefik || true
command -v psql || true
command -v certbot || true
docker version --format '{{.Server.Version}}' 2>/dev/null || true
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null || true
docker network ls --format 'table {{.Name}}\t{{.Driver}}' 2>/dev/null || true
docker volume ls --format 'table {{.Name}}\t{{.Driver}}' 2>/dev/null || true
systemctl --no-pager --type=service --state=running 2>/dev/null | head -n 75
ss -lnt 2>/dev/null | head -n 80
ps -eo comm,%cpu,%mem --sort=-%mem | head -n 20
nginx -v 2>&1 || true
caddy version 2>/dev/null || true
psql --version 2>/dev/null || true
```
REDACTAR antes de compartir: hostnames internos, IPs, puertos no públicos sensibles, rutas de clientes/servicios, nombres de redes/volúmenes con información protegida. Se permite incluir puertos y nombres de servicios normalizados en informe técnico privado pero no público.

### Controles manuales adicionales — sin imprimir secretos
- Proxy: quién escucha 80/443; si la configuración está bajo Nginx o Caddy; virtualhosts a alto nivel; capacidad para adicionar nuevo host SIN tocar sitios industriales. No ejecutar `nginx -T` ni `caddy adapt` sin revisión de secretos.
- Certificados: fecha de vencimiento y entidad emisora de certificados públicos existentes usando acceso no privilegiado; nunca visualizar claves privadas.
- Aplicaciones y redes: inventario lógico de dependencias y puertos internos; verificar colisiones previstas; no consultar detalles de env.
- PostgreSQL: instancia/versión, método de conexiones y respaldos, margen de almacenamiento/CPU, posibilidad de crear BD y rol aislados en fase futura. No consultar tablas sensibles ni ejecutar SQL de escritura.
- Respaldos: programaciones, retención y restaurabilidad documentada; no crear respaldo ahora. Estimar requisitos de imágenes y retención.
- Seguridad: firewall y SSH solo mediante configuración observable sin privilegios; comprobar exposición innecesaria de puertos sin hacer escaneo agresivo.
- CI/CD: mecanismo de publicación actual, compatibilidad con app Node/TanStack Start, separación staging/prod y límites de recursos.
- Dimensionamiento: registrar utilización y picos si métricas ya existen; no inferir suficiente capacidad a partir del total de RAM/CPU nominal.

## Entregable
Crear un informe **sanitizado** `docs/COM-01-VPS-INFORME-RESULTADOS.md` mediante PR, con:
- Identificación del host de forma anónima, fecha, usuario de ejecución (rol, no email), permisos y límites del acceso.
- Matriz PASS/PARTIAL/BLOCKED de: SO y versiones, CPU/RAM/disco, proxy 80/443, dominio/TLS, contenedores, BD, red y puertos, backup/restore, seguridad, observabilidad, CI/CD, coexistencia.
- Tabla de hallazgos con severidad, evidencia resumida, impacto comercial, prioridad y propuesta SIN aplicar.
- Decisión propuesta: (A) Nginx existente, (B) Caddy existente, (C) cambiar proxy — solo si la evidencia lo justifica; nunca instalar duplicados automáticamente.
- Arquitectura de red y datos a alto nivel, opciones de despliegue con rollback y capacidad necesaria.
- Riesgos explícitos, vacíos SIN ACCESO y próximas verificaciones.
- Veredicto `COM_01_VPS=PASS|PARTIAL|BLOCKED`: PASS exige observabilidad suficiente para seleccionar arquitectura segura; no implica permiso de despliegue.

## Criterios de aceptación
- 0 cambios a producción, base, firewall, proxy, contenedores, certificados y DNS.
- 0 secretos/documentos internos expuestos en git.
- Evidencia verificable de los principales componentes o declaración clara de los límites de acceso.
- Comparación de alternativas Nginx/Caddy con decisión argumentada y sin presuponer el stack.
- Recomendaciones de optimización separadas de las acciones autorizadas.
