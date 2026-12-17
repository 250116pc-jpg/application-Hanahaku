<?php
declare(strict_types=1);
require_once __DIR__.'/common.php';
if($_SERVER['REQUEST_METHOD']!=='POST')respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId=requireStageUserId($pdo);$body=requestBody();checkStageAccount($body,$userId);
$action=$body['action']??'list';$slot=$body['slot']??null;
if(!in_array($action,['list','save','load','start'],true)||(in_array($action,['save','load'],true)&&(!is_int($slot)||$slot<($action==='save'?1:0)||$slot>3)))respond(['ok'=>false,'error'=>'保存先を確認してください。'],422);
try {
    $pdo->beginTransaction();
    $q=$pdo->prepare('SELECT name,stage_data FROM users WHERE id=? FOR UPDATE');$q->execute([$userId]);
    $row=$q->fetch(PDO::FETCH_ASSOC);$userName=(string)$row['name'];$data=playData($row['stage_data']);$state=$data->{PLAY_SAVE_KEY}??null;
    if(!$state instanceof stdClass)throw new RuntimeException('ゲームを再読み込みしてください。');
    $record=$slot===0?(object)['snapshot'=>$state->autoSnapshot??$state->snapshot,'savedAt'=>$state->autoSavedAt??$state->savedAt,'revision'=>hash('sha256',json_encode($state->autoSnapshot??$state->snapshot,JSON_THROW_ON_ERROR))]:($state->slots->{(string)$slot}??null);
    if(in_array($action,['save','load'],true) && ($body['revision']??null)!==($record->revision??null)) {
        $pdo->rollBack();respond(['ok'=>false,'error'=>'記録が更新されました。一覧を開き直してください。'],409);
    }
    if($action==='start') {
        $state->startedAt ??= gmdate('Y-m-d\TH:i:s\Z');
        $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([json_encode($data,JSON_THROW_ON_ERROR),$userId]);
    } elseif($action==='save') {
        writePlayCheckpoint($pdo,$userId,'bed',is_array($body['formation']??null)?$body['formation']:null);
        $q->execute([$userId]);$row=$q->fetch(PDO::FETCH_ASSOC);$userName=(string)$row['name'];$data=playData($row['stage_data']);$state=$data->{PLAY_SAVE_KEY};
        // Progress updates can encode an empty slot map as [] instead of {}.
        if (!isset($state->slots) || $state->slots === []) $state->slots = new stdClass();
        $state->slots->{(string)$slot}=(object)['snapshot'=>$state->snapshot,'savedAt'=>$state->savedAt,'revision'=>bin2hex(random_bytes(16))];
        $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([json_encode($data,JSON_THROW_ON_ERROR),$userId]);
    } elseif($action==='load') {
        if(!$record){$pdo->rollBack();respond(['ok'=>false,'error'=>'この枠には記録がありません。'],422);}
        loadPlaySlot($pdo,$userId,$data,$state,$record);
    }
    $slots=[];
    for($i=0;$i<=3;$i++) {
        $r=$i===0?(object)['snapshot'=>$state->autoSnapshot??$state->snapshot,'savedAt'=>$state->autoSavedAt??$state->savedAt,'revision'=>hash('sha256',json_encode($state->autoSnapshot??$state->snapshot,JSON_THROW_ON_ERROR))]:($state->slots->{(string)$i}??null);
        $slots[]=['id'=>$i,'savedAt'=>$r->savedAt??null,'revision'=>$r->revision??null,'coin'=>$r?($r->snapshot->coin):null,'userName'=>$r?($r->snapshot->userName??$userName):null];
    }
    $pdo->commit();respond(['ok'=>true,'slots'=>$slots,'firstAdventure'=>!playAdventureStarted($data,$state)]);
} catch(Throwable $error){if($pdo->inTransaction())$pdo->rollBack();error_log('Save slots failed: '.$error->getMessage());respond(['ok'=>false,'error'=>'記録を処理できませんでした。一覧を開き直して、もう一度お試しください。'],500);}
