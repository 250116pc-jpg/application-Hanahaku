<?php
declare(strict_types=1);

/** 呼び出し元のトランザクション内で、最初の契約だけを補完する。育成値は変更しない。 */
function ensureStarterFlower(PDO $pdo, int $userId): void
{
    $query = $pdo->prepare('INSERT IGNORE INTO player_flowers (user_id, flower_id) VALUES (?, 1)');
    $query->execute([$userId]);
}

/** 1−1の空編成を初期化。すでに選んだ編成はそのまま使う。 */
function openingBattleFormation(array $formation): array
{
    if (array_filter($formation, static fn($id) => $id !== null) !== []) return $formation;
    return [1, null, null, null];
}
