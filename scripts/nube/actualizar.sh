#!/usr/bin/env bash
# Actualiza el sistema en el servidor a la última versión de GitHub, sin tocar los datos.
#   sudo bash scripts/nube/actualizar.sh
# Hace un respaldo antes; al arrancar, el servidor actualiza la estructura de la base si la versión nueva lo necesita.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$DIR"
DIR_SISTEMA="$DIR" bash scripts/nube/respaldo.sh
antes="$(node -p "require('./package.json').version")"
sudo -u clidep git -c safe.directory="$DIR" pull --ff-only
sudo -u clidep env ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install --no-audit --no-fund
sudo -u clidep node scripts/compilar.js
systemctl restart clidep
echo "Sistema CLIDEP $antes → $(node -p "require('./package.json').version")"
