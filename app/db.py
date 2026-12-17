"""Lapisan akses database MariaDB (query berparameter, inisialisasi, dan data contoh)."""

from datetime import timedelta
import time
from urllib.parse import quote
import pymysql
from pymysql.cursors import DictCursor

from app.config import Config
from app.itunes import build_music_links
from app.security import (
    format_wita_display,
    generate_public_id,
    is_allowed_audio_preview_url,
    now_utc_naive,
    sanitize_http_url,
    to_wita_iso,
)

CATEGORY_META = {
    "rindu": {"label": "Rindu", "code": "CH-01"},
    "maaf": {"label": "Maaf", "code": "CH-02"},
    "terima kasih": {"label": "Terima Kasih", "code": "CH-03"},
    "semangat": {"label": "Semangat", "code": "CH-04"},
}


def get_connection():
    """Membuka koneksi baru ke MariaDB dengan charset utf8mb4."""
    return pymysql.connect(
        host=Config.DB_HOST,
        port=Config.DB_PORT,
        user=Config.DB_USER,
        password=Config.DB_PASSWORD,
        database=Config.DB_NAME,
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=False,
        connect_timeout=10,
    )


def _create_tables(cursor) -> None:
    """Membuat tabel app_meta dan messages bila belum ada, serta migrasi kolom otomatis."""
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS app_meta (
            meta_key VARCHAR(64) PRIMARY KEY,
            meta_value VARCHAR(255) NOT NULL,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS messages (
            id INT AUTO_INCREMENT PRIMARY KEY,
            public_id VARCHAR(24) NULL UNIQUE,
            seed_key VARCHAR(64) NULL UNIQUE,
            recipient_name VARCHAR(100) NOT NULL,
            content TEXT NOT NULL,
            category VARCHAR(40) NOT NULL,
            song_track_id VARCHAR(64) NOT NULL DEFAULT '',
            song_title VARCHAR(255) NOT NULL,
            song_artist VARCHAR(255) NOT NULL,
            song_artwork VARCHAR(500) NOT NULL DEFAULT '',
            song_preview_url VARCHAR(500) NOT NULL DEFAULT '',
            song_apple_url VARCHAR(500) NOT NULL DEFAULT '',
            unlock_at DATETIME NULL,
            is_hidden TINYINT(1) NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_visible_created (is_hidden, created_at),
            INDEX idx_category (category),
            INDEX idx_recipient (recipient_name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        """
    )

    # Migrasi otomatis bagi volume database lama yang masih memakai ENUM pada kolom category
    cursor.execute(
        """
        SELECT DATA_TYPE
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'category'
        """,
        (Config.DB_NAME,),
    )
    col_info = cursor.fetchone()
    if col_info and (col_info.get("DATA_TYPE") or "").lower() == "enum":
        cursor.execute("ALTER TABLE messages MODIFY COLUMN category VARCHAR(40) NOT NULL")

    # Migrasi otomatis kolom public_id untuk tautan unik setiap pesan
    cursor.execute(
        """
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'public_id'
        """,
        (Config.DB_NAME,),
    )
    if not cursor.fetchone():
        cursor.execute(
            "ALTER TABLE messages ADD COLUMN public_id VARCHAR(24) NULL UNIQUE AFTER id"
        )

    # Backfill public_id bagi pesan lama yang belum memilikinya
    cursor.execute("SELECT id FROM messages WHERE public_id IS NULL OR public_id = ''")
    missing_rows = cursor.fetchall()
    for row in missing_rows:
        for _ in range(8):
            candidate = generate_public_id()
            try:
                cursor.execute(
                    "UPDATE messages SET public_id = %s WHERE id = %s",
                    (candidate, row["id"]),
                )
                break
            except pymysql.IntegrityError:
                continue


def _seed_initial_data(cursor) -> None:
    """Mengisi data contoh otomatis sekali saja tanpa duplikat."""
    cursor.execute(
        "SELECT meta_value FROM app_meta WHERE meta_key = %s",
        ("initial_seed_done",),
    )
    if cursor.fetchone():
        return

    now = now_utc_naive()
    future_unlock = now + timedelta(days=3, hours=5)

    seed_messages = [
        (
            "seed-001",
            "Nadia",
            "Terkadang hujan sore masih membawaku ke halte tempat kita berteduh dulu. Semoga harimu selalu tenang di kota barumu, meski kita tak lagi saling menyapa.",
            "rindu",
            "1515208843",
            "Bertaut",
            "Nadin Amizah",
            "",
            "",
            "https://music.apple.com/id/search?term=Bertaut%20Nadin%20Amizah",
            None,
            now - timedelta(hours=18),
        ),
        (
            "seed-002",
            "Raka",
            "Maaf waktu itu aku terlalu keras kepala dan memilih diam daripada mendengarkanmu. Kalau waktu bisa diputar lima menit saja, aku ingin bilang aku salah.",
            "maaf",
            "1481715064",
            "Secukupnya",
            "Hindia",
            "",
            "",
            "https://music.apple.com/id/search?term=Secukupnya%20Hindia",
            None,
            now - timedelta(hours=12),
        ),
        (
            "seed-003",
            "Ibu",
            "Terima kasih sudah selalu menyalakan lampu teras setiap kali aku pulang larut. Hal kecil yang tak pernah sempat kuucapkan terima kasihnya secara langsung.",
            "terima kasih",
            "1611755259",
            "Hati-Hati di Jalan",
            "Tulus",
            "",
            "",
            "https://music.apple.com/id/search?term=Hati-Hati%20di%20Jalan%20Tulus",
            None,
            now - timedelta(hours=8),
        ),
        (
            "seed-004",
            "Dimas",
            "Buat kamu yang sedang begadang menyelesaikan skripsi dan merasa tertinggal: pelan-pelan saja. Kamu sudah melangkah sejauh ini, jangan berhenti di tikungan terakhir.",
            "semangat",
            "1494085855",
            "Evaluasi",
            "Hindia",
            "",
            "",
            "https://music.apple.com/id/search?term=Evaluasi%20Hindia",
            None,
            now - timedelta(hours=4),
        ),
        (
            "seed-005",
            "Seseorang di Makassar",
            "Jika suatu malam kamu memutar frekuensi ini dan kapsulnya sudah terbuka, ketahuilah aku masih menyimpan tiket bioskop terakhir kita di dompet.",
            "rindu",
            "1736021386",
            "Gala Bunga Matahari",
            "Sal Priadi",
            "",
            "",
            "https://music.apple.com/id/search?term=Gala%20Bunga%20Matahari%20Sal%20Priadi",
            future_unlock,
            now - timedelta(hours=1),
        ),
    ]

    cursor.executemany(
        """
        INSERT IGNORE INTO messages (
            seed_key, recipient_name, content, category,
            song_track_id, song_title, song_artist,
            song_artwork, song_preview_url, song_apple_url,
            unlock_at, created_at
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        seed_messages,
    )

    cursor.execute(
        """
        INSERT IGNORE INTO app_meta (meta_key, meta_value)
        VALUES (%s, %s)
        """,
        ("initial_seed_done", "1"),
    )

    # Pastikan semua baris seed memiliki public_id unik
    cursor.execute("SELECT id FROM messages WHERE public_id IS NULL OR public_id = ''")
    for row in cursor.fetchall():
        for _ in range(8):
            candidate = generate_public_id()
            try:
                cursor.execute(
                    "UPDATE messages SET public_id = %s WHERE id = %s",
                    (candidate, row["id"]),
                )
                break
            except pymysql.IntegrityError:
                continue


def wait_and_init_db(max_retries: int = 30, delay_seconds: int = 2) -> None:
    """Menunggu MariaDB siap lalu membuat tabel dan data contoh otomatis."""
    last_error = None
    for attempt in range(1, max_retries + 1):
        try:
            conn = get_connection()
            try:
                with conn.cursor() as cursor:
                    _create_tables(cursor)
                    _seed_initial_data(cursor)
                conn.commit()
                print("[00.00 Hz] Database siap dan skema berhasil diinisialisasi.")
                return
            finally:
                conn.close()
        except Exception as exc:
            last_error = exc
            print(
                f"[00.00 Hz] Percobaan koneksi DB {attempt}/{max_retries} gagal: {exc}. "
                f"Mencoba lagi dalam {delay_seconds} detik..."
            )
            time.sleep(delay_seconds)

    raise RuntimeError(f"Gagal terhubung ke MariaDB setelah {max_retries} percobaan: {last_error}")


def _build_audio_proxy_url(preview_url: str) -> str:
    """Mengubah URL preview iTunes menjadi URL same-origin proxy untuk Web Audio API."""
    if not preview_url:
        return ""
    if is_allowed_audio_preview_url(preview_url):
        return f"/api/audio-proxy?url={quote(preview_url, safe='')}"
    return preview_url


def serialize_message_for_public(row: dict) -> dict:
    """Menyiapkan data pesan untuk publik.

    PENTING: Bila pesan terjadwal belum terbuka (now < unlock_at),
    isi pesan dan seluruh detail lagu TIDAK BOLEH disertakan dalam output.
    """
    unlock_at = row.get("unlock_at")
    is_locked = unlock_at is not None and now_utc_naive() < unlock_at
    category = row["category"]
    cat_meta = CATEGORY_META.get(category, {"label": category.title(), "code": "CH-00"})
    public_id = (row.get("public_id") or "").strip() or str(row["id"])

    base = {
        "id": row["id"],
        "public_id": public_id,
        "share_path": f"/p/{public_id}",
        "recipient_name": row["recipient_name"],
        "category": category,
        "category_label": cat_meta["label"],
        "channel_code": cat_meta["code"],
        "is_locked": is_locked,
        "is_capsule": unlock_at is not None,
        "created_at_display": format_wita_display(row.get("created_at")),
    }

    if is_locked:
        base["unlock_at_iso"] = to_wita_iso(unlock_at)
        base["unlock_at_display"] = format_wita_display(unlock_at)
        return base

    links = build_music_links(
        row["song_title"],
        row["song_artist"],
        row.get("song_apple_url") or "",
    )
    preview_url = sanitize_http_url(row.get("song_preview_url") or "")
    base.update({
        "content": row["content"],
        "song_title": row["song_title"],
        "song_artist": row["song_artist"],
        "song_artwork": sanitize_http_url(row.get("song_artwork") or ""),
        "song_preview_url": preview_url,
        "audio_proxy_url": _build_audio_proxy_url(preview_url),
        "apple_music_url": links["apple_music_url"],
        "spotify_url": links["spotify_url"],
        "yt_music_url": links["yt_music_url"],
        "unlock_at_display": format_wita_display(unlock_at) if unlock_at else "",
    })
    return base


def list_public_messages(search: str = "", category: str = "") -> list[dict]:
    """Mengambil daftar pesan publik terbaru dengan filter nama penerima dan kategori."""
    clauses = ["is_hidden = 0"]
    params: list = []

    cleaned_search = (search or "").strip()
    if cleaned_search:
        clauses.append("recipient_name LIKE %s")
        params.append(f"%{cleaned_search}%")

    cleaned_category = (category or "").strip().lower()[:Config.MAX_CATEGORY_LENGTH]
    if cleaned_category:
        clauses.append("category = %s")
        params.append(cleaned_category)

    where_sql = " AND ".join(clauses)
    sql = f"""
        SELECT id, public_id, recipient_name, content, category,
               song_track_id, song_title, song_artist,
               song_artwork, song_preview_url, song_apple_url,
               unlock_at, created_at
        FROM messages
        WHERE {where_sql}
        ORDER BY created_at DESC, id DESC
        LIMIT 100
    """

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, tuple(params))
            rows = cursor.fetchall()
    finally:
        conn.close()

    return [serialize_message_for_public(row) for row in rows]


def list_public_categories() -> dict[str, dict[str, str]]:
    """Mengembalikan kategori bawaan ditambah kategori custom yang dipakai pesan publik."""
    categories = dict(CATEGORY_META)
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT DISTINCT category
                FROM messages
                WHERE is_hidden = 0
                ORDER BY category ASC
                """
            )
            rows = cursor.fetchall()
    finally:
        conn.close()

    for row in rows:
        key = (row.get("category") or "").strip().lower()
        if key and key not in categories:
            categories[key] = {"label": key.title(), "code": "CUSTOM"}
    return categories


def get_public_message_by_id(message_id: int) -> dict | None:
    """Mengambil satu pesan publik berdasarkan ID numerik."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, public_id, recipient_name, content, category,
                       song_track_id, song_title, song_artist,
                       song_artwork, song_preview_url, song_apple_url,
                       unlock_at, created_at
                FROM messages
                WHERE id = %s AND is_hidden = 0
                """,
                (message_id,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None
    return serialize_message_for_public(row)


def get_public_message_by_public_id(public_id: str) -> dict | None:
    """Mengambil satu pesan publik berdasarkan public_id unik."""
    cleaned = (public_id or "").strip().lower()[:24]
    if not cleaned:
        return None

    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, public_id, recipient_name, content, category,
                       song_track_id, song_title, song_artist,
                       song_artwork, song_preview_url, song_apple_url,
                       unlock_at, created_at
                FROM messages
                WHERE public_id = %s AND is_hidden = 0
                """,
                (cleaned,),
            )
            row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None
    return serialize_message_for_public(row)


def create_message(
    *,
    recipient_name: str,
    content: str,
    category: str,
    song_track_id: str,
    song_title: str,
    song_artist: str,
    song_artwork: str,
    song_preview_url: str,
    song_apple_url: str,
    unlock_at,
) -> str:
    """Menyimpan pesan baru ke MariaDB dengan public_id unik menggunakan query berparameter."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            for _ in range(8):
                public_id = generate_public_id()
                try:
                    cursor.execute(
                        """
                        INSERT INTO messages (
                            public_id, recipient_name, content, category,
                            song_track_id, song_title, song_artist,
                            song_artwork, song_preview_url, song_apple_url,
                            unlock_at, created_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            public_id,
                            recipient_name,
                            content,
                            category,
                            song_track_id,
                            song_title,
                            song_artist,
                            sanitize_http_url(song_artwork),
                            sanitize_http_url(song_preview_url),
                            sanitize_http_url(song_apple_url),
                            unlock_at,
                            now_utc_naive(),
                        ),
                    )
                    conn.commit()
                    return public_id
                except pymysql.IntegrityError:
                    conn.rollback()
                    continue
        raise RuntimeError("Gagal membuat public_id unik untuk pesan baru.")
    finally:
        conn.close()


def list_all_messages_for_admin() -> list[dict]:
    """Mengambil seluruh pesan (termasuk yang tersembunyi) untuk halaman moderasi admin."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, recipient_name, content, category,
                       song_title, song_artist, unlock_at,
                       is_hidden, created_at
                FROM messages
                ORDER BY created_at DESC, id DESC
                LIMIT 200
                """
            )
            rows = cursor.fetchall()
    finally:
        conn.close()

    now = now_utc_naive()
    items = []
    for row in rows:
        unlock_at = row.get("unlock_at")
        is_locked = unlock_at is not None and now < unlock_at
        cat_meta = CATEGORY_META.get(row["category"], {"label": row["category"].title(), "code": "CH-00"})
        items.append({
            "id": row["id"],
            "recipient_name": row["recipient_name"],
            "content": row["content"],
            "category": row["category"],
            "category_label": cat_meta["label"],
            "song_title": row["song_title"],
            "song_artist": row["song_artist"],
            "is_hidden": bool(row["is_hidden"]),
            "is_locked": is_locked,
            "is_capsule": unlock_at is not None,
            "unlock_at_display": format_wita_display(unlock_at) if unlock_at else "",
            "created_at_display": format_wita_display(row.get("created_at")),
        })
    return items


def toggle_message_visibility(message_id: int) -> bool | None:
    """Mengubah status tersembunyi pesan. Mengembalikan status is_hidden terbaru atau None."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT is_hidden FROM messages WHERE id = %s",
                (message_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None
            new_state = 0 if row["is_hidden"] else 1
            cursor.execute(
                "UPDATE messages SET is_hidden = %s WHERE id = %s",
                (new_state, message_id),
            )
        conn.commit()
        return bool(new_state)
    finally:
        conn.close()


def delete_message(message_id: int) -> bool:
    """Menghapus pesan secara permanen berdasarkan ID."""
    conn = get_connection()
    try:
        with conn.cursor() as cursor:
            affected = cursor.execute(
                "DELETE FROM messages WHERE id = %s",
                (message_id,),
            )
        conn.commit()
        return affected > 0
    finally:
        conn.close()
