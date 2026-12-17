/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview audio 30 detik dengan pause/resume, seek, dan sinkronisasi kartu <-> modal
 * 2. Modal detail pesan (klik kartu, keyboard, deep-link ?pesan=<id>, salin tautan)
 * 3. Osiloskop gelombang frekuensi interaktif (bereaksi terhadap audio & kursor)
 * 4. Animasi hidup: hero tuner scramble, scroll reveal, card spotlight, dial scroll, jam WITA, hitung mundur
 */

(function () {
    "use strict";

    const reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // =========================================================================
    // 1. Pemutar Audio Preview 30 Detik (Pause & Resume, Tanpa Reset Saat Jeda)
    // =========================================================================
    const audio = new Audio();
    audio.preload = "metadata";

    let currentKey = null;
    let currentUrl = null;
    let currentTitle = "";
    let audioState = "idle"; // "idle" | "playing" | "paused"

    const waveStateLabel = document.getElementById("wave-state-label");
    const waveAudioState = document.getElementById("wave-audio-state");
    const detailModalEl = document.getElementById("message-detail-modal");
    const detailDialogEl = document.getElementById("detail-dialog");
    const detailProgressBar = document.getElementById("detail-progress-bar");
    const detailTimeCurrent = document.getElementById("detail-time-current");
    const detailTimeTotal = document.getElementById("detail-time-total");

    function formatSeconds(sec) {
        if (!Number.isFinite(sec) || sec < 0) return "0:00";
        const total = Math.floor(sec);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return m + ":" + String(s).padStart(2, "0");
    }

    function getTrackKeyFromButton(btn) {
        const msgId = btn.getAttribute("data-message-id");
        const url = btn.getAttribute("data-preview-url") || "";
        return msgId ? "msg-" + msgId : "url-" + url;
    }

    function syncGlobalAudioIndicators() {
        document.body.dataset.audioState = audioState;

        if (waveStateLabel) {
            if (audioState === "playing") {
                waveStateLabel.textContent = currentTitle
                    ? "MEMUTAR · " + currentTitle.toUpperCase()
                    : "MEMUTAR PREVIEW AUDIO";
            } else if (audioState === "paused") {
                waveStateLabel.textContent = currentTitle
                    ? "DIJEDA · " + currentTitle.toUpperCase()
                    : "AUDIO DIJEDA";
            } else {
                waveStateLabel.textContent = "IDLE · MENUNGGU AUDIO";
            }
        }

        if (waveAudioState) {
            if (audioState === "playing") {
                waveAudioState.textContent = "PLAYING";
            } else if (audioState === "paused") {
                waveAudioState.textContent = "PAUSED";
            } else {
                waveAudioState.textContent = "AUDIO";
            }
        }
    }

    function syncAllTrackUI() {
        const pct =
            audio.duration && Number.isFinite(audio.duration)
                ? Math.min(100, (audio.currentTime / audio.duration) * 100)
                : 0;

        // Sinkronisasi semua tombol preview (di kartu beranda, modal detail, dan halaman kirim)
        document.querySelectorAll(".preview-btn").forEach(function (btn) {
            const btnKey = getTrackKeyFromButton(btn);
            const isMatch = currentKey && btnKey === currentKey;
            const icon = btn.querySelector(".preview-icon");
            const label = btn.querySelector(".preview-label");
            const isLarge = btn.classList.contains("preview-btn-lg");

            btn.classList.toggle("is-active", Boolean(isMatch && audioState === "playing"));
            btn.classList.toggle("is-paused", Boolean(isMatch && audioState === "paused"));

            if (isMatch && audioState === "playing") {
                if (icon) icon.textContent = "⏸";
                if (label) label.textContent = "Jeda";
            } else if (isMatch && audioState === "paused") {
                if (icon) icon.textContent = "▶";
                if (label) label.textContent = "Lanjut";
            } else {
                if (icon) icon.textContent = "▶";
                if (label) label.textContent = isLarge ? "Putar" : "30 dtk";
            }
        });

        // Sinkronisasi state kartu kaset
        document.querySelectorAll(".cassette-card").forEach(function (card) {
            const msgId = card.getAttribute("data-message-id");
            const cardKey = msgId ? "msg-" + msgId : null;
            const isMatch = Boolean(currentKey && cardKey === currentKey);

            card.classList.toggle("is-playing", isMatch && audioState === "playing");
            card.classList.toggle("is-paused", isMatch && audioState === "paused");

            const bar = card.querySelector(".preview-progress-bar");
            if (bar) {
                bar.style.width = isMatch && audioState !== "idle" ? pct.toFixed(1) + "%" : "0%";
            }
        });

        // Sinkronisasi modal detail bila sedang terbuka untuk pesan yang sama
        if (detailDialogEl) {
            const modalMsgId = detailDialogEl.getAttribute("data-active-message-id");
            const modalKey = modalMsgId ? "msg-" + modalMsgId : null;
            const isModalMatch = Boolean(currentKey && modalKey === currentKey);

            detailDialogEl.classList.toggle("is-playing", isModalMatch && audioState === "playing");
            detailDialogEl.classList.toggle("is-paused", isModalMatch && audioState === "paused");

            if (detailProgressBar) {
                detailProgressBar.style.width =
                    isModalMatch && audioState !== "idle" ? pct.toFixed(1) + "%" : "0%";
            }
            if (detailTimeCurrent) {
                detailTimeCurrent.textContent =
                    isModalMatch && audioState !== "idle"
                        ? formatSeconds(audio.currentTime)
                        : "0:00";
            }
            if (detailTimeTotal) {
                detailTimeTotal.textContent =
                    isModalMatch && audio.duration && Number.isFinite(audio.duration)
                        ? formatSeconds(audio.duration)
                        : "0:30";
            }
        }

        syncGlobalAudioIndicators();
    }

    function resetAudioState() {
        audioState = "idle";
        currentKey = null;
        currentUrl = null;
        currentTitle = "";
        syncAllTrackUI();
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        const key = getTrackKeyFromButton(btn);
        const title = btn.getAttribute("data-song-title") || "";

        // Jika tombol yang sama sedang diputar -> PAUSE (jangan reset currentTime!)
        if (currentKey === key && audioState === "playing") {
            audio.pause();
            audioState = "paused";
            syncAllTrackUI();
            return;
        }

        // Jika tombol yang sama sedang dijeda -> RESUME dari posisi terakhir!
        if (currentKey === key && audioState === "paused") {
            audioState = "playing";
            syncAllTrackUI();
            audio.play().catch(function () {
                resetAudioState();
            });
            return;
        }

        // Track baru -> hentikan yang lama dan mulai dari awal
        audio.pause();
        currentKey = key;
        currentUrl = url;
        currentTitle = title;
        audioState = "playing";

        if (audio.src !== url) {
            audio.src = url;
        } else {
            audio.currentTime = 0;
        }

        syncAllTrackUI();
        audio.play().catch(function () {
            resetAudioState();
        });
    }

    function seekTrack(trackEl, clientX) {
        const rect = trackEl.getBoundingClientRect();
        if (!rect.width) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));

        const targetMsgId = trackEl.getAttribute("data-progress-for");
        const targetKey = targetMsgId ? "msg-" + targetMsgId : null;

        if (targetKey && currentKey === targetKey && audio.duration && Number.isFinite(audio.duration)) {
            audio.currentTime = ratio * audio.duration;
            syncAllTrackUI();
        }
    }

    audio.addEventListener("timeupdate", syncAllTrackUI);
    audio.addEventListener("loadedmetadata", syncAllTrackUI);

    audio.addEventListener("ended", function () {
        audio.currentTime = 0;
        resetAudioState();
    });

    audio.addEventListener("error", resetAudioState);

    document.addEventListener("click", function (event) {
        const btn = event.target.closest(".preview-btn");
        if (btn) {
            event.preventDefault();
            event.stopPropagation();
            togglePreview(btn);
            return;
        }

        const progressTrack = event.target.closest(".preview-progress-track");
        if (progressTrack) {
            event.preventDefault();
            event.stopPropagation();
            seekTrack(progressTrack, event.clientX);
        }
    });

    window.ZeroHzAudio = {
        stop: function () {
            audio.pause();
            try {
                audio.currentTime = 0;
            } catch (_) {
                // Abaikan bila audio belum dimuat
            }
            resetAudioState();
        },
        sync: syncAllTrackUI,
    };

    // =========================================================================
    // 2. Modal Detail Pesan
    // =========================================================================
    let activeModalMessage = null;
    let lastFocusedEl = null;

    const detailCode = document.getElementById("detail-code");
    const detailCapsuleTag = document.getElementById("detail-capsule-tag");
    const detailCategoryStamp = document.getElementById("detail-category-stamp");
    const detailRecipientName = document.getElementById("detail-recipient-name");
    const detailUnlockedWrap = document.getElementById("detail-unlocked-wrap");
    const detailLockedWrap = document.getElementById("detail-locked-wrap");
    const detailMessageText = document.getElementById("detail-message-text");
    const detailSongCover = document.getElementById("detail-song-cover");
    const detailSongFallback = document.getElementById("detail-song-fallback");
    const detailSongTitle = document.getElementById("detail-song-title");
    const detailSongArtist = document.getElementById("detail-song-artist");
    const detailPreviewBtn = document.getElementById("detail-preview-btn");
    const detailScrubber = document.getElementById("detail-scrubber");
    const detailProgressTrack = document.getElementById("detail-progress-track");
    const detailMusicLinks = document.getElementById("detail-music-links");
    const detailLockedDate = document.getElementById("detail-locked-date");
    const detailCountdownRow = document.getElementById("detail-countdown-row");
    const detailCreatedAt = document.getElementById("detail-created-at");
    const detailCloseBtn = document.getElementById("detail-close-btn");
    const detailCopyLinkBtn = document.getElementById("detail-copy-link-btn");

    function pad3(num) {
        return String(num).padStart(3, "0");
    }

    function createPlatformLink(href, text) {
        const a = document.createElement("a");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "detail-platform-btn";
        a.textContent = text;
        return a;
    }

    function populateDetailModal(msg) {
        if (!detailModalEl || !detailDialogEl || !msg) return;

        activeModalMessage = msg;
        detailDialogEl.setAttribute("data-active-message-id", String(msg.id));

        if (detailCode) {
            detailCode.textContent = "#" + pad3(msg.id) + " · " + (msg.channel_code || "CH-00");
        }
        if (detailCategoryStamp) {
            detailCategoryStamp.textContent = msg.category_label || msg.category || "";
        }
        if (detailCapsuleTag) {
            if (msg.is_capsule) {
                detailCapsuleTag.textContent = msg.is_locked ? "TERJADWAL" : "TERBUKA";
                detailCapsuleTag.classList.remove("is-hidden");
            } else {
                detailCapsuleTag.classList.add("is-hidden");
            }
        }
        if (detailRecipientName) {
            detailRecipientName.textContent = msg.recipient_name || "";
        }
        if (detailCreatedAt) {
            detailCreatedAt.textContent = msg.created_at_display || "";
        }

        if (msg.is_locked) {
            detailUnlockedWrap.classList.add("is-hidden");
            detailLockedWrap.classList.remove("is-hidden");
            if (detailLockedDate) {
                detailLockedDate.textContent = "DIBUKA " + (msg.unlock_at_display || "");
            }
            if (detailCountdownRow && msg.unlock_at_iso) {
                detailCountdownRow.setAttribute("data-countdown", msg.unlock_at_iso);
                updateSingleCountdown(detailCountdownRow, Date.now());
            }
        } else {
            detailLockedWrap.classList.add("is-hidden");
            detailUnlockedWrap.classList.remove("is-hidden");
            if (detailMessageText) {
                detailMessageText.textContent = msg.content || "";
            }
            if (detailSongTitle) {
                detailSongTitle.textContent = msg.song_title || "";
            }
            if (detailSongArtist) {
                detailSongArtist.textContent = msg.song_artist || "";
            }

            if (msg.song_artwork && detailSongCover && detailSongFallback) {
                detailSongCover.src = msg.song_artwork;
                detailSongCover.alt = "Sampul " + (msg.song_title || "");
                detailSongCover.classList.remove("is-hidden");
                detailSongFallback.classList.add("is-hidden");
            } else if (detailSongCover && detailSongFallback) {
                detailSongCover.classList.add("is-hidden");
                detailSongFallback.classList.remove("is-hidden");
            }

            if (msg.song_preview_url && detailPreviewBtn && detailScrubber && detailProgressTrack) {
                detailPreviewBtn.setAttribute("data-preview-url", msg.song_preview_url);
                detailPreviewBtn.setAttribute("data-message-id", String(msg.id));
                detailPreviewBtn.setAttribute("data-song-title", msg.song_title || "");
                detailPreviewBtn.classList.remove("is-hidden");

                detailProgressTrack.setAttribute("data-progress-for", String(msg.id));
                detailProgressTrack.setAttribute("data-preview-url", msg.song_preview_url);
                detailScrubber.classList.remove("is-hidden");
            } else {
                if (detailPreviewBtn) detailPreviewBtn.classList.add("is-hidden");
                if (detailScrubber) detailScrubber.classList.add("is-hidden");
            }

            if (detailMusicLinks) {
                detailMusicLinks.replaceChildren();
                if (msg.apple_music_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.apple_music_url, "Apple Music ↗"));
                }
                if (msg.spotify_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.spotify_url, "Spotify ↗"));
                }
                if (msg.yt_music_url) {
                    detailMusicLinks.appendChild(createPlatformLink(msg.yt_music_url, "YT Music ↗"));
                }
            }
        }

        if (detailCopyLinkBtn) {
            detailCopyLinkBtn.textContent = "Salin Tautan";
            detailCopyLinkBtn.classList.remove("is-copied");
        }

        syncAllTrackUI();
    }

    function openDetailModal(msg, triggerEl) {
        if (!detailModalEl || !msg) return;
        lastFocusedEl = triggerEl || document.activeElement;
        populateDetailModal(msg);

        detailModalEl.classList.remove("is-closing");
        detailModalEl.classList.add("is-open");
        detailModalEl.setAttribute("aria-hidden", "false");
        document.body.classList.add("modal-open");

        if (detailCloseBtn) {
            window.setTimeout(function () {
                detailCloseBtn.focus();
            }, 60);
        }
    }

    function closeDetailModal() {
        if (!detailModalEl || !detailModalEl.classList.contains("is-open")) return;
        detailModalEl.classList.add("is-closing");
        detailModalEl.classList.remove("is-open");
        detailModalEl.setAttribute("aria-hidden", "true");
        document.body.classList.remove("modal-open");

        window.setTimeout(function () {
            detailModalEl.classList.remove("is-closing");
            if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
                lastFocusedEl.focus();
            }
        }, 260);
    }

    function openCardDetail(card) {
        const payloadEl = card.querySelector(".card-payload");
        if (!payloadEl) return;
        try {
            const msg = JSON.parse(payloadEl.textContent);
            openDetailModal(msg, card);
        } catch (_) {
            // Abaikan bila payload rusak
        }
    }

    // Klik kartu kaset -> buka detail modal
    document.addEventListener("click", function (event) {
        if (event.target.closest("[data-close-modal='true']")) {
            closeDetailModal();
            return;
        }

        const card = event.target.closest(".cassette-card");
        if (!card) return;
        if (event.target.closest("a, button, .preview-progress-track")) return;
        openCardDetail(card);
    });

    // Keyboard support untuk kartu kaset & Escape tutup modal
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeDetailModal();
            return;
        }

        if (event.key === "Enter" || event.key === " ") {
            const active = document.activeElement;
            if (active && active.classList && active.classList.contains("cassette-card")) {
                event.preventDefault();
                openCardDetail(active);
            }
        }
    });

    if (detailCloseBtn) {
        detailCloseBtn.addEventListener("click", closeDetailModal);
    }

    if (detailCopyLinkBtn) {
        detailCopyLinkBtn.addEventListener("click", function () {
            if (!activeModalMessage) return;
            const shareUrl =
                window.location.origin + "/?pesan=" + encodeURIComponent(activeModalMessage.id);

            const showCopied = function () {
                detailCopyLinkBtn.textContent = "Tersalin ✓";
                detailCopyLinkBtn.classList.add("is-copied");
                window.setTimeout(function () {
                    detailCopyLinkBtn.textContent = "Salin Tautan";
                    detailCopyLinkBtn.classList.remove("is-copied");
                }, 2000);
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(shareUrl).then(showCopied).catch(showCopied);
            } else {
                showCopied();
            }
        });
    }

    // Deep-link: jika URL memiliki ?pesan=<id>, buka modal otomatis
    if (detailModalEl) {
        const params = new URLSearchParams(window.location.search);
        const targetId = params.get("pesan");
        if (targetId && /^\d+$/.test(targetId)) {
            const matchingCard = document.querySelector(
                '.cassette-card[data-message-id="' + targetId + '"]'
            );
            if (matchingCard) {
                window.setTimeout(function () {
                    openCardDetail(matchingCard);
                }, 220);
            } else {
                fetch("/api/messages/" + encodeURIComponent(targetId), {
                    headers: { Accept: "application/json" },
                })
                    .then(function (r) {
                        return r.ok ? r.json() : null;
                    })
                    .then(function (data) {
                        if (data && data.message) {
                            openDetailModal(data.message, null);
                        }
                    })
                    .catch(function () {});
            }
        }
    }

    // =========================================================================
    // 3. Animasi Hero Frequency Tuner Lock-In (00.00 Hz)
    // =========================================================================
    const heroFreqEl = document.getElementById("hero-freq-display");
    if (heroFreqEl && !reduceMotion) {
        const digitsEl = heroFreqEl.querySelector(".freq-digits");
        if (digitsEl) {
            const target = heroFreqEl.getAttribute("data-target-freq") || "00.00";
            const duration = 780;
            const start = performance.now();

            function stepTuner(now) {
                const elapsed = now - start;
                const progress = Math.min(1, elapsed / duration);

                if (progress < 1) {
                    const eased = 1 - Math.pow(1 - progress, 3);
                    const val = (1 - eased) * (88 + Math.random() * 19.5);
                    digitsEl.textContent = val.toFixed(2).padStart(5, "0");
                    window.requestAnimationFrame(stepTuner);
                } else {
                    digitsEl.textContent = target;
                    heroFreqEl.classList.add("is-locked-in");
                }
            }

            window.requestAnimationFrame(stepTuner);
        }
    }

    // =========================================================================
    // 4. Kanvas Osiloskop Gelombang Frekuensi Interaktif (Audio + Kursor)
    // =========================================================================
    const canvas = document.getElementById("hz-canvas");
    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        let phase = 0;
        let currentAmp = 0.85;
        let currentSpeed = 0.025;
        let pointerX = 0.5;
        let pointerActive = false;
        let pointerEnergy = 0;

        function resizeCanvas() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const rect = canvas.getBoundingClientRect();
            canvas.width = Math.max(300, Math.floor(rect.width * dpr));
            canvas.height = Math.max(96, Math.floor(rect.height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        canvas.addEventListener("mousemove", function (e) {
            const rect = canvas.getBoundingClientRect();
            pointerX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            pointerActive = true;
        });

        canvas.addEventListener("mouseleave", function () {
            pointerActive = false;
        });

        function drawSpectrumTicks(w, h, energy) {
            const bars = Math.max(28, Math.floor(w / 18));
            const mid = h / 2;
            ctx.fillStyle = "rgba(255, 255, 255, " + (0.06 + energy * 0.08).toFixed(3) + ")";
            for (let i = 0; i < bars; i++) {
                const t = (i + 0.5) / bars;
                const env = Math.sin(t * Math.PI);
                const wave =
                    Math.abs(Math.sin(t * 14 + phase * 1.4) * Math.cos(t * 7 - phase * 0.9));
                const barH = Math.max(2, wave * h * 0.42 * energy * env);
                const x = t * w;
                ctx.fillRect(x - 0.75, mid - barH / 2, 1.5, barH);
            }
        }

        function drawWave(w, h, ampScale, freq, speedOffset, alpha, lineWidth, withNodes) {
            ctx.beginPath();
            const mid = h / 2;
            const steps = Math.max(100, Math.floor(w / 3.5));
            const nodes = [];

            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const x = t * w;
                const envelope = Math.sin(t * Math.PI);

                // Pengaruh interaktif kursor pada gelombang
                const distToPointer = Math.abs(t - pointerX);
                const pointerBoost =
                    pointerEnergy > 0.01
                        ? Math.exp(-Math.pow(distToPointer * 7.5, 2)) * pointerEnergy * 0.85
                        : 0;

                const localAmp = ampScale * (1 + pointerBoost);
                const y =
                    mid +
                    Math.sin(t * Math.PI * freq + phase * speedOffset) *
                        (h * 0.27 * localAmp * envelope) +
                    Math.sin(t * Math.PI * (freq * 1.85) - phase * (speedOffset * 1.35)) *
                        (h * 0.08 * localAmp * envelope);

                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);

                if (withNodes && i > 0 && i < steps && i % Math.floor(steps / 7) === 0) {
                    nodes.push({ x: x, y: y, env: envelope });
                }
            }

            ctx.strokeStyle = "rgba(255, 255, 255, " + alpha + ")";
            ctx.lineWidth = lineWidth;
            ctx.stroke();

            if (withNodes) {
                nodes.forEach(function (pt) {
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
                    ctx.fillStyle = "rgba(255, 255, 255, " + (0.45 + 0.45 * pt.env).toFixed(2) + ")";
                    ctx.fill();
                });
            }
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

            const targetAmp =
                audioState === "playing" ? 1.55 : audioState === "paused" ? 0.42 : 0.92;
            const targetSpeed =
                audioState === "playing" ? 0.075 : audioState === "paused" ? 0.008 : 0.028;

            currentAmp += (targetAmp - currentAmp) * 0.065;
            currentSpeed += (targetSpeed - currentSpeed) * 0.065;
            pointerEnergy += ((pointerActive ? 1 : 0) - pointerEnergy) * 0.09;

            drawSpectrumTicks(w, h, currentAmp);
            drawWave(w, h, currentAmp * 0.5, 4.0, 0.65, 0.16, 1, false);
            drawWave(w, h, currentAmp * 0.82, 6.2, -1.05, 0.34, 1.25, false);
            drawWave(w, h, currentAmp * 1.0, 8.6, 1.4, 0.9, 1.65, true);

            if (!reduceMotion) {
                phase += currentSpeed;
                window.requestAnimationFrame(renderFrame);
            }
        }

        resizeCanvas();
        window.addEventListener("resize", resizeCanvas);
        renderFrame();
    }

    // =========================================================================
    // 5. Efek Hidup Global: Spotlight Kursor, Spotlight Kartu, Scroll Dial & Reveal
    // =========================================================================
    const spotlightEl = document.getElementById("ambient-spotlight");
    if (spotlightEl && !reduceMotion && window.matchMedia("(pointer: fine)").matches) {
        let targetX = window.innerWidth * 0.5;
        let targetY = window.innerHeight * 0.25;
        let curX = targetX;
        let curY = targetY;
        let rafSpotlight = null;

        function animateSpotlight() {
            curX += (targetX - curX) * 0.09;
            curY += (targetY - curY) * 0.09;
            spotlightEl.style.transform =
                "translate3d(" + (curX - 260) + "px, " + (curY - 260) + "px, 0)";

            if (Math.abs(targetX - curX) > 0.5 || Math.abs(targetY - curY) > 0.5) {
                rafSpotlight = window.requestAnimationFrame(animateSpotlight);
            } else {
                rafSpotlight = null;
            }
        }

        window.addEventListener(
            "mousemove",
            function (e) {
                targetX = e.clientX;
                targetY = e.clientY;
                spotlightEl.classList.add("is-active");
                if (!rafSpotlight) {
                    rafSpotlight = window.requestAnimationFrame(animateSpotlight);
                }
            },
            { passive: true }
        );
    }

    // Efek spotlight halus mengikuti kursor di permukaan setiap kartu kaset
    if (!reduceMotion && window.matchMedia("(pointer: fine)").matches) {
        document.querySelectorAll(".cassette-card").forEach(function (card) {
            card.addEventListener("mousemove", function (e) {
                const rect = card.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                card.style.setProperty("--card-x", x + "px");
                card.style.setProperty("--card-y", y + "px");
            });
        });
    }

    // Scroll-driven radio dial needle di header
    const dialNeedle = document.getElementById("dial-needle");
    if (dialNeedle && !reduceMotion) {
        let ticking = false;
        window.addEventListener(
            "scroll",
            function () {
                if (ticking) return;
                ticking = true;
                window.requestAnimationFrame(function () {
                    const maxScroll = Math.max(
                        1,
                        document.documentElement.scrollHeight - window.innerHeight
                    );
                    const ratio = Math.min(1, window.scrollY / maxScroll);
                    const shift = (ratio - 0.5) * 6;
                    dialNeedle.style.transform = "translateX(" + shift.toFixed(1) + "px)";
                    ticking = false;
                });
            },
            { passive: true }
        );
    }

    // IntersectionObserver untuk animasi scroll reveal yang mulus & staggered
    const revealItems = Array.from(document.querySelectorAll(".reveal-item"));
    if (revealItems.length > 0) {
        if (!reduceMotion && "IntersectionObserver" in window) {
            let batchIndex = 0;
            const observer = new IntersectionObserver(
                function (entries) {
                    batchIndex = 0;
                    entries.forEach(function (entry) {
                        if (entry.isIntersecting) {
                            const el = entry.target;
                            el.style.setProperty("--reveal-delay", batchIndex * 65 + "ms");
                            el.classList.add("is-visible");
                            observer.unobserve(el);
                            batchIndex += 1;
                        }
                    });
                },
                { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
            );
            revealItems.forEach(function (item) {
                observer.observe(item);
            });
        } else {
            revealItems.forEach(function (item) {
                item.classList.add("is-visible");
            });
        }
    }

    // =========================================================================
    // 6. Jam WITA Live di Hero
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
    // 7. Hitung Mundur Pesan Terjadwal (WITA)
    // =========================================================================
    const unlockingIds = new Set();

    function pad2(num) {
        return String(num).padStart(2, "0");
    }

    async function checkAndUnlockCapsule(msgId) {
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

    function setCountdownValue(el, nextText) {
        if (!el) return;
        if (el.textContent !== nextText) {
            el.textContent = nextText;
            if (!reduceMotion) {
                el.classList.remove("tick-pop");
                void el.offsetWidth;
                el.classList.add("tick-pop");
            }
        }
    }

    function updateSingleCountdown(el, nowMs) {
        const iso = el.getAttribute("data-countdown");
        if (!iso) return;
        const targetMs = Date.parse(iso);
        if (Number.isNaN(targetMs)) return;

        let diffSec = Math.floor((targetMs - nowMs) / 1000);
        if (diffSec <= 0) {
            diffSec = 0;
            const card = el.closest(".cassette-card");
            const msgId = card
                ? card.getAttribute("data-message-id")
                : activeModalMessage
                ? String(activeModalMessage.id)
                : null;
            if (msgId) checkAndUnlockCapsule(msgId);
        }

        const days = Math.floor(diffSec / 86400);
        const hours = Math.floor((diffSec % 86400) / 3600);
        const minutes = Math.floor((diffSec % 3600) / 60);
        const seconds = diffSec % 60;

        setCountdownValue(el.querySelector('[data-cd="days"]'), pad2(days));
        setCountdownValue(el.querySelector('[data-cd="hours"]'), pad2(hours));
        setCountdownValue(el.querySelector('[data-cd="minutes"]'), pad2(minutes));
        setCountdownValue(el.querySelector('[data-cd="seconds"]'), pad2(seconds));
    }

    function updateAllCountdowns() {
        const nowMs = Date.now();
        document.querySelectorAll("[data-countdown]").forEach(function (el) {
            updateSingleCountdown(el, nowMs);
        });
    }

    if (document.querySelector("[data-countdown]") || detailCountdownRow) {
        updateAllCountdowns();
        window.setInterval(updateAllCountdowns, 1000);
    }

    syncGlobalAudioIndicators();
})();
