<?php
/**
 * tests/sah_api_smoke_test.php - End-to-End Supabase Auth, RBAC, RLS, & Business Rules Test
 */

require_once __DIR__ . '/../api/config/database.php';
require_once __DIR__ . '/../api/helpers/supabase_auth.php';

Database::initEnv();
$port = (int)(getenv('SMOKE_PORT') ?: 8125);
$baseUrl = "http://127.0.0.1:{$port}";

function sahCall(string $url, string $method = 'GET', ?array $body = null, ?string $token = null): array {
    $ch = curl_init($url);
    $headers = ['Accept: application/json', 'Content-Type: application/json'];
    if ($token) {
        $headers[] = "Authorization: Bearer {$token}";
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_TIMEOUT => 15,
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['code' => $code, 'json' => json_decode((string)$raw, true), 'raw' => $raw];
}

$passed = 0;
$failed = 0;

function verify(string $label, bool $ok, string $detail = ''): void {
    global $passed, $failed;
    if ($ok) {
        $passed++;
        echo "[PASS] {$label}" . ($detail ? " ({$detail})" : '') . PHP_EOL;
    } else {
        $failed++;
        echo "[FAIL] {$label}" . ($detail ? " ({$detail})" : '') . PHP_EOL;
    }
}

echo "=== SAH End-to-End Supabase Auth, RBAC & Business Rules Test ({$baseUrl}) ===" . PHP_EOL;

// 1. Security & RLS
$health = sahCall("{$baseUrl}/api/health");
verify('API-01 Health check (Supabase Auth active)', $health['code'] === 200 && ($health['json']['data']['auth'] ?? '') === 'Supabase Authentication');
verify('API-02 Blokir akses publik /.env (403)', sahCall("{$baseUrl}/.env")['code'] === 403);
verify('API-03 Blokir akses publik .sql (403)', sahCall("{$baseUrl}/database/migrations/001_supabase_auth_profiles.sql")['code'] === 403);

$db = Database::getConnection();
$rlsRows = $db->query("
    SELECT c.relname, c.relrowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('profiles','events','event_committee','registrations','tickets','attendances')
")->fetchAll(PDO::FETCH_KEY_PAIR);
$allRlsTrue = count($rlsRows) === 6 && !in_array(false, $rlsRows, true) && !in_array('f', $rlsRows, true);
verify('DB-RLS Row Level Security aktif di 6 tabel (termasuk profiles)', $allRlsTrue);

// 2. Auth guards & Demo Account Login
verify('AUTH-00 Pengguna belum login ditolak /api/auth/me (401)', sahCall("{$baseUrl}/api/auth/me")['code'] === 401);
verify('AUTH-01 Tolak password salah (401)', sahCall("{$baseUrl}/api/auth/login", 'POST', ['email_or_nim' => 'demo@studentactivityhub.com', 'password' => 'Salah123!', 'portal_role' => 'mahasiswa'])['code'] === 401);

$demoLogin = sahCall("{$baseUrl}/api/auth/login", 'POST', [
    'email_or_nim' => 'demo@studentactivityhub.com',
    'password' => 'SAHdemo2026!',
    'portal_role' => 'mahasiswa',
]);
$tokDemo = $demoLogin['json']['data']['token'] ?? '';
$refreshDemo = $demoLogin['json']['data']['refresh_token'] ?? '';
verify('AUTH-02 Login Akun Demo Mahasiswa via Supabase Auth', $demoLogin['code'] === 200 && $tokDemo !== '' && ($demoLogin['json']['data']['user']['role'] ?? '') === 'mahasiswa');

// Cross-portal role check
$demoAdminPortal = sahCall("{$baseUrl}/api/auth/login", 'POST', [
    'email_or_nim' => 'demo@studentactivityhub.com',
    'password' => 'SAHdemo2026!',
    'portal_role' => 'admin',
]);
verify('AUTH-03 Mahasiswa ditolak login lewat tab Admin (403)', $demoAdminPortal['code'] === 403);

// Session persistence /refresh + /me + logout
$meRes = sahCall("{$baseUrl}/api/auth/me", 'GET', null, $tokDemo);
verify('AUTH-04 Verifikasi sesi & role live via /api/auth/me', $meRes['code'] === 200 && ($meRes['json']['data']['user']['role'] ?? '') === 'mahasiswa');

$refRes = sahCall("{$baseUrl}/api/auth/refresh", 'POST', ['refresh_token' => $refreshDemo]);
$tokDemoRefreshed = $refRes['json']['data']['token'] ?? $tokDemo;
verify('AUTH-05 Refresh token Supabase Auth berhasil', $refRes['code'] === 200 && $tokDemoRefreshed !== '');

// Admin & Panitia Login
$staffPass = getenv('SAH_STAFF_INIT_PASSWORD') ?: 'SahIbik57!2026';
$loginAdmin = sahCall("{$baseUrl}/api/auth/login", 'POST', ['email_or_nim' => 'admin.sah@ibikosgoro1957.ac.id', 'password' => $staffPass, 'portal_role' => 'admin']);
$tokAdmin = $loginAdmin['json']['data']['token'] ?? '';
verify('AUTH-06 Login Admin via Supabase Auth', $loginAdmin['code'] === 200 && $tokAdmin !== '');

$loginPan1 = sahCall("{$baseUrl}/api/auth/login", 'POST', ['email_or_nim' => 'panitia.fasilkom@ibikosgoro1957.ac.id', 'password' => $staffPass, 'portal_role' => 'panitia']);
$tokPan1 = $loginPan1['json']['data']['token'] ?? '';
verify('AUTH-07 Login Panitia via Supabase Auth', $loginPan1['code'] === 200 && $tokPan1 !== '');

$loginPan2 = sahCall("{$baseUrl}/api/auth/login", 'POST', ['email_or_nim' => 'panitia.himsisko@ibikosgoro1957.ac.id', 'password' => $staffPass, 'portal_role' => 'panitia']);
$tokPan2 = $loginPan2['json']['data']['token'] ?? '';

// 3. Security: Prevent public privilege escalation on register & profile patch
$escalateReg = sahCall("{$baseUrl}/api/auth/register", 'POST', [
    'name' => 'Attacker',
    'nim_nip' => '99999999',
    'email' => 'attacker@studentactivityhub.com',
    'password' => 'Password123!',
    'role' => 'admin',
]);
verify('SEC-01 Register publik tolak role=admin (403)', $escalateReg['code'] === 403);

$escalateProf = sahCall("{$baseUrl}/api/user/profile", 'PATCH', ['role' => 'admin'], $tokDemoRefreshed);
verify('SEC-02 Mahasiswa ditolak mengubah role sendiri di profil (403)', $escalateProf['code'] === 403);

// 4. Register temporary Mahasiswa via Supabase Auth
$tag = substr((string)time(), -5);
$regRes = sahCall("{$baseUrl}/api/auth/register", 'POST', [
    'name' => "Mahasiswa Uji {$tag}",
    'nim_nip' => "99{$tag}",
    'email' => "uji{$tag}@ibikosgoro1957.ac.id",
    'prodi' => 'Sistem Informasi',
    'phone' => '08123456789',
    'password' => 'PasswordUji123!',
]);
$tokStudent = $regRes['json']['data']['token'] ?? '';
$studentId = $regRes['json']['data']['user']['id'] ?? '';
verify('AUTH-08 Register mahasiswa baru ke Supabase Auth & profiles (201)', $regRes['code'] === 201 && $tokStudent !== '' && ($regRes['json']['data']['user']['role'] ?? '') === 'mahasiswa');

// 5. Role-Based Access Control (RBAC) across Admin, Panitia, Mahasiswa
verify('RBAC-01 Mahasiswa ditolak akses /api/admin/overview (403)', sahCall("{$baseUrl}/api/admin/overview", 'GET', null, $tokStudent)['code'] === 403);
verify('RBAC-02 Mahasiswa ditolak akses /api/gate/events (403)', sahCall("{$baseUrl}/api/gate/events", 'GET', null, $tokStudent)['code'] === 403);
verify('RBAC-03 Panitia ditolak akses /api/admin/overview (403)', sahCall("{$baseUrl}/api/admin/overview", 'GET', null, $tokPan1)['code'] === 403);
verify('RBAC-04 Panitia ditolak akses /api/admin/users (403)', sahCall("{$baseUrl}/api/admin/users", 'GET', null, $tokPan1)['code'] === 403);
verify('RBAC-05 Admin dapat akses seluruh event (/api/admin/overview 200)', sahCall("{$baseUrl}/api/admin/overview", 'GET', null, $tokAdmin)['code'] === 200);

// 6. Business Logic End-to-End (Events, Committee Assignment BR-06, Registration BR-01..04, Check-in BR-05..07)
$testDate = date('Y-m-d', strtotime('+10 days'));
$ev1Res = sahCall("{$baseUrl}/api/events", 'POST', [
    'title' => "UAT Event Satu {$tag}",
    'category' => 'Akademik & Teknologi',
    'organizer' => 'UAT Lab',
    'event_date' => $testDate,
    'start_time' => '09:00',
    'end_time' => '11:00',
    'location' => 'Ruang UAT 1',
    'quota' => 1,
    'description' => 'Event uji kuota 1',
], $tokAdmin);
$ev1Id = (int)($ev1Res['json']['data']['id'] ?? 0);

$ev2Res = sahCall("{$baseUrl}/api/events", 'POST', [
    'title' => "UAT Event Bentrok {$tag}",
    'category' => 'Seminar & Riset',
    'organizer' => 'UAT Lab',
    'event_date' => $testDate,
    'start_time' => '10:30',
    'end_time' => '12:00',
    'location' => 'Ruang UAT 2',
    'quota' => 10,
    'description' => 'Event uji bentrok',
], $tokAdmin);
$ev2Id = (int)($ev2Res['json']['data']['id'] ?? 0);

$pan1Id = $loginPan1['json']['data']['user']['id'] ?? '';
$commAssign = sahCall("{$baseUrl}/api/admin/events/{$ev1Id}/committee", 'POST', ['user_id' => $pan1Id], $tokAdmin);
verify('ADM-01 Admin menugaskan Panitia ke Event 1', $commAssign['code'] === 201);

$claim1 = sahCall("{$baseUrl}/api/events/{$ev1Id}/register", 'POST', ['category_tier' => 'Reguler Mahasiswa'], $tokStudent);
$ticketCode1 = $claim1['json']['data']['ticket_code'] ?? '';
$ticketId1 = (int)($claim1['json']['data']['ticket_id'] ?? 0);
verify('BR-04 Registrasi menghasilkan kode unik SAH-XXXXXX', $claim1['code'] === 201 && str_starts_with($ticketCode1, 'SAH-'), $ticketCode1);

verify('BR-01 Menolak registrasi ganda (409)', sahCall("{$baseUrl}/api/events/{$ev1Id}/register", 'POST', [], $tokStudent)['code'] === 409);
verify('BR-02 Menolak bentrok jadwal (409)', sahCall("{$baseUrl}/api/events/{$ev2Id}/register", 'POST', [], $tokStudent)['code'] === 409);
verify('BR-03 Menolak registrasi saat kuota penuh via Demo Mahasiswa (409)', sahCall("{$baseUrl}/api/events/{$ev1Id}/register", 'POST', [], $tokDemoRefreshed)['code'] === 409);

verify('BR-06 Panitia tanpa penugasan ditolak lihat manifest (403)', sahCall("{$baseUrl}/api/gate/events/{$ev1Id}/attendances", 'GET', null, $tokPan2)['code'] === 403);
verify('BR-06 Panitia penugasan diizinkan lihat manifest (200)', sahCall("{$baseUrl}/api/gate/events/{$ev1Id}/attendances", 'GET', null, $tokPan1)['code'] === 200);

verify('BR-07 Check-in valid oleh Panitia penugasan (200)', sahCall("{$baseUrl}/api/gate/checkin", 'POST', ['ticket_code' => $ticketCode1, 'event_id' => $ev1Id], $tokPan1)['code'] === 200);
verify('BR-05 Tolak check-in kedua (409)', sahCall("{$baseUrl}/api/gate/checkin", 'POST', ['ticket_code' => $ticketCode1, 'event_id' => $ev1Id], $tokPan1)['code'] === 409);

// 7. Logout revokes Supabase Auth session
$logoutRes = sahCall("{$baseUrl}/api/auth/logout", 'POST', null, $tokDemoRefreshed);
$afterLogoutMe = sahCall("{$baseUrl}/api/auth/me", 'GET', null, $tokDemoRefreshed);
verify('AUTH-09 Logout mengakhiri session Supabase Auth', $logoutRes['code'] === 200 && $afterLogoutMe['code'] === 401);

// Cleanup temporary test user & events
if ($ticketId1 > 0) {
    $db->prepare("DELETE FROM public.attendances WHERE ticket_id = ?")->execute([$ticketId1]);
}
$db->prepare("DELETE FROM public.events WHERE id IN (?, ?)")->execute([$ev1Id, $ev2Id]);
if ($studentId !== '') {
    SupabaseAuth::adminDeleteUser($studentId);
}

echo "=== SUMMARY: PASS={$passed}, FAIL={$failed} ===" . PHP_EOL;
exit($failed > 0 ? 1 : 0);
