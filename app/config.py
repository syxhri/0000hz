"""Konfigurasi aplikasi 00.00 Hz yang dimuat dari variabel lingkungan (.env)."""

import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-ganti-di-env")
    ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")

    DB_HOST = os.environ.get("DB_HOST", "db")
    DB_PORT = int(os.environ.get("DB_PORT", "3306"))
    DB_NAME = os.environ.get("DB_NAME", "zero_hz")
    DB_USER = os.environ.get("DB_USER", "zero_hz_user")
    DB_PASSWORD = os.environ.get("DB_PASSWORD", "")

    # Pengaturan keamanan session & CSRF
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    WTF_CSRF_TIME_LIMIT = 3600

    # Batas ukuran body HTTP (64 KB) dan konstanta aplikasi
    MAX_CONTENT_LENGTH = 64 * 1024
    MAX_MESSAGE_LENGTH = 500
    MAX_RECIPIENT_LENGTH = 80
    MAX_CATEGORY_LENGTH = 30
    VALID_CATEGORIES = ("rindu", "maaf", "terima kasih", "semangat")
