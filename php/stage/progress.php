<?php
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
declare(strict_types=1);

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 共通処理を読み込み、要求と認証状態を確認する
 * ================================== */
require_once __DIR__ . '/common.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok' => false, 'error' => 'POSTで送信してください。'], 405);
$userId = requireStageUserId($pdo);
$body = requestBody();
checkStageAccount($body, $userId);
$markTutorial = array_key_exists('battleTutorialCompleted', $body);
if ($markTutorial && (($body['battleTutorialCompleted'] ?? null) !== true || !isset($body['expectedAccountId']))) {
    respond(['ok' => false, 'error' => 'チュートリアル完了の指定が正しくありません。'], 422);
}

try {
    if ($markTutorial) $pdo->beginTransaction();
    $query = $pdo->prepare('SELECT coin, stage_data FROM users WHERE id = ?' . ($markTutorial ? ' FOR UPDATE' : ''));
    $query->execute([$userId]);
    $row = $query->fetch();
    if (!$row && $pdo->inTransaction()) $pdo->rollBack();
    if (!$row) respond(['ok' => false, 'error' => 'ユーザーが見つかりません。'], 404);
    if ($markTutorial) {
        $data = json_decode($row['stage_data'] ?? '{}', false, 512, JSON_THROW_ON_ERROR);
        // Preserve nested JSON object/array types and all existing progress keys.
        if ($data === null || is_array($data)) $data = (object)($data ?? []);
        if (!$data instanceof stdClass) throw new UnexpectedValueException('Invalid stage_data');
        if (($data->battleTutorialCompleted ?? false) !== true) {
            $data->battleTutorialCompleted = true;
            $row['stage_data'] = json_encode($data, JSON_THROW_ON_ERROR);
            $update = $pdo->prepare('UPDATE users SET stage_data = ? WHERE id = ?');
            $update->execute([$row['stage_data'], $userId]);
        }
        $pdo->commit();
    }
    $stageData = is_string($row['stage_data']) ? json_decode($row['stage_data'], true) : $row['stage_data'];
    $completed = is_array($stageData) && isset($stageData['completed']) && is_array($stageData['completed'])
        ? array_values(array_unique(array_map('intval', $stageData['completed']))) : [];
    $completedStories = is_array($stageData) && isset($stageData['completedStories']) && is_array($stageData['completedStories'])
        ? array_values(array_unique(array_filter($stageData['completedStories'], static fn($id) => is_string($id) && preg_match('/^\d+:\d+$/', $id) === 1)))
        : [];
    respond(['ok' => true, 'accountId' => $userId, 'progress' => [
        'completedStageIds' => $completed,
        'battleTutorialCompleted' => ($stageData['battleTutorialCompleted'] ?? false) === true,
        ...heroExperienceSummary(is_array($stageData) ? $stageData : []),
        'completedStorySceneIds' => $completedStories,
        'coins' => (int)$row['coin'],
    ]]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('Could not load stage progress: ' . $error->getMessage());
    respond(['ok' => false, 'error' => '進行状況を読み込めませんでした。'], 500);
}
