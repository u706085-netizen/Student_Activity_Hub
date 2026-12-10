<?php
/**
 * api/index.php - Unified REST API Gateway for Student Activity Hub (SAH)
 * Terintegrasi dengan Supabase Authentication (auth.users) & public.profiles
 * Institusi: IBI Kosgoro 1957
 */

require_once __DIR__ . '/helpers/response.php';
registerJsonApiSafetyHandlers();
require_once __DIR__ . '/helpers/supabase_auth.php';
require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/middleware/auth.php';

Database::initEnv();

function extractPgBusinessMessage(PDOException $e): string {
    $msg = $e->getMessage();
    if (preg_match('/ERROR:\s*(.+?)(?:\s*CONTEXT:|$)/s', $msg, $m)) {
        return trim($m[1]);
    }
    return 'Terjadi kesalahan pada pemrosesan basis data.';
}

function sanitizeUserOutput(array $user): array {
    return [
        'id' => $user['id'],
        'name' => $user['name'],
        'nim_nip' => $user['nim_nip'],
        'email' => $user['email'] ?? null,
        'role' => $user['role'],
        'prodi' => $user['prodi'],
        'phone' => $user['phone'] ?? null,
        'is_active' => isset($user['is_active']) ? (bool)$user['is_active'] : true,
        'created_at' => $user['created_at'] ?? null,
    ];
}

function requireEventCommitteeAccess(PDO $db, array $user, int $eventId): void {
    if ($user['role'] === 'admin') {
        return;
    }
    $stmt = $db->prepare("SELECT 1 FROM public.event_committee WHERE event_id = :eid AND user_id = :uid LIMIT 1");
    $stmt->execute(['eid' => $eventId, 'uid' => $user['uid']]);
    if (!$stmt->fetchColumn()) {
        sendError('Akses ditolak. Anda tidak memiliki izin penugasan pada event ini (BR-06).', 403);
    }
}

function validateEventPayload(array $body): array {
    $title = trim((string)($body['title'] ?? ''));
    $category = trim((string)($body['category'] ?? ''));
    $organizer = trim((string)($body['organizer'] ?? ''));
    $eventDate = trim((string)($body['event_date'] ?? ''));
    $startTime = trim((string)($body['start_time'] ?? ''));
    $endTime = trim((string)($body['end_time'] ?? ''));
    $location = trim((string)($body['location'] ?? ''));
    $quota = isset($body['quota']) ? (int)$body['quota'] : 0;
    $skk = trim((string)($body['skk_points'] ?? '+2 Poin SKK'));
    $banner = trim((string)($body['banner_url'] ?? ''));
    $description = trim((string)($body['description'] ?? ''));

    if ($title === '' || $category === '' || $organizer === '' || $eventDate === '' || $startTime === '' || $endTime === '' || $location === '') {
        sendError('Judul, kategori, penyelenggara, tanggal, jam mulai/selesai, dan lokasi wajib diisi.', 400);
    }

    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $eventDate) || strtotime($eventDate) === false) {
        sendError('Format tanggal event tidak valid (gunakan YYYY-MM-DD).', 400);
    }

    if (!preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $startTime) || !preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $endTime)) {
        sendError('Format waktu mulai/selesai tidak valid (gunakan HH:MM).', 400);
    }

    if (substr($startTime, 0, 5) >= substr($endTime, 0, 5)) {
        sendError('Jam mulai event harus lebih awal daripada jam selesai.', 400);
    }

    if ($quota <= 0 || $quota > 50000) {
        sendError('Kuota peserta harus antara 1 hingga 50.000.', 400);
    }

    if ($banner !== '' && !filter_var($banner, FILTER_VALIDATE_URL)) {
        sendError('URL poster/banner tidak valid.', 400);
    }

    return [
        'title' => $title,
        'category' => $category,
        'organizer' => $organizer,
        'event_date' => $eventDate,
        'start_time' => substr($startTime, 0, 5),
        'end_time' => substr($endTime, 0, 5),
        'location' => $location,
        'quota' => $quota,
        'skk_points' => $skk !== '' ? $skk : '+2 Poin SKK',
        'banner_url' => $banner !== '' ? $banner : null,
        'description' => $description,
    ];
}

// Parse Path & Method
$requestUri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$basePath = '/api';
$pos = strpos($requestUri, $basePath);
$path = ($pos !== false) ? substr($requestUri, $pos + strlen($basePath)) : $requestUri;
$path = '/' . trim($path, '/');

// -----------------------------------------------------------------------------
// 1. HEALTH CHECK
// -----------------------------------------------------------------------------
if (($path === '' || $path === '/' || $path === '/health') && $method === 'GET') {
    sendSuccess('Student Activity Hub (SAH) IBI Kosgoro 1957 REST API is active', [
        'app' => 'Student Activity Hub (SAH)',
        'institution' => 'IBI Kosgoro 1957',
        'version' => '2.1.0',
        'auth' => 'Supabase Authentication',
        'database' => 'Supabase (PostgreSQL)',
        'timestamp' => date('c'),
    ]);
}

// -----------------------------------------------------------------------------
// 2. SUPABASE AUTHENTICATION: LOGIN, REGISTER, REFRESH, LOGOUT, ME
// -----------------------------------------------------------------------------
if ($path === '/auth/login' && $method === 'POST') {
    $body = getRequestBody();
    $identifier = trim((string)($body['email_or_nim'] ?? ($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $portalRole = trim((string)($body['portal_role'] ?? ''));

    if ($identifier === '' || trim($password) === '') {
        sendError('Email dan kata sandi wajib diisi.', 400);
    }

    if ($portalRole !== '' && !in_array($portalRole, ['mahasiswa', 'panitia', 'admin'], true)) {
        sendError('Portal login tidak valid.', 400);
    }

    $db = Database::getConnection();
    $loginEmail = $identifier;

    // Dukungan lookup email via NIM/NIP bila tidak mengandung '@'
    if (!str_contains($identifier, '@')) {
        $lookup = $db->prepare("SELECT email FROM public.profiles WHERE nim_nip = :nim LIMIT 1");
        $lookup->execute(['nim' => $identifier]);
        $foundEmail = $lookup->fetchColumn();
        if (!$foundEmail) {
            sendError('Email/NIM atau kata sandi tidak valid.', 401);
        }
        $loginEmail = (string)$foundEmail;
    }

    try {
        $authRes = SupabaseAuth::signInWithPassword($loginEmail, $password);
    } catch (RuntimeException $e) {
        sendError($e->getMessage(), 500);
    }

    if ($authRes['status'] < 200 || $authRes['status'] >= 300 || empty($authRes['data']['access_token']) || empty($authRes['data']['user']['id'])) {
        $errMsg = $authRes['data']['error_description'] ?? $authRes['data']['msg'] ?? '';
        if (stripos((string)$errMsg, 'email not confirmed') !== false) {
            sendError('Email akun Anda belum terkonfirmasi di Supabase Auth.', 403);
        }
        sendError('Email atau kata sandi tidak valid.', 401);
    }

    $accessToken = $authRes['data']['access_token'];
    $refreshToken = $authRes['data']['refresh_token'] ?? null;
    $authUserId = $authRes['data']['user']['id'];

    $profile = fetchLiveProfileById($authUserId);
    if (!$profile) {
        SupabaseAuth::signOut($accessToken);
        sendError('Profil akun tidak ditemukan di tabel profiles.', 403);
    }

    if (!$profile['is_active']) {
        SupabaseAuth::signOut($accessToken);
        sendError('Akun Anda telah dinonaktifkan oleh administrator.', 403);
    }

    // Verifikasi role sesuai portal login yang dipilih (sumber otoritas: database profiles)
    if ($portalRole !== '' && $profile['role'] !== $portalRole) {
        SupabaseAuth::signOut($accessToken);
        sendError(
            "Akses ditolak. Akun Anda terdaftar dengan role '{$profile['role']}', bukan '{$portalRole}'. Silakan masuk melalui tab {$profile['role']}.",
            403
        );
    }

    sendSuccess('Login berhasil.', [
        'token' => $accessToken,
        'refresh_token' => $refreshToken,
        'expires_in' => $authRes['data']['expires_in'] ?? 3600,
        'user' => sanitizeUserOutput($profile),
    ]);
}

if ($path === '/auth/register' && $method === 'POST') {
    $body = getRequestBody();

    // Keamanan: Tolak tegas apabila frontend/klien mencoba menyisipkan role selain mahasiswa
    if (isset($body['role']) && strtolower(trim((string)$body['role'])) !== 'mahasiswa') {
        sendError('Registrasi publik hanya diperbolehkan untuk role mahasiswa.', 403);
    }

    $name = trim((string)($body['name'] ?? ''));
    $nim = trim((string)($body['nim_nip'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $prodi = trim((string)($body['prodi'] ?? 'Sistem Informasi'));
    $phone = trim((string)($body['phone'] ?? ''));

    if ($name === '' || $nim === '' || $email === '' || trim($password) === '') {
        sendError('Nama lengkap, NIM, email kampus, dan kata sandi wajib diisi.', 400);
    }

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sendError('Format alamat email tidak valid.', 400);
    }

    if (strlen($password) < 8) {
        sendError('Kata sandi minimal 8 karakter.', 400);
    }

    $db = Database::getConnection();
    $check = $db->prepare("SELECT id, email, nim_nip FROM public.profiles WHERE LOWER(email) = LOWER(:email) OR nim_nip = :nim LIMIT 1");
    $check->execute(['email' => $email, 'nim' => $nim]);
    $existingProfile = $check->fetch();
    if ($existingProfile) {
        $dupMsg = strtolower((string)$existingProfile['email']) === $email
            ? 'Email sudah terdaftar dalam sistem.'
            : 'NIM sudah terdaftar dalam sistem.';
        sendError($dupMsg, 409);
    }

    try {
        if (SupabaseAuth::findAuthUserByEmail($email)) {
            sendError('Email sudah terdaftar di layanan autentikasi.', 409);
        }

        $createRes = SupabaseAuth::adminCreateUser([
            'email' => $email,
            'password' => $password,
            'user_metadata' => [
                'name' => $name,
                'nim_nip' => $nim,
                'prodi' => $prodi !== '' ? $prodi : 'Sistem Informasi',
                'phone' => $phone !== '' ? $phone : null,
            ],
        ]);
    } catch (RuntimeException $e) {
        sendError($e->getMessage(), 502);
    }

    if ($createRes['status'] < 200 || $createRes['status'] >= 300 || empty($createRes['data']['id'])) {
        $rawErr = (string)($createRes['data']['msg'] ?? $createRes['data']['message'] ?? $createRes['data']['error_description'] ?? '');
        $errCode = (string)($createRes['data']['error_code'] ?? '');
        if ($errCode === 'email_exists' || stripos($rawErr, 'already been registered') !== false) {
            sendError('Email sudah terdaftar di layanan autentikasi.', 409);
        }
        if (stripos($rawErr, 'not allowed') !== false || $createRes['status'] === 401 || $createRes['status'] === 403) {
            sendError('Konfigurasi autentikasi server belum memiliki izin admin (periksa SUPABASE_SERVICE_ROLE_KEY).', 500);
        }
        sendError($rawErr !== '' ? $rawErr : 'Gagal mendaftarkan akun di Supabase Auth.', 400);
    }

    $newUserId = (string)$createRes['data']['id'];

    // Pastikan row public.profiles terbuat valid dengan role = 'mahasiswa'
    try {
        $syncStmt = $db->prepare("
            INSERT INTO public.profiles (id, name, nim_nip, email, role, prodi, phone, is_active)
            VALUES (:id, :name, :nim, :email, 'mahasiswa', :prodi, :phone, TRUE)
            ON CONFLICT (id) DO UPDATE
            SET name = EXCLUDED.name,
                nim_nip = EXCLUDED.nim_nip,
                role = 'mahasiswa',
                prodi = EXCLUDED.prodi,
                phone = EXCLUDED.phone,
                is_active = TRUE,
                updated_at = NOW()
        ");
        $syncStmt->execute([
            'id' => $newUserId,
            'name' => $name,
            'nim' => $nim,
            'email' => $email,
            'prodi' => $prodi !== '' ? $prodi : 'Sistem Informasi',
            'phone' => $phone !== '' ? $phone : null,
        ]);

        $profile = fetchLiveProfileById($newUserId);
        if (!$profile || $profile['role'] !== 'mahasiswa') {
            throw new RuntimeException('Verifikasi profil mahasiswa setelah pendaftaran gagal.');
        }
    } catch (Throwable $e) {
        try {
            SupabaseAuth::adminDeleteUser($newUserId);
        } catch (Throwable) {
            // Abaikan error rollback agar error utama tetap dikirim ke klien
        }
        if ($e instanceof PDOException && ($e->getCode() === '23505')) {
            sendError('NIM atau email sudah terdaftar dalam sistem.', 409);
        }
        sendError('Gagal membuat profil mahasiswa di database. Pendaftaran dibatalkan.', 500);
    }

    // Dapatkan session token Supabase Auth asli untuk user baru
    try {
        $signIn = SupabaseAuth::signInWithPassword($email, $password);
    } catch (RuntimeException $e) {
        sendError('Akun berhasil dibuat, namun gagal memulai sesi login otomatis: ' . $e->getMessage(), 502);
    }

    if ($signIn['status'] < 200 || $signIn['status'] >= 300 || empty($signIn['data']['access_token'])) {
        sendError('Akun dan profil berhasil dibuat, namun gagal membuat token sesi Supabase Auth. Silakan login manual.', 500);
    }

    sendSuccess('Akun mahasiswa berhasil didaftarkan.', [
        'token' => $signIn['data']['access_token'],
        'refresh_token' => $signIn['data']['refresh_token'] ?? null,
        'user' => sanitizeUserOutput($profile),
    ], 201);
}

if ($path === '/auth/refresh' && $method === 'POST') {
    $body = getRequestBody();
    $refreshToken = trim((string)($body['refresh_token'] ?? ''));
    if ($refreshToken === '') {
        sendError('Refresh token wajib disertakan.', 400);
    }

    $res = SupabaseAuth::refreshSession($refreshToken);
    if ($res['status'] < 200 || $res['status'] >= 300 || empty($res['data']['access_token']) || empty($res['data']['user']['id'])) {
        sendError('Sesi tidak dapat diperbarui. Silakan login kembali.', 401);
    }

    $profile = fetchLiveProfileById($res['data']['user']['id']);
    if (!$profile || !$profile['is_active']) {
        sendError('Akun tidak aktif atau tidak ditemukan.', 403);
    }

    sendSuccess('Sesi diperbarui.', [
        'token' => $res['data']['access_token'],
        'refresh_token' => $res['data']['refresh_token'] ?? $refreshToken,
        'user' => sanitizeUserOutput($profile),
    ]);
}

if ($path === '/auth/logout' && $method === 'POST') {
    $token = getBearerToken();
    if ($token) {
        try {
            SupabaseAuth::signOut($token);
        } catch (Throwable) {
            // Tetap kembalikan sukses agar client membersihkan session lokal
        }
    }
    sendSuccess('Logout berhasil.');
}

if ($path === '/auth/me' && $method === 'GET') {
    $user = requireAuth();
    sendSuccess('Sesi valid.', ['user' => sanitizeUserOutput($user)]);
}

// -----------------------------------------------------------------------------
// 3. USER PROFILE (SEMUA ROLE)
// -----------------------------------------------------------------------------
if ($path === '/user/profile' && $method === 'GET') {
    $user = requireAuth();
    $db = Database::getConnection();

    $summary = [];
    if ($user['role'] === 'mahasiswa') {
        $q = $db->prepare("
            SELECT
                COUNT(*) FILTER (WHERE t.status = 'active') AS active_tickets,
                COUNT(*) FILTER (WHERE t.status = 'used') AS attended_events,
                COUNT(*) FILTER (WHERE r.status = 'confirmed') AS total_registrations
            FROM public.registrations r
            LEFT JOIN public.tickets t ON t.registration_id = r.id
            WHERE r.user_id = :uid
        ");
        $q->execute(['uid' => $user['uid']]);
        $summary = $q->fetch() ?: [];
    } elseif ($user['role'] === 'panitia') {
        $q = $db->prepare("
            SELECT
                COUNT(*) AS assigned_events,
                (SELECT COUNT(*) FROM public.attendances a WHERE a.checked_in_by = :uid2) AS total_checkins_handled
            FROM public.event_committee ec
            WHERE ec.user_id = :uid1
        ");
        $q->execute(['uid1' => $user['uid'], 'uid2' => $user['uid']]);
        $summary = $q->fetch() ?: [];
    } else {
        $summary = [
            'active_events' => (int)$db->query("SELECT COUNT(*) FROM public.events WHERE status = 'on'")->fetchColumn(),
            'pending_events' => (int)$db->query("SELECT COUNT(*) FROM public.events WHERE status = 'pending'")->fetchColumn(),
        ];
    }

    sendSuccess('Profil pengguna', [
        'user' => sanitizeUserOutput($user),
        'summary' => $summary,
    ]);
}

if ($path === '/user/profile' && $method === 'PATCH') {
    $user = requireAuth();
    $body = getRequestBody();

    // Keamanan: Tolak jika pengguna mencoba mengubah role sendiri
    if (isset($body['role']) && $body['role'] !== $user['role']) {
        sendError('Pengguna tidak diizinkan mengubah role akun sendiri.', 403);
    }

    $name = trim((string)($body['name'] ?? $user['name']));
    $prodi = trim((string)($body['prodi'] ?? $user['prodi']));
    $phone = trim((string)($body['phone'] ?? ($user['phone'] ?? '')));
    $currentPassword = (string)($body['current_password'] ?? '');
    $newPassword = (string)($body['new_password'] ?? '');

    if ($name === '') {
        sendError('Nama lengkap tidak boleh kosong.', 400);
    }

    if ($newPassword !== '') {
        if ($currentPassword === '') {
            sendError('Kata sandi saat ini wajib diisi untuk mengganti kata sandi.', 400);
        }
        if (strlen($newPassword) < 8) {
            sendError('Kata sandi baru minimal 8 karakter.', 400);
        }

        // Verifikasi kata sandi saat ini langsung ke Supabase Auth
        $verify = SupabaseAuth::signInWithPassword($user['email'], $currentPassword);
        if ($verify['status'] < 200 || $verify['status'] >= 300) {
            sendError('Kata sandi saat ini tidak sesuai.', 400);
        }

        $pwUpdate = SupabaseAuth::adminUpdateUser($user['id'], ['password' => $newPassword]);
        if ($pwUpdate['status'] < 200 || $pwUpdate['status'] >= 300) {
            sendError('Gagal memperbarui kata sandi di Supabase Auth.', 500);
        }
    }

    $db = Database::getConnection();
    $update = $db->prepare("
        UPDATE public.profiles
        SET name = :name,
            prodi = :prodi,
            phone = :phone,
            updated_at = NOW()
        WHERE id = :uid
        RETURNING id, name, nim_nip, email, role, prodi, phone, is_active, created_at
    ");
    $update->execute([
        'name' => $name,
        'prodi' => $prodi !== '' ? $prodi : $user['prodi'],
        'phone' => $phone !== '' ? $phone : null,
        'uid' => $user['uid'],
    ]);
    $updatedUser = $update->fetch();

    sendSuccess('Profil berhasil diperbarui.', [
        'user' => sanitizeUserOutput($updatedUser),
    ]);
}

// -----------------------------------------------------------------------------
// 4. EVENTS DISCOVERY & MANAGEMENT
// -----------------------------------------------------------------------------
if ($path === '/events' && $method === 'GET') {
    $category = trim((string)($_GET['category'] ?? ''));
    $q = trim((string)($_GET['q'] ?? ''));
    $onlyOpen = ($_GET['open_only'] ?? '') === '1';

    $db = Database::getConnection();
    $sql = "
        SELECT
            id,
            title,
            category,
            organizer,
            event_date,
            TO_CHAR(start_time, 'HH24:MI') AS start_time,
            TO_CHAR(end_time, 'HH24:MI') AS end_time,
            location,
            quota,
            registered_count,
            GREATEST(0, quota - registered_count) AS remaining_seats,
            skk_points,
            banner_url,
            description,
            status,
            ((event_date < (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
             OR (event_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date AND end_time <= (NOW() AT TIME ZONE 'Asia/Jakarta')::time)) AS is_past
        FROM public.events
        WHERE status = 'on'
    ";
    $params = [];

    if ($category !== '' && strtoupper($category) !== 'ALL') {
        $sql .= " AND LOWER(category) = LOWER(:category)";
        $params['category'] = $category;
    }

    if ($q !== '') {
        $sql .= " AND (LOWER(title) LIKE :q OR LOWER(organizer) LIKE :q OR LOWER(location) LIKE :q OR LOWER(category) LIKE :q)";
        $params['q'] = '%' . strtolower($q) . '%';
    }

    if ($onlyOpen) {
        $sql .= " AND registered_count < quota
                  AND NOT ((event_date < (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
                       OR (event_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date AND end_time <= (NOW() AT TIME ZONE 'Asia/Jakarta')::time))";
    }

    $sql .= " ORDER BY is_past ASC, event_date ASC, start_time ASC";

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $events = $stmt->fetchAll();

    foreach ($events as &$ev) {
        $ev['is_past'] = (bool)$ev['is_past'];
        $ev['is_registration_open'] = (!$ev['is_past'] && (int)$ev['remaining_seats'] > 0 && $ev['status'] === 'on');
    }
    unset($ev);

    sendSuccess('Daftar event aktif', $events);
}

if ($path === '/events' && $method === 'POST') {
    $user = requireRole(['panitia', 'admin']);
    $body = getRequestBody();
    $clean = validateEventPayload($body);

    $initialStatus = ($user['role'] === 'admin') ? 'on' : 'pending';
    $db = Database::getConnection();

    $db->beginTransaction();
    try {
        $stmt = $db->prepare("
            INSERT INTO public.events (
                title, category, organizer, event_date, start_time, end_time,
                location, quota, skk_points, banner_url, description, status, created_by
            )
            VALUES (
                :title, :category, :organizer, :event_date, :start_time, :end_time,
                :location, :quota, :skk_points, :banner_url, :description, :status, :created_by
            )
            RETURNING id, title, category, organizer, event_date,
                      TO_CHAR(start_time, 'HH24:MI') AS start_time,
                      TO_CHAR(end_time, 'HH24:MI') AS end_time,
                      location, quota, registered_count, skk_points, banner_url, description, status
        ");
        $stmt->execute([
            ...$clean,
            'status' => $initialStatus,
            'created_by' => $user['uid'],
        ]);
        $newEvent = $stmt->fetch();

        if ($user['role'] === 'panitia') {
            $cStmt = $db->prepare("
                INSERT INTO public.event_committee (event_id, user_id, assigned_by)
                VALUES (:eid, :uid, :assigned_by)
                ON CONFLICT DO NOTHING
            ");
            $cStmt->execute([
                'eid' => $newEvent['id'],
                'uid' => $user['uid'],
                'assigned_by' => $user['uid'],
            ]);
        }

        $db->commit();
        $msg = $initialStatus === 'on'
            ? 'Event berhasil dibuat dan dipublikasikan (Status: ON).'
            : 'Proposal event berhasil diajukan dan menunggu persetujuan Admin (Status: PENDING).';
        sendSuccess($msg, $newEvent, 201);
    } catch (PDOException $e) {
        $db->rollBack();
        sendError(extractPgBusinessMessage($e), 400);
    }
}

if (preg_match('#^/events/(\d+)$#', $path, $matches) && $method === 'GET') {
    $eventId = (int)$matches[1];
    $db = Database::getConnection();

    $stmt = $db->prepare("
        SELECT
            id,
            title,
            category,
            organizer,
            event_date,
            TO_CHAR(start_time, 'HH24:MI') AS start_time,
            TO_CHAR(end_time, 'HH24:MI') AS end_time,
            location,
            quota,
            registered_count,
            GREATEST(0, quota - registered_count) AS remaining_seats,
            skk_points,
            banner_url,
            description,
            status,
            ((event_date < (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
             OR (event_date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date AND end_time <= (NOW() AT TIME ZONE 'Asia/Jakarta')::time)) AS is_past
        FROM public.events
        WHERE id = :id
        LIMIT 1
    ");
    $stmt->execute(['id' => $eventId]);
    $event = $stmt->fetch();

    if (!$event) {
        sendError('Event tidak ditemukan.', 404);
    }

    $authUser = tryAuth();
    if ($event['status'] !== 'on') {
        if (!$authUser || !in_array($authUser['role'], ['admin', 'panitia'], true)) {
            sendError('Event tidak tersedia untuk publik.', 404);
        }
        if ($authUser['role'] === 'panitia') {
            requireEventCommitteeAccess($db, $authUser, $eventId);
        }
    }

    $event['is_past'] = (bool)$event['is_past'];
    $event['is_registration_open'] = ($event['status'] === 'on' && !$event['is_past'] && (int)$event['remaining_seats'] > 0);

    $commStmt = $db->prepare("
        SELECT p.id, p.name, p.prodi
        FROM public.event_committee ec
        JOIN public.profiles p ON ec.user_id = p.id
        WHERE ec.event_id = :eid
        ORDER BY p.name ASC
    ");
    $commStmt->execute(['eid' => $eventId]);
    $event['committee'] = $commStmt->fetchAll();

    $event['my_registration'] = null;
    $event['schedule_conflict'] = null;

    if ($authUser && $authUser['role'] === 'mahasiswa') {
        $regStmt = $db->prepare("
            SELECT r.id AS registration_id, r.category_tier, t.id AS ticket_id, t.ticket_code, t.status AS ticket_status
            FROM public.registrations r
            JOIN public.tickets t ON t.registration_id = r.id
            WHERE r.user_id = :uid AND r.event_id = :eid AND r.status = 'confirmed'
            LIMIT 1
        ");
        $regStmt->execute(['uid' => $authUser['uid'], 'eid' => $eventId]);
        $existingReg = $regStmt->fetch();
        if ($existingReg) {
            $event['my_registration'] = $existingReg;
        } else {
            $confStmt = $db->prepare("SELECT * FROM fn_check_schedule_conflict(:uid, :eid)");
            $confStmt->execute(['uid' => $authUser['uid'], 'eid' => $eventId]);
            $conflict = $confStmt->fetch();
            if ($conflict && $conflict['is_conflict']) {
                $event['schedule_conflict'] = [
                    'event_id' => $conflict['conflict_event_id'],
                    'title' => $conflict['conflict_event_title'],
                    'time_range' => $conflict['conflict_time_range'],
                ];
            }
        }
    }

    sendSuccess('Detail event', $event);
}

if (preg_match('#^/events/(\d+)$#', $path, $matches) && ($method === 'PUT' || $method === 'PATCH')) {
    $user = requireRole(['panitia', 'admin']);
    $eventId = (int)$matches[1];
    $body = getRequestBody();
    $clean = validateEventPayload($body);

    $db = Database::getConnection();
    $evStmt = $db->prepare("SELECT id, status, registered_count FROM public.events WHERE id = :id LIMIT 1");
    $evStmt->execute(['id' => $eventId]);
    $existing = $evStmt->fetch();

    if (!$existing) {
        sendError('Event tidak ditemukan.', 404);
    }

    if ($user['role'] === 'panitia') {
        requireEventCommitteeAccess($db, $user, $eventId);
        if ($existing['status'] !== 'pending') {
            sendError('Panitia hanya dapat menyunting event yang masih berstatus PENDING.', 403);
        }
    }

    if ($clean['quota'] < (int)$existing['registered_count']) {
        sendError("Kuota baru ({$clean['quota']}) tidak boleh lebih kecil dari jumlah peserta yang sudah terdaftar ({$existing['registered_count']}).", 409);
    }

    try {
        $stmt = $db->prepare("
            UPDATE public.events
            SET title = :title,
                category = :category,
                organizer = :organizer,
                event_date = :event_date,
                start_time = :start_time,
                end_time = :end_time,
                location = :location,
                quota = :quota,
                skk_points = :skk_points,
                banner_url = :banner_url,
                description = :description,
                updated_at = NOW()
            WHERE id = :id
            RETURNING id, title, category, organizer, event_date,
                      TO_CHAR(start_time, 'HH24:MI') AS start_time,
                      TO_CHAR(end_time, 'HH24:MI') AS end_time,
                      location, quota, registered_count, skk_points, banner_url, description, status
        ");
        $stmt->execute([...$clean, 'id' => $eventId]);
        $updated = $stmt->fetch();
        sendSuccess('Data event berhasil diperbarui.', $updated);
    } catch (PDOException $e) {
        sendError(extractPgBusinessMessage($e), 400);
    }
}

if (preg_match('#^/events/(\d+)$#', $path, $matches) && $method === 'DELETE') {
    $user = requireRole('admin');
    $eventId = (int)$matches[1];
    $db = Database::getConnection();

    $evStmt = $db->prepare("SELECT id, title FROM public.events WHERE id = :id LIMIT 1");
    $evStmt->execute(['id' => $eventId]);
    $ev = $evStmt->fetch();
    if (!$ev) {
        sendError('Event tidak ditemukan.', 404);
    }

    $regCount = $db->prepare("SELECT COUNT(*) FROM public.registrations WHERE event_id = :id");
    $regCount->execute(['id' => $eventId]);
    if ((int)$regCount->fetchColumn() > 0) {
        sendError('Event yang sudah memiliki riwayat registrasi peserta tidak dapat dihapus. Ubah status menjadi OFF untuk menutup acara.', 409);
    }

    $db->prepare("DELETE FROM public.events WHERE id = :id")->execute(['id' => $eventId]);
    sendSuccess("Event \"{$ev['title']}\" berhasil dihapus.");
}

if (preg_match('#^/events/(\d+)/status$#', $path, $matches) && $method === 'PATCH') {
    $user = requireRole(['panitia', 'admin']);
    $eventId = (int)$matches[1];
    $body = getRequestBody();
    $newStatus = trim((string)($body['status'] ?? ''));

    if (!in_array($newStatus, ['pending', 'on', 'off'], true)) {
        sendError('Status event tidak valid. Gunakan pending, on, atau off.', 400);
    }

    $db = Database::getConnection();

    if ($user['role'] === 'panitia') {
        if ($newStatus !== 'off') {
            sendError('Hanya Admin Kemahasiswaan yang berwenang menyetujui atau mengaktifkan event (ON).', 403);
        }
        requireEventCommitteeAccess($db, $user, $eventId);
    }

    $stmt = $db->prepare("UPDATE public.events SET status = :st, updated_at = NOW() WHERE id = :id RETURNING id, title, status");
    $stmt->execute(['st' => $newStatus, 'id' => $eventId]);
    $res = $stmt->fetch();

    if (!$res) {
        sendError('Event tidak ditemukan.', 404);
    }

    sendSuccess("Status event berhasil diperbarui menjadi " . strtoupper($newStatus) . ".", $res);
}

// -----------------------------------------------------------------------------
// 5. EVENT REGISTRATION & MY TICKETS (MAHASISWA)
// -----------------------------------------------------------------------------
if (preg_match('#^/events/(\d+)/register$#', $path, $matches) && $method === 'POST') {
    $user = requireRole('mahasiswa');
    $eventId = (int)$matches[1];
    $body = getRequestBody();
    $tier = trim((string)($body['category_tier'] ?? 'Reguler Mahasiswa'));
    if ($tier === '') {
        $tier = 'Reguler Mahasiswa';
    }

    $db = Database::getConnection();

    try {
        $stmt = $db->prepare("SELECT * FROM fn_register_participant(:uid, :eid, :tier)");
        $stmt->execute([
            'uid' => $user['uid'],
            'eid' => $eventId,
            'tier' => $tier,
        ]);
        $result = $stmt->fetch();

        sendSuccess('Registrasi berhasil dan e-ticket Anda telah diterbitkan!', [
            'registration_id' => $result['registration_id'],
            'ticket_id' => $result['ticket_id'],
            'ticket_code' => $result['ticket_code'],
            'event_title' => $result['event_title'],
            'registered_at' => $result['registered_at'],
        ], 201);
    } catch (PDOException $e) {
        $msg = extractPgBusinessMessage($e);
        if (str_contains($msg, 'Jadwal bentrok') || str_contains($msg, 'kuota tiket') || str_contains($msg, 'sudah terdaftar')) {
            sendError($msg, 409);
        }
        sendError($msg, 400);
    }
}

if ($path === '/user/tickets' && $method === 'GET') {
    $user = requireRole('mahasiswa');
    $statusFilter = trim((string)($_GET['status'] ?? 'all'));
    $db = Database::getConnection();

    $sql = "
        SELECT
            t.id AS ticket_id,
            t.ticket_code,
            t.status AS ticket_status,
            t.created_at AS issued_at,
            e.id AS event_id,
            e.title AS event_title,
            e.organizer,
            e.category,
            e.event_date,
            TO_CHAR(e.start_time, 'HH24:MI') AS start_time,
            TO_CHAR(e.end_time, 'HH24:MI') AS end_time,
            e.location,
            e.skk_points,
            r.category_tier,
            r.registered_at,
            r.cancelled_at,
            a.checked_in_at,
            a.gate_name,
            p_officer.name AS checked_in_by
        FROM public.tickets t
        JOIN public.registrations r ON t.registration_id = r.id
        JOIN public.events e ON r.event_id = e.id
        LEFT JOIN public.attendances a ON t.id = a.ticket_id
        LEFT JOIN public.profiles p_officer ON a.checked_in_by = p_officer.id
        WHERE r.user_id = :uid
    ";
    $params = ['uid' => $user['uid']];

    if (in_array($statusFilter, ['active', 'used', 'cancelled'], true)) {
        $sql .= " AND t.status = :st";
        $params['st'] = $statusFilter;
    }

    $sql .= " ORDER BY CASE WHEN t.status = 'active' THEN 1 WHEN t.status = 'used' THEN 2 ELSE 3 END, e.event_date DESC, e.start_time DESC";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $tickets = $stmt->fetchAll();

    sendSuccess('Daftar tiket saya', $tickets);
}

if (preg_match('#^/tickets/(\d+)/cancel$#', $path, $matches) && $method === 'POST') {
    $user = requireRole('mahasiswa');
    $ticketId = (int)$matches[1];
    $db = Database::getConnection();

    $stmt = $db->prepare("
        SELECT t.id, t.status, r.id AS registration_id, r.event_id, r.user_id
        FROM public.tickets t
        JOIN public.registrations r ON t.registration_id = r.id
        WHERE t.id = :tid
        LIMIT 1
    ");
    $stmt->execute(['tid' => $ticketId]);
    $t = $stmt->fetch();

    if (!$t || $t['user_id'] !== $user['uid']) {
        sendError('Tiket tidak ditemukan atau bukan milik Anda.', 404);
    }

    if ($t['status'] === 'used') {
        sendError('Tiket yang sudah digunakan untuk check-in tidak dapat dibatalkan.', 409);
    }

    if ($t['status'] === 'cancelled') {
        sendError('Tiket ini sudah berstatus dibatalkan.', 409);
    }

    $db->beginTransaction();
    try {
        $db->prepare("UPDATE public.tickets SET status = 'cancelled', updated_at = NOW() WHERE id = :tid")
            ->execute(['tid' => $ticketId]);
        $db->prepare("UPDATE public.registrations SET status = 'cancelled', cancelled_at = NOW() WHERE id = :rid")
            ->execute(['rid' => $t['registration_id']]);
        $db->prepare("UPDATE public.events SET registered_count = GREATEST(0, registered_count - 1), updated_at = NOW() WHERE id = :eid")
            ->execute(['eid' => $t['event_id']]);
        $db->commit();
        sendSuccess('Pendaftaran tiket berhasil dibatalkan dan kuota kursi telah dikembalikan.');
    } catch (Exception) {
        $db->rollBack();
        sendError('Gagal membatalkan tiket.', 500);
    }
}

// -----------------------------------------------------------------------------
// 6. GATE CHECK-IN & PANITIA OPERATIONS (BR-05, BR-06, BR-07)
// -----------------------------------------------------------------------------
if ($path === '/gate/events' && $method === 'GET') {
    $user = requireRole(['panitia', 'admin']);
    $db = Database::getConnection();

    if ($user['role'] === 'admin') {
        $stmt = $db->query("
            SELECT id, title, category, organizer, event_date,
                   TO_CHAR(start_time, 'HH24:MI') AS start_time,
                   TO_CHAR(end_time, 'HH24:MI') AS end_time,
                   location, quota, registered_count, skk_points, status, banner_url, description
            FROM public.events
            ORDER BY CASE WHEN status = 'on' THEN 1 WHEN status = 'pending' THEN 2 ELSE 3 END, event_date ASC, start_time ASC
        ");
    } else {
        $stmt = $db->prepare("
            SELECT e.id, e.title, e.category, e.organizer, e.event_date,
                   TO_CHAR(e.start_time, 'HH24:MI') AS start_time,
                   TO_CHAR(e.end_time, 'HH24:MI') AS end_time,
                   e.location, e.quota, e.registered_count, e.skk_points, e.status, e.banner_url, e.description
            FROM public.events e
            JOIN public.event_committee ec ON e.id = ec.event_id
            WHERE ec.user_id = :uid
            ORDER BY CASE WHEN e.status = 'on' THEN 1 WHEN e.status = 'pending' THEN 2 ELSE 3 END, e.event_date ASC, e.start_time ASC
        ");
        $stmt->execute(['uid' => $user['uid']]);
    }

    sendSuccess('Daftar event penugasan', $stmt->fetchAll());
}

if (preg_match('#^/gate/events/(\d+)/attendances$#', $path, $matches) && $method === 'GET') {
    $user = requireRole(['panitia', 'admin']);
    $eventId = (int)$matches[1];
    $db = Database::getConnection();

    requireEventCommitteeAccess($db, $user, $eventId);

    $evStmt = $db->prepare("
        SELECT id, title, quota, registered_count, status
        FROM public.events
        WHERE id = :eid
        LIMIT 1
    ");
    $evStmt->execute(['eid' => $eventId]);
    $eventInfo = $evStmt->fetch();
    if (!$eventInfo) {
        sendError('Event tidak ditemukan.', 404);
    }

    $stmt = $db->prepare("
        SELECT
            t.ticket_code,
            p.name AS participant_name,
            p.nim_nip AS participant_nim,
            p.prodi,
            r.category_tier,
            t.status AS ticket_status,
            r.registered_at,
            a.checked_in_at,
            a.gate_name,
            p_officer.name AS officer_name
        FROM public.registrations r
        JOIN public.profiles p ON r.user_id = p.id
        JOIN public.tickets t ON r.id = t.registration_id
        LEFT JOIN public.attendances a ON t.id = a.ticket_id
        LEFT JOIN public.profiles p_officer ON a.checked_in_by = p_officer.id
        WHERE r.event_id = :eid AND r.status = 'confirmed'
        ORDER BY a.checked_in_at DESC NULLS LAST, r.registered_at DESC
    ");
    $stmt->execute(['eid' => $eventId]);
    $manifest = $stmt->fetchAll();

    $checkedInCount = 0;
    foreach ($manifest as $row) {
        if ($row['ticket_status'] === 'used') {
            $checkedInCount++;
        }
    }
    $totalRegistered = count($manifest);
    $quota = (int)$eventInfo['quota'];

    sendSuccess('Manifest kehadiran event', [
        'event' => $eventInfo,
        'summary' => [
            'quota' => $quota,
            'total_registered' => $totalRegistered,
            'checked_in' => $checkedInCount,
            'not_checked_in' => max(0, $totalRegistered - $checkedInCount),
            'remaining_seats' => max(0, $quota - $totalRegistered),
            'attendance_rate' => $totalRegistered > 0 ? round(($checkedInCount / $totalRegistered) * 100) : 0,
            'occupancy_rate' => $quota > 0 ? min(100, round(($totalRegistered / $quota) * 100)) : 0,
        ],
        'manifest' => $manifest,
    ]);
}

if ($path === '/gate/checkin' && $method === 'POST') {
    $officer = requireRole(['panitia', 'admin']);
    $body = getRequestBody();
    $code = trim((string)($body['ticket_code'] ?? ''));
    $eventId = (int)($body['event_id'] ?? 0);
    $gateName = trim((string)($body['gate_name'] ?? 'Gate Utama'));

    if ($code === '' || $eventId <= 0) {
        sendError('Kode tiket dan event yang dipilih wajib disertakan.', 400);
    }

    $db = Database::getConnection();

    try {
        $stmt = $db->prepare("SELECT * FROM fn_validate_and_checkin(:code, :officer_id, :event_id, :gate)");
        $stmt->execute([
            'code' => $code,
            'officer_id' => $officer['uid'],
            'event_id' => $eventId,
            'gate' => $gateName !== '' ? $gateName : 'Gate Utama',
        ]);
        $res = $stmt->fetch();

        if (!$res || !$res['success']) {
            sendError($res['message'] ?? 'Tiket tidak valid.', 409, [
                'participant_name' => $res['participant_name'] ?? null,
                'participant_nim' => $res['participant_nim'] ?? null,
                'event_title' => $res['event_title'] ?? null,
                'target_event_id' => isset($res['target_event_id']) ? (int)$res['target_event_id'] : null,
            ]);
        }

        sendSuccess($res['message'], [
            'ticket_code' => strtoupper($code),
            'participant_name' => $res['participant_name'],
            'participant_nim' => $res['participant_nim'],
            'event_title' => $res['event_title'],
            'checked_in_time' => $res['checked_in_time'],
        ]);
    } catch (PDOException $e) {
        $msg = extractPgBusinessMessage($e);
        $status = str_contains($msg, 'Akses ditolak') ? 403 : 400;
        sendError($msg, $status);
    }
}

// -----------------------------------------------------------------------------
// 7. ADMIN MANAGEMENT (OVERVIEW, USERS, COMMITTEE ASSIGNMENT, REGISTRATIONS)
// -----------------------------------------------------------------------------
if ($path === '/admin/overview' && $method === 'GET') {
    requireRole('admin');
    $db = Database::getConnection();

    $activeEvents = (int)$db->query("SELECT COUNT(*) FROM public.events WHERE status = 'on'")->fetchColumn();
    $pendingEvents = (int)$db->query("SELECT COUNT(*) FROM public.events WHERE status = 'pending'")->fetchColumn();
    $offEvents = (int)$db->query("SELECT COUNT(*) FROM public.events WHERE status = 'off'")->fetchColumn();
    $totalUsers = (int)$db->query("SELECT COUNT(*) FROM public.profiles")->fetchColumn();
    $totalRegistrations = (int)$db->query("SELECT COUNT(*) FROM public.registrations WHERE status = 'confirmed'")->fetchColumn();
    $checkedInTotal = (int)$db->query("SELECT COUNT(*) FROM public.attendances")->fetchColumn();

    $events = $db->query("
        SELECT
            e.id, e.title, e.category, e.organizer, e.event_date,
            TO_CHAR(e.start_time, 'HH24:MI') AS start_time,
            TO_CHAR(e.end_time, 'HH24:MI') AS end_time,
            e.location, e.quota, e.registered_count, e.skk_points, e.banner_url, e.description, e.status,
            COALESCE(
                (SELECT string_agg(p.name, ', ' ORDER BY p.name)
                 FROM public.event_committee ec
                 JOIN public.profiles p ON ec.user_id = p.id
                 WHERE ec.event_id = e.id),
                ''
            ) AS committee_names,
            (SELECT COUNT(*) FROM public.event_committee ec WHERE ec.event_id = e.id) AS committee_count
        FROM public.events e
        ORDER BY CASE WHEN e.status = 'pending' THEN 1 WHEN e.status = 'on' THEN 2 ELSE 3 END, e.event_date DESC
    ")->fetchAll();

    $recentAttendances = $db->query("
        SELECT a.checked_in_at, a.gate_name, t.ticket_code,
               p.name AS participant_name, p.nim_nip AS participant_nim,
               e.id AS event_id, e.title AS event_title,
               p_off.name AS officer_name
        FROM public.attendances a
        JOIN public.tickets t ON a.ticket_id = t.id
        JOIN public.registrations r ON t.registration_id = r.id
        JOIN public.profiles p ON r.user_id = p.id
        JOIN public.events e ON r.event_id = e.id
        JOIN public.profiles p_off ON a.checked_in_by = p_off.id
        ORDER BY a.checked_in_at DESC
        LIMIT 25
    ")->fetchAll();

    sendSuccess('Dashboard overview kemahasiswaan', [
        'kpi' => [
            'active_events' => $activeEvents,
            'pending_events' => $pendingEvents,
            'off_events' => $offEvents,
            'total_users' => $totalUsers,
            'total_registrations' => $totalRegistrations,
            'checked_in_total' => $checkedInTotal,
        ],
        'events' => $events,
        'recent_logs' => $recentAttendances,
    ]);
}

if ($path === '/admin/users' && $method === 'GET') {
    requireRole('admin');
    $roleFilter = trim((string)($_GET['role'] ?? ''));
    $q = trim((string)($_GET['q'] ?? ''));

    $db = Database::getConnection();
    $sql = "
        SELECT id, name, nim_nip, email, role, prodi, phone, is_active, created_at
        FROM public.profiles
        WHERE 1=1
    ";
    $params = [];

    if (in_array($roleFilter, ['mahasiswa', 'panitia', 'admin'], true)) {
        $sql .= " AND role = :role";
        $params['role'] = $roleFilter;
    }

    if ($q !== '') {
        $sql .= " AND (LOWER(name) LIKE :q OR LOWER(email) LIKE :q OR LOWER(nim_nip) LIKE :q OR LOWER(prodi) LIKE :q)";
        $params['q'] = '%' . strtolower($q) . '%';
    }

    $sql .= " ORDER BY CASE role WHEN 'admin' THEN 1 WHEN 'panitia' THEN 2 ELSE 3 END, created_at DESC";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);

    sendSuccess('Daftar pengguna', $stmt->fetchAll());
}

if ($path === '/admin/users' && $method === 'POST') {
    requireRole('admin');
    $body = getRequestBody();

    $name = trim((string)($body['name'] ?? ''));
    $nimNip = trim((string)($body['nim_nip'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $role = trim((string)($body['role'] ?? 'panitia'));
    $prodi = trim((string)($body['prodi'] ?? 'Sistem Informasi'));
    $phone = trim((string)($body['phone'] ?? ''));

    if ($name === '' || $nimNip === '' || $email === '' || $password === '') {
        sendError('Nama, NIM/NIP, email, dan kata sandi wajib diisi.', 400);
    }

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sendError('Format email tidak valid.', 400);
    }

    if (strlen($password) < 8) {
        sendError('Kata sandi minimal 8 karakter.', 400);
    }

    if (!in_array($role, ['mahasiswa', 'panitia', 'admin'], true)) {
        sendError('Role tidak valid.', 400);
    }

    $db = Database::getConnection();
    $dup = $db->prepare("SELECT id FROM public.profiles WHERE LOWER(email) = LOWER(:email) OR nim_nip = :nim LIMIT 1");
    $dup->execute(['email' => $email, 'nim' => $nimNip]);
    if ($dup->fetch()) {
        sendError('Email atau NIM/NIP sudah digunakan akun lain.', 409);
    }

    if (SupabaseAuth::findAuthUserByEmail($email)) {
        sendError('Email sudah terdaftar di Supabase Auth.', 409);
    }

    $createRes = SupabaseAuth::adminCreateUser([
        'email' => $email,
        'password' => $password,
        'user_metadata' => [
            'name' => $name,
            'nim_nip' => $nimNip,
            'prodi' => $prodi !== '' ? $prodi : 'Sistem Informasi',
            'phone' => $phone !== '' ? $phone : null,
        ],
    ]);

    if ($createRes['status'] < 200 || $createRes['status'] >= 300 || empty($createRes['data']['id'])) {
        $msg = $createRes['data']['msg'] ?? $createRes['data']['message'] ?? 'Gagal membuat akun di Supabase Auth.';
        sendError((string)$msg, 400);
    }

    $newUserId = $createRes['data']['id'];

    try {
        $upsert = $db->prepare("
            INSERT INTO public.profiles (id, name, nim_nip, email, role, prodi, phone, is_active)
            VALUES (:id, :name, :nim, :email, :role, :prodi, :phone, TRUE)
            ON CONFLICT (id) DO UPDATE
            SET name = EXCLUDED.name,
                nim_nip = EXCLUDED.nim_nip,
                role = EXCLUDED.role,
                prodi = EXCLUDED.prodi,
                phone = EXCLUDED.phone,
                is_active = TRUE,
                updated_at = NOW()
            RETURNING id, name, nim_nip, email, role, prodi, phone, is_active, created_at
        ");
        $upsert->execute([
            'id' => $newUserId,
            'name' => $name,
            'nim' => $nimNip,
            'email' => $email,
            'role' => $role,
            'prodi' => $prodi !== '' ? $prodi : 'Sistem Informasi',
            'phone' => $phone !== '' ? $phone : null,
        ]);
        sendSuccess('Pengguna baru berhasil ditambahkan.', $upsert->fetch(), 201);
    } catch (PDOException) {
        SupabaseAuth::adminDeleteUser($newUserId);
        sendError('Gagal menyimpan profil pengguna (NIM/email duplikat).', 409);
    }
}

if (preg_match('#^/admin/users/([0-9a-fA-F-]{36})$#', $path, $matches) && $method === 'PATCH') {
    $currentAdmin = requireRole('admin');
    $targetUserId = $matches[1];
    $body = getRequestBody();

    $db = Database::getConnection();
    $find = $db->prepare("SELECT id, name, nim_nip, email, role, prodi, phone, is_active FROM public.profiles WHERE id = :id LIMIT 1");
    $find->execute(['id' => $targetUserId]);
    $target = $find->fetch();

    if (!$target) {
        sendError('Pengguna tidak ditemukan.', 404);
    }

    $newRole = trim((string)($body['role'] ?? $target['role']));
    $newActive = array_key_exists('is_active', $body) ? (bool)$body['is_active'] : (bool)$target['is_active'];
    $newName = trim((string)($body['name'] ?? $target['name']));
    $newProdi = trim((string)($body['prodi'] ?? $target['prodi']));
    $newPhone = array_key_exists('phone', $body) ? trim((string)$body['phone']) : $target['phone'];

    if (!in_array($newRole, ['mahasiswa', 'panitia', 'admin'], true)) {
        sendError('Role tidak valid.', 400);
    }

    if ($newName === '') {
        sendError('Nama tidak boleh kosong.', 400);
    }

    if ($targetUserId === $currentAdmin['uid'] && (!$newActive || $newRole !== 'admin')) {
        sendError('Anda tidak dapat menonaktifkan atau menurunkan role akun admin Anda sendiri.', 409);
    }

    // Sinkronkan ban/unban status ke Supabase Auth saat is_active berubah
    if ($newActive !== (bool)$target['is_active']) {
        SupabaseAuth::adminUpdateUser($targetUserId, [
            'ban_duration' => $newActive ? 'none' : '876000h',
        ]);
    }

    $update = $db->prepare("
        UPDATE public.profiles
        SET name = :name,
            role = :role,
            prodi = :prodi,
            phone = :phone,
            is_active = :active,
            updated_at = NOW()
        WHERE id = :id
        RETURNING id, name, nim_nip, email, role, prodi, phone, is_active, created_at
    ");
    $update->execute([
        'name' => $newName,
        'role' => $newRole,
        'prodi' => $newProdi,
        'phone' => $newPhone !== '' ? $newPhone : null,
        'active' => $newActive ? 'true' : 'false',
        'id' => $targetUserId,
    ]);

    sendSuccess('Data pengguna berhasil diperbarui.', $update->fetch());
}

if (preg_match('#^/admin/events/(\d+)/committee$#', $path, $matches) && $method === 'GET') {
    requireRole('admin');
    $eventId = (int)$matches[1];
    $db = Database::getConnection();

    $evStmt = $db->prepare("SELECT id, title FROM public.events WHERE id = :id LIMIT 1");
    $evStmt->execute(['id' => $eventId]);
    $event = $evStmt->fetch();
    if (!$event) {
        sendError('Event tidak ditemukan.', 404);
    }

    $assigned = $db->prepare("
        SELECT ec.id AS assignment_id, ec.assigned_at, p.id AS user_id, p.name, p.nim_nip, p.email, p.prodi
        FROM public.event_committee ec
        JOIN public.profiles p ON ec.user_id = p.id
        WHERE ec.event_id = :eid
        ORDER BY p.name ASC
    ");
    $assigned->execute(['eid' => $eventId]);

    $candidates = $db->query("
        SELECT id, name, nim_nip, email, prodi
        FROM public.profiles
        WHERE role = 'panitia' AND is_active = TRUE
        ORDER BY name ASC
    ")->fetchAll();

    sendSuccess('Daftar panitia event', [
        'event' => $event,
        'assigned' => $assigned->fetchAll(),
        'available_panitia' => $candidates,
    ]);
}

if (preg_match('#^/admin/events/(\d+)/committee$#', $path, $matches) && $method === 'POST') {
    $admin = requireRole('admin');
    $eventId = (int)$matches[1];
    $body = getRequestBody();
    $userId = trim((string)($body['user_id'] ?? ''));

    if (!preg_match('/^[0-9a-fA-F-]{36}$/', $userId)) {
        sendError('ID panitia tidak valid.', 400);
    }

    $db = Database::getConnection();
    $evExists = $db->prepare("SELECT 1 FROM public.events WHERE id = :eid LIMIT 1");
    $evExists->execute(['eid' => $eventId]);
    if (!$evExists->fetchColumn()) {
        sendError('Event tidak ditemukan.', 404);
    }

    $uStmt = $db->prepare("SELECT id, name, role, is_active FROM public.profiles WHERE id = :uid LIMIT 1");
    $uStmt->execute(['uid' => $userId]);
    $targetUser = $uStmt->fetch();
    if (!$targetUser || !$targetUser['is_active']) {
        sendError('Akun panitia tidak ditemukan atau tidak aktif.', 404);
    }
    if (!in_array($targetUser['role'], ['panitia', 'admin'], true)) {
        sendError('Hanya pengguna dengan role panitia atau admin yang dapat ditugaskan.', 400);
    }

    $ins = $db->prepare("
        INSERT INTO public.event_committee (event_id, user_id, assigned_by)
        VALUES (:eid, :uid, :assigned_by)
        ON CONFLICT (event_id, user_id) DO NOTHING
        RETURNING id
    ");
    $ins->execute([
        'eid' => $eventId,
        'uid' => $userId,
        'assigned_by' => $admin['uid'],
    ]);

    sendSuccess("{$targetUser['name']} berhasil ditugaskan ke event ini.", null, 201);
}

if (preg_match('#^/admin/events/(\d+)/committee/([0-9a-fA-F-]{36})$#', $path, $matches) && $method === 'DELETE') {
    requireRole('admin');
    $eventId = (int)$matches[1];
    $userId = $matches[2];
    $db = Database::getConnection();

    $del = $db->prepare("DELETE FROM public.event_committee WHERE event_id = :eid AND user_id = :uid");
    $del->execute(['eid' => $eventId, 'uid' => $userId]);
    if ($del->rowCount() === 0) {
        sendError('Penugasan panitia tidak ditemukan.', 404);
    }

    sendSuccess('Penugasan panitia berhasil dicabut.');
}

if (preg_match('#^/admin/events/(\d+)/registrations$#', $path, $matches) && $method === 'GET') {
    requireRole('admin');
    $eventId = (int)$matches[1];
    $db = Database::getConnection();

    $evStmt = $db->prepare("SELECT id, title, quota, registered_count FROM public.events WHERE id = :eid LIMIT 1");
    $evStmt->execute(['eid' => $eventId]);
    $event = $evStmt->fetch();
    if (!$event) {
        sendError('Event tidak ditemukan.', 404);
    }

    $stmt = $db->prepare("
        SELECT r.id AS registration_id, r.category_tier, r.status AS registration_status, r.registered_at, r.cancelled_at,
               p.name AS participant_name, p.nim_nip AS participant_nim, p.email, p.prodi,
               t.ticket_code, t.status AS ticket_status,
               a.checked_in_at, a.gate_name
        FROM public.registrations r
        JOIN public.profiles p ON r.user_id = p.id
        LEFT JOIN public.tickets t ON t.registration_id = r.id
        LEFT JOIN public.attendances a ON a.ticket_id = t.id
        WHERE r.event_id = :eid
        ORDER BY r.registered_at DESC
    ");
    $stmt->execute(['eid' => $eventId]);

    sendSuccess('Daftar registrasi event', [
        'event' => $event,
        'registrations' => $stmt->fetchAll(),
    ]);
}

sendError("Endpoint '{$path}' dengan method '{$method}' tidak ditemukan.", 404);
