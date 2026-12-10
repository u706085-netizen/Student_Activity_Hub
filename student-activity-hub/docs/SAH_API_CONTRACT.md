# KONTRAK API — STUDENT ACTIVITY HUB (SAH)
**Institusi:** IBI Kosgoro 1957  
**Base URL:** `/api`  
**Autentikasi:** `Authorization: Bearer <supabase_access_token>`

---

## 1. Health & Supabase Authentication
- `GET /api/health` — Cek status REST API SAH & integrasi Supabase Auth.
- `POST /api/auth/login` — Login ke Supabase Auth (`email_or_nim`, `password`, opsional `portal_role`: `mahasiswa | panitia | admin`). Role dan `is_active` diverifikasi terhadap `public.profiles`.
- `POST /api/auth/register` — Registrasi publik khusus akun mahasiswa (`role` selalu `'mahasiswa'`, menolak request role lain dengan HTTP 403).
- `POST /api/auth/refresh` — Memperbarui session menggunakan `refresh_token`.
- `POST /api/auth/logout` — Mencabut session Supabase Auth di server.
- `GET /api/auth/me` — Mengambil profil live dari `public.profiles` untuk verifikasi session & role.

## 2. Profil Pengguna
- `GET /api/user/profile` — Ambil profil lengkap & ringkasan metrik sesuai role.
- `PATCH /api/user/profile` — Perbarui `name`, `prodi`, `phone`, serta ubah kata sandi via Supabase Auth Admin API (menolak perubahan `role` sendiri).

## 3. Event Discovery & Management
- `GET /api/events?category=&q=&open_only=1` — Daftar event berstatus `on`.
- `GET /api/events/{id}` — Detail event, daftar panitia, serta status pendaftaran/konflik jadwal bagi mahasiswa yang login.
- `POST /api/events` — Pengajuan/pembuatan event (`admin` → langsung `on`; `panitia` → `pending` + masuk `event_committee`).
- `PUT|PATCH /api/events/{id}` — Sunting event (`admin`: semua event; `panitia`: hanya event penugasan berstatus `pending`).
- `PATCH /api/events/{id}/status` — Ubah status event (`admin`: `pending`/`on`/`off`; `panitia`: `off` pada event penugasan).
- `DELETE /api/events/{id}` — Hapus event tanpa riwayat registrasi (`admin` only).

## 4. Registrasi Event & Tiket Saya (Mahasiswa)
- `POST /api/events/{id}/register` — Registrasi atomik (`fn_register_participant`: cek aktif/waktu belum lewat → BR-01 → BR-02 → BR-03 → kode `SAH-XXXXXX` BR-04).
- `GET /api/user/tickets?status=all|active|used|cancelled` — Daftar tiket milik mahasiswa.
- `POST /api/tickets/{id}/cancel` — Pembatalan tiket aktif dan pengembalian kuota.

## 5. Operasional Panitia & Gerbang (BR-05, BR-06, BR-07)
- `GET /api/gate/events` — Daftar event penugasan panitia (atau seluruh event untuk admin).
- `GET /api/gate/events/{id}/attendances` — Ringkasan metrik + manifest peserta event (dibatasi `event_committee` untuk panitia).
- `POST /api/gate/checkin` — Validasi kode unik & check-in atomik satu kali pakai (`fn_validate_and_checkin`).

## 6. Administrasi Pusat (Admin)
- `GET /api/admin/overview` — KPI sistem, daftar event + daftar panitia, serta 25 log check-in terbaru.
- `GET /api/admin/users?role=&q=` — Pencarian & daftar akun pengguna di `public.profiles`.
- `POST /api/admin/users` — Provisioning akun baru (`mahasiswa`, `panitia`, `admin`) ke `auth.users` & `public.profiles` via server-side `service_role`.
- `PATCH /api/admin/users/{id}` — Ubah role, status `is_active` (sinkron ban/unban ke Supabase Auth), atau data profil akun.
- `GET /api/admin/events/{id}/committee` — Daftar panitia ditugaskan & kandidat panitia aktif.
- `POST /api/admin/events/{id}/committee` — Tugaskan panitia ke event (BR-06).
- `DELETE /api/admin/events/{id}/committee/{userId}` — Cabut penugasan panitia.
- `GET /api/admin/events/{id}/registrations` — Daftar seluruh registrasi pada sebuah event.
