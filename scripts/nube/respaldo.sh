#!/usr/bin/env bash
# Respaldo de la base de la clínica (operación) y de las fotos. Lo instala instalar-servidor.sh como tarea de cada noche.
#   sudo DIR_SISTEMA=/opt/clidep clidep-respaldo
# Deja en /var/clidep/respaldos:  clidep_AAAA-MM-DD_HHMMSS.sql.gz  y  fotos_AAAA-MM-DD_HHMMSS.tgz, y borra los de más de 14 días.
# La base de reportes (clidep_dw) no se respalda: el sistema la vuelve a llenar solo. La de prueba tampoco: son datos ficticios.
set -euo pipefail
DIR="${DIR_SISTEMA:-/opt/clidep}"
DESTINO="${RESPALDOS:-/var/clidep/respaldos}"
DIAS="${DIAS_RESPALDO:-14}"
valor() { grep "^$1=" "$DIR/.env" | tail -1 | cut -d= -f2-; }
BASE="$(valor DB_NAME)"; BASE="${BASE:-clidep}"
FOTOS="$(valor DIR_FOTOS)"; FOTOS="${FOTOS:-$DIR/datos/fotos}"
# Segundos en el nombre y una etiqueta opcional: dos respaldos seguidos nunca se pisan.
SELLO="${ETIQUETA:+${ETIQUETA}_}$(date +%F_%H%M%S)"
mkdir -p "$DESTINO"
# La contraseña va en un archivo temporal, no en la línea de comandos (ahí la vería cualquiera con «ps»).
CNF="$(mktemp)"; trap 'rm -f "$CNF"' EXIT; chmod 600 "$CNF"
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$(valor DB_USER)" "$(valor DB_PASSWORD)" "$(valor DB_HOST)" "$(valor DB_PORT)" > "$CNF"
# --single-transaction: copia consistente sin detener el sistema (las tablas son InnoDB).
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --no-tablespaces --databases "$BASE" | gzip > "$DESTINO/${BASE}_$SELLO.sql.gz.tmp"
mv "$DESTINO/${BASE}_$SELLO.sql.gz.tmp" "$DESTINO/${BASE}_$SELLO.sql.gz"
[ -d "$FOTOS" ] && tar czf "$DESTINO/fotos_$SELLO.tgz" -C "$(dirname "$FOTOS")" "$(basename "$FOTOS")"
find "$DESTINO" -maxdepth 1 -type f \( -name '*.sql.gz' -o -name 'fotos_*.tgz' \) -mtime +"$DIAS" -delete
echo "$(date '+%F %T') respaldo listo: ${BASE}_$SELLO.sql.gz ($(du -h "$DESTINO/${BASE}_$SELLO.sql.gz" | cut -f1))"
