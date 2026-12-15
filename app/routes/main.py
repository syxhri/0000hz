"""Rute publik: beranda, kirim pesan, pencarian lagu iTunes, dan API kapsul waktu."""

from datetime import timedelta
from flask import (
    Blueprint,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    url_for,
)
import requests

from app.config import Config
from app.db import (
    CATEGORY_META,
    create_message,
    get_public_message_by_id,
    list_public_categories,
    list_public_messages,
)
from app.itunes import search_songs
from app.security import now_utc_naive, now_wita, parse_wita_datetime_local

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
def index():
    """Beranda berisi pesan terbaru, pencarian penerima, dan filter kategori."""
    search = (request.args.get("q") or "").strip()[:80]
    category = " ".join((request.args.get("kategori") or "").split()).lower()[:Config.MAX_CATEGORY_LENGTH]

    categories = list_public_categories()
    messages = list_public_messages(search=search, category=category)
    return render_template(
        "index.html",
        messages=messages,
        search=search,
        active_category=category,
        categories=categories,
    )


@main_bp.route("/kirim", methods=["GET", "POST"])
def send_message():
    """Halaman kirim pesan anonim dengan pilihan lagu dan opsi kapsul waktu (WITA)."""
    min_wita = (now_wita() + timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M")

    if request.method == "GET":
        return render_template(
            "send.html",
            categories=CATEGORY_META,
            min_wita=min_wita,
            form_data={},
        )

    recipient_name = (request.form.get("recipient_name") or "").strip()
    content = (request.form.get("content") or "").strip()
    selected_category = (request.form.get("category") or "").strip().lower()
    custom_category = " ".join((request.form.get("custom_category") or "").split())

    if selected_category == "__custom__":
        final_category = custom_category.lower()
    else:
        final_category = selected_category

    song_track_id = (request.form.get("song_track_id") or "").strip()[:64]
    song_title = (request.form.get("song_title") or "").strip()[:255]
    song_artist = (request.form.get("song_artist") or "").strip()[:255]
    song_artwork = (request.form.get("song_artwork") or "").strip()[:500]
    song_preview_url = (request.form.get("song_preview_url") or "").strip()[:500]
    song_apple_url = (request.form.get("song_apple_url") or "").strip()[:500]

    enable_capsule = request.form.get("enable_capsule") == "on"
    unlock_at_raw = (request.form.get("unlock_at") or "").strip()

    form_data = {
        "recipient_name": recipient_name,
        "content": content,
        "category": selected_category,
        "custom_category": custom_category,
        "song_track_id": song_track_id,
        "song_title": song_title,
        "song_artist": song_artist,
        "song_artwork": song_artwork,
        "song_preview_url": song_preview_url,
        "song_apple_url": song_apple_url,
        "enable_capsule": enable_capsule,
        "unlock_at": unlock_at_raw,
    }

    errors: list[str] = []
    if not recipient_name:
        errors.append("Nama penerima wajib diisi.")
    elif len(recipient_name) > Config.MAX_RECIPIENT_LENGTH:
        errors.append(f"Nama penerima maksimal {Config.MAX_RECIPIENT_LENGTH} karakter.")

    if not content:
        errors.append("Isi pesan wajib diisi.")
    elif len(content) > Config.MAX_MESSAGE_LENGTH:
        errors.append(f"Isi pesan maksimal {Config.MAX_MESSAGE_LENGTH} karakter.")

    if not final_category or len(final_category) < 2:
        errors.append("Pilih kategori atau tulis kategori custom minimal 2 karakter.")
    elif len(final_category) > Config.MAX_CATEGORY_LENGTH:
        errors.append(f"Nama kategori maksimal {Config.MAX_CATEGORY_LENGTH} karakter.")

    if not song_title or not song_artist:
        errors.append("Pilih satu lagu pengiring terlebih dahulu melalui kolom pencarian.")

    unlock_at_utc = None
    if enable_capsule:
        if not unlock_at_raw:
            errors.append("Tentukan tanggal dan jam buka kapsul waktu (zona WITA).")
        else:
            try:
                unlock_at_utc = parse_wita_datetime_local(unlock_at_raw)
                if unlock_at_utc <= now_utc_naive():
                    errors.append("Waktu buka kapsul harus lebih besar dari waktu WITA saat ini.")
            except ValueError:
                errors.append("Format tanggal dan jam kapsul waktu tidak valid.")

    if errors:
        for msg in errors:
            flash(msg, "error")
        return (
            render_template(
                "send.html",
                categories=CATEGORY_META,
                min_wita=min_wita,
                form_data=form_data,
            ),
            400,
        )

    create_message(
        recipient_name=recipient_name,
        content=content,
        category=final_category,
        song_track_id=song_track_id,
        song_title=song_title,
        song_artist=song_artist,
        song_artwork=song_artwork,
        song_preview_url=song_preview_url,
        song_apple_url=song_apple_url,
        unlock_at=unlock_at_utc,
    )

    if unlock_at_utc is not None:
        flash(
            "Kapsul waktumu telah dikunci di frekuensi 00.00 Hz dan akan terbuka otomatis saat waktunya tiba.",
            "success",
        )
    else:
        flash("Pesanmu telah mengudara di frekuensi 00.00 Hz.", "success")

    return redirect(url_for("main.index"))


@main_bp.route("/api/songs/search")
def api_search_songs():
    """Proxy pencarian lagu ke iTunes Search API dari backend."""
    query = (request.args.get("q") or "").strip()
    if len(query) < 2:
        return jsonify({"results": []})

    try:
        results = search_songs(query)
        return jsonify({"results": results})
    except requests.RequestException:
        return (
            jsonify(
                {
                    "results": [],
                    "error": "Gagal terhubung ke layanan pencarian lagu iTunes. Coba lagi sebentar.",
                }
            ),
            502,
        )


@main_bp.route("/api/messages/<int:message_id>")
def api_get_message(message_id: int):
    """Mengambil detail satu pesan (dipakai saat kapsul waktu selesai hitung mundur)."""
    message = get_public_message_by_id(message_id)
    if not message:
        return jsonify({"error": "Pesan tidak ditemukan."}), 404
    return jsonify({"message": message})


@main_bp.route("/health")
def health():
    """Endpoint sederhana untuk memeriksa status aplikasi."""
    return jsonify({"status": "ok", "service": "00.00 Hz"})
