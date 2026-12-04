<?php
declare(strict_types=1);
require_once __DIR__ . '/../stage/common.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId = requireStageUserId($pdo);
$body = requestBody();
$allowed = ['priest','marietta','mio'];
$incoming = $body['met'] ?? [];
if (!is_array($incoming) || !array_is_list($incoming) || array_diff($incoming, $allowed)) respond(['ok'=>false,'error'=>'人物の指定が不正です。'],422);
try {
    $pdo->beginTransaction();
    $q = $pdo->prepare('SELECT stage_data FROM users WHERE id = ? FOR UPDATE');
    $q->execute([$userId]);
    $data = json_decode($q->fetchColumn() ?: '{}', true, 512, JSON_THROW_ON_ERROR) ?? [];
    $known = is_array($data['metPeople'] ?? null) ? $data['metPeople'] : [];
    $met = array_values(array_intersect($allowed, array_unique(array_merge($known, $incoming))));
    if ($incoming) {
        $data['metPeople'] = $met;
        $q = $pdo->prepare('UPDATE users SET stage_data = ? WHERE id = ?');
        $q->execute([json_encode($data, JSON_THROW_ON_ERROR), $userId]);
    }
    $pdo->commit();
    respond(['ok'=>true,'met'=>$met]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('People journal save failed: ' . $e->getMessage());
    respond(['ok'=>false,'error'=>'人物の記録を同期できませんでした。'],500);
}
