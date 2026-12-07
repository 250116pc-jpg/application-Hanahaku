<?php
declare(strict_types=1);
require_once __DIR__ . '/common.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId = requireStageUserId($pdo);
$body = requestBody();
checkStageAccount($body, $userId);
if (!isset($body['expectedAccountId'])) respond(['ok'=>false,'error'=>'ログイン状態を確認してください。'],422);
try {
    $pdo->beginTransaction();
    $savedAt=writePlayCheckpoint($pdo,$userId,'bed',isset($body['formation']) && is_array($body['formation'])?$body['formation']:null);
    if($savedAt===null)throw new RuntimeException('ゲームを再読み込みしてください。');
    $pdo->commit();
    respond(['ok'=>true,'savedAt'=>$savedAt]);
} catch(Throwable $error) {
    if($pdo->inTransaction())$pdo->rollBack();
    error_log('Manual save failed: '.$error->getMessage());
    respond(['ok'=>false,'error'=>'セーブできませんでした。通信を確認して、もう一度お試しください。'],500);
}
