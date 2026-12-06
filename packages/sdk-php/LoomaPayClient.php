<?php
declare(strict_types=1);

/**
 * Official Looma Pay PHP Core SDK (Programme 12).
 */
final class LoomaPayClient
{
    private string $apiKey;
    private string $baseUrl;
    private ?string $loomaAccount;

    public function __construct(string $apiKey, string $baseUrl = 'https://api.loomapay.com', ?string $loomaAccount = null)
    {
        if (trim($apiKey) === '') {
            throw new InvalidArgumentException('LoomaPayClient requires a non-empty API key.');
        }
        $this->apiKey = trim($apiKey);
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->loomaAccount = $loomaAccount;
    }

    /** @param array<string,mixed>|null $payload */
    public function request(string $method, string $path, ?array $payload = null, ?string $idempotencyKey = null): array
    {
        $headers = [
            'Authorization: Bearer ' . $this->apiKey,
            'Content-Type: application/json',
            'User-Agent: looma-pay-php-sdk/1.0.0',
        ];
        if ($idempotencyKey !== null) {
            $headers[] = 'Idempotency-Key: ' . $idempotencyKey;
        }
        if ($this->loomaAccount !== null) {
            $headers[] = 'Looma-Account: ' . $this->loomaAccount;
        }

        $ch = curl_init($this->baseUrl . $path);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 20,
        ]);
        if ($payload !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload, JSON_THROW_ON_ERROR));
        }

        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        $decoded = is_string($body) ? json_decode($body, true) : [];
        if ($status < 200 || $status >= 300) {
            $msg = is_array($decoded) && isset($decoded['error']) ? (string) $decoded['error'] : "HTTP $status";
            throw new RuntimeException($msg, $status);
        }
        return is_array($decoded) ? $decoded : [];
    }

    public static function verifyWebhookSignature(string $rawBody, string $signatureHeader, string $secret, int $toleranceSeconds = 300): bool
    {
        $parts = [];
        foreach (explode(',', $signatureHeader) as $segment) {
            $pair = explode('=', trim($segment), 2);
            if (count($pair) === 2) {
                $parts[trim($pair[0])] = trim($pair[1]);
            }
        }
        if (!isset($parts['t'], $parts['v1'])) {
            return false;
        }
        $ts = (int) $parts['t'];
        if (abs(time() - $ts) > $toleranceSeconds) {
            return false;
        }
        $expected = hash_hmac('sha256', $ts . '.' . $rawBody, $secret);
        return hash_equals($expected, $parts['v1']);
    }
}
