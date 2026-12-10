-- =============================================================================
-- MIGRATION 001: Integrasi Supabase Authentication & Tabel public.profiles
-- Project: Student Activity Hub (SAH) — IBI Kosgoro 1957
-- Deskripsi:
--   1. Mengubah public.users -> public.profiles (tanpa membuat tabel duplikat)
--   2. Menstandarkan role: 'mahasiswa', 'panitia', 'admin'
--   3. Menghapus password_hash dari profiles (password dikelola oleh auth.users)
--   4. Menambahkan trigger auto-profile pada auth.users (default role 'mahasiswa')
--   5. Memperbarui stored functions & kebijakan RLS berbasis auth.uid() & role DB
-- =============================================================================

-- 1. Rename public.users -> public.profiles jika belum dimigrasi
DO $$
BEGIN
    IF to_regclass('public.users') IS NOT NULL AND to_regclass('public.profiles') IS NULL THEN
        ALTER TABLE public.users RENAME TO profiles;
    END IF;
END $$;

-- 2. Hapus constraint role lama dan migrasikan nilai 'peserta' -> 'mahasiswa'
DO $$
DECLARE
    c_name TEXT;
BEGIN
    FOR c_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.profiles'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%role%'
    LOOP
        EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', c_name);
    END LOOP;
END $$;

UPDATE public.profiles SET role = 'mahasiswa' WHERE role = 'peserta';

ALTER TABLE public.profiles
    ADD CONSTRAINT chk_sah_profiles_role CHECK (role IN ('mahasiswa', 'panitia', 'admin'));

-- 3. Hapus kolom password_hash agar kredensial hanya dikelola oleh Supabase Auth (auth.users)
ALTER TABLE public.profiles DROP COLUMN IF EXISTS password_hash;

-- 4. Pastikan index rapi untuk profiles
DROP INDEX IF EXISTS idx_sah_users_email;
DROP INDEX IF EXISTS idx_sah_users_nim_nip;
DROP INDEX IF EXISTS idx_sah_users_role;
CREATE INDEX IF NOT EXISTS idx_sah_profiles_email ON public.profiles (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_sah_profiles_nim_nip ON public.profiles (nim_nip);
CREATE INDEX IF NOT EXISTS idx_sah_profiles_role ON public.profiles (role);

-- 5. Helper RLS aman (SECURITY DEFINER agar tidak memicu rekursi RLS pada profiles)
CREATE OR REPLACE FUNCTION public.fn_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

-- 6. Proteksi kolom sensitif: pengguna non-admin tidak boleh mengubah role / is_active sendiri
CREATE OR REPLACE FUNCTION public.fn_protect_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Jika update berasal dari client terautentikasi (auth.uid() terisi) bukan admin/service
    IF auth.uid() IS NOT NULL AND public.fn_current_user_role() != 'admin' THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Pengguna tidak diizinkan mengubah role sendiri.';
        END IF;
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'Pengguna tidak diizinkan mengubah status aktif akun sendiri.';
        END IF;
        IF NEW.id IS DISTINCT FROM OLD.id THEN
            RAISE EXCEPTION 'ID profil tidak dapat diubah.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_protect_profile_columns();

-- 7. Trigger otomatis membuat profil saat user baru dibuat di Supabase Auth (auth.users)
-- Role default SELALU 'mahasiswa' (tidak pernah mempercayai input role publik).
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_name TEXT;
    v_nim TEXT;
    v_prodi TEXT;
    v_phone TEXT;
BEGIN
    v_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''), split_part(COALESCE(NEW.email, 'mahasiswa'), '@', 1));
    v_nim := NULLIF(TRIM(NEW.raw_user_meta_data->>'nim_nip'), '');
    IF v_nim IS NULL THEN
        v_nim := 'SAH-' || UPPER(substr(replace(NEW.id::text, '-', ''), 1, 8));
    END IF;
    v_prodi := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'prodi'), ''), 'Sistem Informasi');
    v_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');

    INSERT INTO public.profiles (id, name, nim_nip, email, role, prodi, phone, is_active)
    VALUES (NEW.id, v_name, v_nim, LOWER(NEW.email), 'mahasiswa', v_prodi, v_phone, TRUE)
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        updated_at = NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 8. Perbarui stored function fn_validate_and_checkin agar membaca public.profiles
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
    SELECT id, role, is_active INTO v_officer FROM public.profiles WHERE id = p_officer_id;
    IF NOT FOUND OR NOT v_officer.is_active THEN
        RAISE EXCEPTION 'Petugas tidak terdaftar atau akun nonaktif.';
    END IF;

    IF v_officer.role NOT IN ('panitia', 'admin') THEN
        RAISE EXCEPTION 'Akses ditolak. Role Anda tidak berwenang melakukan validasi gerbang.';
    END IF;

    -- BR-06: Panitia hanya boleh memvalidasi event yang ditugaskan kepadanya
    IF v_officer.role = 'panitia' THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.event_committee ec
            WHERE ec.event_id = p_selected_event_id AND ec.user_id = p_officer_id
        ) THEN
            RAISE EXCEPTION 'Akses ditolak. Anda tidak memiliki izin penugasan pada event ini (BR-06).';
        END IF;
    END IF;

    SELECT
        t.id AS ticket_id,
        t.status AS ticket_status,
        t.ticket_code,
        r.event_id,
        e.title AS event_title,
        e.status AS event_status,
        p.name AS participant_name,
        p.nim_nip AS participant_nim,
        a.checked_in_at AS prev_checked_in_at
    INTO v_ticket
    FROM public.tickets t
    JOIN public.registrations r ON t.registration_id = r.id
    JOIN public.events e ON r.event_id = e.id
    JOIN public.profiles p ON r.user_id = p.id
    LEFT JOIN public.attendances a ON t.id = a.ticket_id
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

    UPDATE public.tickets
    SET status = 'used', updated_at = NOW()
    WHERE id = v_ticket.ticket_id;

    INSERT INTO public.attendances (ticket_id, checked_in_at, checked_in_by, gate_name)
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

-- 9. Kebijakan RLS Lengkap Berbasis Role & auth.uid()
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_committee ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;

-- Hapus policy lama jika ada
DROP POLICY IF EXISTS sah_users_deny_client_access ON public.profiles;
DROP POLICY IF EXISTS sah_profiles_select_policy ON public.profiles;
DROP POLICY IF EXISTS sah_profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS sah_profiles_deny_direct_insert ON public.profiles;
DROP POLICY IF EXISTS sah_profiles_deny_direct_delete ON public.profiles;

CREATE POLICY sah_profiles_select_policy
    ON public.profiles FOR SELECT TO authenticated
    USING (auth.uid() = id OR public.fn_current_user_role() = 'admin');

CREATE POLICY sah_profiles_update_own
    ON public.profiles FOR UPDATE TO authenticated
    USING (auth.uid() = id OR public.fn_current_user_role() = 'admin')
    WITH CHECK (auth.uid() = id OR public.fn_current_user_role() = 'admin');

-- Events RLS
DROP POLICY IF EXISTS sah_events_public_read_active ON public.events;
DROP POLICY IF EXISTS sah_events_read_policy ON public.events;
DROP POLICY IF EXISTS sah_events_admin_all ON public.events;
DROP POLICY IF EXISTS sah_events_panitia_update_assigned ON public.events;

CREATE POLICY sah_events_read_policy
    ON public.events FOR SELECT TO anon, authenticated
    USING (
        status = 'on'
        OR public.fn_current_user_role() = 'admin'
        OR (
            public.fn_current_user_role() = 'panitia'
            AND EXISTS (SELECT 1 FROM public.event_committee ec WHERE ec.event_id = events.id AND ec.user_id = auth.uid())
        )
    );

CREATE POLICY sah_events_admin_all
    ON public.events FOR ALL TO authenticated
    USING (public.fn_current_user_role() = 'admin')
    WITH CHECK (public.fn_current_user_role() = 'admin');

-- Event Committee RLS
DROP POLICY IF EXISTS sah_committee_deny_client_access ON public.event_committee;
DROP POLICY IF EXISTS sah_committee_read_policy ON public.event_committee;
DROP POLICY IF EXISTS sah_committee_admin_all ON public.event_committee;

CREATE POLICY sah_committee_read_policy
    ON public.event_committee FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.fn_current_user_role() = 'admin');

CREATE POLICY sah_committee_admin_all
    ON public.event_committee FOR ALL TO authenticated
    USING (public.fn_current_user_role() = 'admin')
    WITH CHECK (public.fn_current_user_role() = 'admin');

-- Registrations RLS
DROP POLICY IF EXISTS sah_registrations_deny_client_access ON public.registrations;
DROP POLICY IF EXISTS sah_registrations_read_policy ON public.registrations;

CREATE POLICY sah_registrations_read_policy
    ON public.registrations FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        OR public.fn_current_user_role() = 'admin'
        OR (
            public.fn_current_user_role() = 'panitia'
            AND EXISTS (SELECT 1 FROM public.event_committee ec WHERE ec.event_id = registrations.event_id AND ec.user_id = auth.uid())
        )
    );

-- Tickets RLS
DROP POLICY IF EXISTS sah_tickets_deny_client_access ON public.tickets;
DROP POLICY IF EXISTS sah_tickets_read_policy ON public.tickets;

CREATE POLICY sah_tickets_read_policy
    ON public.tickets FOR SELECT TO authenticated
    USING (
        public.fn_current_user_role() = 'admin'
        OR EXISTS (
            SELECT 1 FROM public.registrations r
            WHERE r.id = tickets.registration_id
              AND (
                  r.user_id = auth.uid()
                  OR (
                      public.fn_current_user_role() = 'panitia'
                      AND EXISTS (SELECT 1 FROM public.event_committee ec WHERE ec.event_id = r.event_id AND ec.user_id = auth.uid())
                  )
              )
        )
    );

-- Attendances RLS
DROP POLICY IF EXISTS sah_attendances_deny_client_access ON public.attendances;
DROP POLICY IF EXISTS sah_attendances_read_policy ON public.attendances;

CREATE POLICY sah_attendances_read_policy
    ON public.attendances FOR SELECT TO authenticated
    USING (
        public.fn_current_user_role() = 'admin'
        OR EXISTS (
            SELECT 1
            FROM public.tickets t
            JOIN public.registrations r ON r.id = t.registration_id
            WHERE t.id = attendances.ticket_id
              AND (
                  r.user_id = auth.uid()
                  OR (
                      public.fn_current_user_role() = 'panitia'
                      AND EXISTS (SELECT 1 FROM public.event_committee ec WHERE ec.event_id = r.event_id AND ec.user_id = auth.uid())
                  )
              )
        )
    );

-- Pastikan hak akses tabel/fungsi aman untuk anon & authenticated
REVOKE ALL ON TABLE public.profiles, public.event_committee, public.registrations, public.tickets, public.attendances FROM anon;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.events TO anon, authenticated;
GRANT SELECT ON public.event_committee, public.registrations, public.tickets, public.attendances TO authenticated;
REVOKE ALL ON FUNCTION fn_check_schedule_conflict(UUID, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fn_register_participant(UUID, BIGINT, VARCHAR) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fn_validate_and_checkin(VARCHAR, UUID, BIGINT, VARCHAR) FROM PUBLIC, anon, authenticated;
