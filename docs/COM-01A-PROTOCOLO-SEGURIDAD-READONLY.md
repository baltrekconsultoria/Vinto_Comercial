# COM-01A — Validación de seguridad y respaldos (SOLO LECTURA)
**Estado:** PREPARADO, NO EJECUTADO en la VPS por este PR.  
**Origen:** resumen COM-01-VPS=PARTIAL proporcionado por TI.  
**Alcance:** verificar hipótesis, no ejecutar remediaciones, ni crear backups.

## Restricciones obligatorias
- Prohibido crear, restaurar, copiar o descargar respaldos; no ejecutar `pg_dump`, `pg_basebackup`, `tar` de datos, `rsync` ni pruebas de restauración.
- Prohibido modificar firewall, reglas del proveedor, Nginx, SSH, PostgreSQL, Docker, servicios, permisos, políticas, claves, DNS, kernels o paquetes.
- No usar `sudo`, ni siquiera `sudo -n true`; no modificar grupo Docker ni elevar privilegios. Si una comprobación requiere permisos, registrar SIN ACCESO.
- No inspeccionar secretos, contenidos de backups, archivos de credenciales, variables de entorno ni datos de clientes. No exponer IPs, hostnames, puertos administrativos internos, nombres de usuarios ni reglas detalladas en el repositorio público.
- No realizar escaneos externos, `nmap`, intentos de autenticación, conexiones a PostgreSQL desde Internet o pruebas de fuerza bruta. La accesibilidad externa se debe confirmar únicamente con evidencia preexistente del firewall del proveedor/red, revisada por TI desde un canal autorizado.
- Limitar salidas al mínimo, redactar hallazgos en forma sanitizada, mantener evidencias sensibles fuera de GitHub. Consultas al sistema sin efectos secundarios; si hay incertidumbre, omitir.
- No iniciar nuevas pruebas intrusivas en la VPS industrial. Registrar fecha y alcance de cada evidencia.

## Bloques de validación

### A. PostgreSQL: escucha vs exposición confirmada
Objetivo: separar (1) binding local/todas las interfaces, (2) publicación Docker/NAT, (3) reglas de host, (4) ACL/firewall del proveedor y (5) autenticación PostgreSQL. Escuchar en 0.0.0.0 no prueba acceso desde Internet.
Comandos no privilegiados sugeridos (salida SOLO local, nunca pegar literal en repo público):
```sh
ss -lnt
psql --version
docker ps --format 'table {{.Names}}\t{{.Ports}}' 2>/dev/null || true
```
Si tiene acceso a las configuraciones legibles sin elevar permisos, revisar solo metadatos sobre `listen_addresses`, `pg_hba.conf` y publicación de puertos, sin publicar su contenido. Si existen ACL del proveedor documentadas, solicitar a TI una conclusión sobre bloqueo/permiso, no pedir credenciales ni reglas en bruto.
**Veredicto:** CONFIRMADO (acceso público demostrado por evidencia autorizada), NO EXPUESTO (defensa confirmada en todas las capas), RIESGO POTENCIAL (escucha abierta sin evidencia de perímetro) o SIN ACCESO.

### B. Cuentas privilegiadas y Docker
Determinar pertenencia a Docker, capacidad de control y si la app web comparte la cuenta operativa, sin ejecutar elevación.
```sh
id
groups
ps -eo user,comm --sort=user | head -n 60
docker info --format '{{.ServerVersion}}' 2>/dev/null || true
```
No usar `docker inspect` completo ni `docker exec`. No inferir sudo sin contraseña a partir de tener acceso Docker; reportar por separado. `sudo -n true` ya fue ejecutado previamente y debe constar como desviación, no repetir.
**Veredicto:** privilegios demostrados / segregación insuficiente / evidencia insuficiente.

### C. SSH y controles contra abuso
No inferir `PasswordAuthentication` a partir de tamaño del archivo. Inspeccionar únicamente configuración efectiva SI un mecanismo sin elevación lo permite, incluyendo Include/Match; de lo contrario SIN ACCESO. Verificar existencia y estado del servicio fail2ban sin iniciar ni modificar.
```sh
systemctl is-active ssh 2>/dev/null || true
systemctl is-active fail2ban 2>/dev/null || true
```
No llamar `sshd -T` bajo identidad privilegiada, no imprimir authorized_keys ni usuarios. **Veredicto:** comprobado / sin acceso.

### D. Firewall del host y perímetro
`ufw inactive` no equivale a ausencia total de firewall; pueden operar nftables/iptables o filtros del proveedor.
```sh
command -v ufw || true
command -v nft || true
command -v iptables || true
ufw status 2>/dev/null || true
```
No utilizar `sudo` ni descargar/exportar reglas. Solicitar únicamente validación descriptiva a administrador autorizado del proveedor: ¿puede Internet llegar directamente al puerto de BD? No hacer intentos de conexión.
**Veredicto:** protección verificada / exposición sin verificar / sin acceso.

### E. Respaldos existentes (METADATOS SOLAMENTE)
Confirmar fecha del último backup local, automatización, retención, volumen, destino externo y evidencia histórica de restauración SI existen registros accesibles sin privilegios. No abrir ni enumerar contenidos internos de copias y no crear, copiar o restaurar backups.
Comandos seguros opcionales:
```sh
systemctl list-timers --all --no-pager 2>/dev/null | head -n 65
crontab -l 2>/dev/null | head -n 50
```
No mostrar tareas que contengan secretos; redactar solo tipo/frecuencia y fecha observada. Importante: tener backups locales NO prueba backup externo ni restaurabilidad.
**Veredicto:** programado y monitorizado / local sin offsite verificado / sin acceso.

### F. Kernel y capacidad
Verificar solo versión en ejecución y estado de actualización ya informado. No reiniciar ni actualizar. La evidencia de 9 días con CPU pico 4.1% y al menos 16 GiB RAM libre es dato del operador, no medición ejecutada aquí; conservar su procedencia y ventana temporal.
```sh
uname -r
uptime
free -h
df -hT
```

## Matriz de cierre obligatoria
| Control | Resultado | Evidencia (resumida, sanitizada) | Limitación | Prioridad |
|---|---|---|---|---|
| PostgreSQL / perímetro | PENDIENTE | | | P0 |
| Acceso Docker / identidades | PENDIENTE | | | P0 |
| SSH efectivo / fail2ban | PENDIENTE | | | P1 |
| Firewall host + proveedor | PENDIENTE | | | P0 |
| Backups: local / automatización / offsite / restore documentado | PENDIENTE | | | P0 |
| Kernel pendiente | PENDIENTE | | | P2 |

## Criterios para cerrar
- `COM_01A=PASS` solo cuando los controles P0 tengan evidencia suficiente para clasificar exposición, privilegios y protección de datos; PASS no significa que las vulnerabilidades estén remediadas.
- `COM_01A=PARTIAL` cuando hay datos verificados pero quedan controles inaccesibles o inciertos.
- `COM_01A=BLOCKED` si no es viable inspeccionar controles críticos con el acceso permitido.
- Toda remediación requiere cambio separado, aprobación, impacto, rollback y ventana controlada, especialmente en el MVP industrial.
- Si se confirma exposición directa no restringida de PostgreSQL, elevar de inmediato a TI por canal privado; no publicar detalles y no intentar "arreglarlo" durante la auditoría.

## Entregable solicitado al ejecutor
1. Actualizar informe **privado local** `docs/COM-01A-SEGURIDAD-RESULTADOS.md` o ubicación segura equivalente.
2. Preparar, si se necesita, resumen público sanitizado sin datos explotables. No publicar informe privado automáticamente.
3. Incluir matriz, evidencias, incertidumbres, prioridades P0/P1/P2, desviaciones del procedimiento y estado final.
4. **No ejecutar comandos de modificación, backups ni pruebas externas de acceso.**
