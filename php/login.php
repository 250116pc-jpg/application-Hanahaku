<?php
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250056
 * 氏名：斎藤永聖
 * ================================== */
declare(strict_types=1);

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 共通処理を読み込み、要求と認証状態を確認する
 * ================================== */
require __DIR__ . '/auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(['ok' => false, 'error' => 'POSTで送信してください。'], 405);
}

$body = requestBody();
$remember = rememberLogin($body);
if (!is_string($body['email'] ?? null) || !is_string($body['password'] ?? null)) {
    respond(['ok' => false, 'error' => 'メールアドレスとパスワードを入力してください。'], 422);
}
$email = trim($body['email']);
$password = (string)($body['password'] ?? '');

if (strlen($email) > 255 || !filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '' || strlen($password) > 72) {
    respond(['ok' => false, 'error' => 'メールアドレスとパスワードを入力してください。'], 422);
}

$passwordColumn = passwordColumn($pdo);
$statement = $pdo->prepare(
    "SELECT id, name, email, `{$passwordColumn}` AS password_hash FROM users WHERE email = ? LIMIT 1"
);
$statement->execute([$email]);
$user = $statement->fetch();

if (!$user || !password_verify($password, (string)$user['password_hash'])) {
    respond(['ok' => false, 'error' => 'メールアドレスまたはパスワードが違います。'], 401);
}

$update = $pdo->prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?');
$update->execute([(int)$user['id']]);

issueSession($pdo, (int)$user['id'], $remember);

/* === [ 担当 : 250056 斎藤永聖 ] ===
 * 処理内容 : 入力された認証情報を確認してログインする
 * ================================== */
respond([
    'ok' => true,
    'user' => [
        'id' => (int)$user['id'],
        'name' => (string)$user['name'],
        'email' => (string)$user['email'],
    ],
]);
