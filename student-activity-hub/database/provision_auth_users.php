<?php
/**
 * database/provision_auth_users.php - CLI-only Idempotent Provisioning ke Supabase Auth & public.profiles
 * Menjalankan:
 *   1. Migration 001_supabase_auth_profiles.sql (users -> profiles, trigger, RLS)
 *   2. Sinkronisasi akun Admin, Panitia, Mahasiswa seed + pembuatan akun Demo Mahasiswa di auth.users & profiles
 *   3. Memastikan FK profiles.id -> auth.users(id) ON DELETE CASCADE terpasang
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden: CLI only.');
}

require_once __DIR__ . '/../api/config/database.php';
require_once __DIR__ . '/../api/helpers/supabase_auth.php';

Database::initEnv();
$db = Database::getConnection();

echo "1. Menerapkan migration 001_supabase_auth_profiles.sql... ";
$migrationSql = file_get_contents(__DIR__ . '/migrations/001_supabase_auth_profiles.sql');
$db->exec($migrationSql);
echo "OK\n";

$defaultStaffPassword = getenv('SAH_STAFF_INIT_PASSWORD') ?: 'SahIbik57!2026';

$accounts = [
    [
        'preferred_id' => 'a1000000-0000-0000-0000-000000000001',
        'email' => 'admin.sah@ibikosgoro1957.ac.id',
        'password' => $defaultStaffPassword,
        'name' => 'Direktorat Kemahasiswaan IBI-K57',
        'nim_nip' => 'ADM-SAH-01',
        'role' => 'admin',
        'prodi' => 'Rektorat Kemahasiswaan',
        'phone' => '021-7863757',
    ],
    [
        'preferred_id' => 'b1000000-0000-0000-0000-000000000002',
        'email' => 'panitia.fasilkom@ibikosgoro1957.ac.id',
        'password' => $defaultStaffPassword,
        'name' => 'Panitia BEM Fasilkom',
        'nim_nip' => 'PAN-FASILKOM',
        'role' => 'panitia',
        'prodi' => 'Fakultas Ilmu Komputer',
        'phone' => '081200001002',
    ],
    [
        'preferred_id' => 'b1000000-0000-0000-0000-000000000003',
        'email' => 'panitia.himsisko@ibikosgoro1957.ac.id',
        'password' => $defaultStaffPassword,
        'name' => 'Panitia HIMSISKO',
        'nim_nip' => 'PAN-HIMSISKO',
        'role' => 'panitia',
        'prodi' => 'Sistem Informasi',
        'phone' => '081200001003',
    ],
    [
        'preferred_id' => 'c1000000-0000-0000-0000-000000000004',
        'email' => 'arya.pratama@ibikosgoro1957.ac.id',
        'password' => $defaultStaffPassword,
        'name' => 'Arya Pratama',
        'nim_nip' => '2110512034',
        'role' => 'mahasiswa',
        'prodi' => 'Sistem Informasi',
        'phone' => '081200002034',
    ],
    [
        'preferred_id' => 'c1000000-0000-0000-0000-000000000005',
        'email' => 'naufal.raditya@ibikosgoro1957.ac.id',
        'password' => $defaultStaffPassword,
        'name' => 'Naufal Raditya',
        'nim_nip' => '2110511088',
        'role' => 'mahasiswa',
        'prodi' => 'Teknik Informatika',
        'phone' => '081200001088',
    ],
    [
        'preferred_id' => 'd1000000-0000-0000-0000-000000000010',
        'email' => 'demo@studentactivityhub.com',
        'password' => 'SAHdemo2026!',
        'name' => 'Demo Mahasiswa SAH',
        'nim_nip' => '2210512001',
        'role' => 'mahasiswa',
        'prodi' => 'Sistem Informasi',
        'phone' => '081200002001',
    ],
];

echo "2. Sinkronisasi akun ke Supabase Auth (auth.users) & public.profiles...\n";

foreach ($accounts as $acc) {
    $existingAuth = SupabaseAuth::findAuthUserByEmail($acc['email']);

    if ($existingAuth) {
        $authId = $existingAuth['id'];
        echo "  [EXISTS] {$acc['email']} -> auth_id={$authId}\n";
    } else {
        // Pastikan sementara tidak bentrok jika trigger on_auth_user_created jalan dan email sudah ada dengan UUID berbeda
        $res = SupabaseAuth::adminCreateUser([
            'id' => $acc['preferred_id'],
            'email' => $acc['email'],
            'password' => $acc['password'],
            'user_metadata' => [
                'name' => $acc['name'],
                'nim_nip' => $acc['nim_nip'],
                'prodi' => $acc['prodi'],
                'phone' => $acc['phone'],
            ],
        ]);

        if ($res['status'] < 200 || $res['status'] >= 300 || empty($res['data']['id'])) {
            throw new RuntimeException("Gagal membuat user Auth {$acc['email']}: HTTP {$res['status']} {$res['raw']}");
        }
        $authId = $res['data']['id'];
        echo "  [CREATED] {$acc['email']} -> auth_id={$authId}\n";
    }

    // Pastikan row public.profiles ter-sync dengan role & metadata yang benar
    $upsert = $db->prepare("
        INSERT INTO public.profiles (id, name, nim_nip, email, role, prodi, phone, is_active)
        VALUES (:id, :name, :nim, :email, :role, :prodi, :phone, TRUE)
        ON CONFLICT (id) DO UPDATE
        SET name = EXCLUDED.name,
            nim_nip = EXCLUDED.nim_nip,
            email = EXCLUDED.email,
            role = EXCLUDED.role,
            prodi = EXCLUDED.prodi,
            phone = EXCLUDED.phone,
            is_active = TRUE,
            updated_at = NOW()
    ");
    $upsert->execute([
        'id' => $authId,
        'name' => $acc['name'],
        'nim' => $acc['nim_nip'],
        'email' => strtolower($acc['email']),
        'role' => $acc['role'],
        'prodi' => $acc['prodi'],
        'phone' => $acc['phone'],
    ]);
}

// 3. Tambahkan Foreign Key profiles.id -> auth.users(id) jika belum ada
echo "3. Memasang Foreign Key public.profiles(id) -> auth.users(id)... ";
$fkCheck = $db->query("
    SELECT COUNT(*)
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND constraint_name = 'fk_sah_profiles_auth_user'
")->fetchColumn();

if ((int)$fkCheck === 0) {
    $orphans = $db->query("
        SELECT COUNT(*) FROM public.profiles p
        WHERE NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id = p.id)
    ")->fetchColumn();

    if ((int)$orphans > 0) {
        throw new RuntimeException("Masih ada {$orphans} profil tanpa akun di auth.users.");
    }

    $db->exec("
        ALTER TABLE public.profiles
        ADD CONSTRAINT fk_sah_profiles_auth_user
        FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
    ");
    echo "OK (Added)\n";
} else {
    echo "OK (Already exists)\n";
}

$rows = $db->query("
    SELECT p.id, p.email, p.role, p.nim_nip, (au.id IS NOT NULL) AS in_auth
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    ORDER BY p.role, p.email
")->fetchAll(PDO::FETCH_ASSOC);

echo "\n=== RINGKASAN AKUN SUPABASE AUTH & PROFILES ===\n";
foreach ($rows as $r) {
    echo sprintf("  %-36s | %-9s | %-13s | in_auth=%s | %s\n", $r['id'], $r['role'], $r['nim_nip'], $r['in_auth'] ? 'YES' : 'NO', $r['email']);
}
