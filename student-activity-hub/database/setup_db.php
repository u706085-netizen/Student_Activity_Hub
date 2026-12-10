<?php
/**
 * database/setup_db.php - CLI-only Skrip Inisialisasi Schema & Seed Supabase SAH
 * Jalankan:
 *   php database/setup_db.php            (hanya schema + RLS + stored functions)
 *   php database/setup_db.php --seed     (schema + data awal simulasi)
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden: CLI only.');
}

require_once __DIR__ . '/../api/config/database.php';

Database::initEnv();
$db = Database::getConnection();

$schemaFile = __DIR__ . '/sah_schema.sql';
$seedFile = __DIR__ . '/sah_seed.sql';

echo "Menerapkan skema Student Activity Hub (sah_schema.sql)... ";
$db->exec(file_get_contents($schemaFile));
echo "OK\n";

if (in_array('--seed', $argv, true)) {
    echo "Menerapkan seed awal (sah_seed.sql)... ";
    $db->exec(file_get_contents($seedFile));
    echo "OK\n";
}

$tables = $db->query("
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name
")->fetchAll(PDO::FETCH_COLUMN);

echo "Tabel aktif di Supabase SAH: " . implode(', ', $tables) . "\n";
