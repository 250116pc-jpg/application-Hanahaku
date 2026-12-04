<?php
declare(strict_types=1);
// CLI専用。一時ユーザーだけを作成し、終了時に削除する。
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$_SERVER['REQUEST_METHOD'] = 'GET';
require __DIR__ . '/../php/db.php';
$base = rtrim($argv[1] ?? '', '/') . '/';
if (!filter_var($base, FILTER_VALIDATE_URL)) throw new RuntimeException('テスト対象のPHP URLを指定してください。');
function expect(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
    echo 'PASS ' . $message . PHP_EOL;
}
function api(string $endpoint, array $body = [], string $token = '', array $extra = []): array {
    global $base;
    $headers = [];
    $curl = curl_init($base . $endpoint);
    curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode((object)$body),
        CURLOPT_HTTPHEADER => array_merge(array_filter(['Content-Type: application/json', 'Cookie: hanahaku_auth=' . $token], static fn($header) => !str_starts_with($header, 'Content-Type:') || !array_filter($extra, static fn($value) => str_starts_with($value, 'Content-Type:'))), $extra),
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
        CURLOPT_HEADERFUNCTION => static function($curl, $header) use (&$headers) { $headers[] = trim($header); return strlen($header); }]);
    $raw = curl_exec($curl);
    $code = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    return [$code, json_decode((string)$raw, true), $headers];
}
function cookie(array $response): string {
    foreach ($response[2] as $header) if (preg_match('/^Set-Cookie: hanahaku_auth=([^;]*)/i', $header, $match)) return $match[1];
    return '';
}
function cookieHeader(array $response): string {
    foreach ($response[2] as $header) if (str_starts_with(strtolower($header), 'set-cookie: hanahaku_auth=')) return strtolower($header);
    return '';
}
$ids = [];
try {
    $email = 'auth-check-' . bin2hex(random_bytes(8)) . '@example.invalid';
    $password = bin2hex(random_bytes(16));
    $column = passwordColumn($pdo);
    $insert = $pdo->prepare("INSERT INTO users (name,email,`{$column}`,coin,stage_data) VALUES (?,?,?,?,'{}')");
    $insert->execute(['Auth check', $email, password_hash($password, PASSWORD_DEFAULT), 1000]); $ids[] = (int)$pdo->lastInsertId();
    $insert->execute(['Auth other', 'other-' . $email, password_hash($password, PASSWORD_DEFAULT), 77]); $ids[] = (int)$pdo->lastInsertId();
    $login = ['email' => $email, 'password' => $password];
    $result = api('login.php', $login); $short = cookie($result); $header = cookieHeader($result);
    expect($result[0] === 200 && strlen($short) === 64 && !str_contains($header, 'expires=') && !str_contains($header, 'max-age='), 'default login uses session cookie');
    expect(str_contains($header, 'httponly') && str_contains($header, 'samesite=lax'), 'cookie keeps HttpOnly and SameSite');
    $session = $pdo->prepare('SELECT TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),expires_at) FROM auth_sessions WHERE token_hash=?');
    $session->execute([hash('sha256',$short)]); $seconds = (int)$session->fetchColumn();
    expect($seconds > 43150 && $seconds <= 43200, 'short session expires on server in 12 hours');
    expect(api('session.php', [], $short)[1]['user']['id'] === $ids[0], 'session restores server verified user');
    $result = api('login.php', $login + ['remember'=>true], $short); $long = cookie($result);
    expect($result[0] === 200 && str_contains(cookieHeader($result), 'expires=') && $short !== $long, 'remember ON creates new persistent cookie');
    $session->execute([hash('sha256',$long)]); $seconds = (int)$session->fetchColumn();
    expect($seconds > 2591950 && $seconds <= 2592000, 'persistent session expires in 30 days');
    expect(api('session.php', [], $short)[1]['user'] === null, 'new login invalidates previous token');
    $result = api('shop/state.php', ['userId'=>$ids[1]], $long);
    expect($result[0] === 200 && $result[1]['coin'] === 1000, 'forged user ID cannot read other account');
    $result = api('shop/state.php', ['action'=>'buy','itemId'=>1,'quantity'=>1,'price'=>0,'coins'=>999999,'userId'=>$ids[1]], $long);
    $price = null; foreach (json_decode(file_get_contents(__DIR__.'/../php/shop/items.json'),true) as $item) if ($item['id']===1) $price=$item['price'];
    $q=$pdo->prepare('SELECT coin FROM users WHERE id=?');$q->execute([$ids[0]]);$coins=(int)$q->fetchColumn();
    expect($result[0]===200 && $price!==null && $coins===1000-$price, 'purchase ignores forged price and coins');
    $q->execute([$ids[1]]);expect((int)$q->fetchColumn()===77, 'forged user ID cannot change other account');
    expect(api('login.php', ['email'=>$email,'password'=>'wrong-password','remember'=>true])[0]===401, 'wrong password cannot create session');
    expect(api('login.php', $login+['remember'=>'true'], $long)[0]===422, 'string remember flag rejected');
    expect(api('google-login.php', ['credential'=>'invalid','remember'=>30])[0]===422, 'Google remember flag validated before token verification');
    expect(api('login.php', ['email'=>[], 'password'=>[]])[0]===422, 'invalid credential types rejected');
    expect(api('stage/progress.php', ['userId'=>$ids[1]], str_repeat('a',64))[0]===401 && api('flower/upgrade.php', ['userId'=>$ids[1]], str_repeat('a',64))[0]===401, 'progress and training reject forged sessions');
    $tutorial = ['expectedAccountId' => $ids[0], 'battleTutorialCompleted' => true];
    expect(api('stage/progress.php', $tutorial)[0] === 401, 'tutorial write requires an authenticated cookie');
    expect(api('stage/progress.php', ['expectedAccountId' => $ids[1], 'battleTutorialCompleted' => true], $long)[0] === 409,
        'tutorial write refuses stale account');
    expect(api('stage/progress.php', $tutorial, $long, ['Origin: https://untrusted.example'])[0] === 403,
        'tutorial write refuses untrusted origin');
    $seedProgress = '{"completed":[2],"completedStories":["1:1"],"unlockedAreas":[1,4],"heroReplayExperience":7,"other":{}}';
    $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([$seedProgress, $ids[0]]);
    $saved = api('stage/progress.php', $tutorial + ['userId' => $ids[1]], $long);
    expect($saved[0] === 200 && $saved[1]['accountId'] === $ids[0] && $saved[1]['progress']['battleTutorialCompleted'],
        'cookie selects the tutorial owner');
    expect(api('stage/progress.php', $tutorial, $long)[0] === 200, 'tutorial completion can be retried');
    $read = $pdo->prepare('SELECT stage_data FROM users WHERE id=?');
    $read->execute([$ids[0]]);
    $actualProgress = json_decode($read->fetchColumn(), false, 512, JSON_THROW_ON_ERROR);
    expect(json_encode($actualProgress) === substr($seedProgress, 0, -1) . ',"battleTutorialCompleted":true}',
        'tutorial completion preserves other progress and JSON types');
    $read->execute([$ids[1]]);
    expect(!isset(json_decode($read->fetchColumn(), true)['battleTutorialCompleted']), 'other account stays unchanged');
    $newLogin = api('login.php', $login);
    expect(api('stage/progress.php', [], cookie($newLogin))[1]['progress']['battleTutorialCompleted'] === true,
        'new login restores tutorial completion from DB');
    api('logout.php', [], cookie($newLogin));
    expect(api('shop/state.php', [], str_repeat('a',64))[0]===401 && api('shop/state.php')[0]===401, 'forged or missing cookie rejected');
    expect(api('logout.php', [], $long, ['Origin: https://untrusted.example'])[0]===403, 'untrusted browser origin rejected');
    expect(api('logout.php', [], $long, ['Sec-Fetch-Site: cross-site'])[0]===403, 'cross-site request without origin rejected');
    expect(api('logout.php', [], $long, ['Content-Type: text/plain'])[0]===415, 'non-JSON mutation rejected');
    $result=api('login.php',$login+['remember'=>false],$long);$short=cookie($result);
    expect($result[0]===200 && !str_contains(cookieHeader($result),'expires='), 'turning remember OFF replaces persistent cookie');
    expect(api('logout.php',[],$short)[0]===200 && api('session.php',[],$short)[1]['user']===null, 'logout invalidates copied token on server');
    $result=api('login.php',$login+['remember'=>true]);$expired=cookie($result);
    $pdo->prepare('UPDATE auth_sessions SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE token_hash=?')->execute([hash('sha256',$expired)]);
    expect(api('shop/state.php',[],$expired)[0]===401 && api('session.php',[],$expired)[1]['user']===null, 'expired token cannot authenticate');
} finally {
    foreach($ids as $id) {
        $pdo->prepare('DELETE FROM auth_sessions WHERE user_id=?')->execute([$id]);
        $pdo->prepare('DELETE FROM users WHERE id=?')->execute([$id]);
    }
    echo 'Temporary test users removed' . PHP_EOL;
}
