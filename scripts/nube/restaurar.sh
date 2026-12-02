#!/usr/bin/env bash
# Regresa la base de la clínica a un respaldo hecho con respaldo.sh. REEMPLAZA los datos actuales.
#   sudo bash scripts/nube/restaurar.sh /var/clidep/respaldos/clidep_2026-12-01_023000.sql.gz [fotos_2026-12-01_023000.tgz]
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SQL="${1:-}"; FOTOS_TGZ="${2:-}"
[ -f "$SQL" ] || { echo "Uso: sudo bash scripts/nube/restaurar.sh <respaldo.sql.gz> [fotos.tgz]" >&2; exit 2; }
valor() { grep "^$1=" "$DIR/.env" | tail -1 | cut -d= -f2-; }
BASE="$(valor DB_NAME)"; BASE="${BASE:-clidep}"
echo "Esto reemplaza TODOS los datos de la base $BASE con el respaldo $(basename "$SQL")."
read -r -p "Escribe RESTAURAR para continuar: " r
[ "$r" = RESTAURAR ] || { echo "Cancelado."; exit 0; }
CNF="$(mktemp)"; trap 'rm -f "$CNF"' EXIT; chmod 600 "$CNF"
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$(valor DB_USER)" "$(valor DB_PASSWORD)" "$(valor DB_HOST)" "$(valor DB_PORT)" > "$CNF"
systemctl stop clidep 2>/dev/null || true
# Antes de reemplazar, se guarda cómo estaba (por si el respaldo elegido no era el correcto).
ETIQUETA=antes-de-restaurar DIR_SISTEMA="$DIR" bash "$DIR/scripts/nube/respaldo.sh" || true
gunzip -c "$SQL" | mysql --defaults-extra-file="$CNF"
if [ -n "$FOTOS_TGZ" ]; then
  F="$(valor DIR_FOTOS)"; F="${F:-$DIR/datos/fotos}"
  tar xzf "$FOTOS_TGZ" -C "$(dirname "$F")"
  chown -R clidep:clidep "$F" 2>/dev/null || true
fi
systemctl start clidep 2>/dev/null || true
echo "Restaurado. El sistema volvió a arrancar y el reporte (ETL) se vuelve a llenar solo."
