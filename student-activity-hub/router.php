<?php
/**
 * router.php - Unified Router untuk Student Activity Hub (SAH)
 * Jalankan lokal: php -S 0.0.0.0:8000 router.php
 */

$requestPath = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
$normalizedPath = '/' . ltrim($requestPath, '/');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// 0. Tangani CORS preflight (OPTIONS)
if ($method === 'OPTIONS') {
    http_response_code(204);
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    header('Content-Length: 0');
    exit;
}

// 1. Blokir akses publik ke file konfigurasi, database, dokumentasi, & internal
$blockedPrefixes = [
    '/.env',
    '/.git',
    '/database',
    '/docs',
    '/tests',
    '/api/config',
    '/api/helpers',
    '/api/middleware',
    '/Dockerfile',
    '/.dockerignore',
    '/router.php',
];

foreach ($blockedPrefixes as $prefix) {
    if (stripos($normalizedPath, $prefix) === 0) {
        http_response_code(403);
        header('Content-Type: application/json; charset=UTF-8');
        echo json_encode(['success' => false, 'message' => 'Akses ditolak.']);
        exit;
    }
}

if (preg_match('/\.(md|sql|example|log)$/i', $normalizedPath)) {
    http_response_code(403);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode(['success' => false, 'message' => 'Akses ke berkas internal ditolak.']);
    exit;
}

// 2. Teruskan seluruh request /api/* ke REST API Gateway SAH
if ($normalizedPath === '/api' || str_starts_with($normalizedPath, '/api/')) {
    require __DIR__ . '/api/index.php';
    exit;
}

// 3. Default root ke index.html
if ($normalizedPath === '/') {
    $indexFile = __DIR__ . '/index.html';
    if (file_exists($indexFile)) {
        header('Content-Type: text/html; charset=UTF-8');
        readfile($indexFile);
        exit;
    }
}

// 4. Layani file statis di dalam root direktori SAH
$targetFile = realpath(__DIR__ . $normalizedPath);
$rootDir = realpath(__DIR__);
if ($targetFile !== false && $rootDir !== false && str_starts_with($targetFile, $rootDir) && is_file($targetFile)) {
    return false;
}

// Jika mengakses direktori seperti /pages/events/ arahkan ke index.html bila ada
if ($targetFile !== false && $rootDir !== false && str_starts_with($targetFile, $rootDir) && is_dir($targetFile)) {
    $dirIndex = $targetFile . DIRECTORY_SEPARATOR . 'index.html';
    if (is_file($dirIndex)) {
        header('Content-Type: text/html; charset=UTF-8');
        readfile($dirIndex);
        exit;
    }
}

// 5. 404 Fallback Halaman SAH
http_response_code(404);
header('Content-Type: text/html; charset=UTF-8');
echo '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>404 — Student Activity Hub (SAH)</title><link rel="stylesheet" href="/css/tokens.css"><link rel="stylesheet" href="/css/components.css"></head><body style="display:flex;align-items:center;justify-content:center;padding:24px;"><div class="sah-state-box" style="max-width:460px;width:100%;"><span class="sah-kicker">Error 404</span><h1 class="sah-h1">Halaman Tidak Ditemukan</h1><p class="sah-state-box__desc">Tautan yang Anda tuju tidak tersedia di Student Activity Hub IBI Kosgoro 1957.</p><a href="/" class="sah-btn sah-btn--primary">Kembali ke Beranda SAH</a></div></body></html>';
