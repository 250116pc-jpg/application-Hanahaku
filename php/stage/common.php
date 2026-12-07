<?php
/* ==================================
 * 期末テスト提出プログラム
 * 学籍番号：250116
 * 氏名：中村伊安
 * ================================== */
declare(strict_types=1);

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 認証・DBなどの共通処理を読み込む
 * ================================== */
require_once __DIR__ . '/../auth.php';

/* === [ 担当 : 250116 中村伊安 ] ===
 * 処理内容 : 認証CookieとDBセッションからユーザーIDを確定する
 * ================================== */
function requireStageUserId(PDO $pdo, bool $bootstrap = false): int
{
    $hash = authHash();
    if ($hash === null) respond(['ok' => false, 'error' => '進行状況を同期するにはログインしてください。'], 401);
    $query = $pdo->prepare('SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()');
    $query->execute([$hash]);
    $userId = $query->fetchColumn();
    if ($userId === false) respond(['ok' => false, 'error' => 'ログインの有効期限が切れました。'], 401);
    guardPlaySession($pdo,(int)$userId,$bootstrap);
    return (int)$userId;
}

/** A stale client may only reject a request. The cookie always selects the account. */
function checkStageAccount(array $body, int $userId): void
{
    if (array_key_exists('expectedAccountId', $body) && $body['expectedAccountId'] !== $userId) {
        respond(['ok' => false, 'error' => 'アカウントが切り替わりました。'], 409);
    }
}

/** Previously cleared stages count, and resetting a stage does not revoke EXP. */
function heroExperienceStages(array $stageData): array
{
    $cleared = is_array($stageData['completed'] ?? null) ? $stageData['completed'] : [];
    $credited = is_array($stageData['heroExperienceStages'] ?? null) ? $stageData['heroExperienceStages'] : [];
    return array_values(array_intersect([2, 4, 6, 8, 10], array_merge($cleared, $credited)));
}

/** EXP is calculated from the server's enemy roster, at +20% of base per enemy level. */
function heroStageExperienceRewards(): array
{
    static $rewards = null;
    if ($rewards !== null) return $rewards;
    $progression = json_decode(file_get_contents(__DIR__ . '/progression.json'), true, 512, JSON_THROW_ON_ERROR);
    $calculated = [];
    $baseExperience = [];
    foreach ($progression['stages'] as $rule) {
        $id = (int)$rule['id'];
        $stage = json_decode(file_get_contents(__DIR__ . "/stage{$id}.json"), true, 512, JSON_THROW_ON_ERROR);
        $calculated[$id] = 0;
        foreach ($stage['enemies'] as $enemy) {
            $enemyId = (int)$enemy['id'];
            if (!isset($baseExperience[$enemyId])) {
                $definition = json_decode(file_get_contents(__DIR__ . "/../enemy/enemy{$enemyId}.json"), true, 512, JSON_THROW_ON_ERROR);
                $baseExperience[$enemyId] = (int)$definition['baseExperience'];
            }
            $levelBonus = max(0, (int)$enemy['level'] - 1);
            $calculated[$id] += intdiv($baseExperience[$enemyId] * (5 + $levelBonus), 5);
        }
    }
    return $rewards = $calculated;
}

function heroExperienceSummary(array $stageData): array
{
    $rewards = heroStageExperienceRewards();
    return [
        'heroExperience' => array_sum(array_intersect_key($rewards, array_flip(heroExperienceStages($stageData))))
            + max(0, (int)($stageData['heroReplayExperience'] ?? 0)),
        'heroExperienceTotal' => array_sum($rewards),
    ];
}
