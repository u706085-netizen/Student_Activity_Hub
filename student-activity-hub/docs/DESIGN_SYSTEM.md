# DESIGN FOUNDATION — STUDENT ACTIVITY HUB (SAH)
**Institusi:** Institut Bisnis dan Informatika Kosgoro 1957 (IBI-K57)  
**Tagline:** *"Discover. Participate. Grow."*  
**Karakteristik Brand:** Modern, Professional, Academic, Minimalist, Friendly, Trustworthy

---

## 1. Design System & Palet Warna

Seluruh antarmuka dibangun tanpa bergantung pada runtime Tailwind CDN menggunakan fondasi CSS3 modular (`css/tokens.css`, `css/layout.css`, `css/components.css`).

| Token | Nilai Hex | Peran Penggunaan |
|---|---|---|
| `--color-navy` | `#263B63` | Aksi utama (primary button), link aktif, indikator progres, aksen kartu tiket |
| `--color-navy-dark` | `#1E2D4D` | Hover primary button, sidebar operasional Admin/Panitia, panel brand auth, teks heading penting |
| `--color-soft-blue` | `#A9BEDB` | Border hover/highlight lembut, aksen sekunder pada sidebar gelap, border box kode tiket |
| `--color-light-blue` | `#E8EEF7` | Latar menu aktif, tint informasi/card highlight, focus ring input |
| `--color-bg` | `#F3F4F6` | Latar belakang utama aplikasi (light canvas nyaman dibaca) |
| `--color-surface` | `#FFFFFF` | Permukaan card, modal, navbar, form, tabel data |
| `--color-text-primary` | `#202938` | Judul, isi utama, nilai metrik, teks tabel |
| `--color-text-secondary` | `#64748B` | Subjudul, metadata jadwal/lokasi, label bantu |
| `--color-border` | `#E2E8F0` | Garis pemisah tipis yang konsisten untuk card, input, dan header |

**Aturan Visual Ketat:**
- Tidak menggunakan gradien dekoratif berlebihan maupun efek glassmorphism kabur.
- Warna semantik (`success`, `warning`, `danger`) hanya dipakai untuk indikator status fungsional (tiket aktif/hadir, pending approval, kuota penuh/bentrok/error).
- Tiket digital menampilkan kode unik teks (`SAH-XXXXXX`) dalam tipografi monospace kontras tinggi tanpa QR Code atau barcode.

---

## 2. Tipografi

- **Font Utama (`--font-sans`):** `Plus Jakarta Sans` dengan fallback sistem (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`).
- **Font Kode (`--font-mono`):** `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` untuk kode tiket (`SAH-XXXXXX`), NIM/NIP, jam acara, dan metrik tabel.

| Level | Class / Token | Ukuran | Bobot | Line Height |
|---|---|---|---|---|
| Display Hero | `.sah-h-display` | `clamp(2rem, 3.6vw, 2.75rem)` | 800 | 1.14 |
| Page Heading (H1) | `.sah-h1` | `clamp(1.45rem, 2.2vw, 1.85rem)` | 700 | 1.2 |
| Section Heading (H2) | `.sah-h2` | `clamp(1.125rem, 1.6vw, 1.3rem)` | 700 | 1.35 |
| Card Title (H3) | `.sah-h3` | `1rem` (16px) | 700 | 1.35 |
| Body Default | `body` | `0.9375rem` (15px) | 400 / 500 | 1.55 |
| Small / Label | `.sah-text-sm` | `0.875rem` (14px) | 500 / 600 | 1.5 |
| Meta / Caption | `.sah-text-xs` | `0.75rem` (12px) | 500 / 600 | 1.4 |
| Section Kicker | `.sah-kicker` | `0.6875rem` (11px) | 700 | Uppercase, tracking `0.08em` |

---

## 3. Komponen Utama (`css/components.css` & `js/components/ui.js`)

| Komponen | Class Utama | Spesifikasi Konsisten |
|---|---|---|
| **Button** | `.sah-btn`, `--primary`, `--secondary`, `--soft`, `--ghost`, `--danger` | Tinggi seragam `42px` (`36px` small, `48px` large), radius `10px`, mendukung spinner loading via `SAHUtils.setButtonLoading()` |
| **Card & KPI Tile** | `.sah-card`, `.sah-kpi-card`, `.sah-event-card` | Surface `#FFFFFF`, border `1px solid #E2E8F0`, radius `14px`–`18px`, shadow tipis |
| **Status Badge** | `.sah-badge` + `SAHUI.renderStatusBadge()` | Pill `9999px` dengan dot indikator untuk status event (`on`, `pending`, `off`), tiket (`active`, `used`, `cancelled`), dan role |
| **Form Controls** | `.sah-field`, `.sah-input`, `.sah-select`, `.sah-textarea` | Tinggi `42px`, radius `10px`, focus border `#263B63` + ring `#E8EEF7`, status error `.is-invalid` |
| **E-Ticket Card** | `.sah-ticket`, `.sah-ticket__code-box` | Strip aksen Navy atas, garis perforasi putus-putus dengan notch `#F3F4F6`, kotak kode monospace `SAH-XXXXXX` + tombol salin |
| **Data Table** | `.sah-table-wrap`, `.sah-table` | Scroll horizontal otomatis di layar sempit, header `#F8FAFC` uppercase, row hover `#E8EEF7` |
| **Modal & Toast** | `.sah-modal-backdrop`, `.sah-modal`, `.sah-toast` | Backdrop solid semi-transparan `#1E2D4D` 50%, toast stack bottom-right |
| **UI States** | `SAHUI.renderLoadingSkeletons()`, `renderEmptyState()`, `renderErrorState()` | Setiap halaman wajib menampilkan skeleton saat memuat, empty state dengan CTA relevan, dan error state dengan opsi muat ulang |

---

## 4. Sistem Navigasi & Arsitektur 11 Halaman

SAH menerapkan 3 shell navigasi yang seragam secara visual di seluruh 11 halaman:

### A. Public & Auth Shell (`64px` Topbar + Mobile Menu Panel)
- **1. Landing Page (`index.html`):** Logo SAH + IBI-K57, menu `Beranda`, `Daftar Event`, serta tombol `Masuk` / `Daftar` (otomatis berubah menjadi link `Dashboard` + `Profil` + `Keluar` jika sudah login).
- **2. Login (`login.html`) & 3. Register (`register.html`):** Split auth layout (`sah-auth-shell`) dengan panel kiri `#1E2D4D` identitas akademik SAH dan panel kanan formulir `#FFFFFF`.
- **5. Daftar Event (`pages/events/index.html`) & 6. Detail Event (`pages/events/detail.html`):** Menyesuaikan header secara otomatis untuk tamu (guest) maupun mahasiswa/panitia/admin yang sudah masuk.

### B. Student Portal Shell (Topbar + Mobile Bottom Navigation Bar)
Digunakan oleh role `peserta` pada:
- **4. Dashboard Mahasiswa (`pages/mahasiswa/dashboard.html`)**
- **5. Daftar Event (`pages/events/index.html`)** *(saat login)*
- **6. Detail Event (`pages/events/detail.html`)** *(saat login)*
- **7. Registrasi Event (`pages/events/register.html`)**
- **8. Tiket Saya (`pages/mahasiswa/tickets.html`)**
- **11. Profil Pengguna (`pages/profile.html`)** *(saat dibuka oleh mahasiswa)*

Navigasi utama desktop (`>= 768px`) pada topbar dan mobile bottom bar (`< 768px`) konsisten pada 4 menu inti:
1. `Beranda` → `pages/mahasiswa/dashboard.html`
2. `Daftar Event` → `pages/events/index.html`
3. `Tiket Saya` → `pages/mahasiswa/tickets.html`
4. `Profil` → `pages/profile.html`

### C. Operational Dashboard Shell (Sidebar `#1E2D4D` + Topbar `64px`)
Digunakan pada halaman kerja operasional:
- **9. Dashboard Admin (`pages/admin/dashboard.html`):** Section navigasi sidebar untuk `Overview`, `Manajemen Event`, `Penugasan Panitia`, `Manajemen Pengguna`, `Monitoring Kehadiran`, tautan cepat `Validasi Gerbang`, dan `Profil`.
- **10. Dashboard Panitia (`pages/panitia/dashboard.html`):** Section navigasi sidebar untuk `Validasi Gerbang`, `Manifest Peserta`, `Event Penugasan`, dan `Profil`.
- **11. Profil Pengguna (`pages/profile.html`):** Menyesuaikan shell sesuai role pengguna yang aktif.

---

## 5. Responsive Layout & Breakpoints

| Breakpoint | Perangkat Target | Perilaku Layout |
|---|---|---|
| `< 640px` | Smartphone (Portrait) | 1 kolom penuh; KPI grid 2 kolom; bottom bar mahasiswa aktif (`64px`); sidebar Admin/Panitia menjadi off-canvas drawer; tabel scroll horizontal |
| `640px – 767px` | Smartphone Landscape / Phablet | Event grid 2 kolom; padding container `16px`; header hamburger menu masih aktif |
| `768px – 1023px` | Tablet | Container padding `24px`; topbar nav desktop tampil; bottom nav mahasiswa tersembunyi; grid 2 kolom untuk form/tiket/event; sidebar Admin/Panitia tetap drawer |
| `>= 1024px` | Desktop / Laptop | Container max `1200px` (`1280px` workspace operasional); grid 3 kolom event & 4 kolom KPI; split grid 7:5 & 5:7; sidebar operasional `260px` sticky permanen |
