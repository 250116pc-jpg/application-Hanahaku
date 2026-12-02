<?php
declare(strict_types=1);
require_once __DIR__ . '/../stage/common.php';
require_once __DIR__ . '/progress-common.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId = requireStageUserId($pdo);
$body = requestBody();
try {
    $pdo->beginTransaction();
    $query = $pdo->prepare('SELECT stage_data FROM users WHERE id = ? FOR UPDATE');
    $query->execute([$userId]);
    $row = $query->fetch(PDO::FETCH_ASSOC);
    if (!$row) throw new RuntimeException('ユーザーが見つかりません。');
    $data = json_decode($row['stage_data'] ?? '{}', true, 512, JSON_THROW_ON_ERROR) ?? [];
    $current = $data['townProgress'] ?? null;
    $revision = (int)($data['townRevision'] ?? 0);
    $incoming = $body['progress'] ?? null;
    $legacy = $body['legacy'] ?? null;
    if (is_array($incoming) && ($body['revision'] ?? null) !== $revision) {
        $pdo->rollBack();
        respond(['ok'=>true,'conflict'=>true,'progress'=>$current ?? normalizeTownProgress([]),'revision'=>$revision]);
    }
    if (is_array($incoming) || ($current === null && is_array($legacy))) {
        $current = normalizeTownProgress($incoming ?? $legacy);
        $data['townProgress'] = $current;
        $data['townRevision'] = ++$revision;
        $update = $pdo->prepare('UPDATE users SET stage_data = ? WHERE id = ?');
        $update->execute([json_encode($data, JSON_THROW_ON_ERROR), $userId]);
    }
    $pdo->commit();
    respond(['ok'=>true,'progress'=>$current ?? normalizeTownProgress([]),'revision'=>$revision]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log($error->getMessage());
    respond(['ok'=>false,'error'=>'街イベントの進行状況を保存・取得できません。'],500);
}
