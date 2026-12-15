/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview lagu 30 detik (1 aktif) + animasi reel kaset
 * 2. Kanvas gelombang frekuensi Hz (osiloskop B&W interaktif yang bereaksi saat audio diputar)
 * 3. Jam WITA live & hitung mundur kapsul waktu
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
    let isAudioPlaying = false;

    const waveStateLabel = document.getElementById("wave-state-label");

    function syncWaveState(playing) {
        isAudioPlaying = playing;
        if (waveStateLabel) {
            waveStateLabel.textContent = playing
                ? "MEMUTAR PREVIEW · SINYAL AKTIF"
                : "STANDBY · FREKUENSI TERBUKA";
        }
    }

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
        syncWaveState(false);
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        if (activeBtn === btn && !audio.paused) {
            audio.pause();
            audio.currentTime = 0;
            resetActivePreview();
            return;
        }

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
        syncWaveState(true);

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

    document.addEventListener("click", function (event) {
        const btn = event.target.closest(".preview-btn");
        if (!btn) return;
        event.preventDefault();
        togglePreview(btn);
    });

    window.ZeroHzAudio = {
        stop: function () {
            audio.pause();
            audio.currentTime = 0;
            resetActivePreview();
        },
    };

    // =========================================================================
    // 2. Kanvas Osiloskop Gelombang Frekuensi Hz (Monokrom B&W)
    // =========================================================================
    const canvas = document.getElementById("hz-canvas");
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        let phase = 0;
        let currentAmp = 1;

        function resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.max(300, Math.floor(rect.width * dpr));
            canvas.height = Math.max(82, Math.floor(rect.height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function drawWave(w, h, ampScale, freq, speedOffset, alpha, lineWidth) {
            ctx.beginPath();
            const mid = h / 2;
            const steps = Math.max(80, Math.floor(w / 4));
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const x = t * w;
                // Envelope agar gelombang meredup halus di kedua tepi
                const envelope = Math.sin(t * Math.PI);
                const y =
                    mid +
                    Math.sin(t * Math.PI * freq + phase * speedOffset) *
                        (h * 0.28 * ampScale * envelope) +
                    Math.sin(t * Math.PI * (freq * 1.9) - phase * (speedOffset * 1.4)) *
                        (h * 0.08 * ampScale * envelope);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = "rgba(255, 255, 255, " + alpha + ")";
            ctx.lineWidth = lineWidth;
            ctx.stroke();
        }

        function renderFrame() {
            const rect = canvas.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;

            ctx.clearRect(0, 0, w, h);

            // Garis sumbu tengah tipis
            ctx.beginPath();
            ctx.moveTo(0, h / 2);
            ctx.lineTo(w, h / 2);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
            ctx.lineWidth = 1;
            ctx.stroke();

            const targetAmp = isAudioPlaying ? 1.55 : 0.85;
            currentAmp += (targetAmp - currentAmp) * 0.06;

            drawWave(w, h, currentAmp * 0.55, 4.2, 0.7, 0.16, 1);
            drawWave(w, h, currentAmp * 0.85, 6.0, -1.0, 0.32, 1.25);
            drawWave(w, h, currentAmp * 1.0, 8.5, 1.35, 0.85, 1.6);

            if (!reduceMotion) {
                phase += isAudioPlaying ? 0.065 : 0.024;
                window.requestAnimationFrame(renderFrame);
            }
        }

        resizeCanvas();
        window.addEventListener("resize", resizeCanvas);
        renderFrame();
    }

    // =========================================================================
    // 3. Jam WITA Live di Hero
    // =========================================================================
    const clockEl = document.getElementById("live-wita-clock");
    if (clockEl) {
        function updateWitaClock() {
            try {
                const now = new Date();
                const formatted = new Intl.DateTimeFormat("id-ID", {
                    timeZone: "Asia/Makassar",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: false,
                }).format(now);
                clockEl.textContent = formatted.replace(/\./g, ":") + " WITA";
            } catch (_) {
                // Biarkan nilai dari server bila Intl timezone tidak tersedia
            }
        }
        updateWitaClock();
        window.setInterval(updateWitaClock, 1000);
    }

    // =========================================================================
    // 4. Hitung Mundur Kapsul Waktu (WITA)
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
                window.location.reload();
            } else {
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
