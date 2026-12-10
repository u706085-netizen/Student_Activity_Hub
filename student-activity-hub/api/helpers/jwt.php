<?php
/**
 * api/helpers/jwt.php - Strict Standalone HS256 JWT Encoder & Decoder
 * Wajib menyertakan JWT_SECRET dari environment variables (tanpa fallback hardcoded).
 */

class JWT {
    private static ?string $secretKey = null;
    private static int $expiryHours = 72;

    public static function setSecret(string $secret): void {
        $trimmed = trim($secret);
        if ($trimmed !== '') {
            self::$secretKey = $trimmed;
        }
    }

    public static function setExpiryHours(int $hours): void {
        if ($hours > 0) {
            self::$expiryHours = $hours;
        }
    }

    private static function requireSecret(): string {
        if (self::$secretKey === null || strlen(self::$secretKey) < 16) {
            $envSecret = getenv('JWT_SECRET');
            if ($envSecret !== false && strlen(trim($envSecret)) >= 16) {
                self::$secretKey = trim($envSecret);
            } else {
                throw new RuntimeException('Konfigurasi JWT_SECRET belum diset atau kurang dari 16 karakter.');
            }
        }
        return self::$secretKey;
    }

    private static function base64UrlEncode(string $data): string {
        return str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($data));
    }

    private static function base64UrlDecode(string $data): string|false {
        $remainder = strlen($data) % 4;
        if ($remainder) {
            $data .= str_repeat('=', 4 - $remainder);
        }
        return base64_decode(str_replace(['-', '_'], ['+', '/'], $data), true);
    }

    public static function encode(array $payload, ?int $expiryHours = null): string {
        $secret = self::requireSecret();
        $ttl = $expiryHours ?? self::$expiryHours;

        $header = json_encode(['typ' => 'JWT', 'alg' => 'HS256']);
        $payload['iat'] = time();
        $payload['exp'] = time() + ($ttl * 3600);
        $payloadJson = json_encode($payload);

        $base64Header = self::base64UrlEncode($header);
        $base64Payload = self::base64UrlEncode($payloadJson);

        $signature = hash_hmac('sha256', "$base64Header.$base64Payload", $secret, true);
        $base64Signature = self::base64UrlEncode($signature);

        return "$base64Header.$base64Payload.$base64Signature";
    }

    public static function decode(string $token): ?array {
        $secret = self::requireSecret();
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }

        [$base64Header, $base64Payload, $base64Signature] = $parts;

        $expectedSig = self::base64UrlEncode(
            hash_hmac('sha256', "$base64Header.$base64Payload", $secret, true)
        );
        if (!hash_equals($expectedSig, $base64Signature)) {
            return null;
        }

        $decodedJson = self::base64UrlDecode($base64Payload);
        if ($decodedJson === false) {
            return null;
        }

        $payload = json_decode($decodedJson, true);
        if (!is_array($payload) || !isset($payload['exp'])) {
            return null;
        }

        if (time() > (int)$payload['exp']) {
            return null;
        }

        return $payload;
    }
}
