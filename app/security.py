"""Utilitas keamanan, autentikasi admin, sanitasi URL, dan zona waktu WITA."""

from datetime import datetime
from functools import wraps
import hmac
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from flask import redirect, request, session, url_for

WITA = ZoneInfo("Asia/Makassar")
UTC = ZoneInfo("UTC")

BULAN_ID = (
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
)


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
