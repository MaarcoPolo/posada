#!/usr/bin/env bash
# Respaldo de Los Premios de la Posada: BD (en caliente) + selfies, en un .tar.gz con rotación.
#
#   scripts/backup.sh [carpeta-destino]        # por defecto ./respaldos, guarda las últimas 7 copias
#
# Con Docker Compose (lo normal) corre dentro del contenedor "app". Para una instalación sin Docker:
#   SIN_DOCKER=1 DATA_DIR=/ruta/a/data scripts/backup.sh
#
# Cron sugerido (todos los días a las 4:30 a. m.):
#   30 4 * * * cd /opt/posada-premios && scripts/backup.sh /opt/respaldos-posada >> /var/log/posada-backup.log 2>&1
set -euo pipefail

DESTINO="${1:-./respaldos}"
MANTENER="${MANTENER:-7}"
FECHA="$(date +%Y%m%d-%H%M%S)"
ARCHIVO="$DESTINO/posada-$FECHA.tar.gz"

cd "$(dirname "$0")/.."
mkdir -p "$DESTINO"

if [ "${SIN_DOCKER:-0}" = "1" ]; then
  DATA_DIR="${DATA_DIR:-./data}"
  node src/db/backup.js "$DATA_DIR/respaldo.db"
  tar -czf "$ARCHIVO" -C "$DATA_DIR" respaldo.db $( [ -d "$DATA_DIR/fotos" ] && echo fotos )
  rm -f "$DATA_DIR/respaldo.db"
else
  docker compose exec -T app node src/db/backup.js /data/respaldo.db
  docker compose exec -T app sh -c 'cd /data && tar -czf - respaldo.db $( [ -d fotos ] && echo fotos ); rm -f respaldo.db' > "$ARCHIVO"
fi

# Rotación: conserva solo las últimas $MANTENER copias.
ls -1t "$DESTINO"/posada-*.tar.gz 2>/dev/null | tail -n +"$((MANTENER + 1))" | xargs -r rm -f

echo "🎄 Respaldo listo: $ARCHIVO ($(du -h "$ARCHIVO" | cut -f1))"
