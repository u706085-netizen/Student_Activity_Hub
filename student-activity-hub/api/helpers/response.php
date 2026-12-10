<?php
/**
 * api/helpers/response.php - Standard JSON Response, Global Crash Guard, & Request Parser
 */

function sendJson($data, int $statusCode = 200): void {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }

    if (!headers_sent()) {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=UTF-8');
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
    }

    $json = json_encode(
        $data,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PRETTY_PRINT
    );

    if ($json === false) {
        if (!headers_sent()) {
            http_response_code(500);
        }
        $json = '{"success":false,"message":"Gagal menyusun respons JSON server.","errors":null}';
    }

    echo $json;
    exit;
}

function sendSuccess(string $message = 'Operasi berhasil', $data = null, int $statusCode = 200): void {
    sendJson([
        'success' => true,
        'message' => $message,
        'data' => $data,
    ], $statusCode);
}

function sendError(string $message, int $statusCode = 400, $errors = null): void {
    sendJson([
        'success' => false,
        'message' => $message,
        'errors' => $errors,
    ], $statusCode);
}

function registerJsonApiSafetyHandlers(): void {
    ini_set('display_errors', '0');
    ini_set('html_errors', '0');
    if (ob_get_level() === 0) {
        ob_start();
    }

    set_exception_handler(static function (Throwable $e): void {
        $isDebug = getenv('APP_DEBUG') === 'true' && getenv('APP_ENV') !== 'production';
        sendError(
            'Terjadi kesalahan internal pada server API.',
            500,
            $isDebug ? $e->getMessage() : null
        );
    });

    register_shutdown_function(static function (): void {
        $err = error_get_last();
        if ($err !== null && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
            $isDebug = getenv('APP_DEBUG') === 'true' && getenv('APP_ENV') !== 'production';
            sendError(
                'Server mengalami gangguan saat memproses permintaan.',
                500,
                $isDebug ? $err['message'] : null
            );
        }
    });
}

function getRequestBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return $_POST;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    http_response_code(204);
    exit;
}
