# ⚡ MyTool — All-in-One Student Utility Hub

Aplikasi web utilitas serbaguna yang menghimpun berbagai kebutuhan harian mahasiswa dalam satu dashboard lokal yang cepat, modern, dan privat.

## ✨ Fitur Utama

### 📄 Dokumen & PDF
- **Gabung PDF (PDF Merge)**: Satukan beberapa file PDF tugas/makalah dan atur urutannya dengan mudah.
- **Kompres PDF (Perkecil Ukuran)**: 3 tingkat kompresi (*Ringan*, *Seimbang*, *Maksimal*) dengan perbandingan ukuran sebelum & sesudah agar lolos batas upload LMS/Google Classroom.
- **Pisah Halaman PDF (PDF Split)**: Ekstrak halaman tertentu (contoh: `1-3, 5, 8-10`).
- **Foto / Gambar ke PDF**: Ubah kumpulan foto catatan atau scan tugas (JPG/PNG/WebP) menjadi satu file PDF rapi (A4 atau ukuran asli).

### 🎬 Media & Gambar
- **Video, Shorts, Reels & Story Downloader**: Unduh video HD (hingga 1080p+), YouTube Shorts, Reels, Story (Instagram & Facebook via cookie browser / `cookies.txt`), atau audio MP3 dari **YouTube**, **Facebook**, **Instagram**, **TikTok**, **X/Twitter**, **Pinterest**, **Reddit**, dan 1000+ situs lain — sudah dilengkapi **FFmpeg** & **Deno** bawaan otomatis via `uv sync`!
- **Kompres & Konversi Gambar**: Perkecil ukuran foto dan ubah format ke WebP, JPEG, atau PNG.
- **QR Code Generator**: Buat dan unduh QR Code PNG untuk link Google Form, kuesioner skripsi, atau materi presentasi.

### 🎓 Produktivitas Kuliah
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
