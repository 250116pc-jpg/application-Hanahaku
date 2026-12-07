<?php
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056
 * 氏名：斎藤永聖
 * ================================== */
declare(strict_types=1);
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 認証・DBなどの共通処理を読み込む
 * ================================== */
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/play-save.php';

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 認証Cookieの値と有効期限を設定する
 * ================================== */
function authCookie(string $value, int $expires): void {
    $path = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/') . '/';
    $path = implode('/', array_map('rawurlencode', explode('/', rawurldecode($path))));
    setcookie('hanahaku_auth', $value, [
        'expires' => $expires, 'path' => $path,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true, 'samesite' => 'Lax',
    ]);
}
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 認証Cookieからセッショントークンのハッシュを得る
 * ================================== */
function authHash(): ?string {
    $token = $_COOKIE['hanahaku_auth'] ?? '';
    return is_string($token) && preg_match('/^[a-f0-9]{64}$/D', $token) === 1
        ? hash('sha256', $token) : null;
}
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 現在のログインセッションを失効させる
 * ================================== */
function revokeSession(PDO $pdo): void {
    $hash = authHash();
    if ($hash !== null) {
        $query = $pdo->prepare('DELETE FROM auth_sessions WHERE token_hash = ?');
        $query->execute([$hash]);
    }
}
/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 新しい認証セッションを発行してCookieに保存する
 * ================================== */
function issueSession(PDO $pdo, int $userId, bool $remember = false): void {
    try {
        $token = bin2hex(random_bytes(32));
        $expires = time() + ($remember ? 30 * 24 * 60 * 60 : 12 * 60 * 60);
        $pdo->beginTransaction();
        revokeSession($pdo);
        $pdo->exec('DELETE FROM auth_sessions WHERE expires_at <= UTC_TIMESTAMP()');
        $query = $pdo->prepare('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
        $query->execute([hash('sha256', $token), $userId, gmdate('Y-m-d H:i:s', $expires)]);
        $pdo->commit();
        // OFFでは永続Cookieにせず、DB側にも12時間の期限を設ける。
        authCookie($token, $remember ? $expires : 0);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        respond(['ok' => false, 'error' => 'ログインを保存できません。sql/auth_sessions.sqlの適用を確認してください。'], 500);
    }
}

/** 保持期間はクライアントの数値を使わず、サーバーで決める。 */
function rememberLogin(array $body): bool {
    if (array_key_exists('remember', $body) && !is_bool($body['remember'])) {
        respond(['ok' => false, 'error' => 'ログイン状態の保持設定が正しくありません。'], 422);
    }
    return $body['remember'] ?? false;
}
