<?php
/**
 * tests/sah_uat_verification.php - Static, Security, & Supabase Auth/Profiles Schema Suite for SAH
 */

require_once __DIR__ . '/../api/config/database.php';

Database::initEnv();

$passed = 0;
$failed = 0;
$skipped = 0;

function assertCheck(string $id, string $name, bool $condition, string $detail = ''): void {
    global $passed, $failed;
    if ($condition) {
        $passed++;
        echo "[PASS] {$id} - {$name}" . ($detail ? " ({$detail})" : '') . PHP_EOL;
    } else {
        $failed++;
        echo "[FAIL] {$id} - {$name}" . ($detail ? " ({$detail})" : '') . PHP_EOL;
    }
}

echo "===================================================================" . PHP_EOL;
echo " Student Activity Hub (SAH) IBI Kosgoro 1957 — Verification Suite" . PHP_EOL;
echo "===================================================================" . PHP_EOL;

$rootDir = realpath(__DIR__ . '/..');

$pages = [
    'index.html',
    'login.html',
    'register.html',
    'pages/mahasiswa/dashboard.html',
    'pages/events/index.html',
    'pages/events/detail.html',
    'pages/events/register.html',
    'pages/mahasiswa/tickets.html',
    'pages/admin/dashboard.html',
    'pages/panitia/dashboard.html',
    'pages/profile.html',
];

$allPagesExist = true;
$allHaveBrand = true;
$noCampusPassLeak = true;
$noQrLib = true;
$noStaffCredLeak = true;
$missing = [];

foreach ($pages as $rel) {
    $full = $rootDir . DIRECTORY_SEPARATOR . $rel;
    if (!file_exists($full)) {
        $allPagesExist = false;
        $missing[] = $rel;
        continue;
    }
    $html = file_get_contents($full) ?: '';
    if (!str_contains($html, 'Student Activity Hub') || !str_contains($html, 'logo-ibi-k57.png')) {
        $allHaveBrand = false;
    }
    if (stripos($html, 'CampusPass') !== false) {
        $noCampusPassLeak = false;
    }
    $lower = strtolower($html);
    if (str_contains($lower, 'qrcode.js') || str_contains($lower, 'html5-qrcode') || str_contains($lower, 'jsbarcode')) {
        $noQrLib = false;
    }
    if (str_contains($html, 'SahIbik57') || str_contains($html, 'service_role')) {
        $noStaffCredLeak = false;
    }
}

assertCheck('SAH-ST-01', 'Seluruh 11 halaman website tersedia', $allPagesExist, empty($missing) ? '11/11 halaman' : implode(', ', $missing));
assertCheck('SAH-ST-02', 'Seluruh 11 halaman menggunakan identitas SAH & logo IBI-K57', $allHaveBrand);
assertCheck('SAH-ST-03', 'Bebas kebocoran branding CampusPass di seluruh halaman HTML', $noCampusPassLeak);
assertCheck('SAH-ST-04', 'Bebas library QR Code / Barcode', $noQrLib);
assertCheck('SAH-ST-05', 'Bebas credential admin/panitia maupun service_role di HTML', $noStaffCredLeak);

$loginHtml = file_get_contents($rootDir . '/login.html') ?: '';
$loginHas3Roles = str_contains($loginHtml, 'data-login-role="mahasiswa"')
    && str_contains($loginHtml, 'data-login-role="panitia"')
    && str_contains($loginHtml, 'data-login-role="admin"')
    && str_contains($loginHtml, 'demo@studentactivityhub.com')
    && str_contains($loginHtml, 'SAHdemo2026!')
    && str_contains($loginHtml, 'Gunakan Akun Demo');
assertCheck('SAH-ST-06', 'Login Page menyediakan 3 akses role + info akun demo Mahasiswa', $loginHas3Roles);

// Cek tidak ada password demo bocor di halaman selain login.html
$demoLeakOutsideLogin = false;
foreach ($pages as $rel) {
    if ($rel === 'login.html') continue;
    $html = file_get_contents($rootDir . DIRECTORY_SEPARATOR . $rel) ?: '';
    if (str_contains($html, 'SAHdemo2026!')) {
        $demoLeakOutsideLogin = true;
    }
}
assertCheck('SAH-ST-07', 'Password demo hanya ditampilkan di area login', !$demoLeakOutsideLogin);

$deployFilesOk = file_exists($rootDir . '/Dockerfile')
    && file_exists($rootDir . '/router.php')
    && file_exists($rootDir . '/.env.example')
    && file_exists($rootDir . '/database/migrations/001_supabase_auth_profiles.sql');
assertCheck('SAH-ST-08', 'Artefak deployment & SQL migration tersedia', $deployFilesOk);

try {
    $db = Database::getConnection();
    $tables = $db->query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")->fetchAll(PDO::FETCH_COLUMN);
    $hasAllTables = count(array_intersect(['profiles', 'events', 'event_committee', 'registrations', 'tickets', 'attendances'], $tables)) === 6;
    assertCheck('SAH-DB-01', 'Koneksi Supabase SAH aktif & 6 tabel (termasuk profiles) ditemukan', $hasAllTables);

    $demoInDb = $db->query("
        SELECT COUNT(*)
        FROM public.profiles p
        JOIN auth.users au ON au.id = p.id
        WHERE p.email = 'demo@studentactivityhub.com' AND p.role = 'mahasiswa'
    ")->fetchColumn();
    assertCheck('SAH-DB-02', 'Akun demo Mahasiswa ada di auth.users & public.profiles dengan role mahasiswa', (int)$demoInDb === 1);
} catch (Throwable $e) {
    $skipped = 2;
    echo "[SKIP] Pengujian live Supabase SAH dilewati: " . $e->getMessage() . PHP_EOL;
}

echo "===================================================================" . PHP_EOL;
echo " RINGKASAN: PASS={$passed}, FAIL={$failed}, SKIP={$skipped}" . PHP_EOL;
echo "===================================================================" . PHP_EOL;
exit($failed > 0 ? 1 : 0);
