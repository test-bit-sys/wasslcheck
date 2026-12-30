<?php
/**
 * WasslCheck Self-Hosted BaridiMob Checkout — Production PHP / Laravel Integration
 *
 * 1. createWasslCheckPaymentLink(): Call from your checkout controller to create a unique-amount
 *    BaridiMob session and redirect the customer directly to the Hosted Payment Page (/pay/:id)
 *    OR pass `session.id` to the Shadow-DOM JS Widget.
 * 2. handleWasslCheckWebhook(): Expose as POST /webhooks/wasslcheck to automatically mark your
 *    order as PAID with constant-time HMAC-SHA256 verification and replay-window enforcement.
 */

declare(strict_types=1);

/**
 * Create a BaridiMob checkout session on your self-hosted WasslCheck server.
 *
 * @return array{sessionId: string, paymentUrl: string, payableAmountDzd: float, merchantRip: string}
 */
function createWasslCheckPaymentLink(
    string $orderId,
    float $baseAmountDzd,
    string $description,
    string $returnUrl,
    string $webhookUrl
): array {
    $serverUrl = rtrim((string) getenv('WASSLCHECK_SERVER_URL'), '/'); // e.g. https://pay.yourstore.dz
    $adminKey  = (string) getenv('WASSLCHECK_ADMIN_KEY');

    $payload = json_encode([
        'orderId'           => $orderId,
        'baseAmountDzd'     => $baseAmountDzd,
        'description'       => $description,
        'returnUrl'         => $returnUrl,
        'webhookUrl'        => $webhookUrl,
        'useUniqueAmount'   => true,
        'requireBankSignal' => true, // Recommended: Dual confirmation (PDF + Algérie Poste notification)
    ], JSON_THROW_ON_ERROR);

    $ch = curl_init($serverUrl . '/api/v1/sessions');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'X-WasslCheck-Admin-Key: ' . $adminKey,
        ],
        CURLOPT_POSTFIELDS     => $payload,
    ]);

    $raw  = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if (!is_string($raw) || $code < 200 || $code >= 300) {
        throw new RuntimeException('WasslCheck session creation failed (HTTP ' . $code . ')');
    }

    $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    $session = $decoded['session'];

    return [
        'sessionId'        => (string) $session['id'],
        'paymentUrl'       => $serverUrl . (string) $session['paymentPath'],
        'payableAmountDzd' => (float) $session['payableAmountDzd'],
        'merchantRip'      => (string) $session['merchantRip'],
    ];
}

/**
 * Verify X-WasslCheck-Signature (Stripe-style `t=<unix>,v1=<hex_hmac_sha256>`) in constant time.
 */
function verifyWasslCheckSignature(
    string $rawBody,
    string $signatureHeader,
    string $webhookSecret,
    int $toleranceSeconds = 300
): bool {
    $parts = [];
    foreach (explode(',', $signatureHeader) as $segment) {
        $kv = explode('=', trim($segment), 2);
        if (count($kv) === 2) {
            $parts[trim($kv[0])] = trim($kv[1]);
        }
    }

    if (!isset($parts['t'], $parts['v1']) || !ctype_digit($parts['t'])) {
        return false;
    }

    $timestamp = (int) $parts['t'];
    if (abs(time() - $timestamp) > $toleranceSeconds) {
        return false;
    }

    $expected = hash_hmac('sha256', $timestamp . '.' . $rawBody, $webhookSecret);
    return hash_equals($expected, $parts['v1']);
}

/**
 * Example Webhook Endpoint (Laravel Controller or standalone webhook.php).
 */
function handleWasslCheckWebhook(): void {
    $rawBody   = (string) file_get_contents('php://input');
    $sigHeader = (string) ($_SERVER['HTTP_X_WASSLCHECK_SIGNATURE'] ?? '');
    $secret    = (string) getenv('WASSLCHECK_WEBHOOK_SECRET');

    if (!verifyWasslCheckSignature($rawBody, $sigHeader, $secret)) {
        http_response_code(401);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Invalid HMAC signature']);
        return;
    }

    $event   = json_decode($rawBody, true, 512, JSON_THROW_ON_ERROR);
    $type    = (string) ($event['type'] ?? '');
    $session = $event['session'] ?? [];
    $orderId = (string) ($session['orderId'] ?? '');

    if ($type === 'payment.confirmed') {
        // TODO: Mark $orderId as PAID in your database (idempotently!) and deliver the product/service.
        error_log("WasslCheck CONFIRMED order {$orderId} via {$session['confirmationMethod']}");
    } elseif ($type === 'payment.receipt_verified') {
        // Clean PDF verified; awaiting Layer-2 Algérie Poste incoming credit notification.
        error_log("WasslCheck RECEIPT_VERIFIED for order {$orderId}");
    } elseif ($type === 'payment.receipt_rejected') {
        error_log("WasslCheck REJECTED receipt for order {$orderId}");
    }

    http_response_code(200);
    header('Content-Type: application/json');
    echo json_encode(['received' => true]);
}
