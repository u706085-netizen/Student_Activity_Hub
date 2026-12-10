<?php
/**
 * api/helpers/supabase_auth.php - Server-Side Supabase Authentication Client
 * Menggunakan SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY
 * secara eksklusif di backend (tidak pernah dikirim ke frontend).
 */

class SupabaseAuth {
    private static function getBaseUrl(): string {
        $url = rtrim((string)(getenv('SUPABASE_URL') ?: ''), '/');
        if ($url === '') {
            throw new RuntimeException('SUPABASE_URL belum dikonfigurasi pada environment.');
        }
        return $url;
    }

    private static function getAnonKey(): string {
        $key = trim((string)(getenv('SUPABASE_ANON_KEY') ?: ''));
        if ($key === '') {
            throw new RuntimeException('SUPABASE_ANON_KEY belum dikonfigurasi pada environment.');
        }
        return $key;
    }

    private static function getServiceKey(): string {
        $key = trim((string)(getenv('SUPABASE_SERVICE_ROLE_KEY') ?: ''));
        if ($key === '') {
            throw new RuntimeException('SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada environment.');
        }
        return $key;
    }

    private static function httpRequest(string $method, string $path, array $headers, ?array $body = null): array {
        $url = self::getBaseUrl() . $path;
        $ch = curl_init($url);

        $defaultHeaders = ['Accept: application/json'];
        if ($body !== null) {
            $defaultHeaders[] = 'Content-Type: application/json';
        }

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => array_merge($defaultHeaders, $headers),
            CURLOPT_TIMEOUT => 15,
        ]);

        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
        }

        $raw = curl_exec($ch);
        $curlErr = curl_error($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($raw === false) {
            throw new RuntimeException('Gagal terhubung ke layanan Supabase Auth: ' . $curlErr);
        }

        $decoded = json_decode((string)$raw, true);
        return [
            'status' => $status,
            'data' => is_array($decoded) ? $decoded : null,
            'raw' => $raw,
        ];
    }

    /**
     * Autentikasi email & password ke Supabase GoTrue (/auth/v1/token?grant_type=password).
     */
    public static function signInWithPassword(string $email, string $password): array {
        $anon = self::getAnonKey();
        return self::httpRequest(
            'POST',
            '/auth/v1/token?grant_type=password',
            ["apikey: {$anon}", "Authorization: Bearer {$anon}"],
            ['email' => strtolower(trim($email)), 'password' => $password]
        );
    }

    /**
     * Verifikasi session access_token ke Supabase Auth (/auth/v1/user).
     */
    public static function getUserByToken(string $accessToken): ?array {
        $anon = self::getAnonKey();
        $res = self::httpRequest(
            'GET',
            '/auth/v1/user',
            ["apikey: {$anon}", "Authorization: Bearer {$accessToken}"]
        );
        if ($res['status'] === 200 && is_array($res['data']) && !empty($res['data']['id'])) {
            return $res['data'];
        }
        return null;
    }

    /**
     * Refresh session menggunakan refresh_token.
     */
    public static function refreshSession(string $refreshToken): array {
        $anon = self::getAnonKey();
        return self::httpRequest(
            'POST',
            '/auth/v1/token?grant_type=refresh_token',
            ["apikey: {$anon}", "Authorization: Bearer {$anon}"],
            ['refresh_token' => $refreshToken]
        );
    }

    /**
     * Akhiri session aktif di Supabase Auth (/auth/v1/logout?scope=local).
     */
    public static function signOut(string $accessToken, string $scope = 'local'): void {
        $anon = self::getAnonKey();
        $cleanScope = in_array($scope, ['local', 'global', 'others'], true) ? $scope : 'local';
        self::httpRequest(
            'POST',
            "/auth/v1/logout?scope={$cleanScope}",
            ["apikey: {$anon}", "Authorization: Bearer {$accessToken}"]
        );
    }

    /**
     * Cari user di auth.users berdasarkan email via Admin API.
     */
    public static function findAuthUserByEmail(string $email): ?array {
        $srv = self::getServiceKey();
        $target = strtolower(trim($email));
        $page = 1;
        while ($page <= 10) {
            $res = self::httpRequest(
                'GET',
                "/auth/v1/admin/users?page={$page}&per_page=100",
                ["apikey: {$srv}", "Authorization: Bearer {$srv}"]
            );
            if ($res['status'] !== 200 || empty($res['data']['users'])) {
                return null;
            }
            foreach ($res['data']['users'] as $u) {
                if (strtolower((string)($u['email'] ?? '')) === $target) {
                    return $u;
                }
            }
            if (count($res['data']['users']) < 100) {
                break;
            }
            $page++;
        }
        return null;
    }

    /**
     * Provisioning user di Supabase Auth via Service Role Admin API.
     * Hanya dipanggil di server (registrasi terverifikasi, seeding, atau panel Admin).
     */
    public static function adminCreateUser(array $params): array {
        $srv = self::getServiceKey();
        $payload = [
            'email' => strtolower(trim((string)$params['email'])),
            'password' => (string)$params['password'],
            'email_confirm' => true,
            'user_metadata' => $params['user_metadata'] ?? [],
        ];
        if (!empty($params['id'])) {
            $payload['id'] = $params['id'];
        }
        return self::httpRequest(
            'POST',
            '/auth/v1/admin/users',
            ["apikey: {$srv}", "Authorization: Bearer {$srv}"],
            $payload
        );
    }

    /**
     * Update password / status ban / metadata user di Supabase Auth via Service Role Admin API.
     */
    public static function adminUpdateUser(string $userId, array $params): array {
        $srv = self::getServiceKey();
        return self::httpRequest(
            'PUT',
            '/auth/v1/admin/users/' . rawurlencode($userId),
            ["apikey: {$srv}", "Authorization: Bearer {$srv}"],
            $params
        );
    }

    /**
     * Hapus user dari Supabase Auth via Service Role Admin API (rollback jika perlu).
     */
    public static function adminDeleteUser(string $userId): array {
        $srv = self::getServiceKey();
        return self::httpRequest(
            'DELETE',
            '/auth/v1/admin/users/' . rawurlencode($userId),
            ["apikey: {$srv}", "Authorization: Bearer {$srv}"]
        );
    }
}
