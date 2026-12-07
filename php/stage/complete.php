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
$stageId = filter_var($body['stageId'] ?? null, FILTER_VALIDATE_INT);
if (!in_array($stageId, [2, 4, 6, 8, 10], true)) respond(['ok' => false, 'error' => 'このステージのクリア結果は保存できません。'], 422);

$runId = $body['runId'] ?? null;
if ($runId !== null && (!is_string($runId) || !preg_match('/^(?:[a-f0-9]{32}|[a-f0-9-]{36})$/D', $runId))) {
    respond(['ok' => false, 'error' => 'クリア記録IDが不正です。'], 422);
}

try {
    $progression = json_decode(file_get_contents(__DIR__ . '/progression.json'), true, 512, JSON_THROW_ON_ERROR);
    $rewards = array_column($progression['stages'], 'reward', 'id');
    $repeatRewards = array_column($progression['stages'], 'repeatReward', 'id');
    $pdo->beginTransaction();
    $query = $pdo->prepare('SELECT coin, stage_data FROM users WHERE id = ? FOR UPDATE');
    $query->execute([$userId]);
    $row = $query->fetch();
    if (!$row) {
        $pdo->rollBack();
        respond(['ok' => false, 'error' => 'ユーザーが見つかりません。'], 404);
    }

    $stageData = is_string($row['stage_data']) ? json_decode($row['stage_data'], true) : $row['stage_data'];
    if (!is_array($stageData)) $stageData = [];
    $completed = isset($stageData['completed']) && is_array($stageData['completed'])
        ? array_values(array_unique(array_map('intval', $stageData['completed']))) : [];
    $receipts = is_array($stageData['heroClearReceipts'] ?? null) ? $stageData['heroClearReceipts'] : [];
    $receipt = $runId !== null ? ($receipts['run:' . $runId] ?? null) : null;
    if ($receipt !== null && $receipt['stageId'] !== $stageId) {
        $pdo->rollBack();
        respond(['ok' => false, 'error' => 'クリア記録IDが別のステージで使用されています。'], 422);
    }
    $alreadyCleared = in_array($stageId, $completed, true);
    if ($receipt === null && !$alreadyCleared) $completed[] = $stageId;
    $previousExperience = heroExperienceStages($stageData);
    $stageData['completed'] = $completed;
    $stageData['heroExperienceStages'] = heroExperienceStages($stageData);
    $baseExperience = heroStageExperienceRewards()[$stageId];
    $previouslyCredited = in_array($stageId, $previousExperience, true);
    $experienceAward = $previouslyCredited ? ($runId === null ? 0 : max(1, intdiv($baseExperience, 2))) : $baseExperience;
    $completedStories = isset($stageData['completedStories']) && is_array($stageData['completedStories'])
        ? array_values(array_unique(array_filter($stageData['completedStories'], static fn($id) => is_string($id) && preg_match('/^\d+:\d+$/', $id) === 1)))
        : [];
    $reward = $alreadyCleared ? ($runId === null ? 0 : ($repeatRewards[$stageId] ?? 0)) : $rewards[$stageId];
    // 試験版で保存した出撃IDも二重加算しない。
    if ($runId !== null && isset($stageData['rewardedRuns'][$runId])) {
        if ((int)$stageData['rewardedRuns'][$runId] !== $stageId) {
            $pdo->rollBack();
            respond(['ok'=>false,'error'=>'クリア記録IDが別のステージで使用されています。'],422);
        }
        $receipt = ['stageId'=>$stageId, 'reward'=>0, 'experienceAward'=>0];
    }
    if ($receipt !== null) {
        $coins = (int)$row['coin'];
        $reward = $receipt['reward'];
        $experienceAward = $receipt['experienceAward'];
    } else {
        $coins = (int)$row['coin'] + $reward;
        if ($runId !== null) {
            $receipts['run:' . $runId] = ['stageId' => $stageId, 'reward' => $reward, 'experienceAward' => $experienceAward];
            $stageData['heroClearReceipts'] = $receipts;
            if ($previouslyCredited) {
                $stageData['heroReplayExperience'] = (int)($stageData['heroReplayExperience'] ?? 0) + $experienceAward;
            }
        }
    }

    if ($receipt === null) {
        $update = $pdo->prepare('UPDATE users SET coin = ?, stage_data = ? WHERE id = ?');
        $update->execute([$coins, json_encode($stageData, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $userId]);
    }
    if ($receipt === null) writePlayCheckpoint($pdo,$userId,'clear');
    $pdo->commit();
    respond(['ok' => true, 'accountId' => $userId, 'reward' => $reward, 'experienceAward' => $experienceAward, 'progress' => [
        'completedStageIds' => $completed,
        'battleTutorialCompleted' => ($stageData['battleTutorialCompleted'] ?? false) === true,
        ...heroExperienceSummary(is_array($stageData) ? $stageData : []),
        'completedStorySceneIds' => $completedStories,
        'coins' => $coins,
    ]]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('Could not save stage completion: ' . $error->getMessage());
    respond(['ok' => false, 'error' => 'ステージのクリア結果を保存できませんでした。'], 500);
}
