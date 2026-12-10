-- =============================================================================
-- STUDENT ACTIVITY HUB (SAH) — IBI KOSGORO 1957
-- Skema Database PostgreSQL Baru untuk Supabase (Terpisah dari CampusPass)
-- Mencakup: Tabel Relasional, Constraints, Atomic Functions, & Row Level Security
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- 1. DROP EXISTING OBJECTS (Untuk inisialisasi bersih di project Supabase baru)
-- =============================================================================
DROP FUNCTION IF EXISTS fn_validate_and_checkin(VARCHAR, UUID, BIGINT, VARCHAR);
DROP FUNCTION IF EXISTS fn_register_participant(UUID, BIGINT, VARCHAR);
DROP FUNCTION IF EXISTS fn_check_schedule_conflict(UUID, BIGINT);

DROP TABLE IF EXISTS attendances CASCADE;
DROP TABLE IF EXISTS tickets CASCADE;
DROP TABLE IF EXISTS registrations CASCADE;
DROP TABLE IF EXISTS event_committee CASCADE;
DROP TABLE IF EXISTS events CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- =============================================================================
-- 2. TABEL PENGGUNA (users)
-- Role: peserta (Mahasiswa), panitia, admin
-- =============================================================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    nim_nip VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('peserta', 'panitia', 'admin')),
    prodi VARCHAR(100) NOT NULL DEFAULT 'Sistem Informasi',
    phone VARCHAR(25),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sah_users_email ON users (LOWER(email));
CREATE INDEX idx_sah_users_nim_nip ON users (nim_nip);
CREATE INDEX idx_sah_users_role ON users (role);

-- =============================================================================
-- 3. TABEL EVENT (events)
-- =============================================================================
CREATE TABLE events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(60) NOT NULL,
    organizer VARCHAR(150) NOT NULL,
    event_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    location VARCHAR(200) NOT NULL,
    quota INT NOT NULL CHECK (quota > 0),
    registered_count INT NOT NULL DEFAULT 0 CHECK (registered_count >= 0),
    skk_points VARCHAR(50) NOT NULL DEFAULT '+2 Poin SKK',
    banner_url TEXT,
    description TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'on', 'off')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_sah_event_times CHECK (start_time < end_time),
    CONSTRAINT chk_sah_quota_bounds CHECK (registered_count <= quota)
);

CREATE INDEX idx_sah_events_date ON events (event_date);
CREATE INDEX idx_sah_events_status ON events (status);
CREATE INDEX idx_sah_events_category ON events (category);

-- =============================================================================
-- 4. TABEL PENUGASAN PANITIA (event_committee) - BR-06
-- =============================================================================
CREATE TABLE event_committee (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sah_event_committee UNIQUE (event_id, user_id)
);

CREATE INDEX idx_sah_committee_user ON event_committee (user_id);
CREATE INDEX idx_sah_committee_event ON event_committee (event_id);

-- =============================================================================
-- 5. TABEL REGISTRASI EVENT (registrations) - BR-01, BR-03
-- =============================================================================
CREATE TABLE registrations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    category_tier VARCHAR(100) NOT NULL DEFAULT 'Reguler Mahasiswa',
    status VARCHAR(20) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ
);

-- BR-01: Satu peserta hanya boleh memiliki 1 registrasi confirmed untuk event yang sama
CREATE UNIQUE INDEX idx_sah_unique_active_registration
    ON registrations (user_id, event_id)
    WHERE status = 'confirmed';

CREATE INDEX idx_sah_reg_user ON registrations (user_id);
CREATE INDEX idx_sah_reg_event ON registrations (event_id);

-- =============================================================================
-- 6. TABEL TIKET DIGITAL (tickets) - BR-04, BR-05
-- Kode unik teks format SAH-XXXXXX (tanpa QR Code / Barcode)
-- =============================================================================
CREATE TABLE tickets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    registration_id BIGINT NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
    ticket_code VARCHAR(30) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sah_tickets_code ON tickets (ticket_code);
CREATE INDEX idx_sah_tickets_status ON tickets (status);

-- =============================================================================
-- 7. TABEL KEHADIRAN / CHECK-IN (attendances) - BR-05, BR-07
-- =============================================================================
CREATE TABLE attendances (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id BIGINT NOT NULL UNIQUE REFERENCES tickets(id) ON DELETE RESTRICT,
    checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checked_in_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    gate_name VARCHAR(100) NOT NULL DEFAULT 'Gate Utama',
    notes TEXT
);

CREATE INDEX idx_sah_attendances_ticket ON attendances (ticket_id);
CREATE INDEX idx_sah_attendances_officer ON attendances (checked_in_by);

-- =============================================================================
-- 8. ATOMIC BUSINESS LOGIC ENGINE (BR-01 s/d BR-07)
-- =============================================================================

-- BR-02: Pemeriksaan bentrok jadwal pada tanggal yang sama
-- Rumus: existing_start < new_end AND new_start < existing_end
CREATE OR REPLACE FUNCTION fn_check_schedule_conflict(
    p_user_id UUID,
    p_new_event_id BIGINT
)
RETURNS TABLE (
    is_conflict BOOLEAN,
    conflict_event_id BIGINT,
    conflict_event_title VARCHAR,
    conflict_time_range TEXT
) AS $$
DECLARE
    v_new_date DATE;
    v_new_start TIME;
    v_new_end TIME;
    r RECORD;
BEGIN
    SELECT event_date, start_time, end_time
    INTO v_new_date, v_new_start, v_new_end
    FROM events
    WHERE id = p_new_event_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Event tidak ditemukan.';
    END IF;

    FOR r IN
        SELECT e.id, e.title, e.start_time, e.end_time
        FROM registrations r_reg
        JOIN events e ON r_reg.event_id = e.id
        WHERE r_reg.user_id = p_user_id
          AND r_reg.status = 'confirmed'
          AND e.id != p_new_event_id
          AND e.event_date = v_new_date
          AND (e.start_time < v_new_end AND v_new_start < e.end_time)
        LIMIT 1
    LOOP
        is_conflict := TRUE;
        conflict_event_id := r.id;
        conflict_event_title := r.title;
        conflict_time_range := to_char(r.start_time, 'HH24:MI') || ' - ' || to_char(r.end_time, 'HH24:MI') || ' WIB';
        RETURN NEXT;
        RETURN;
    END LOOP;

    is_conflict := FALSE;
    conflict_event_id := NULL;
    conflict_event_title := NULL;
    conflict_time_range := NULL;
    RETURN NEXT;
END;
$$ LANGUAGE plpgsql;

-- BR-01, BR-02, BR-03, BR-04: Registrasi Peserta & Penerbitan Kode Tiket SAH-XXXXXX
CREATE OR REPLACE FUNCTION fn_register_participant(
    p_user_id UUID,
    p_event_id BIGINT,
    p_tier VARCHAR DEFAULT 'Reguler Mahasiswa'
)
RETURNS TABLE (
    registration_id BIGINT,
    ticket_id BIGINT,
    ticket_code VARCHAR,
    event_title VARCHAR,
    registered_at TIMESTAMPTZ
) AS $$
DECLARE
    v_event events%ROWTYPE;
    v_conflict_check RECORD;
    v_new_code VARCHAR;
    v_reg_id BIGINT;
    v_ticket_id BIGINT;
    v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    v_random_str VARCHAR;
    v_counter INT;
    v_now_jkt TIMESTAMPTZ := NOW() AT TIME ZONE 'Asia/Jakarta';
BEGIN
    -- Kunci baris event untuk mencegah race condition kuota (BR-03)
    SELECT ev.* INTO v_event
    FROM events ev
    WHERE ev.id = p_event_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Event dengan ID % tidak ditemukan.', p_event_id;
    END IF;

    IF v_event.status != 'on' THEN
        RAISE EXCEPTION 'Pendaftaran ditutup. Event sedang tidak aktif (Status: %).', v_event.status;
    END IF;

    -- Pastikan waktu pelaksanaan event belum lewat (Zona Waktu Asia/Jakarta)
    IF (v_event.event_date < v_now_jkt::date)
       OR (v_event.event_date = v_now_jkt::date AND v_event.end_time <= v_now_jkt::time) THEN
        RAISE EXCEPTION 'Pendaftaran ditutup. Waktu pelaksanaan event "%" telah berakhir.', v_event.title;
    END IF;

    -- BR-01: Cek pendaftaran ganda peserta
    IF EXISTS (
        SELECT 1 FROM registrations reg
        WHERE reg.user_id = p_user_id
          AND reg.event_id = p_event_id
          AND reg.status = 'confirmed'
    ) THEN
        RAISE EXCEPTION 'Anda sudah terdaftar pada event "%".', v_event.title;
    END IF;

    -- BR-02: Cek bentrok jadwal
    SELECT * INTO v_conflict_check
    FROM fn_check_schedule_conflict(p_user_id, p_event_id);

    IF v_conflict_check.is_conflict THEN
        RAISE EXCEPTION 'Jadwal bentrok! Anda sudah memiliki tiket event "%" (%) pada tanggal yang sama.',
            v_conflict_check.conflict_event_title,
            v_conflict_check.conflict_time_range;
    END IF;

    -- BR-03: Cek ketersediaan kuota
    IF v_event.registered_count >= v_event.quota THEN
        RAISE EXCEPTION 'Maaf, kuota tiket untuk event "%" sudah penuh (%/%).',
            v_event.title, v_event.registered_count, v_event.quota;
    END IF;

    -- BR-04: Generate kode unik teks SAH-XXXXXX (tanpa QR Code)
    LOOP
        v_random_str := '';
        FOR v_counter IN 1..6 LOOP
            v_random_str := v_random_str || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
        END LOOP;
        v_new_code := 'SAH-' || v_random_str;

        EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets t WHERE t.ticket_code = v_new_code);
    END LOOP;

    INSERT INTO registrations (user_id, event_id, category_tier, status)
    VALUES (p_user_id, p_event_id, COALESCE(NULLIF(TRIM(p_tier), ''), 'Reguler Mahasiswa'), 'confirmed')
    RETURNING id INTO v_reg_id;

    INSERT INTO tickets (registration_id, ticket_code, status)
    VALUES (v_reg_id, v_new_code, 'active')
    RETURNING id INTO v_ticket_id;

    UPDATE events ev
    SET registered_count = ev.registered_count + 1,
        updated_at = NOW()
    WHERE ev.id = p_event_id;

    RETURN QUERY
    SELECT v_reg_id, v_ticket_id, v_new_code, v_event.title, NOW();
END;
$$ LANGUAGE plpgsql;

-- BR-05, BR-06, BR-07: Validasi Gerbang & Check-in Atomik
CREATE OR REPLACE FUNCTION fn_validate_and_checkin(
    p_ticket_code VARCHAR,
    p_officer_id UUID,
    p_selected_event_id BIGINT,
    p_gate_name VARCHAR DEFAULT 'Gate Utama'
)
RETURNS TABLE (
    success BOOLEAN,
    message TEXT,
    participant_name VARCHAR,
    participant_nim VARCHAR,
    event_title VARCHAR,
    target_event_id BIGINT,
    checked_in_time TIMESTAMPTZ
) AS $$
DECLARE
    v_officer RECORD;
    v_ticket RECORD;
    v_clean_code VARCHAR := UPPER(TRIM(p_ticket_code));
    v_clean_gate VARCHAR := COALESCE(NULLIF(TRIM(p_gate_name), ''), 'Gate Utama');
BEGIN
    SELECT id, role, is_active INTO v_officer FROM users WHERE id = p_officer_id;
    IF NOT FOUND OR NOT v_officer.is_active THEN
        RAISE EXCEPTION 'Petugas tidak terdaftar atau akun nonaktif.';
    END IF;

    IF v_officer.role NOT IN ('panitia', 'admin') THEN
        RAISE EXCEPTION 'Akses ditolak. Role Anda tidak berwenang melakukan validasi gerbang.';
    END IF;

    -- BR-06: Panitia hanya boleh memvalidasi event yang ditugaskan kepadanya
    IF v_officer.role = 'panitia' THEN
        IF NOT EXISTS (
            SELECT 1 FROM event_committee ec
            WHERE ec.event_id = p_selected_event_id AND ec.user_id = p_officer_id
        ) THEN
            RAISE EXCEPTION 'Akses ditolak. Anda tidak memiliki izin penugasan pada event ini (BR-06).';
        END IF;
    END IF;

    -- Kunci baris tiket untuk mencegah check-in ganda bersamaan (BR-05)
    SELECT
        t.id AS ticket_id,
        t.status AS ticket_status,
        t.ticket_code,
        r.event_id,
        e.title AS event_title,
        e.status AS event_status,
        u.name AS participant_name,
        u.nim_nip AS participant_nim,
        a.checked_in_at AS prev_checked_in_at
    INTO v_ticket
    FROM tickets t
    JOIN registrations r ON t.registration_id = r.id
    JOIN events e ON r.event_id = e.id
    JOIN users u ON r.user_id = u.id
    LEFT JOIN attendances a ON t.id = a.ticket_id
    WHERE t.ticket_code = v_clean_code
    FOR UPDATE OF t;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 'Kode tiket "' || v_clean_code || '" tidak ditemukan dalam sistem.', NULL::VARCHAR, NULL::VARCHAR, NULL::VARCHAR, NULL::BIGINT, NULL::TIMESTAMPTZ;
        RETURN;
    END IF;

    IF v_ticket.event_id != p_selected_event_id THEN
        RETURN QUERY SELECT
            FALSE,
            'Tiket ' || v_clean_code || ' terdaftar untuk acara "' || v_ticket.event_title || '", bukan acara yang sedang dipilih.',
            v_ticket.participant_name,
            v_ticket.participant_nim,
            v_ticket.event_title,
            v_ticket.event_id,
            NULL::TIMESTAMPTZ;
        RETURN;
    END IF;

    IF v_ticket.event_status != 'on' THEN
        RETURN QUERY SELECT
            FALSE,
            'Validasi ditolak. Status acara "' || v_ticket.event_title || '" saat ini adalah ' || UPPER(v_ticket.event_status) || '.',
            v_ticket.participant_name,
            v_ticket.participant_nim,
            v_ticket.event_title,
            v_ticket.event_id,
            NULL::TIMESTAMPTZ;
        RETURN;
    END IF;

    IF v_ticket.ticket_status = 'used' THEN
        RETURN QUERY SELECT
            FALSE,
            'Ditolak! Tiket milik ' || v_ticket.participant_name || ' (' || v_ticket.participant_nim || ') sudah digunakan untuk check-in pada ' ||
            COALESCE(to_char(v_ticket.prev_checked_in_at AT TIME ZONE 'Asia/Jakarta', 'DD Mon YYYY HH24:MI'), '-') || ' WIB.',
            v_ticket.participant_name,
            v_ticket.participant_nim,
            v_ticket.event_title,
            v_ticket.event_id,
            v_ticket.prev_checked_in_at;
        RETURN;
    END IF;

    IF v_ticket.ticket_status = 'cancelled' THEN
        RETURN QUERY SELECT
            FALSE,
            'Ditolak! Tiket ini berstatus dibatalkan oleh peserta.',
            v_ticket.participant_name,
            v_ticket.participant_nim,
            v_ticket.event_title,
            v_ticket.event_id,
            NULL::TIMESTAMPTZ;
        RETURN;
    END IF;

    -- BR-07: Ubah status tiket & catat kehadiran secara atomik
    UPDATE tickets
    SET status = 'used', updated_at = NOW()
    WHERE id = v_ticket.ticket_id;

    INSERT INTO attendances (ticket_id, checked_in_at, checked_in_by, gate_name)
    VALUES (v_ticket.ticket_id, NOW(), p_officer_id, v_clean_gate);

    RETURN QUERY
    SELECT
        TRUE,
        'Valid / Masuk Terverifikasi. Selamat datang, ' || v_ticket.participant_name || '!',
        v_ticket.participant_name,
        v_ticket.participant_nim,
        v_ticket.event_title,
        v_ticket.event_id,
        NOW();
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 9. ROW LEVEL SECURITY (RLS) & POSTGREST ACCESS HARDENING
-- Melindungi seluruh tabel jika project Supabase diakses via PostgREST / anon key.
-- Backend PHP 8.2 terhubung via kredensial DB server-side (tidak via frontend).
-- =============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_committee ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendances ENABLE ROW LEVEL SECURITY;

-- Kebijakan eksplisit:
-- 1) Katalog event aktif ('on') boleh dibaca publik tanpa data sensitif
CREATE POLICY sah_events_public_read_active
    ON events
    FOR SELECT
    TO anon, authenticated
    USING (status = 'on');

-- 2) Tabel sensitif tidak dapat dibaca/ditulis langsung oleh role anon atau authenticated PostgREST
-- (Jika menggunakan Supabase Auth di masa depan, policy dapat diperluas berbasis auth.uid())
CREATE POLICY sah_users_deny_client_access ON users FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY sah_committee_deny_client_access ON event_committee FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY sah_registrations_deny_client_access ON registrations FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY sah_tickets_deny_client_access ON tickets FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);
CREATE POLICY sah_attendances_deny_client_access ON attendances FOR ALL TO anon, authenticated USING (FALSE) WITH CHECK (FALSE);

-- Cabut eksekusi fungsi RPC bisnis dari anon/PUBLIC PostgREST agar tidak bisa dipanggil langsung tanpa auth API
REVOKE ALL ON FUNCTION fn_check_schedule_conflict(UUID, BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_register_participant(UUID, BIGINT, VARCHAR) FROM PUBLIC;
REVOKE ALL ON FUNCTION fn_validate_and_checkin(VARCHAR, UUID, BIGINT, VARCHAR) FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE users, event_committee, registrations, tickets, attendances FROM anon;
        REVOKE ALL ON FUNCTION fn_check_schedule_conflict(UUID, BIGINT) FROM anon;
        REVOKE ALL ON FUNCTION fn_register_participant(UUID, BIGINT, VARCHAR) FROM anon;
        REVOKE ALL ON FUNCTION fn_validate_and_checkin(VARCHAR, UUID, BIGINT, VARCHAR) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE users, event_committee, registrations, tickets, attendances FROM authenticated;
        REVOKE ALL ON FUNCTION fn_check_schedule_conflict(UUID, BIGINT) FROM authenticated;
        REVOKE ALL ON FUNCTION fn_register_participant(UUID, BIGINT, VARCHAR) FROM authenticated;
        REVOKE ALL ON FUNCTION fn_validate_and_checkin(VARCHAR, UUID, BIGINT, VARCHAR) FROM authenticated;
    END IF;
END $$;
