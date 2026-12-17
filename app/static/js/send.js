/**
 * 00.00 Hz — Skrip halaman Kirim Pesan:
 * 1. Penghitung karakter (maks 500)
 * 2. Pencarian lagu iTunes melalui backend (/api/songs/search) dengan debounce
 * 3. Pemilihan lagu & pratinjau aman (tanpa innerHTML dari input pengguna)
 * 4. Toggle kapsul waktu (WITA)
 */

(function () {
    "use strict";

    // =========================================================================
    // 1. Penghitung Karakter Isi Pesan
    // =========================================================================
    const contentEl = document.getElementById("content");
    const counterEl = document.getElementById("char-counter");

    function updateCounter() {
        if (!contentEl || !counterEl) return;
        const len = contentEl.value.length;
        counterEl.textContent = len + " / 500";
        counterEl.classList.toggle("is-warn", len >= 440 && len < 500);
        counterEl.classList.toggle("is-limit", len >= 500);
    }

    if (contentEl) {
        updateCounter();
        contentEl.addEventListener("input", updateCounter);
    }

    // =========================================================================
    // 2. Pencarian Lagu iTunes (Debounce 350ms)
    // =========================================================================
    const searchInput = document.getElementById("song-search-input");
    const statusEl = document.getElementById("song-search-status");
    const resultsList = document.getElementById("song-results-list");

    const selectedBox = document.getElementById("selected-song-box");
    const selectedArtwork = document.getElementById("selected-song-artwork");
    const selectedTitle = document.getElementById("selected-song-title");
    const selectedArtist = document.getElementById("selected-song-artist");
    const clearSongBtn = document.getElementById("clear-song-btn");

    const hiddenTrackId = document.getElementById("song_track_id");
    const hiddenTitle = document.getElementById("song_title");
    const hiddenArtist = document.getElementById("song_artist");
    const hiddenArtwork = document.getElementById("song_artwork");
    const hiddenPreview = document.getElementById("song_preview_url");
    const hiddenApple = document.getElementById("song_apple_url");

    let debounceTimer = null;
    let activeAbortController = null;

    function selectSong(song) {
        if (window.ZeroHzAudio) window.ZeroHzAudio.stop();

        hiddenTrackId.value = song.trackId || "";
        hiddenTitle.value = song.title || "";
        hiddenArtist.value = song.artist || "";
        hiddenArtwork.value = song.artwork || "";
        hiddenPreview.value = song.previewUrl || "";
        hiddenApple.value = song.appleMusicUrl || "";

        selectedTitle.textContent = song.title || "";
        selectedArtist.textContent = song.artist || "";
        if (song.artwork) {
            selectedArtwork.src = song.artwork;
            selectedArtwork.classList.remove("is-hidden");
        } else {
            selectedArtwork.removeAttribute("src");
            selectedArtwork.classList.add("is-hidden");
        }

        selectedBox.classList.remove("is-hidden");
        selectedBox.classList.remove("pop-in");
        void selectedBox.offsetWidth;
        selectedBox.classList.add("pop-in");
        resultsList.replaceChildren();
        statusEl.textContent = "Lagu dipilih.";
    }

    function clearSelectedSong() {
        hiddenTrackId.value = "";
        hiddenTitle.value = "";
        hiddenArtist.value = "";
        hiddenArtwork.value = "";
        hiddenPreview.value = "";
        hiddenApple.value = "";

        selectedBox.classList.add("is-hidden");
        statusEl.textContent = "";
        if (searchInput) searchInput.focus();
    }

    if (clearSongBtn) {
        clearSongBtn.addEventListener("click", clearSelectedSong);
    }

    function renderSongResults(songs) {
        resultsList.replaceChildren();

        if (!songs || songs.length === 0) {
            statusEl.textContent = "Lagu tidak ditemukan. Coba kata kunci lain.";
            return;
        }

        statusEl.textContent = "Menampilkan " + songs.length + " lagu:";

        songs.forEach(function (song, index) {
            const item = document.createElement("div");
            item.className = "song-result-item";
            item.style.setProperty("--item-index", String(index));
            item.setAttribute("role", "option");

            if (song.artwork) {
                const img = document.createElement("img");
                img.className = "song-cover";
                img.src = song.artwork;
                img.alt = "Sampul " + song.title;
                img.width = 52;
                img.height = 52;
                img.loading = "lazy";
                item.appendChild(img);
            } else {
                const fallback = document.createElement("div");
                fallback.className = "song-cover song-cover-fallback";
                const dot = document.createElement("span");
                dot.className = "vinyl-dot";
                fallback.appendChild(dot);
                item.appendChild(fallback);
            }

            const info = document.createElement("div");
            info.className = "song-info";

            const titleEl = document.createElement("p");
            titleEl.className = "song-title";
            titleEl.textContent = song.title;

            const artistEl = document.createElement("p");
            artistEl.className = "song-artist";
            artistEl.textContent = song.artist + (song.album ? " · " + song.album : "");

            info.appendChild(titleEl);
            info.appendChild(artistEl);
            item.appendChild(info);

            const actions = document.createElement("div");
            actions.className = "song-result-actions";

            if (song.previewUrl) {
                const previewBtn = document.createElement("button");
                previewBtn.type = "button";
                previewBtn.className = "preview-btn mono-text";
                previewBtn.setAttribute("data-preview-url", song.audioProxyUrl || song.previewUrl);
                previewBtn.setAttribute("data-fallback-url", song.previewUrl);
                previewBtn.setAttribute("data-song-title", song.title);
                previewBtn.setAttribute("aria-label", "Putar atau jeda preview " + song.title);

                const iconSpan = document.createElement("span");
                iconSpan.className = "preview-icon";
                iconSpan.textContent = "▶";
                const lblSpan = document.createElement("span");
                lblSpan.className = "preview-label";
                lblSpan.textContent = "30 dtk";

                previewBtn.appendChild(iconSpan);
                previewBtn.appendChild(lblSpan);
                actions.appendChild(previewBtn);
            }

            const pickBtn = document.createElement("button");
            pickBtn.type = "button";
            pickBtn.className = "btn-pick-song";
            pickBtn.textContent = "Pilih";
            pickBtn.addEventListener("click", function () {
                selectSong(song);
            });
            actions.appendChild(pickBtn);

            item.appendChild(actions);
            resultsList.appendChild(item);
        });
    }

    async function performSongSearch(query) {
        if (activeAbortController) {
            activeAbortController.abort();
        }
        activeAbortController = new AbortController();

        statusEl.textContent = "Mencari lagu...";
        statusEl.classList.add("is-loading");
        try {
            const resp = await fetch("/api/songs/search?q=" + encodeURIComponent(query), {
                signal: activeAbortController.signal,
                headers: { Accept: "application/json" },
            });
            const data = await resp.json();
            statusEl.classList.remove("is-loading");
            if (!resp.ok) {
                resultsList.replaceChildren();
                statusEl.textContent = data.error || "Gagal mencari lagu. Coba lagi.";
                return;
            }
            renderSongResults(data.results || []);
        } catch (err) {
            if (err.name === "AbortError") return;
            statusEl.classList.remove("is-loading");
            resultsList.replaceChildren();
            statusEl.textContent = "Tidak dapat terhubung ke server pencarian lagu.";
        }
    }

    if (searchInput) {
        searchInput.addEventListener("input", function () {
            const q = searchInput.value.trim();
            window.clearTimeout(debounceTimer);

            if (q.length < 2) {
                resultsList.replaceChildren();
                statusEl.classList.remove("is-loading");
                statusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf..." : "";
                return;
            }

            debounceTimer = window.setTimeout(function () {
                performSongSearch(q);
            }, 350);
        });
    }

    // =========================================================================
    // 3. Toggle Jadwal Buka (WITA)
    // =========================================================================
    const capsuleCheckbox = document.getElementById("enable_capsule");
    const capsuleFields = document.getElementById("capsule-time-fields");
    const unlockAtInput = document.getElementById("unlock_at");

    function syncCapsuleFields() {
        if (!capsuleCheckbox || !capsuleFields) return;
        const enabled = capsuleCheckbox.checked;
        capsuleFields.classList.toggle("is-open", enabled);
        if (unlockAtInput) {
            unlockAtInput.required = enabled;
        }
    }

    if (capsuleCheckbox) {
        syncCapsuleFields();
        capsuleCheckbox.addEventListener("change", syncCapsuleFields);
    }

    // =========================================================================
    // 3b. Toggle Kategori Custom
    // =========================================================================
    const categoryRadios = document.querySelectorAll('input[name="category"]');
    const customCategoryWrap = document.getElementById("custom-category-wrap");
    const customCategoryInput = document.getElementById("custom_category");

    function syncCustomCategory(shouldFocus) {
        if (!customCategoryWrap || !customCategoryInput) return;
        const checked = document.querySelector('input[name="category"]:checked');
        const isCustom = checked && checked.value === "__custom__";
        customCategoryWrap.classList.toggle("is-open", Boolean(isCustom));
        customCategoryInput.required = Boolean(isCustom);
        if (isCustom && shouldFocus) {
            window.setTimeout(function () {
                customCategoryInput.focus();
            }, 120);
        }
    }

    if (categoryRadios.length > 0) {
        syncCustomCategory(false);
        categoryRadios.forEach(function (radio) {
            radio.addEventListener("change", function () {
                syncCustomCategory(true);
            });
        });
    }

    // =========================================================================
    // 4. Validasi Ringan Sebelum Kirim
    // =========================================================================
    const form = document.getElementById("send-message-form");
    if (form) {
        form.addEventListener("submit", function (event) {
            if (!hiddenTitle.value.trim() || !hiddenArtist.value.trim()) {
                event.preventDefault();
                statusEl.textContent = "Pilih satu lagu terlebih dahulu sebelum mengirim pesan.";
                if (searchInput) searchInput.focus();
            }
        });
    }
})();
