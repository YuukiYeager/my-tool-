# ⚡ MyTool — All-in-One Student Utility Hub

Aplikasi web utilitas serbaguna yang menghimpun berbagai kebutuhan harian mahasiswa dalam satu dashboard lokal yang cepat, modern, dan privat.

## ✨ Fitur Utama

### 📄 Dokumen & PDF
- **Gabung PDF (PDF Merge)**: Satukan beberapa file PDF tugas/makalah dan atur urutannya dengan mudah.
- **Kompres PDF (Perkecil Ukuran)**: 3 tingkat kompresi (*Ringan*, *Seimbang*, *Maksimal*) dengan perbandingan ukuran sebelum & sesudah agar lolos batas upload LMS/Google Classroom.
- **Pisah Halaman PDF (PDF Split)**: Ekstrak halaman tertentu (contoh: `1-3, 5, 8-10`).
- **Foto / Gambar ke PDF**: Ubah kumpulan foto catatan atau scan tugas (JPG/PNG/WebP) menjadi satu file PDF rapi (A4 atau ukuran asli).
- **Ekstrak Teks & Gambar PDF**: Salin teks bersih dari PDF per halaman (dengan optimasi teks Arab & tanda baca) atau preview & unduh seluruh gambar di dalam PDF (ZIP).
- **🔍 Ambil Teks dari Gambar (OCR)**: Ubah foto catatan, slide, atau **gambar hasil copy-paste (`Ctrl+V`) dari clipboard** menjadi teks otomatis (mendukung Bahasa Indonesia, Inggris, dan Bahasa Arab + optimasi tanda baca & arah teks).

### 🎬 Media & Gambar
- **Video, Shorts, Reels & Story Downloader**: Unduh video HD (hingga 1080p+), YouTube Shorts, Reels, Story (Instagram & Facebook via cookie browser / `cookies.txt`), atau audio MP3 dari **YouTube**, **Facebook**, **Instagram**, **TikTok**, **X/Twitter**, **Pinterest**, **Reddit**, dan 1000+ situs lain — sudah dilengkapi **FFmpeg** & **Deno** bawaan otomatis via `uv sync`!
- **Download Foto (Sosmed & Web)**: Ambil foto HD dari **Instagram**, **Pinterest**, **X/Twitter**, **Reddit**, **TikTok**, **Thumbnail YouTube HD**, dan halaman website mana pun, lengkap dengan preview galeri, unduh satuan, dan **Unduh Semua (ZIP)**.
- **Kompres & Konversi Gambar**: Perkecil ukuran foto dan ubah format ke WebP, JPEG, atau PNG.
- **QR Code Generator**: Buat dan unduh QR Code PNG untuk link Google Form, kuesioner skripsi, atau materi presentasi.

### 🎓 Produktivitas Kuliah
- **🎙️ Rekam & Transkrip Kuliah (Speech-to-Text)**: Rekam suara dosen di kelas & ubah ucapan menjadi teks *real-time* (Bahasa Indonesia, Inggris, Arab, Melayu) lengkap dengan visualizer mic, timestamp otomatis, penanda **⭐ Poin Penting**, unduh rekaman audio, transkrip file rekaman HP (MP3/M4A/WAV/WebM), simpan riwayat, dan ekspor `.txt` / `.md`.
- **Generator Sitasi & Daftar Pustaka**: Format otomatis gaya **APA 7th**, **IEEE**, **MLA 9th**, dan **Chicago** lengkap dengan *in-text citation* dan penyimpanan daftar pustaka.
- **Kalkulator IPS & IPK**: Hitung IPS semester berjalan dan simulasi proyeksi IPK kumulatif.
- **Pomodoro Focus Timer & Daftar Tugas**: Timer belajar 25/5/15 menit dengan notifikasi audio dan checklist deadline tugas.
- **Penghitung Kata & Rapikan Teks**: Hitung kata, karakter, paragraf, estimasi waktu presentasi, dan rapikan baris patah hasil copy-paste dari PDF.

## 🚀 Cara Menjalankan

### Prasyarat
- [uv](https://docs.astral.sh/uv/) (atau Python 3.11+)
- *(Opsional)* [FFmpeg](https://ffmpeg.org/) di `PATH` jika ingin merge kualitas video 1080p+ atau ekstrak audio ke format MP3. Tanpa FFmpeg, downloader tetap berjalan menggunakan format MP4/M4A langsung.

### Instalasi & Jalankan
```bash
# 1. Instal dependensi
uv sync

# 2. Jalankan server lokal
uv run python -m uvicorn app.main:app --reload
```

Atau di Windows, cukup klik dua kali file `run.bat`, lalu buka browser ke:
👉 **http://127.0.0.1:8000**

## 🌐 Deploy Online (Render / Railway / Koyeb / Docker)

Repository ini sudah dilengkapi **`Dockerfile`** & **`render.yaml`** yang otomatis memasang **Python 3.12 + FFmpeg + Deno + Node.js + `yt-dlp[default]`** di server cloud.

### Opsi 1: Deploy di Render (Gratis, 1-Klik via Docker)
1. Buka [render.com](https://render.com) → **New +** → **Web Service** → hubungkan repo GitHub ini.
2. Pastikan **Language / Runtime** dipilih **Docker** (otomatis membaca `Dockerfile` & `render.yaml`).
3. Klik **Deploy**. Setelah live, cek `/api/health` untuk memastikan `"ffmpeg_available": true` dan `"js_runtimes": ["deno", "node"]`.

### 🔐 Agar Download YouTube Lancar di Server Cloud (Mengatasi Anti-Bot IP Datacenter)
IP server cloud (Render/Railway/VPS) sering terkena verifikasi *"Sign in to confirm you're not a bot"* oleh YouTube. Agar pengunjung website online Anda tetap bisa download YouTube tanpa unggah cookie sendiri:
1. Login ke `youtube.com` di jendela **Incognito/Private** browser Anda, lalu ekspor cookie dengan ekstensi **Get cookies.txt LOCALLY** (pastikan domain `.youtube.com` ikut terekspor), lalu **langsung tutup** jendela Incognito tersebut agar cookie tidak cepat kedaluwarsa.
2. **Jangan pernah commit file cookie ke GitHub!** Simpan secara rahasia di dashboard hosting Anda lewat salah satu cara berikut:
   - **Render Secret Files (Rekomendasi):** masuk ke *Environment → Secret Files* → buat file bernama `cookies.txt` berisi isi file cookie Anda, lalu tambahkan Environment Variable:
     - `MYTOOL_COOKIES_FILE` = `/etc/secrets/cookies.txt`
   - **Railway / Koyeb / VPS (Environment Variable):** encode isi `cookies.txt` ke Base64 lalu pasang:
     - `MYTOOL_COOKIES_B64` = `<hasil-base64>`
   - *(Opsional)* Jika ingin meneruskan trafik lewat proxy residensial, tambahkan `MYTOOL_PROXY` = `socks5://...` atau `http://...`.

## 🧪 Menjalankan Pengujian
```bash
uv run python -m pytest
```

## 🗂️ Struktur Project
```text
my-tool/
├── app/
│   ├── main.py                  # FastAPI routes & static serving
│   └── services/
│       ├── pdf_service.py       # Merge, Compress, Split, Images-to-PDF
│       ├── media_service.py     # YouTube/Instagram/TikTok downloader (yt-dlp)
│       └── image_service.py     # Image compression & QR code generator
├── static/
│   ├── index.html               # Single-page UI
│   ├── styles.css               # Responsive dark/light theme styling
│   └── app.js                   # Frontend interactivity & client tools
├── tests/
│   └── test_api.py              # Automated API tests
├── pyproject.toml
├── run.bat
└── .gitignore
```
