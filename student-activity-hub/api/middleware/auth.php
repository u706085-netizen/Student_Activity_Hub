<?php
/**
 * api/middleware/auth.php - Supabase Authentication + Live DB Role Verification
 */

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/supabase_auth.php';
require_once __DIR__ . '/../config/database.php';

function getBearerToken(): ?string {
    $headers = null;
    if (isset($_SERVER['Authorization'])) {
        $headers = trim($_SERVER['Authorization']);
    } elseif (isset($_SERVER['HTTP_AUTHORIZATION'])) {
        $headers = trim($_SERVER['HTTP_AUTHORIZATION']);
    } elseif (function_exists('apache_request_headers')) {
        $requestHeaders = apache_request_headers();
        if (is_array($requestHeaders)) {
            $normalized = [];
            foreach ($requestHeaders as $k => $v) {
                $normalized[ucwords(strtolower($k))] = $v;
            }
            if (isset($normalized['Authorization'])) {
                $headers = trim($normalized['Authorization']);
            }
        }
    }

    if (!empty($headers) && preg_match('/Bearer\s+(\S+)/i', $headers, $matches)) {
        return $matches[1];
    }
    return null;
}

function fetchLiveProfileById(string $userId): ?array {
    $db = Database::getConnection();
    $stmt = $db->prepare("
        SELECT id, name, nim_nip, email, role, prodi, phone, is_active, created_at
        FROM public.profiles
        WHERE id = :uid
        LIMIT 1
    ");
    $stmt->execute(['uid' => $userId]);
    $profile = $stmt->fetch();
    if (!$profile) {
        return null;
    }
    $profile['uid'] = $profile['id'];
    return $profile;
}

function tryAuth(): ?array {
    $token = getBearerToken();
    if (!$token) {
        return null;
    }

    try {
        $authUser = SupabaseAuth::getUserByToken($token);
    } catch (RuntimeException) {
        return null;
    }

    if (!$authUser || empty($authUser['id'])) {
        return null;
    }

    $profile = fetchLiveProfileById($authUser['id']);
    if (!$profile || !$profile['is_active']) {
        return null;
    }

    return $profile;
}

function requireAuth(): array {
    $token = getBearerToken();
    if (!$token) {
        sendError('Akses ditolak. Silakan login terlebih dahulu.', 401);
    }

    try {
        $authUser = SupabaseAuth::getUserByToken($token);
    } catch (RuntimeException $e) {
        sendError($e->getMessage(), 500);
    }

    if (!$authUser || empty($authUser['id'])) {
        sendError('Sesi Anda tidak valid atau telah kedaluwarsa. Silakan login kembali.', 401);
    }

    $profile = fetchLiveProfileById($authUser['id']);
    if (!$profile) {
        sendError('Profil pengguna tidak ditemukan di basis data.', 401);
    }

    if (!$profile['is_active']) {
        sendError('Akun Anda dinonaktifkan oleh administrator.', 403);
    }

    return $profile;
}

function requireRole(array|string $allowedRoles): array {
    $user = requireAuth();
    $roles = is_array($allowedRoles) ? $allowedRoles : [$allowedRoles];

    if (!in_array($user['role'], $roles, true)) {
        sendError('Akses ditolak. Peran akun Anda (' . $user['role'] . ') tidak berwenang mengakses resource ini.', 403);
    }

    return $user;
}
