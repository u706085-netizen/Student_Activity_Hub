# RANCANGAN DATABASE — STUDENT ACTIVITY HUB (SAH)
**Institusi:** Institut Bisnis dan Informatika Kosgoro 1957  
**Engine:** Supabase (PostgreSQL 15+ & Supabase Authentication `auth.users`)  
**Prinsip Pemisahan:** Terpisah sepenuhnya dari database CampusPass lama.

---

## 1. Struktur & Integrasi Supabase Authentication

- **Tabel Autentikasi:** `auth.users` (dikelola resmi oleh Supabase GoTrue; menyimpan password terenkripsi dan sesi token).
- **Tabel Profil Aplikasi:** `public.profiles` (hasil migrasi aman dari `public.users` pada `migrations/001_supabase_auth_profiles.sql` tanpa tabel duplikat):
  - `id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
  - `name`, `nim_nip`, `email`, `role` (`'mahasiswa' | 'panitia' | 'admin'`), `prodi`, `phone`, `is_active`, `created_at`, `updated_at`.
  - **Keamanan Password:** Tidak ada kolom `password` maupun `password_hash` pada `public.profiles`.
- **Trigger Auto-Profile (`on_auth_user_created`):**
  - Setiap pendaftaran baru di `auth.users` otomatis membuat baris di `public.profiles` dengan **default `role = 'mahasiswa'`** (tidak pernah mempercayai input role publik).
- **Trigger Proteksi Kolom (`trg_protect_profile_columns`):**
  - Pengguna non-admin yang terautentikasi (`auth.uid()`) dilarang mengubah nilai `role`, `is_active`, atau `id` miliknya sendiri.

---

## 2. Daftar Tabel & Relasi

1. **`profiles`** — Data identitas & peran (`mahasiswa`, `panitia`, `admin`) tertaut 1:1 ke `auth.users(id)`.
2. **`events`** — Informasi event (`id`, `title`, `category`, `organizer`, `event_date`, `start_time`, `end_time`, `location`, `quota`, `registered_count`, `skk_points`, `banner_url`, `description`, `status` [`pending` | `on` | `off`], `created_by -> profiles(id)`).
3. **`event_committee`** — Penugasan panitia per event (BR-06): `(event_id -> events(id), user_id -> profiles(id), assigned_by -> profiles(id))` unik.
4. **`registrations`** — Registrasi mahasiswa (`user_id -> profiles(id)`, `event_id -> events(id)`, `category_tier`, `status` [`confirmed` | `cancelled`]). Partial unique index `(user_id, event_id) WHERE status = 'confirmed'` menegakkan BR-01.
5. **`tickets`** — Relasi 1:1 dengan `registrations`, menyimpan kode unik teks format `SAH-XXXXXX` dan status (`active`, `used`, `cancelled`).
6. **`attendances`** — Relasi 1:1 dengan `tickets` (`ON DELETE RESTRICT`), mencatat `checked_in_at`, `checked_in_by -> profiles(id)`, dan `gate_name` (BR-05 & BR-07).

---

## 3. Kebijakan Row Level Security (RLS)

Seluruh 6 tabel mengaktifkan `ENABLE ROW LEVEL SECURITY` dengan fungsi helper `public.fn_current_user_role()` (`SECURITY DEFINER`) untuk mencegah rekursi RLS:

- **`profiles`:**
  - `SELECT` (`authenticated`): hanya profil sendiri (`auth.uid() = id`) atau `admin`.
  - `UPDATE` (`authenticated`): hanya profil sendiri (`auth.uid() = id`) atau `admin` (kolom `role`/`is_active` diproteksi trigger).
  - Akses `anon` dicabut seluruhnya.
- **`events`:**
  - `SELECT` (`anon`, `authenticated`): event `status = 'on'`, seluruh event untuk `admin`, atau event penugasan untuk `panitia`.
  - `ALL` (`authenticated`): hanya `admin`.
- **`event_committee`:**
  - `SELECT` (`authenticated`): baris penugasan milik panitia terkait (`user_id = auth.uid()`) atau `admin`.
  - `ALL` (`authenticated`): hanya `admin`.
- **`registrations`, `tickets`, `attendances`:**
  - `SELECT` (`authenticated`): hanya data milik mahasiswa terkait (`user_id = auth.uid()`), panitia yang ditugaskan pada event tersebut, atau `admin`.
  - Penulisan data transaksi (registrasi, pembatalan, check-in) diproses lewat endpoint backend PHP dan stored functions atomik.
  - **`SUPABASE_SERVICE_ROLE_KEY` tidak pernah diletakkan di frontend.**

---

## 4. Alur Provisioning Akun

- **Mahasiswa (Publik):** Register publik di `/register.html` → Backend membuat user di `auth.users` (role otomatis `'mahasiswa'` via trigger & backend).
- **Panitia & Admin (Terproteksi):** Tidak ada register publik. Akun dibuat/dikelola oleh Admin melalui panel **Dashboard Admin → Manajemen Pengguna** (`POST /api/admin/users`) atau script CLI `database/provision_auth_users.php` menggunakan `SUPABASE_SERVICE_ROLE_KEY` di server.
