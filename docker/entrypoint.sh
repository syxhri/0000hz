#!/usr/bin/env bash
set -euo pipefail

echo "[00.00 Hz] Menunggu MariaDB siap dan menginisialisasi tabel serta data awal..."
python -c "from app.db import wait_and_init_db; wait_and_init_db()"

echo "[00.00 Hz] Menjalankan server Gunicorn di port 8000..."
exec gunicorn \
    --bind 0.0.0.0:8000 \
    --workers "${GUNICORN_WORKERS:-3}" \
    --threads "${GUNICORN_THREADS:-2}" \
    --timeout 60 \
    --access-logfile - \
    --error-logfile - \
    wsgi:app
