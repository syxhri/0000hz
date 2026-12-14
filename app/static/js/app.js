/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview lagu 30 detik (hanya satu aktif dalam satu waktu) + animasi reel kaset
 * 2. Hitung mundur kapsul waktu (WITA) & pembukaan otomatis setelah waktu tercapai di server
 */

(function () {
    "use strict";

    // =========================================================================
    // 1. Pemutar Audio Preview 30 Detik
    // =========================================================================
    const audio = new Audio();
    audio.preload = "none";

    let activeBtn = null;
    let activeCard = null;
    let activeProgressBar = null;

    function resetActivePreview() {
        if (activeBtn) {
            activeBtn.classList.remove("is-active");
            const icon = activeBtn.querySelector(".preview-icon");
            const label = activeBtn.querySelector(".preview-label");
            if (icon) icon.textContent = "▶";
            if (label) label.textContent = "30 dtk";
        }
        if (activeCard) {
            activeCard.classList.remove("is-playing");
        }
        if (activeProgressBar) {
            activeProgressBar.style.width = "0%";
        }
        activeBtn = null;
        activeCard = null;
        activeProgressBar = null;
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        // Jika tombol yang sama diklik saat sedang diputar -> hentikan
        if (activeBtn === btn && !audio.paused) {
            audio.pause();
            audio.currentTime = 0;
            resetActivePreview();
            return;
        }

        // Hentikan audio sebelumnya bila ada
        audio.pause();
        resetActivePreview();

        activeBtn = btn;
        activeCard = btn.closest(".cassette-card");
        activeProgressBar = activeCard
            ? activeCard.querySelector(".preview-progress-bar")
            : null;

        activeBtn.classList.add("is-active");
        const icon = activeBtn.querySelector(".preview-icon");
        const label = activeBtn.querySelector(".preview-label");
        if (icon) icon.textContent = "■";
        if (label) label.textContent = "Berhenti";
        if (activeCard) activeCard.classList.add("is-playing");

        audio.src = url;
        audio.play().catch(function () {
            resetActivePreview();
        });
    }

    audio.addEventListener("timeupdate", function () {
        if (!activeProgressBar || !audio.duration) return;
        const pct = Math.min(100, (audio.currentTime / audio.duration) * 100);
        activeProgressBar.style.width = pct.toFixed(1) + "%";
    });

    audio.addEventListener("ended", resetActivePreview);
    audio.addEventListener("error", resetActivePreview);

    // Delegasi klik agar tombol preview hasil pencarian dinamis juga ikut bekerja
    document.addEventListener("click", function (event) {
        const btn = event.target.closest(".preview-btn");
        if (!btn) return;
        event.preventDefault();
        togglePreview(btn);
    });

    // Ekspos helper agar send.js bisa menghentikan preview saat lagu dipilih
    window.ZeroHzAudio = {
        stop: function () {
            audio.pause();
            audio.currentTime = 0;
            resetActivePreview();
        },
    };

    // =========================================================================
    // 2. Hitung Mundur Kapsul Waktu (WITA)
    // =========================================================================
    const countdownEls = Array.from(document.querySelectorAll("[data-countdown]"));
    const unlockingIds = new Set();

    function pad2(num) {
        return String(num).padStart(2, "0");
    }

    async function checkAndUnlockCapsule(card) {
        const msgId = card.getAttribute("data-message-id");
        if (!msgId || unlockingIds.has(msgId)) return;
        unlockingIds.add(msgId);

        try {
            const resp = await fetch("/api/messages/" + encodeURIComponent(msgId), {
                headers: { Accept: "application/json" },
            });
            if (!resp.ok) return;
            const data = await resp.json();
            if (data.message && data.message.is_locked === false) {
                // Muat ulang agar server merender kartu kaset terbuka dengan aman
                window.location.reload();
            } else {
                // Jika jam browser sedikit lebih cepat dari server, coba lagi 3 detik lagi
                window.setTimeout(function () {
                    unlockingIds.delete(msgId);
                }, 3000);
            }
        } catch (_) {
            unlockingIds.delete(msgId);
        }
    }

    function updateCountdowns() {
        const nowMs = Date.now();
        countdownEls.forEach(function (el) {
            const iso = el.getAttribute("data-countdown");
            const targetMs = Date.parse(iso);
            if (Number.isNaN(targetMs)) return;

            let diffSec = Math.floor((targetMs - nowMs) / 1000);
            if (diffSec <= 0) {
                diffSec = 0;
                const card = el.closest(".cassette-card");
                if (card) checkAndUnlockCapsule(card);
            }

            const days = Math.floor(diffSec / 86400);
            const hours = Math.floor((diffSec % 86400) / 3600);
            const minutes = Math.floor((diffSec % 3600) / 60);
            const seconds = diffSec % 60;

            const dEl = el.querySelector('[data-cd="days"]');
            const hEl = el.querySelector('[data-cd="hours"]');
            const mEl = el.querySelector('[data-cd="minutes"]');
            const sEl = el.querySelector('[data-cd="seconds"]');

            if (dEl) dEl.textContent = pad2(days);
            if (hEl) hEl.textContent = pad2(hours);
            if (mEl) mEl.textContent = pad2(minutes);
            if (sEl) sEl.textContent = pad2(seconds);
        });
    }

    if (countdownEls.length > 0) {
        updateCountdowns();
        window.setInterval(updateCountdowns, 1000);
    }
})();
