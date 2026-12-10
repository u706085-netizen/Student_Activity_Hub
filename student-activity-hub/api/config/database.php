<?php
/**
 * api/config/database.php - Supabase PostgreSQL PDO Connection for SAH
 */

require_once __DIR__ . '/../helpers/response.php';

class Database {
    private static ?PDO $pdo = null;
    private static bool $envInitialized = false;

    public static function initEnv(): void {
        if (self::$envInitialized) {
            return;
        }

        self::loadEnv(__DIR__ . '/../../.env');
        $timezone = getenv('APP_TIMEZONE') ?: 'Asia/Jakarta';
        date_default_timezone_set($timezone);
        ini_set('display_errors', '0');

        if (class_exists('JWT')) {
            $jwtSecret = getenv('JWT_SECRET');
            if ($jwtSecret !== false && trim($jwtSecret) !== '') {
                JWT::setSecret($jwtSecret);
            }
            $jwtExpire = getenv('JWT_EXPIRE_HOURS');
            if ($jwtExpire !== false && is_numeric($jwtExpire)) {
                JWT::setExpiryHours((int)$jwtExpire);
            }
        }

        self::$envInitialized = true;
    }

    public static function getConnection(): PDO {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        self::initEnv();

        $host = getenv('DB_HOST') ?: '';
        $port = getenv('DB_PORT') ?: '5432';
        $dbname = getenv('DB_NAME') ?: 'postgres';
        $user = getenv('DB_USER') ?: 'postgres';
        $pass = getenv('DB_PASS') ?: (getenv('DB_PASSWORD') ?: '');
        $pass = trim((string)$pass, " \t\n\r\0\x0B\"'");
        $sslmode = getenv('DB_SSLMODE') ?: 'require';

        $databaseUrl = getenv('DATABASE_URL');
        if ($host === '' && $databaseUrl) {
            $parsed = parse_url($databaseUrl);
            if ($parsed !== false) {
                $host = $parsed['host'] ?? $host;
                $port = isset($parsed['port']) ? (string)$parsed['port'] : $port;
                $dbname = isset($parsed['path']) ? ltrim($parsed['path'], '/') : $dbname;
                $user = isset($parsed['user']) ? urldecode($parsed['user']) : $user;
                $pass = isset($parsed['pass']) ? urldecode($parsed['pass']) : $pass;
            }
        }

        if ($host === '' || str_contains($host, 'your_new_sah_project_ref') || str_contains($user, 'your_new_sah_project_ref')) {
            sendError(
                'Konfigurasi database Supabase SAH belum lengkap. Isi DB_HOST/DB_USER/DB_PASS atau DATABASE_URL pada environment.',
                500
            );
        }

        $dsn = "pgsql:host={$host};port={$port};dbname={$dbname};sslmode={$sslmode}";

        try {
            self::$pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            return self::$pdo;
        } catch (PDOException $e) {
            $isDebug = getenv('APP_DEBUG') === 'true' && getenv('APP_ENV') !== 'production';
            sendError(
                'Koneksi ke database Supabase SAH gagal. Periksa kredensial environment server.',
                500,
                $isDebug ? $e->getMessage() : null
            );
        }
    }

    private static function loadEnv(string $filePath): void {
        if (!file_exists($filePath)) {
            return;
        }
        $lines = file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            return;
        }
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '' || str_starts_with($line, '#')) {
                continue;
            }
            if (str_contains($line, '=')) {
                [$key, $value] = explode('=', $line, 2);
                $key = trim($key);
                $value = trim($value, " \t\n\r\0\x0B\"'");
                if ($key !== '' && getenv($key) === false) {
                    putenv("{$key}={$value}");
                    $_ENV[$key] = $value;
                }
            }
        }
    }
}
