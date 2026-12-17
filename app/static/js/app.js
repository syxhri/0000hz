/**
 * 00.00 Hz — Skrip utama:
 * 1. Pemutar preview audio 30 detik (pause/resume, seek, sinkronisasi kartu <-> modal)
 * 2. Web Audio API real-time FFT & beat analyzer untuk osiloskop, header EQ, dan modal EQ
 * 3. Modal detail pesan dengan tautan unik /p/<public_id> (pushState, popstate, salin tautan)
 * 4. Animasi hidup: hero tuner lock-in, scroll reveal, spotlight kursor, dial scroll, jam WITA, hitung mundur
 */

(function () {
    "use strict";

    const reduceMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // =========================================================================
    // 1. Pemutar Audio Preview + Web Audio API Beat Analyzer
    // =========================================================================
    const audio = new Audio();
    audio.preload = "metadata";

    let audioCtx = null;
    let analyser = null;
    let mediaSource = null;
    let freqData = null;
    let timeData = null;
    let webAudioReady = false;

    function ensureWebAudio() {
        if (webAudioReady) {
            if (audioCtx && audioCtx.state === "suspended") {
                audioCtx.resume().catch(function () {});
            }
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        try {
            audioCtx = new AudioCtx();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.88;
            mediaSource = audioCtx.createMediaElementSource(audio);
            mediaSource.connect(analyser);
            analyser.connect(audioCtx.destination);

            freqData = new Uint8Array(analyser.frequencyBinCount);
            timeData = new Uint8Array(analyser.fftSize);
            webAudioReady = true;

            if (audioCtx.state === "suspended") {
                audioCtx.resume().catch(function () {});
            }
        } catch (_) {
            webAudioReady = false;
        }
    }

    let currentKey = null;
    let currentUrl = null;
    let currentFallbackUrl = null;
    let usedFallback = false;
    let currentTitle = "";
    let audioState = "idle"; // "idle" | "playing" | "paused"

    const waveStateLabel = document.getElementById("wave-state-label");
    const waveAudioState = document.getElementById("wave-audio-state");
    const detailModalEl = document.getElementById("message-detail-modal");
    const detailDialogEl = document.getElementById("detail-dialog");
    const detailProgressBar = document.getElementById("detail-progress-bar");
    const detailTimeCurrent = document.getElementById("detail-time-current");
    const detailTimeTotal = document.getElementById("detail-time-total");
    const headerEqSpans = Array.from(document.querySelectorAll("#header-eq-bars span"));
    const modalEqSpans = Array.from(document.querySelectorAll(".detail-wave-mini span"));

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

    function clearInlineEqStyles() {
        headerEqSpans.forEach(function (span) {
            span.style.transform = "";
            span.style.opacity = "";
        });
        modalEqSpans.forEach(function (span) {
            span.style.height = "";
            span.style.opacity = "";
        });
        document.documentElement.style.setProperty("--beat-energy", "0");
    }

    function syncGlobalAudioIndicators() {
        document.body.dataset.audioState = audioState;

        if (audioState !== "playing") {
            clearInlineEqStyles();
        }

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
                waveAudioState.textContent = "BEAT SYNC";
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
        currentFallbackUrl = null;
        usedFallback = false;
        currentTitle = "";
        syncAllTrackUI();
    }

    function togglePreview(btn) {
        const url = btn.getAttribute("data-preview-url");
        if (!url) return;

        const key = getTrackKeyFromButton(btn);
        const title = btn.getAttribute("data-song-title") || "";
        const fallbackUrl = btn.getAttribute("data-fallback-url") || "";

        // Jika track yang sama sedang diputar -> PAUSE (jangan reset currentTime)
        if (currentKey === key && audioState === "playing") {
            audio.pause();
            audioState = "paused";
            syncAllTrackUI();
            return;
        }

        // Jika track yang sama sedang dijeda -> RESUME dari posisi terakhir
        if (currentKey === key && audioState === "paused") {
            ensureWebAudio();
            audioState = "playing";
            syncAllTrackUI();
            audio.play().catch(function () {
                resetAudioState();
            });
            return;
        }

        // Track baru
        audio.pause();
        ensureWebAudio();

        currentKey = key;
        currentUrl = url;
        currentFallbackUrl = fallbackUrl;
        usedFallback = false;
        currentTitle = title;
        audioState = "playing";

        audio.src = url;
        syncAllTrackUI();
        audio.play().catch(function () {
            if (!usedFallback && currentFallbackUrl && currentFallbackUrl !== url) {
                usedFallback = true;
                audio.src = currentFallbackUrl;
                audio.play().catch(resetAudioState);
            } else {
                resetAudioState();
            }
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

    audio.addEventListener("error", function () {
        if (!usedFallback && currentFallbackUrl && currentFallbackUrl !== currentUrl) {
            usedFallback = true;
            audio.src = currentFallbackUrl;
            audio.play().catch(resetAudioState);
            return;
        }
        resetAudioState();
    });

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
    // 2. Modal Detail Pesan + Routing Tautan Unik (/p/<public_id>)
    // =========================================================================
    let activeModalMessage = null;
    let lastFocusedEl = null;
    let homePathBeforeModal = window.location.pathname.startsWith("/p/")
        ? "/"
        : window.location.pathname + window.location.search;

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

    function getMessagePublicId(msg) {
        return String(msg.public_id || msg.id || "");
    }

    function getMessageSharePath(msg) {
        if (msg.share_path) return msg.share_path;
        return "/p/" + encodeURIComponent(getMessagePublicId(msg));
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

        const pubId = getMessagePublicId(msg);
        activeModalMessage = msg;
        detailDialogEl.setAttribute("data-active-message-id", pubId);

        if (detailCode) {
            detailCode.textContent = pubId.toUpperCase() + " · " + (msg.channel_code || "CH-00");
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

            const playUrl = msg.audio_proxy_url || msg.song_preview_url || "";
            if (playUrl && detailPreviewBtn && detailScrubber && detailProgressTrack) {
                detailPreviewBtn.setAttribute("data-preview-url", playUrl);
                detailPreviewBtn.setAttribute("data-fallback-url", msg.song_preview_url || "");
                detailPreviewBtn.setAttribute("data-message-id", pubId);
                detailPreviewBtn.setAttribute("data-song-title", msg.song_title || "");
                detailPreviewBtn.classList.remove("is-hidden");

                detailProgressTrack.setAttribute("data-progress-for", pubId);
                detailProgressTrack.setAttribute("data-preview-url", playUrl);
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

    function openDetailModal(msg, triggerEl, skipHistoryPush) {
        if (!detailModalEl || !msg) return;
        lastFocusedEl = triggerEl || document.activeElement;
        populateDetailModal(msg);

        if (!skipHistoryPush && window.history && window.history.pushState) {
            if (!window.location.pathname.startsWith("/p/")) {
                homePathBeforeModal = window.location.pathname + window.location.search;
            }
            const targetPath = getMessageSharePath(msg);
            if (window.location.pathname !== targetPath) {
                window.history.pushState({ publicId: getMessagePublicId(msg) }, "", targetPath);
            }
        }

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

    function closeDetailModal(fromPopState) {
        if (!detailModalEl || !detailModalEl.classList.contains("is-open")) return;
        detailModalEl.classList.add("is-closing");
        detailModalEl.classList.remove("is-open");
        detailModalEl.setAttribute("aria-hidden", "true");
        document.body.classList.remove("modal-open");

        if (!fromPopState && window.history && window.history.replaceState) {
            if (window.location.pathname.startsWith("/p/")) {
                window.history.replaceState({}, "", homePathBeforeModal || "/");
            }
        }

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
            openDetailModal(msg, card, false);
        } catch (_) {
            // Abaikan bila payload rusak
        }
    }

    document.addEventListener("click", function (event) {
        if (event.target.closest("[data-close-modal='true']")) {
            closeDetailModal(false);
            return;
        }

        const card = event.target.closest(".cassette-card");
        if (!card) return;
        if (event.target.closest("a, button, .preview-progress-track")) return;
        openCardDetail(card);
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeDetailModal(false);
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

    window.addEventListener("popstate", function () {
        if (!window.location.pathname.startsWith("/p/")) {
            closeDetailModal(true);
        }
    });

    if (detailCloseBtn) {
        detailCloseBtn.addEventListener("click", function () {
            closeDetailModal(false);
        });
    }

    if (detailCopyLinkBtn) {
        detailCopyLinkBtn.addEventListener("click", function () {
            if (!activeModalMessage) return;
            const shareUrl = window.location.origin + getMessageSharePath(activeModalMessage);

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

    // Jika halaman dibuka langsung melalui tautan unik /p/<public_id>
    if (detailModalEl) {
        const initialPayloadEl = document.getElementById("initial-message-payload");
        if (initialPayloadEl) {
            try {
                const initialMsg = JSON.parse(initialPayloadEl.textContent);
                if (initialMsg) {
                    window.setTimeout(function () {
                        openDetailModal(initialMsg, null, true);
                    }, 120);
                }
            } catch (_) {}
        } else {
            // Kompatibilitas lama untuk query ?pesan=...
            const params = new URLSearchParams(window.location.search);
            const targetId = params.get("pesan");
            if (targetId) {
                const matchingCard = document.querySelector(
                    '.cassette-card[data-message-id="' + targetId + '"]'
                );
                if (matchingCard) {
                    window.setTimeout(function () {
                        openCardDetail(matchingCard);
                    }, 180);
                } else {
                    fetch("/api/messages/" + encodeURIComponent(targetId), {
                        headers: { Accept: "application/json" },
                    })
                        .then(function (r) {
                            return r.ok ? r.json() : null;
                        })
                        .then(function (data) {
                            if (data && data.message) {
                                openDetailModal(data.message, null, false);
                            }
                        })
                        .catch(function () {});
                }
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
    // 4. Kanvas Gelombang Soft & Fluid (Bezier Silk Ribbons + Beat Sync)
    // =========================================================================
    const canvas = document.getElementById("hz-canvas");
    let rollingBass = 0.12;
    let beatPulse = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothOverall = 0;

    function readLiveAudioMetrics() {
        if (audioState !== "playing" || !webAudioReady || !analyser || !freqData || !timeData) {
            beatPulse *= 0.91;
            smoothBass *= 0.9;
            smoothMid *= 0.9;
            smoothOverall *= 0.9;
            return {
                hasSignal: false,
                bass: smoothBass,
                mid: smoothMid,
                high: 0,
                overall: smoothOverall,
                beat: beatPulse,
            };
        }

        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        let bassSum = 0;
        for (let i = 1; i <= 7; i++) bassSum += freqData[i];
        const rawBass = bassSum / (7 * 255);

        let midSum = 0;
        for (let i = 8; i <= 28; i++) midSum += freqData[i];
        const rawMid = midSum / (21 * 255);

        let highSum = 0;
        for (let i = 29; i <= 64; i++) highSum += freqData[i];
        const rawHigh = highSum / (36 * 255);

        const rawOverall = rawBass * 0.52 + rawMid * 0.33 + rawHigh * 0.15;

        // Smoothing eksponensial agar pergerakan gelombang lembut dan organik
        smoothBass += (rawBass - smoothBass) * 0.14;
        smoothMid += (rawMid - smoothMid) * 0.14;
        smoothOverall += (rawOverall - smoothOverall) * 0.12;

        // Deteksi beat bass lembut dibandingkan rata-rata berjalan
        rollingBass = rollingBass * 0.93 + rawBass * 0.07;
        if (rawBass > rollingBass * 1.14 && rawBass > 0.13) {
            const kick = Math.min(1, (rawBass - rollingBass) * 3.0 + rawBass * 0.28);
            beatPulse += (Math.max(beatPulse, kick) - beatPulse) * 0.42;
        } else {
            beatPulse *= 0.91;
        }

        const hasSignal = rawOverall > 0.008 || smoothOverall > 0.01;

        // Gerakkan header EQ & modal EQ secara halus mengikuti frekuensi audio asli
        if (hasSignal) {
            const headerBins = [2, 5, 11, 20, 34];
            headerEqSpans.forEach(function (span, idx) {
                const v = (freqData[headerBins[idx]] || 0) / 255;
                const scale = Math.max(0.24, Math.min(1.15, 0.24 + v * 0.95));
                span.style.transform = "scaleY(" + scale.toFixed(2) + ")";
                span.style.opacity = (0.45 + v * 0.55).toFixed(2);
            });

            if (detailDialogEl && detailDialogEl.classList.contains("is-playing")) {
                const modalBins = [2, 4, 8, 14, 24, 38];
                modalEqSpans.forEach(function (span, idx) {
                    const v = (freqData[modalBins[idx]] || 0) / 255;
                    const px = Math.max(3, Math.round(3 + v * 10));
                    span.style.height = px + "px";
                    span.style.opacity = (0.4 + v * 0.6).toFixed(2);
                });
            }

            document.documentElement.style.setProperty(
                "--beat-energy",
                Math.min(1, smoothOverall * 0.78 + beatPulse * 0.45).toFixed(3)
            );
        }

        return {
            hasSignal: hasSignal,
            bass: smoothBass,
            mid: smoothMid,
            high: rawHigh,
            overall: smoothOverall,
            beat: beatPulse,
        };
    }

    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        let phase = 0;
        let currentAmp = 0.75;
        let currentSpeed = 0.018;
        let pointerX = 0.5;
        let smoothPointerX = 0.5;
        let pointerActive = false;
        let pointerEnergy = 0;

        // Buffer smoothing untuk bar spektrum & titik kurva Bezier
        const CURVE_POINTS = 28;
        const smoothedOffsets = new Float32Array(CURVE_POINTS);
        let smoothedBars = [];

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

        function drawSoftBackdropBars(w, h, energy, metrics) {
            const bars = Math.max(28, Math.floor(w / 18));
            if (smoothedBars.length !== bars) {
                smoothedBars = new Array(bars).fill(2);
            }
            const mid = h / 2;
            ctx.save();
            ctx.lineCap = "round";
            ctx.lineWidth = 2;

            for (let i = 0; i < bars; i++) {
                const t = (i + 0.5) / bars;
                const env = Math.pow(Math.sin(t * Math.PI), 1.45);
                let targetH;
                let alpha;

                if (metrics.hasSignal && freqData) {
                    const symDist = Math.abs(t - 0.5) * 2;
                    const binIndex = Math.min(
                        freqData.length - 1,
                        Math.max(1, Math.floor(Math.pow(symDist, 1.4) * 42) + 1)
                    );
                    const val = freqData[binIndex] / 255;
                    targetH = Math.max(2, val * h * (0.58 + metrics.beat * 0.22) * env);
                    alpha = 0.05 + val * 0.24 + metrics.beat * 0.08;
                } else {
                    const gentle = Math.abs(
                        Math.sin(t * 9 + phase * 0.85) * Math.cos(t * 4.5 - phase * 0.55)
                    );
                    targetH = Math.max(2, gentle * h * 0.26 * energy * env);
                    alpha = 0.035 + energy * 0.04;
                }

                smoothedBars[i] += (targetH - smoothedBars[i]) * 0.16;
                const barH = smoothedBars[i];
                const x = t * w;

                ctx.beginPath();
                ctx.moveTo(x, mid - barH / 2);
                ctx.lineTo(x, mid + barH / 2);
                ctx.strokeStyle = "rgba(255, 255, 255, " + Math.min(0.45, alpha).toFixed(3) + ")";
                ctx.stroke();
            }
            ctx.restore();
        }

        function traceSmoothSpline(pts) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length - 1; i++) {
                const xc = (pts[i].x + pts[i + 1].x) * 0.5;
                const yc = (pts[i].y + pts[i + 1].y) * 0.5;
                ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
            }
            const last = pts[pts.length - 1];
            ctx.lineTo(last.x, last.y);
        }

        function buildSilkPoints(w, h, ampScale, freq, speedOffset, phaseShift, audioWeight, metrics) {
            const mid = h / 2;
            const pts = [];

            for (let i = 0; i < CURVE_POINTS; i++) {
                const t = i / (CURVE_POINTS - 1);
                const x = t * w;
                // Envelope lembut agar kedua ujung menyatu halus ke sumbu tengah
                const env = Math.pow(Math.sin(t * Math.PI), 1.55);

                const distToPointer = Math.abs(t - smoothPointerX);
                const pointerBoost =
                    pointerEnergy > 0.005
                        ? Math.exp(-Math.pow(distToPointer * 5.2, 2)) * pointerEnergy * 0.55
                        : 0;

                // Gelombang organik dasar (2 harmonik rendah yang mengalir pelan)
                const organic =
                    Math.sin(t * Math.PI * freq + phase * speedOffset + phaseShift) * 0.72 +
                    Math.sin(t * Math.PI * (freq * 1.65) - phase * (speedOffset * 0.85) + phaseShift) * 0.28;

                // Modulasi halus dari spektrum frekuensi & beat audio asli
                let audioLift = 0;
                if (metrics.hasSignal && freqData && audioWeight > 0) {
                    const symDist = Math.abs(t - 0.5) * 2;
                    const bin = Math.min(
                        freqData.length - 1,
                        Math.max(1, Math.floor(symDist * 28) + 1)
                    );
                    const binEnergy = freqData[bin] / 255;
                    audioLift = (binEnergy * 0.65 + metrics.beat * 0.45) * audioWeight;
                }

                const targetYOffset =
                    organic * (h * 0.28 * (ampScale + audioLift) * (1 + pointerBoost) * env);

                if (audioWeight === 1) {
                    // Smoothing temporal ekstra lembut pada gelombang utama
                    smoothedOffsets[i] += (targetYOffset - smoothedOffsets[i]) * 0.18;
                    pts.push({ x: x, y: mid + smoothedOffsets[i] });
                } else {
                    pts.push({ x: x, y: mid + targetYOffset });
                }
            }

            return pts;
        }

        function drawSilkRibbon(pts, w, h, alpha, lineWidth, withGlow, fillAlpha) {
            const mid = h / 2;

            // Isi aura tipis lembut di sekitar gelombang utama
            if (fillAlpha > 0) {
                traceSmoothSpline(pts);
                ctx.lineTo(w, mid);
                ctx.lineTo(0, mid);
                ctx.closePath();

                const grad = ctx.createLinearGradient(0, mid - h * 0.4, 0, mid + h * 0.4);
                grad.addColorStop(0, "rgba(255, 255, 255, " + fillAlpha.toFixed(3) + ")");
                grad.addColorStop(0.5, "rgba(255, 255, 255, " + (fillAlpha * 0.2).toFixed(3) + ")");
                grad.addColorStop(1, "rgba(255, 255, 255, " + fillAlpha.toFixed(3) + ")");
                ctx.fillStyle = grad;
                ctx.fill();
            }

            ctx.save();
            traceSmoothSpline(pts);
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "rgba(255, 255, 255, " + alpha.toFixed(3) + ")";
            ctx.lineWidth = lineWidth;

            if (withGlow) {
                ctx.shadowColor = "rgba(255, 255, 255, 0.35)";
                ctx.shadowBlur = 12;
            }

            ctx.stroke();
            ctx.restore();
        }

        function renderFrame() {
            const rect = canvas.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;

            ctx.clearRect(0, 0, w, h);

            const metrics = readLiveAudioMetrics();

            // Garis sumbu tengah sangat halus dengan pudar di kedua ujung
            const axisGrad = ctx.createLinearGradient(0, 0, w, 0);
            const axisAlpha = 0.06 + metrics.beat * 0.08;
            axisGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
            axisGrad.addColorStop(0.2, "rgba(255, 255, 255, " + axisAlpha.toFixed(3) + ")");
            axisGrad.addColorStop(0.8, "rgba(255, 255, 255, " + axisAlpha.toFixed(3) + ")");
            axisGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.beginPath();
            ctx.moveTo(0, h / 2);
            ctx.lineTo(w, h / 2);
            ctx.strokeStyle = axisGrad;
            ctx.lineWidth = 1;
            ctx.stroke();

            const targetAmp =
                audioState === "playing"
                    ? metrics.hasSignal
                        ? 0.72 + metrics.overall * 1.15 + metrics.beat * 0.45
                        : 1.1
                    : audioState === "paused"
                    ? 0.32
                    : 0.72;
            const targetSpeed =
                audioState === "playing"
                    ? 0.026 + metrics.overall * 0.042 + metrics.beat * 0.024
                    : audioState === "paused"
                    ? 0.005
                    : 0.017;

            currentAmp += (targetAmp - currentAmp) * 0.08;
            currentSpeed += (targetSpeed - currentSpeed) * 0.07;
            pointerEnergy += ((pointerActive ? 1 : 0) - pointerEnergy) * 0.07;
            smoothPointerX += (pointerX - smoothPointerX) * 0.1;

            drawSoftBackdropBars(w, h, currentAmp, metrics);

            // 4 lapisan gelombang sutra (silk ribbons) yang lembut & saling melengkapi
            const ribbonBack = buildSilkPoints(w, h, currentAmp * 0.58, 2.4, 0.65, 0.8, 0.35, metrics);
            const ribbonMid = buildSilkPoints(w, h, currentAmp * 0.82, 3.2, -0.9, 1.9, 0.65, metrics);
            const ribbonEcho = buildSilkPoints(w, h, currentAmp * 0.92, 4.0, 1.05, 0.35, 0.5, metrics);
            const ribbonMain = buildSilkPoints(w, h, currentAmp * 1.0, 3.6, 1.25, 0, 1.0, metrics);

            drawSilkRibbon(ribbonBack, w, h, 0.13, 1.1, false, 0);
            drawSilkRibbon(ribbonMid, w, h, 0.26, 1.35, false, 0.045 + metrics.beat * 0.04);
            drawSilkRibbon(ribbonEcho, w, h, 0.42, 1.4, false, 0);
            drawSilkRibbon(
                ribbonMain,
                w,
                h,
                0.86 + metrics.beat * 0.14,
                1.8 + metrics.beat * 0.5,
                true,
                0.065 + metrics.beat * 0.06
            );

            if (!reduceMotion) {
                phase += currentSpeed;
                window.requestAnimationFrame(renderFrame);
            }
        }

        resizeCanvas();
        window.addEventListener("resize", resizeCanvas);
        renderFrame();
    } else if (!reduceMotion) {
        function eqLoop() {
            if (audioState === "playing") {
                readLiveAudioMetrics();
            }
            window.requestAnimationFrame(eqLoop);
        }
        window.requestAnimationFrame(eqLoop);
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
            } catch (_) {}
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
                ? getMessagePublicId(activeModalMessage)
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
