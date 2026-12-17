"""Application factory untuk aplikasi web 00.00 Hz."""

from flask import Flask, render_template
from flask_wtf.csrf import CSRFError, CSRFProtect

from app.config import Config
from app.security import now_wita

csrf = CSRFProtect()


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)

    # Aktifkan proteksi CSRF global pada semua request POST/PUT/DELETE
    csrf.init_app(app)

    # Daftarkan blueprint rute utama dan admin
    from app.routes.main import main_bp
    from app.routes.admin import admin_bp

    app.register_blueprint(main_bp)
    app.register_blueprint(admin_bp)

    @app.context_processor
    def inject_globals():
        return {
            "app_name": "00.00 Hz",
            "app_tagline": "arsip pesan anonim & musik",
            "current_wita_time": now_wita().strftime("%H:%M WITA"),
        }

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @app.errorhandler(CSRFError)
    def handle_csrf_error(err):
        return (
            render_template(
                "error.html",
                code=400,
                title="Sesi Formulir Kedaluwarsa",
                message="Token keamanan (CSRF) tidak valid atau sudah kedaluwarsa. Muat ulang halaman dan coba lagi.",
            ),
            400,
        )

    @app.errorhandler(404)
    def handle_not_found(err):
        return (
            render_template(
                "error.html",
                code=404,
                title="Halaman Tidak Ditemukan",
                message="Halaman atau pesan yang kamu cari tidak tersedia.",
            ),
            404,
        )

    @app.errorhandler(500)
    def handle_server_error(err):
        return (
            render_template(
                "error.html",
                code=500,
                title="Terjadi Kesalahan",
                message="Server sedang mengalami kendala. Coba beberapa saat lagi.",
            ),
            500,
        )

    return app
