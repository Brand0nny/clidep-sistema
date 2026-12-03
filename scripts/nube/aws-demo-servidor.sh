#!/bin/bash
# Servidor de DEMOSTRACIÓN del Sistema CLIDEP en Amazon Web Services (MVP de bajo costo).
#
# Deja el sistema completo en la nube: la API REST y el sistema de escritorio en el navegador (https://DOMINIO), y la
# App móvil (https://DOMINIO/movil y el APK «nube») trabajando juntos sobre la base Amazon RDS for MySQL.
# Se ejecuta como root en una instancia EC2 con Amazon Linux 2023 (x86_64 o arm64), desde la carpeta del sistema:
#
#   DOMINIO=1-2-3-4.sslip.io DB_HOST=clidep-demo.xxxx.us-east-2.rds.amazonaws.com \
#   DB_ADMIN_USER=clidep_admin DB_ADMIN_PASSWORD=… DB_APP_PASSWORD=… bash scripts/nube/aws-demo-servidor.sh
#
# Qué hace:
#   1. Instala Node.js y Caddy (HTTPS con certificado automático de Let's Encrypt).
#   2. Instala las dependencias del sistema y el certificado de Amazon RDS (conexión cifrada a la base).
#   3. Crea en RDS el usuario «clidep_app» solo para las bases del sistema (el sistema no usa la cuenta del administrador).
#   4. Deja el sistema como servicio (arranca solo y se reinicia si se detiene) y Caddy delante con HTTPS.
# Las bases (clidep, clidep_dw, clidep_prueba…) ya deben existir: se cargan con el instalador del sistema.
set -euo pipefail
: "${DOMINIO:?falta DOMINIO}" "${DB_HOST:?falta DB_HOST}" "${DB_ADMIN_USER:?falta DB_ADMIN_USER}" "${DB_ADMIN_PASSWORD:?falta DB_ADMIN_PASSWORD}" "${DB_APP_PASSWORD:?falta DB_APP_PASSWORD}"
APP=$(cd "$(dirname "$0")/../.." && pwd)
DATOS=/var/lib/clidep
paso() { echo; echo "[$1/6] $2"; }

paso 1 "Node.js y Caddy"
dnf install -y -q nodejs npm >/dev/null
case "$(uname -m)" in aarch64) ARQ=arm64 ;; *) ARQ=amd64 ;; esac
if ! command -v caddy >/dev/null; then
  curl -fsSL "https://caddyserver.com/api/download?os=linux&arch=$ARQ" -o /usr/local/bin/caddy
  chmod 755 /usr/local/bin/caddy
fi
echo "  Node $(node -v) · $(/usr/local/bin/caddy version | cut -d' ' -f1)"

paso 2 "Dependencias del sistema y certificado de Amazon RDS"
cd "$APP"
mkdir -p recursos/certificados
curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o recursos/certificados/rds-global-bundle.pem
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --omit=dev --no-audit --no-fund --loglevel=error >/dev/null
echo "  $(ls node_modules | wc -l) paquetes"

paso 3 "Usuario de la base solo para el sistema (clidep_app)"
DB_HOST="$DB_HOST" DB_USER="$DB_ADMIN_USER" DB_PASSWORD="$DB_ADMIN_PASSWORD" DB_SSL=1 APP_PW="$DB_APP_PASSWORD" node -e "
const mysql = require('mysql2/promise'); const { opcionesSsl } = require('./servidor/ssl');
(async () => {
  const c = await mysql.createConnection({ host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, connectTimeout: 60000, ...opcionesSsl() });
  await c.query(\"CREATE USER IF NOT EXISTS 'clidep_app'@'%' IDENTIFIED BY ?\", [process.env.APP_PW]);
  await c.query(\"ALTER USER 'clidep_app'@'%' IDENTIFIED BY ? REQUIRE SSL\", [process.env.APP_PW]);
  await c.query(\"GRANT ALL PRIVILEGES ON \\\`clidep%\\\`.* TO 'clidep_app'@'%'\");
  const [b] = await c.query(\"SHOW DATABASES LIKE 'clidep%'\");
  console.log('  Bases del sistema:', b.map((x) => Object.values(x)[0]).join(', '));
  await c.end();
})().catch((e) => { console.error('  ERROR:', e.message); process.exit(1); });"

paso 4 "Configuración y carpeta de datos"
id clidep >/dev/null 2>&1 || useradd --system --home-dir "$DATOS" --shell /sbin/nologin clidep
mkdir -p "$DATOS/fotos/ejemplo"
cp recursos/ejemplo/*.jpg "$DATOS/fotos/ejemplo/" 2>/dev/null || true
chown -R clidep:clidep "$DATOS"
umask 077
cat > /etc/clidep.env <<ENV
NODE_ENV=production
TZ=America/Monterrey
PORT=3000
DB_HOST=$DB_HOST
DB_PORT=3306
DB_USER=clidep_app
DB_PASSWORD=$DB_APP_PASSWORD
DB_SSL=1
DB_NAME=clidep
DW_NAME=clidep_dw
DB_NAME_PRUEBA=clidep_prueba
DW_NAME_PRUEBA=clidep_prueba_dw
JWT_SECRETO=$(openssl rand -hex 32)
URL_PUBLICA=https://$DOMINIO
DIR_DATOS=$DATOS
DIR_FOTOS=$DATOS/fotos
ETL_MINUTOS=5
ENV
umask 022
chmod 600 /etc/clidep.env

paso 5 "Servicios del sistema y de HTTPS"
cat > /etc/systemd/system/clidep.service <<UNIT
[Unit]
Description=Sistema CLIDEP (API REST, escritorio en el navegador y App móvil)
After=network-online.target
Wants=network-online.target

[Service]
User=clidep
WorkingDirectory=$APP
EnvironmentFile=/etc/clidep.env
ExecStart=$(command -v node) servidor/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
mkdir -p /etc/caddy /var/lib/caddy
cat > /etc/caddy/Caddyfile <<CADDY
$DOMINIO {
    encode gzip
    reverse_proxy localhost:3000
}
CADDY
cat > /etc/systemd/system/caddy.service <<UNIT
[Unit]
Description=Caddy (HTTPS del Sistema CLIDEP)
After=network-online.target clidep.service
Wants=network-online.target

[Service]
Environment=XDG_DATA_HOME=/var/lib/caddy XDG_CONFIG_HOME=/var/lib/caddy
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now clidep caddy

paso 6 "Comprobación"
for i in $(seq 1 30); do curl -fsS -o /dev/null http://localhost:3000/api/servidor && break; sleep 3; done
echo "  Sistema (local): $(curl -fsS http://localhost:3000/api/servidor)"
for i in $(seq 1 40); do curl -fsS -o /dev/null "https://$DOMINIO/api/servidor" && break; sleep 6; done
echo "  Sistema (HTTPS): $(curl -fsS "https://$DOMINIO/api/servidor" || echo 'sin respuesta todavía')"
echo
echo "Listo:  escritorio  https://$DOMINIO     App móvil  https://$DOMINIO/movil"
