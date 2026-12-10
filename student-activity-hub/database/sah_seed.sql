-- =============================================================================
-- STUDENT ACTIVITY HUB (SAH) — IBI KOSGORO 1957
-- Optional Initial Seed Data untuk Lingkungan Development / UAT
-- Jalankan SETELAH sah_schema.sql. Segera ganti password akun default di produksi!
-- =============================================================================

-- Password awal contoh pada seed ini: 'SahIbik57!2026' (wajib diganti setelah login)
-- Hash dihasilkan menggunakan bcrypt cost 10.
INSERT INTO users (id, name, nim_nip, email, password_hash, role, prodi, phone)
VALUES
    ('a1000000-0000-0000-0000-000000000001', 'Direktorat Kemahasiswaan IBI-K57', 'ADM-SAH-01', 'admin.sah@ibikosgoro1957.ac.id', '$2y$10$sWDldS5Wfub1nkMkiTkz4.eRNis6u/97OMu2JiTMu7vThsxbuhEbO', 'admin', 'Rektorat Kemahasiswaan', '021-7863757'),
    ('b1000000-0000-0000-0000-000000000002', 'Panitia BEM Fasilkom', 'PAN-FASILKOM', 'panitia.fasilkom@ibikosgoro1957.ac.id', '$2y$10$sWDldS5Wfub1nkMkiTkz4.eRNis6u/97OMu2JiTMu7vThsxbuhEbO', 'panitia', 'Fakultas Ilmu Komputer', '081200001002'),
    ('b1000000-0000-0000-0000-000000000003', 'Panitia HIMSISKO', 'PAN-HIMSISKO', 'panitia.himsisko@ibikosgoro1957.ac.id', '$2y$10$sWDldS5Wfub1nkMkiTkz4.eRNis6u/97OMu2JiTMu7vThsxbuhEbO', 'panitia', 'Sistem Informasi', '081200001003'),
    ('c1000000-0000-0000-0000-000000000004', 'Arya Pratama', '2110512034', 'arya.pratama@ibikosgoro1957.ac.id', '$2y$10$sWDldS5Wfub1nkMkiTkz4.eRNis6u/97OMu2JiTMu7vThsxbuhEbO', 'peserta', 'Sistem Informasi', '081200002034'),
    ('c1000000-0000-0000-0000-000000000005', 'Naufal Raditya', '2110511088', 'naufal.raditya@ibikosgoro1957.ac.id', '$2y$10$sWDldS5Wfub1nkMkiTkz4.eRNis6u/97OMu2JiTMu7vThsxbuhEbO', 'peserta', 'Teknik Informatika', '081200001088')
ON CONFLICT (email) DO NOTHING;

-- Catatan: Untuk keamanan, buat/reset hash password sebenarnya melalui PHP CLI / endpoint register,
-- atau ganti nilai password_hash di atas dengan output:
-- php -r "echo password_hash('PasswordBaruYangKuat', PASSWORD_BCRYPT);"

INSERT INTO events (id, title, category, organizer, event_date, start_time, end_time, location, quota, registered_count, skk_points, banner_url, description, status, created_by)
OVERRIDING SYSTEM VALUE
VALUES
    (
        101,
        'Kuliah Umum Ekosistem AI & Tata Kelola Data Kampus',
        'Akademik & Teknologi',
        'BEM Fasilkom & UKM Riset IBI-K57',
        CURRENT_DATE + INTERVAL '7 days',
        '09:00:00',
        '11:30:00',
        'Auditorium Graha Widya Tama, Lt. 3',
        300,
        1,
        '+4 Poin SKK',
        'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&q=80&w=1000',
        'Pembahasan komprehensif mengenai penerapan kecerdasan buatan terapan, tata kelola data modern, dan kesiapan talenta digital mahasiswa IBI Kosgoro 1957.',
        'on',
        'a1000000-0000-0000-0000-000000000001'
    ),
    (
        102,
        'Workshop Arsitektur Web Modern & Cloud Deployment',
        'Akademik & Teknologi',
        'HIMSISKO IBI Kosgoro 1957',
        CURRENT_DATE + INTERVAL '7 days',
        '11:30:00',
        '14:30:00',
        'Laboratorium Komputer Terpadu Lt. 2',
        120,
        0,
        '+3 Poin SKK',
        'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&q=80&w=1000',
        'Pelatihan praktik langsung merancang arsitektur aplikasi web skalabel, integrasi basis data PostgreSQL, dan deployment berbasis container.',
        'on',
        'a1000000-0000-0000-0000-000000000001'
    ),
    (
        103,
        'Pekan Kreativitas & Kewirausahaan Mahasiswa 2026',
        'Kewirausahaan',
        'Unit Pengembangan Karir & Kewirausahaan',
        CURRENT_DATE + INTERVAL '14 days',
        '09:00:00',
        '15:30:00',
        'Aula Utama Gedung Pusat Kegiatan Mahasiswa',
        400,
        0,
        '+3 Poin SKK',
        'https://images.unsplash.com/photo-1515187029135-18ee286d815b?auto=format&fit=crop&q=80&w=1000',
        'Pameran inovasi produk mahasiswa, sesi mentoring model bisnis bersama praktisi industri, serta konsultasi karier dan magang.',
        'on',
        'a1000000-0000-0000-0000-000000000001'
    ),
    (
        104,
        'Forum Riset & Publikasi Ilmiah Mahasiswa Tingkat Akhir',
        'Seminar & Riset',
        'HIMA Teknik Informatika',
        CURRENT_DATE + INTERVAL '21 days',
        '13:00:00',
        '16:00:00',
        'Ruang Seminar Fakultas Ilmu Komputer',
        180,
        0,
        '+4 Poin SKK',
        'https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&q=80&w=1000',
        'Pengajuan kegiatan pendampingan penyusunan skripsi, metodologi penelitian terapan, dan teknik publikasi jurnal nasional.',
        'pending',
        'b1000000-0000-0000-0000-000000000002'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO event_committee (event_id, user_id, assigned_by)
VALUES
    (101, 'b1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001'),
    (102, 'b1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000001'),
    (103, 'b1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001'),
    (104, 'b1000000-0000-0000-0000-000000000002', 'b1000000-0000-0000-0000-000000000002')
ON CONFLICT (event_id, user_id) DO NOTHING;

INSERT INTO registrations (id, user_id, event_id, category_tier, status)
OVERRIDING SYSTEM VALUE
VALUES (5001, 'c1000000-0000-0000-0000-000000000004', 101, 'Reguler Mahasiswa', 'confirmed')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tickets (id, registration_id, ticket_code, status)
OVERRIDING SYSTEM VALUE
VALUES (7001, 5001, 'SAH-894205', 'active')
ON CONFLICT (id) DO NOTHING;

-- Sinkronisasi ulang identity sequence agar insert produksi berikutnya tidak bentrok ID
SELECT setval(pg_get_serial_sequence('events', 'id'), COALESCE((SELECT MAX(id) FROM events), 1), TRUE);
SELECT setval(pg_get_serial_sequence('event_committee', 'id'), COALESCE((SELECT MAX(id) FROM event_committee), 1), TRUE);
SELECT setval(pg_get_serial_sequence('registrations', 'id'), COALESCE((SELECT MAX(id) FROM registrations), 1), TRUE);
SELECT setval(pg_get_serial_sequence('tickets', 'id'), COALESCE((SELECT MAX(id) FROM tickets), 1), TRUE);
SELECT setval(pg_get_serial_sequence('attendances', 'id'), COALESCE((SELECT MAX(id) FROM attendances), 1), TRUE);
