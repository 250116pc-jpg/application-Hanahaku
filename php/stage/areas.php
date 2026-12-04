<?php
declare(strict_types=1);
require_once __DIR__ . '/common.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId = requireStageUserId($pdo);
$body = requestBody();
$incoming = $body['unlock'] ?? [];
if (!is_array($incoming) || !array_is_list($incoming) || count($incoming)>6) respond(['ok'=>false,'error'=>'エリアの指定が不正です。'],422);
foreach ($incoming as $id) if (!is_int($id) || $id<1 || $id>6) respond(['ok'=>false,'error'=>'エリアの指定が不正です。'],422);
try {
    $pdo->beginTransaction();
    $q=$pdo->prepare('SELECT stage_data FROM users WHERE id=? FOR UPDATE'); $q->execute([$userId]);
    $row=$q->fetch(PDO::FETCH_ASSOC);
    if (!$row) throw new RuntimeException('ユーザーが見つかりません。');
    $data=json_decode($row['stage_data'] ?? '{}',true,512,JSON_THROW_ON_ERROR) ?? [];
    $saved=is_array($data['unlockedAreas'] ?? null) ? $data['unlockedAreas'] : [];
    $unlocked=array_values(array_filter(array_unique(array_merge($saved,$incoming)),static fn($id)=>is_int($id) && $id>=1 && $id<=6));
    // 旧版のエリア1進行があるユーザーは、解放済みとして引き継ぐ。
    if (array_intersect([2,4,6,8,10],is_array($data['completed'] ?? null)?$data['completed']:[])) $unlocked[]=1;
    foreach (is_array($data['completedStories'] ?? null)?$data['completedStories']:[] as $story) {
        if (is_string($story) && preg_match('/^1:[0-9]+$/D',$story)) { $unlocked[]=1; break; }
    }
    $unlocked=array_values(array_unique($unlocked)); sort($unlocked);
    $data['unlockedAreas']=$unlocked;
    $q=$pdo->prepare('UPDATE users SET stage_data=? WHERE id=?');
    $q->execute([json_encode($data,JSON_THROW_ON_ERROR),$userId]);
    $pdo->commit(); respond(['ok'=>true,'unlockedAreas'=>$unlocked]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('Area unlock persistence failed: '.$e->getMessage());
    respond(['ok'=>false,'error'=>'エリアの解放状態を保存・取得できませんでした。'],500);
}
