"""Rute admin: login, moderasi (sembunyikan/tampilkan & hapus pesan), dan logout."""

from flask import (
    Blueprint,
    current_app,
    flash,
    redirect,
    render_template,
    request,
    session,
    url_for,
)

from app.db import (
    delete_message,
    list_all_messages_for_admin,
    toggle_message_visibility,
)
from app.security import admin_required, verify_admin_password

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")


@admin_bp.route("/login", methods=["GET", "POST"])
def login():
    """Halaman masuk admin menggunakan password dari variabel lingkungan .env."""
    if session.get("is_admin"):
        return redirect(url_for("admin.dashboard"))

    if request.method == "POST":
        password = request.form.get("password") or ""
        expected = current_app.config.get("ADMIN_PASSWORD", "")

        if not expected:
            flash("ADMIN_PASSWORD belum dikonfigurasi pada file .env.", "error")
            return render_template("admin_login.html"), 500

        if verify_admin_password(password, expected):
            session.clear()
            session["is_admin"] = True
            flash("Selamat datang di ruang kendali siaran.", "success")
            return redirect(url_for("admin.dashboard"))

        flash("Kata sandi admin salah. Silakan coba lagi.", "error")
        return render_template("admin_login.html"), 401

    return render_template("admin_login.html")


@admin_bp.route("/")
@admin_required
def dashboard():
    """Panel moderasi pesan untuk menyembunyikan, menampilkan, atau menghapus pesan."""
    messages = list_all_messages_for_admin()
    total = len(messages)
    hidden_count = sum(1 for m in messages if m["is_hidden"])
    locked_count = sum(1 for m in messages if m["is_locked"])
    return render_template(
        "admin.html",
        messages=messages,
        stats={
            "total": total,
            "visible": total - hidden_count,
            "hidden": hidden_count,
            "locked": locked_count,
        },
    )


@admin_bp.route("/pesan/<int:message_id>/sembunyikan", methods=["POST"])
@admin_required
def toggle_hide(message_id: int):
    """Menyembunyikan atau menampilkan kembali sebuah pesan."""
    new_hidden_state = toggle_message_visibility(message_id)
    if new_hidden_state is None:
        flash("Pesan tidak ditemukan.", "error")
    elif new_hidden_state:
        flash(f"Pesan #{message_id} telah disembunyikan dari beranda.", "success")
    else:
        flash(f"Pesan #{message_id} ditampilkan kembali di beranda.", "success")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/pesan/<int:message_id>/hapus", methods=["POST"])
@admin_required
def remove_message(message_id: int):
    """Menghapus pesan secara permanen dari database."""
    deleted = delete_message(message_id)
    if deleted:
        flash(f"Pesan #{message_id} telah dihapus permanen.", "success")
    else:
        flash("Pesan tidak ditemukan.", "error")
    return redirect(url_for("admin.dashboard"))


@admin_bp.route("/logout", methods=["POST"])
@admin_required
def logout():
    """Mengakhiri sesi admin."""
    session.clear()
    flash("Kamu telah keluar dari ruang kendali admin.", "success")
    return redirect(url_for("admin.login"))
