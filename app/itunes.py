"""Integrasi iTunes Search API dan pembentuk tautan platform musik."""

from urllib.parse import quote, quote_plus
import requests

from app.security import sanitize_http_url

ITUNES_SEARCH_URL = "https://itunes.apple.com/search"
REQUEST_TIMEOUT_SECONDS = 8


def build_music_links(title: str, artist: str, apple_url: str = "") -> dict[str, str]:
    """Membentuk tautan Apple Music, Spotify, dan YT Music dengan URL-encode."""
    search_term = f"{(title or '').strip()} {(artist or '').strip()}".strip()
    encoded_spotify = quote(search_term, safe="")
    encoded_yt = quote_plus(search_term)

    return {
        "apple_music_url": sanitize_http_url(apple_url),
        "spotify_url": f"https://open.spotify.com/search/{encoded_spotify}" if search_term else "",
        "yt_music_url": f"https://music.youtube.com/search?q={encoded_yt}" if search_term else "",
    }


def _upgrade_artwork(url: str) -> str:
    """Meningkatkan resolusi sampul iTunes dari 100x100 ke 300x300 bila tersedia."""
    safe_url = sanitize_http_url(url)
    if not safe_url:
        return ""
    return safe_url.replace("100x100bb", "300x300bb")


def search_songs(query: str) -> list[dict[str, str]]:
    """Mencari lagu melalui iTunes Search API (country=ID, entity=song, limit=10)."""
    cleaned = (query or "").strip()
    if len(cleaned) < 2:
        return []

    params = {
        "term": cleaned[:100],
        "country": "ID",
        "entity": "song",
        "limit": 10,
    }

    response = requests.get(
        ITUNES_SEARCH_URL,
        params=params,
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers={"Accept": "application/json"},
    )
    response.raise_for_status()
    payload = response.json()

    results = []
    for item in payload.get("results", []):
        title = (item.get("trackName") or "").strip()
        artist = (item.get("artistName") or "").strip()
        if not title or not artist:
            continue

        preview_url = sanitize_http_url(item.get("previewUrl") or "")
        links = build_music_links(title, artist, item.get("trackViewUrl") or "")
        results.append({
            "trackId": str(item.get("trackId") or ""),
            "title": title,
            "artist": artist,
            "album": (item.get("collectionName") or "").strip(),
            "artwork": _upgrade_artwork(item.get("artworkUrl100") or ""),
            "previewUrl": preview_url,
            "audioProxyUrl": f"/api/audio-proxy?url={quote(preview_url, safe='')}" if preview_url else "",
            "appleMusicUrl": links["apple_music_url"],
            "spotifyUrl": links["spotify_url"],
            "ytMusicUrl": links["yt_music_url"],
        })

    return results
