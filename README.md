# 00.00 Hz

> **frekuensi untuk yang tak sempat terucap**

**00.00 Hz** adalah aplikasi web bertema *radio tengah malam* untuk mengirim pesan anonim yang ditemani sebuah lagu, lengkap dengan fitur **kapsul waktu (zona WITA)** dan **panel moderasi admin**. Seluruh antarmuka menggunakan Bahasa Indonesia dengan desain kartu kaset analog yang mengutamakan tampilan HP (*mobile-first*) namun tetap rapi di layar laptop.

---

## Fitur Utama

1. **Kirim Pesan Anonim (Tanpa Login)**
   - Masukkan nama penerima, isi pesan (maksimal 500 karakter dengan penghitung otomatis), kategori (`rindu`, `maaf`, `terima kasih`, `semangat`), dan satu lagu pengiring.
2. **Pencarian Lagu via iTunes Search API**
   - Dipanggil melalui backend (`/api/songs/search?q=...`) tanpa API key (`country=ID`, `entity=song`, `limit=10`) dengan *debounce* 350 ms di frontend.
   - Menampilkan sampul album, judul, artis, dan **preview audio 30 detik** yang memutar animasi gulungan pita kaset.
3. **Tautan Lintas Platform Musik**
   - Setiap kartu kaset menyertakan tombol **Buka di Apple Music** (`trackViewUrl`), **Buka di Spotify**, dan **Buka di YT Music** dengan kata pencarian yang sudah di-*URL-encode*.
4. **Beranda Interaktif**
   - Menampilkan pesan terbaru dalam bentuk kartu kaset, dilengkapi pencarian nama penerima dan filter kategori.
5. **Kapsul Waktu (Zona WITA / UTC+8)**
   - Opsional saat mengirim pesan: kunci pesan hingga tanggal dan jam tertentu (WITA).
   - **Keamanan Kapsul**: sebelum waktunya tiba, isi pesan dan informasi lagu **tidak pernah dikirim** oleh server ke browser. Browser hanya menerima stempel waktu buka untuk menampilkan hitung mundur (*countdown*).
6. **Panel Moderasi Admin (`/admin`)**
   - Login memakai kata sandi dari `.env` untuk menyembunyikan, menampilkan kembali, atau menghapus pesan secara permanen.

---

## Teknologi & Keamanan

- **Backend**: Python 3.12, Flask, Jinja2, Gunicorn
- **Frontend**: HTML5, Vanilla CSS, Vanilla JavaScript
- **Database**: MariaDB (dibundling langsung di dalam image Docker) dengan volume persisten `/var/lib/mysql`, serta tetap mendukung MariaDB eksternal via `DB_HOST`
- **Keamanan**:
  - Query SQL berparameter (`PyMySQL`) untuk mencegah SQL Injection
  - Autoescaping Jinja2 + validasi skema URL (`http`/`https`) + manipulasi DOM aman (`textContent`) untuk mencegah XSS
  - Proteksi CSRF global (`Flask-WTF` `CSRFProtect`) pada seluruh form `POST`
  - Verifikasi kata sandi admin menggunakan `hmac.compare_digest`
  - Seluruh rahasia disimpan di `.env` (`.env` diabaikan oleh `.gitignore`)

---

## Cara Menjalankan Langsung dengan Docker (Bundled DB)

MariaDB sudah dibundling langsung di dalam image Docker sehingga tidak perlu instalasi atau setup database manual.

```bash
docker run -d \
  --name 0000hz \
  -p 8080:8000 \
  -v 0000hz_data:/var/lib/mysql \
  -e ADMIN_PASSWORD=password-admin-anda \
  syxhri/0000hz:latest
```

- Saat pertama kali dijalankan, container otomatis menginisialisasi MariaDB, membuat database dan user (`DB_PASSWORD` dan `SECRET_KEY` dibuat acak dan disimpan di volume jika tidak diatur), membuat tabel, serta mengisi 5 data contoh **sekali saja tanpa duplikat**.
- Jika ingin memakai database MariaDB eksternal, cukup tambahkan `-e DB_HOST=<host-db> -e DB_USER=<user> -e DB_PASSWORD=<pass>`.

---

## Cara Menjalankan (Build Lokal)

Pastikan **Docker** dan **Docker Compose** sudah terpasang.

1. **(Opsional) Salin file konfigurasi lingkungan:**
   ```bash
   cp .env.example .env
   ```
   Buka file `.env`, lalu ubah `SECRET_KEY` dan `ADMIN_PASSWORD` dengan nilai rahasia milikmu. `DB_PASSWORD` boleh dikosongkan pada mode bundled (akan dibuat otomatis di volume).

2. **Bangun dan jalankan container:**
   ```bash
   docker compose up -d --build
   ```
   Container akan otomatis menyalakan MariaDB internal, membuat tabel, mengisi 5 data contoh (4 pesan terbuka + 1 kapsul waktu terkunci) **sekali saja tanpa duplikat**, lalu menjalankan Gunicorn.

3. **Akses aplikasi di browser:**
   - Beranda: `http://localhost:8080`
   - Kirim Pesan: `http://localhost:8080/kirim`
   - Panel Admin: `http://localhost:8080/admin`

4. **Menghentikan aplikasi:**
   ```bash
   docker compose down
   ```
   *(Tambahkan `-v` hanya jika ingin menghapus seluruh data volume MariaDB.)*

---

## Cara Menjalankan dari Docker Hub (Tanpa Source Code)

Jika kamu hanya ingin menjalankan aplikasi di komputer/server lain menggunakan Compose tanpa meng-clone seluruh source code, cukup siapkan `docker-compose.hub.yml` (dan opsional `.env`):

1. (Opsional) Buat file `.env` untuk mengatur `ADMIN_PASSWORD`, `SECRET_KEY`, atau `DOCKERHUB_USERNAME`.
2. Jalankan:
   ```bash
   docker compose -f docker-compose.hub.yml pull
   docker compose -f docker-compose.hub.yml up -d
   ```
3. Buka `http://localhost:8080`.

---

## Cara Push ke GitHub

1. Pastikan file `.env` **tidak** muncul di `git status` (karena sudah tercantum di `.gitignore`):
   ```bash
   git status
   ```
2. Commit perubahan dan push ke repository GitHub:
   ```bash
   git add .
   git commit -m "Implementasi aplikasi web 00.00 Hz"
   git branch -M main
   git remote add origin https://github.com/<username-github>/0000hz.git
   git push -u origin main
   ```

---

## Cara Build & Push Image ke Docker Hub

1. Login ke akun Docker Hub melalui terminal:
   ```bash
   docker login
   ```
2. Build image dengan tag `<username-dockerhub>/0000hz:latest`:
   ```bash
   docker build -t <username-dockerhub>/0000hz:latest .
   ```
3. Push image ke Docker Hub:
   ```bash
   docker push <username-dockerhub>/0000hz:latest
   ```
4. Setelah berhasil, siapa pun dapat menjalankan aplikasi menggunakan `docker-compose.hub.yml` tanpa perlu memiliki source code.

---

## Penjelasan Struktur Kode (Bahan Presentasi)

```text
0000hz/
├── app/
│   ├── __init__.py          # Application factory Flask, proteksi CSRF, header keamanan, error handler
│   ├── config.py            # Memuat seluruh konfigurasi & rahasia dari environment (.env)
│   ├── db.py                # Koneksi MariaDB, inisialisasi tabel & seed idempotent, query berparameter
│   ├── itunes.py            # Integrasi iTunes Search API (country=ID) & generator tautan Spotify/YT Music
│   ├── security.py          # Konversi zona waktu WITA (Asia/Makassar), sanitasi URL, verifikasi admin
│   ├── routes/
│   │   ├── main.py          # Rute publik: beranda (/), kirim (/kirim), API lagu & API buka kapsul
│   │   └── admin.py         # Rute admin: login (/admin/login), moderasi (/admin), sembunyikan, hapus
│   ├── templates/
│   │   ├── base.html        # Kerangka dasar tema radio tengah malam (header 00.00 Hz, flash, footer)
│   │   ├── index.html       # Halaman beranda dengan pencarian nama penerima & filter kategori
│   │   ├── _cassette_card.html # Komponen kartu kaset (mode terbuka & mode kapsul waktu terkunci)
│   │   ├── send.html        # Formulir kirim pesan, pencarian lagu, dan toggle kapsul waktu WITA
│   │   ├── admin_login.html # Halaman masuk admin
│   │   ├── admin.html       # Panel moderasi pesan (statistik, sembunyikan/tampilkan, hapus)
│   │   └── error.html       # Halaman galat 400/404/500 berbahasa Indonesia
│   └── static/
│       ├── css/style.css    # Styling tema radio tengah malam, kartu kaset, animasi reel, responsif HP
│       └── js/
│           ├── app.js       # Pemutar audio preview 30 detik (1 aktif) & hitung mundur kapsul waktu
│           └── send.js      # Debounce pencarian lagu, counter 500 karakter, toggle kapsul waktu
├── docker/
│   └── entrypoint.sh        # Menunggu DB siap -> inisialisasi skema & seed -> jalankan Gunicorn
├── wsgi.py                  # Entry point WSGI yang dipanggil oleh Gunicorn
├── Dockerfile               # Image produksi Python 3.12-slim dengan user non-root
├── docker-compose.yml       # Orkestrasi lokal (build image dari Dockerfile + MariaDB + volume)
├── docker-compose.hub.yml   # Orkestrasi produksi memakai image Docker Hub tanpa source code
├── requirements.txt         # Daftar pustaka Python dengan versi terkunci
├── .env.example             # Contoh konfigurasi variabel lingkungan (aman untuk di-commit)
└── README.md                # Dokumentasi penggunaan dan panduan presentasi
```

### Poin Kunci Saat Presentasi

- **Mengapa iTunes Search API dipanggil dari backend (`app/itunes.py`)?**
  Agar frontend hanya memanggil endpoint internal (`/api/songs/search`), memudahkan normalisasi data, validasi URL, dan menjaga kontrol penuh atas format respons serta penanganan error.
- **Bagaimana Kapsul Waktu dijamin aman (`app/db.py` & `app/security.py`)?**
  Waktu input pengguna ditafsirkan sebagai **WITA (`Asia/Makassar`, UTC+8)** lalu disimpan dalam UTC di MariaDB. Saat `serialize_message_for_public()` dijalankan, jika waktu server masih sebelum `unlock_at`, fungsi langsung mengembalikan objek tanpa atribut `content` maupun data lagu sama sekali — sehingga tidak bisa diintip lewat *Inspect Element* atau *Network Tab*.
- **Mengapa data contoh tidak pernah terduplikasi (`app/db.py`)?**
  Tabel `app_meta` mencatat penanda `initial_seed_done = 1` dan kolom `seed_key` bersifat `UNIQUE` dengan `INSERT IGNORE`, serta inisialisasi dijalankan sekali di `docker/entrypoint.sh` sebelum worker Gunicorn dimulai.
