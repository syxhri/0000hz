"""Utilitas keamanan, autentikasi admin, sanitasi URL, dan zona waktu WITA."""

from datetime import datetime
from functools import wraps
import hmac
import secrets
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from flask import redirect, request, session, url_for

WITA = ZoneInfo("Asia/Makassar")
UTC = ZoneInfo("UTC")
PUBLIC_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
ALLOWED_AUDIO_HOSTS = ("audio-ssl.itunes.apple.com",)
ALLOWED_AUDIO_SUFFIXES = (".mzstatic.com",)

BULAN_ID = (
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
)


def generate_public_id(length: int = 10) -> str:
    """Membuat ID publik acak yang aman untuk URL unik setiap pesan."""
    return "".join(secrets.choice(PUBLIC_ID_ALPHABET) for _ in range(length))


def now_utc_naive() -> datetime:
    """Mengembalikan waktu UTC saat ini tanpa tzinfo (sesuai DATETIME MariaDB)."""
    return datetime.now(UTC).replace(tzinfo=None)


def now_wita() -> datetime:
    """Mengembalikan waktu WITA (Asia/Makassar, UTC+8) saat ini."""
    return datetime.now(WITA)


def parse_wita_datetime_local(raw_value: str) -> datetime:
    """Mengubah nilai input datetime-local (zona WITA) menjadi UTC naive datetime."""
    cleaned = (raw_value or "").strip()
    dt_local = datetime.fromisoformat(cleaned)
    if dt_local.tzinfo is None:
        dt_wita = dt_local.replace(tzinfo=WITA)
    else:
        dt_wita = dt_local.astimezone(WITA)
    return dt_wita.astimezone(UTC).replace(tzinfo=None)


def utc_naive_to_wita(dt_utc_naive: datetime) -> datetime:
    """Mengonversi DATETIME UTC naive dari MariaDB ke timezone WITA."""
    return dt_utc_naive.replace(tzinfo=UTC).astimezone(WITA)


def format_wita_display(dt_utc_naive: datetime | None) -> str:
    """Memformat waktu menjadi teks berbahasa Indonesia dengan label WITA."""
    if dt_utc_naive is None:
        return ""
    dt_wita = utc_naive_to_wita(dt_utc_naive)
    bulan = BULAN_ID[dt_wita.month - 1]
    return f"{dt_wita.day:02d} {bulan} {dt_wita.year}, {dt_wita.strftime('%H:%M')} WITA"


def to_wita_iso(dt_utc_naive: datetime | None) -> str:
    """Mengembalikan string ISO 8601 lengkap dengan offset +08:00 (WITA)."""
    if dt_utc_naive is None:
        return ""
    return utc_naive_to_wita(dt_utc_naive).isoformat()


def sanitize_http_url(raw_url: str | None) -> str:
    """Memastikan URL hanya memakai skema http/https agar aman dari XSS."""
    if not raw_url:
        return ""
    cleaned = raw_url.strip()
    if len(cleaned) > 500:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned
    return ""


def is_allowed_audio_preview_url(raw_url: str | None) -> bool:
    """Memverifikasi URL preview audio hanya berasal dari host resmi Apple/iTunes."""
    safe_url = sanitize_http_url(raw_url)
    if not safe_url:
        return False
    parsed = urlparse(safe_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host:
        return False
    if host in ALLOWED_AUDIO_HOSTS:
        return True
    return any(host.endswith(suffix) for suffix in ALLOWED_AUDIO_SUFFIXES)


def verify_admin_password(candidate: str, expected: str) -> bool:
    """Membandingkan password admin secara constant-time."""
    if not expected or not candidate:
        return False
    return hmac.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8"))


def admin_required(view_func):
    """Decorator untuk melindungi rute halaman admin."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        if not session.get("is_admin"):
            return redirect(url_for("admin.login", next=request.path))
        return view_func(*args, **kwargs)
    return wrapped
