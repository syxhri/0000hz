FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DB_HOST=127.0.0.1 \
    DB_PORT=3306 \
    DB_NAME=zero_hz \
    DB_USER=zero_hz_user

WORKDIR /app

# Instal MariaDB (bundled database) dan gosu untuk manajemen privilege proses
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        mariadb-server \
        mariadb-client \
        gosu && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /run/mysqld && \
    chown -R mysql:mysql /run/mysqld /var/lib/mysql

# Instal dependensi Python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Salin kode aplikasi
COPY app/ ./app/
COPY wsgi.py ./
COPY docker/entrypoint.sh ./docker/entrypoint.sh
RUN sed -i 's/\r$//' ./docker/entrypoint.sh && chmod +x ./docker/entrypoint.sh

# Siapkan user non-root untuk proses aplikasi web (Gunicorn)
# Entrypoint berjalan sebagai root sementara untuk inisialisasi MariaDB,
# lalu menurunkan privilege ke user `mysql` (DB) dan `appuser` (web).
RUN useradd --create-home --shell /bin/bash appuser && \
    chown -R appuser:appuser /app

VOLUME ["/var/lib/mysql"]

EXPOSE 8000

ENTRYPOINT ["./docker/entrypoint.sh"]
