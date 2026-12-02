#!/usr/bin/env bash
# Instala el Sistema CLIDEP en un servidor Ubuntu 22.04 o 24.04 en la nube (DigitalOcean, AWS Lightsail…), con un comando.
# Hace los pasos de «Pasos para poner la base de datos del Sistema CLIDEP en la nube»:
#   MySQL y Node.js, usuario de MySQL propio, archivo .env, bases de datos, servicio que arranca solo,
#   HTTPS con certificado automático (Caddy), firewall y respaldo de cada noche.
#
# Antes: contratar el servidor, apuntar el dominio a su IP y clonar el repositorio en /opt/clidep:
#   sudo git clone https://github.com/Brand0nny/clidep-sistema.git /opt/clidep
# Después, dentro de /opt/clidep:
#   sudo bash scripts/nube/instalar-servidor.sh sistema.clidep.mx
# Opciones:
#   ADMIN_CORREO=… ADMIN_CONTRASENA=… (variables, con sudo -E) crean la cuenta del administrador sin preguntar
#   --sin-prueba     no crea la base de prueba (los datos ficticios para capacitar)
#   --simular        solo muestra lo que haría, sin cambiar nada
# Se puede volver a correr: lo que ya está hecho no se repite y la base de la clínica nunca se borra.
set -euo pipefail

DOMINIO=""; PRUEBA=1; SIMULAR=0
for a in "$@"; do
  case "$a" in
    --sin-prueba) PRUEBA=0 ;;
    --simular) SIMULAR=1 ;;
    -*) echo "Opción desconocida: $a" >&2; exit 2 ;;
    *) DOMINIO="$a" ;;
  esac
done
[ -n "$DOMINIO" ] || { echo "Uso: sudo bash scripts/nube/instalar-servidor.sh <dominio>   (por ejemplo sistema.clidep.mx)" >&2; exit 2; }
[[ "$DOMINIO" =~ ^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo "El dominio no parece válido: $DOMINIO" >&2; exit 2; }

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
USUARIO=clidep
FOTOS=/var/clidep/fotos
RESPALDOS=/var/clidep/respaldos
paso() { printf '\n== %s\n' "$*"; }
hacer() { if [ "$SIMULAR" = 1 ]; then printf '   $ %s\n' "$*"; else bash -c "$*"; fi; }
escribir() { # escribir <archivo> : el contenido llega por la entrada estándar
  if [ "$SIMULAR" = 1 ]; then printf '   (escribe %s)\n' "$1"; sed 's/^/   | /'; else cat > "$1"; fi; }

if [ "$SIMULAR" = 0 ] && [ "$(id -u)" != 0 ]; then echo "Córrelo con sudo." >&2; exit 1; fi
[ -f "$DIR/package.json" ] || { echo "No encuentro el sistema en $DIR. Clona el repositorio y corre el script desde ahí." >&2; exit 1; }
. /etc/os-release 2>/dev/null || true
[ "${ID:-}" = ubuntu ] || echo "Aviso: el script está probado para Ubuntu; este sistema es ${PRETTY_NAME:-desconocido}."

paso "1/8 Paquetes: MySQL, Node.js 20, Caddy y firewall"
hacer "apt-get update -q"
hacer "DEBIAN_FRONTEND=noninteractive apt-get install -y -q mysql-server git curl ufw debian-keyring debian-archive-keyring apt-transport-https gnupg"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)'; then
  hacer "curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y -q nodejs"
fi
if ! command -v caddy >/dev/null; then
  hacer "curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg"
  hacer "curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list"
  hacer "apt-get update -q && apt-get install -y -q caddy"
fi
hacer "systemctl enable --now mysql"

paso "2/8 Usuario del sistema y carpetas"
id "$USUARIO" >/dev/null 2>&1 || hacer "useradd --system --home $DIR --shell /usr/sbin/nologin $USUARIO"
hacer "mkdir -p $FOTOS $RESPALDOS && chmod 750 $RESPALDOS"

paso "3/8 Usuario de MySQL (no se usa root)"
if [ -f "$DIR/.env" ] && grep -q '^DB_PASSWORD=..' "$DIR/.env"; then
  echo "   Ya existe .env con contraseña de MySQL; se conserva."
  CLAVE_BD="$(grep '^DB_PASSWORD=' "$DIR/.env" | cut -d= -f2-)"
else
  CLAVE_BD="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
fi
hacer "mysql -e \"CREATE USER IF NOT EXISTS 'clidep'@'localhost' IDENTIFIED BY '$CLAVE_BD'; ALTER USER 'clidep'@'localhost' IDENTIFIED BY '$CLAVE_BD'; GRANT ALL PRIVILEGES ON \\\`clidep%\\\`.* TO 'clidep'@'localhost'; FLUSH PRIVILEGES;\""

paso "4/8 Configuración (.env)"
if [ -f "$DIR/.env" ] && grep -q '^DB_PASSWORD=..' "$DIR/.env"; then
  echo "   Se conserva el .env que ya existe."
else
  escribir "$DIR/.env" <<CONF
# Generado por scripts/nube/instalar-servidor.sh el $(date +%F). Ver .env.ejemplo para todas las opciones.
DB_HOST=localhost
DB_PORT=3306
DB_USER=clidep
DB_PASSWORD=$CLAVE_BD
DB_SSL=0
DB_NAME=clidep
DW_NAME=clidep_dw
DB_NAME_PRUEBA=clidep_prueba
DW_NAME_PRUEBA=clidep_prueba_dw
# 1 mientras se capacita al personal; después 0 para ocultar la base de prueba.
BASE_PRUEBA=$PRUEBA
PORT=3000
JWT_SECRETO=
ETL_MINUTOS=5
URL_PUBLICA=https://$DOMINIO
DIR_FOTOS=$FOTOS
CONF
  hacer "chmod 600 $DIR/.env"
fi

paso "5/8 Programa y bases de datos"
# El servidor no necesita el programa de Electron (solo sirve para generar el .exe).
hacer "cd $DIR && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --no-audit --no-fund"
hacer "cd $DIR && node scripts/compilar.js"
if [ "$PRUEBA" = 1 ]; then OPC=""; else OPC="--sin-prueba"; fi
if [ -n "${ADMIN_CORREO:-}" ] && [ -n "${ADMIN_CONTRASENA:-}" ]; then
  OPC="$OPC -y"   # sin preguntas: la cuenta sale de ADMIN_NOMBRE, ADMIN_CORREO y ADMIN_CONTRASENA
  export ADMIN_NOMBRE="${ADMIN_NOMBRE:-Administrador}" ADMIN_CORREO ADMIN_CONTRASENA
else
  echo "   Se pide la cuenta del administrador (rol Dirección) si la base de la clínica todavía no existe."
fi
hacer "cd $DIR && npm run instalar-bd -- $OPC"
hacer "chown -R $USUARIO:$USUARIO $DIR $FOTOS && chown root:$USUARIO $RESPALDOS"

paso "6/8 Servicio que arranca solo"
# La ruta real de node (con NodeSource es /usr/bin/node; con otros instaladores puede ser /usr/local/bin/node).
NODE_BIN="$(command -v node || echo /usr/bin/node)"
escribir /etc/systemd/system/clidep.service <<UNIT
[Unit]
Description=Sistema CLIDEP
After=network.target mysql.service
Requires=mysql.service

[Service]
User=$USUARIO
WorkingDirectory=$DIR
Environment=NODE_ENV=production
ExecStart=$NODE_BIN servidor/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
UNIT
hacer "systemctl daemon-reload && systemctl enable --now clidep && systemctl restart clidep"

paso "7/8 HTTPS (Caddy) y firewall"
escribir /etc/caddy/Caddyfile <<CADDY
$DOMINIO {
    encode gzip
    request_body {
        max_size 25MB
    }
    reverse_proxy localhost:3000
}
CADDY
hacer "systemctl reload caddy || systemctl restart caddy"
hacer "ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable"
echo "   Abiertos solo SSH, 80 y 443. MySQL (3306) y el puerto 3000 no quedan expuestos a internet."

paso "8/8 Respaldo de cada noche (2:30)"
hacer "install -m 750 $DIR/scripts/nube/respaldo.sh /usr/local/bin/clidep-respaldo"
escribir /etc/cron.d/clidep-respaldo <<CRON
# Respaldo de la base de la clínica y de las fotos. Conserva 14 días en $RESPALDOS.
30 2 * * * root DIR_SISTEMA=$DIR /usr/local/bin/clidep-respaldo >> /var/log/clidep-respaldo.log 2>&1
CRON

if [ "$SIMULAR" = 0 ]; then
  sleep 3
  if curl -fsS http://localhost:3000/api/servidor >/dev/null; then estado="el sistema responde"; else estado="el sistema NO responde: revisa  journalctl -u clidep -n 50"; fi
else estado="(simulación)"; fi
cat <<FIN

Listo: $estado.
  Dirección para las computadoras y la App móvil:  https://$DOMINIO
  (el certificado HTTPS tarda un par de minutos la primera vez; el dominio ya debe apuntar a este servidor)
  Ver el registro del sistema:   journalctl -u clidep -f
  Respaldar ahora:               sudo DIR_SISTEMA=$DIR clidep-respaldo
  Actualizar a otra versión:     sudo bash $DIR/scripts/nube/actualizar.sh
  Copia los respaldos fuera de este servidor (por ejemplo a almacenamiento S3) con regularidad.
FIN
