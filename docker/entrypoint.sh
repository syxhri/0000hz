#!/usr/bin/env bash
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-zero_hz}"
DB_USER="${DB_USER:-zero_hz_user}"
MYSQL_DATADIR="/var/lib/mysql"
MYSQL_SOCKET="/run/mysqld/mysqld.sock"
MARIADB_PID=""
GUNICORN_PID=""

export DB_HOST DB_PORT DB_NAME DB_USER

should_use_bundled_db() {
    case "${USE_BUNDLED_DB:-auto}" in
        true|1|yes|TRUE|YES) return 0 ;;
        false|0|no|FALSE|NO) return 1 ;;
    esac

    case "${DB_HOST}" in
        ""|"127.0.0.1"|"localhost"|"::1") return 0 ;;
        *) return 1 ;;
    esac
}

ensure_secret_file() {
    local file_path="$1"
    if [[ ! -s "${file_path}" ]]; then
        python -c "import secrets; print(secrets.token_hex(24))" > "${file_path}"
        chmod 600 "${file_path}"
    fi
    cat "${file_path}"
}

shutdown_handler() {
    local code="${1:-0}"
    echo "[00.00 Hz] Menerima sinyal berhenti, mematikan layanan dengan aman..."
    if [[ -n "${GUNICORN_PID}" ]] && kill -0 "${GUNICORN_PID}" 2>/dev/null; then
        kill -TERM "${GUNICORN_PID}" 2>/dev/null || true
        wait "${GUNICORN_PID}" 2>/dev/null || true
    fi
    if [[ -n "${MARIADB_PID}" ]] && kill -0 "${MARIADB_PID}" 2>/dev/null; then
        mariadb-admin --socket="${MYSQL_SOCKET}" shutdown >/dev/null 2>&1 || kill -TERM "${MARIADB_PID}" 2>/dev/null || true
        wait "${MARIADB_PID}" 2>/dev/null || true
    fi
    exit "${code}"
}

provision_bundled_db_user() {
    python - <<'PY' | mariadb --socket="${MYSQL_SOCKET}" -u root
import os

def q_ident(name: str) -> str:
    return "`" + name.replace("`", "``") + "`"

def q_str(val: str) -> str:
    return "'" + val.replace("\\", "\\\\").replace("'", "\\'") + "'"

db_name = os.environ["DB_NAME"]
db_user = os.environ["DB_USER"]
db_pass = os.environ["DB_PASSWORD"]

statements = [
    f"CREATE DATABASE IF NOT EXISTS {q_ident(db_name)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;",
    f"CREATE USER IF NOT EXISTS {q_str(db_user)}@'127.0.0.1' IDENTIFIED BY {q_str(db_pass)};",
    f"ALTER USER {q_str(db_user)}@'127.0.0.1' IDENTIFIED BY {q_str(db_pass)};",
    f"CREATE USER IF NOT EXISTS {q_str(db_user)}@'localhost' IDENTIFIED BY {q_str(db_pass)};",
    f"ALTER USER {q_str(db_user)}@'localhost' IDENTIFIED BY {q_str(db_pass)};",
    f"GRANT ALL PRIVILEGES ON {q_ident(db_name)}.* TO {q_str(db_user)}@'127.0.0.1';",
    f"GRANT ALL PRIVILEGES ON {q_ident(db_name)}.* TO {q_str(db_user)}@'localhost';",
    "FLUSH PRIVILEGES;",
]
print("\n".join(statements))
PY
}

if should_use_bundled_db; then
    echo "[00.00 Hz] Mode bundled DB aktif (MariaDB lokal di ${DB_HOST}:${DB_PORT})."

    mkdir -p /run/mysqld "${MYSQL_DATADIR}"
    chown -R mysql:mysql /run/mysqld "${MYSQL_DATADIR}"

    if [[ ! -d "${MYSQL_DATADIR}/mysql" ]]; then
        echo "[00.00 Hz] Menginisialisasi data directory MariaDB pertama kali..."
        mariadb-install-db --user=mysql --datadir="${MYSQL_DATADIR}" --skip-test-db >/dev/null
    fi

    if [[ -z "${DB_PASSWORD:-}" ]]; then
        DB_PASSWORD="$(ensure_secret_file "${MYSQL_DATADIR}/.0000hz_db_password")"
        export DB_PASSWORD
        echo "[00.00 Hz] DB_PASSWORD dibuat otomatis dan disimpan di ${MYSQL_DATADIR}/.0000hz_db_password."
    fi

    if [[ -z "${SECRET_KEY:-}" ]]; then
        SECRET_KEY="$(ensure_secret_file "${MYSQL_DATADIR}/.0000hz_secret_key")"
        export SECRET_KEY
        echo "[00.00 Hz] SECRET_KEY dibuat otomatis dan disimpan di ${MYSQL_DATADIR}/.0000hz_secret_key."
    fi

    echo "[00.00 Hz] Menyalakan MariaDB..."
    gosu mysql mariadbd \
        --user=mysql \
        --datadir="${MYSQL_DATADIR}" \
        --socket="${MYSQL_SOCKET}" \
        --bind-address=127.0.0.1 \
        --port="${DB_PORT}" \
        --skip-name-resolve \
        --character-set-server=utf8mb4 \
        --collation-server=utf8mb4_unicode_ci &
    MARIADB_PID=$!

    trap 'shutdown_handler 0' SIGTERM SIGINT

    db_ready=0
    for _ in $(seq 1 30); do
        if mariadb-admin --socket="${MYSQL_SOCKET}" ping --silent >/dev/null 2>&1; then
            db_ready=1
            break
        fi
        if ! kill -0 "${MARIADB_PID}" 2>/dev/null; then
            echo "[00.00 Hz] ERROR: Proses MariaDB berhenti sebelum siap." >&2
            exit 1
        fi
        sleep 1
    done

    if [[ "${db_ready}" -ne 1 ]]; then
        echo "[00.00 Hz] ERROR: MariaDB tidak siap dalam 30 detik." >&2
        exit 1
    fi

    echo "[00.00 Hz] Menyiapkan database '${DB_NAME}' dan user '${DB_USER}'..."
    provision_bundled_db_user

    echo "[00.00 Hz] Menginisialisasi tabel dan data awal..."
    gosu appuser python -c "from app.db import wait_and_init_db; wait_and_init_db()"

    echo "[00.00 Hz] Menjalankan server Gunicorn di port 8000..."
    gosu appuser gunicorn \
        --bind 0.0.0.0:8000 \
        --workers "${GUNICORN_WORKERS:-3}" \
        --threads "${GUNICORN_THREADS:-2}" \
        --timeout 60 \
        --access-logfile - \
        --error-logfile - \
        wsgi:app &
    GUNICORN_PID=$!

    set +e
    wait -n "${GUNICORN_PID}" "${MARIADB_PID}"
    EXIT_CODE=$?
    set -e
    shutdown_handler "${EXIT_CODE}"
else
    echo "[00.00 Hz] Mode database eksternal aktif (${DB_HOST}:${DB_PORT})."
    echo "[00.00 Hz] Menunggu MariaDB siap dan menginisialisasi tabel serta data awal..."
    gosu appuser python -c "from app.db import wait_and_init_db; wait_and_init_db()"

    echo "[00.00 Hz] Menjalankan server Gunicorn di port 8000..."
    exec gosu appuser gunicorn \
        --bind 0.0.0.0:8000 \
        --workers "${GUNICORN_WORKERS:-3}" \
        --threads "${GUNICORN_THREADS:-2}" \
        --timeout 60 \
        --access-logfile - \
        --error-logfile - \
        wsgi:app
fi
