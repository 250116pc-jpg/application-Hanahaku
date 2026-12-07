<?php
declare(strict_types=1);

// 既存のstage_data内に確定済みの記録を保持する。作業中のDBとは分ける。
const PLAY_SAVE_KEY = 'saveSystem';
const PLAY_PERMANENT_KEYS = ['completed','completedStories','heroExperienceStages','heroReplayExperience','heroClearReceipts','rewardedRuns','battleTutorialCompleted','unlockedAreas','townProgress','townRevision','metPeople'];
function playData(?string $json): stdClass {
    $value=json_decode($json ?? '{}',false,512,JSON_THROW_ON_ERROR);
    if($value===null || $value===[]) return new stdClass();
    if(!$value instanceof stdClass) throw new UnexpectedValueException('Invalid stage_data');
    return $value;
}
function playLock(PDO $pdo,int $userId): void {
    static $held=[];
    if(isset($held[$userId]))return;
    $name='hanahaku-play-'.$userId;
    $q=$pdo->prepare('SELECT GET_LOCK(?,5)');$q->execute([$name]);
    if((int)$q->fetchColumn()!==1)respond(['ok'=>false,'error'=>'保存処理中です。少し待って、もう一度お試しください。'],409);
    $held[$userId]=true;
    register_shutdown_function(static function()use($pdo,$name){try{$q=$pdo->prepare('SELECT RELEASE_LOCK(?)');$q->execute([$name]);}catch(Throwable $ignored){}});
}
function guardPlaySession(PDO $pdo,int $userId,bool $bootstrap=false): void {
    playLock($pdo,$userId);
    if($bootstrap)return;
    $q=$pdo->prepare('SELECT stage_data FROM users WHERE id=?');$q->execute([$userId]);
    $data=playData($q->fetchColumn()?:null);
    $state=$data->{PLAY_SAVE_KEY}??null;
    // 移行前のユーザーは旧APIの動作を維持。新クライアント起動時に一度だけ移行する。
    if($state===null)return;
    $body=requestBody();$id=$body['playSessionId']??'';
    if(!is_string($id)||!preg_match('/^[a-f0-9]{32}$/D',$id)||!is_object($state)||!hash_equals((string)($state->activePlayHash??''),hash('sha256',$id))) {
        respond(['ok'=>false,'error'=>'別のタブや端末でゲームが開かれました。この画面を再読み込みしてください。','code'=>'stale_play'],409);
    }
}
function playFormation(PDO $pdo,int $userId,?array $input=null): array {
    if($input===null){$q=$pdo->prepare('SELECT form_data1,form_data2,form_data3,form_data4 FROM users WHERE id=?');$q->execute([$userId]);$input=array_values($q->fetch(PDO::FETCH_ASSOC));}
    if(!array_is_list($input)||count($input)!==4)throw new RuntimeException('編成データを確認してください。');
    $q=$pdo->prepare('SELECT flower_id FROM player_flowers WHERE user_id=?');$q->execute([$userId]);$owned=array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN));
    $seen=[];$formation=[];
    foreach($input as $id){
        if($id!==null && (!is_int($id)||!in_array($id,$owned,true)||in_array($id,$seen,true)))throw new RuntimeException('所持している花を重複せず編成してください。');
        $formation[]=$id;if($id!==null)$seen[]=$id;
    }
    if(!$seen)$formation[0]=in_array(1,$owned,true)?1:($owned[0]??null);
    $pdo->prepare('UPDATE users SET form_data1=?,form_data2=?,form_data3=?,form_data4=? WHERE id=?')->execute([...$formation,$userId]);
    return $formation;
}
function writePlayCheckpoint(PDO $pdo,int $userId,string $reason,?array $formation=null): ?string {
    if(!$pdo->inTransaction())throw new LogicException('Checkpoint needs a transaction');
    $q=$pdo->prepare('SELECT name,coin,items,chara_data,stage_data,form_data1,form_data2,form_data3,form_data4 FROM users WHERE id=? FOR UPDATE');$q->execute([$userId]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)throw new RuntimeException('User not found');
    $data=playData($row['stage_data']);$state=$data->{PLAY_SAVE_KEY}??null;
    if($state===null)return null;
    if(!$state instanceof stdClass)throw new UnexpectedValueException('Invalid save state');
    $formation=playFormation($pdo,$userId,$formation);
    unset($data->{PLAY_SAVE_KEY});
    $flowers=$pdo->prepare('SELECT flower_id,level,exp,skill_level,skill_exp,contracted_at FROM player_flowers WHERE user_id=? ORDER BY flower_id');$flowers->execute([$userId]);
    $savedAt=gmdate('Y-m-d\TH:i:s\Z');
    $state->snapshot=(object)['userName'=>(string)$row['name'],'coin'=>(int)$row['coin'],'items'=>$row['items'],'charaData'=>$row['chara_data'],'formation'=>$formation,'stageData'=>json_encode($data,JSON_THROW_ON_ERROR),'flowers'=>$flowers->fetchAll(PDO::FETCH_ASSOC)];
    $state->autoSnapshot=$state->snapshot;$state->autoSavedAt=$savedAt;
    $state->savedAt=$savedAt;$state->reason=$reason;$state->version=1;
    $data->{PLAY_SAVE_KEY}=$state;
    $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([json_encode($data,JSON_THROW_ON_ERROR),$userId]);
    return $savedAt;
}
function beginPlaySession(PDO $pdo,int $userId,string $playId,?array $formation): array {
    $pdo->beginTransaction();
    try {
        $q=$pdo->prepare('SELECT stage_data FROM users WHERE id=? FOR UPDATE');$q->execute([$userId]);$row=$q->fetch(PDO::FETCH_ASSOC);
        if(!$row)throw new RuntimeException('User not found');
        $data=playData($row['stage_data']);$state=$data->{PLAY_SAVE_KEY}??null;$hash=hash('sha256',$playId);
        if($state!==null && (!$state instanceof stdClass || ($state->version??null)!==1 || !isset($state->snapshot)))throw new UnexpectedValueException('Invalid saved checkpoint');
        if($state===null){
            ensureStarterFlower($pdo,$userId);
            // 初回移行では古い端末の未所持IDや重複を除き、既存記録を安全に引き継ぐ。
            if($formation===null){$qf=$pdo->prepare('SELECT form_data1,form_data2,form_data3,form_data4 FROM users WHERE id=?');$qf->execute([$userId]);$formation=array_values($qf->fetch(PDO::FETCH_ASSOC));}
            $ownedQuery=$pdo->prepare('SELECT flower_id FROM player_flowers WHERE user_id=?');$ownedQuery->execute([$userId]);$owned=array_map('intval',$ownedQuery->fetchAll(PDO::FETCH_COLUMN));
            $seen=[];$formation=array_pad(array_slice(array_values($formation),0,4),4,null);
            foreach($formation as &$flower){if(!is_int($flower)||!in_array($flower,$owned,true)||in_array($flower,$seen,true))$flower=null;else $seen[]=$flower;}unset($flower);
            $data->{PLAY_SAVE_KEY}=(object)['version'=>1,'activePlayHash'=>$hash];
            $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([json_encode($data,JSON_THROW_ON_ERROR),$userId]);
            writePlayCheckpoint($pdo,$userId,'initial',$formation);
        }elseif(!hash_equals((string)$state->activePlayHash,$hash)){
            $snapshot=$state->snapshot;
            $restored=playData($snapshot->stageData);
            foreach(PLAY_PERMANENT_KEYS as $key)if(property_exists($data,$key))$restored->$key=$data->$key;
            $state->activePlayHash=$hash;$restored->{PLAY_SAVE_KEY}=$state;
            $pdo->prepare('UPDATE users SET coin=?,items=?,chara_data=?,form_data1=?,form_data2=?,form_data3=?,form_data4=?,stage_data=? WHERE id=?')->execute([$snapshot->coin,$snapshot->items,$snapshot->charaData,...$snapshot->formation,json_encode($restored,JSON_THROW_ON_ERROR),$userId]);
            $pdo->prepare('DELETE FROM player_skill_states WHERE user_id=?')->execute([$userId]);
            $pdo->prepare('DELETE FROM player_flowers WHERE user_id=?')->execute([$userId]);
            $insert=$pdo->prepare('INSERT INTO player_flowers(user_id,flower_id,level,exp,skill_level,skill_exp,contracted_at) VALUES(?,?,?,?,?,?,?)');
            foreach($snapshot->flowers as $flower)$insert->execute([$userId,$flower->flower_id,$flower->level,$flower->exp,$flower->skill_level,$flower->skill_exp,$flower->contracted_at]);
        }
        $q->execute([$userId]);$data=playData($q->fetch()['stage_data']);$state=$data->{PLAY_SAVE_KEY};
        $pdo->commit();
        return ['ok'=>true,'accountId'=>$userId,'playSessionId'=>$playId,'formation'=>$state->snapshot->formation,'savedAt'=>$state->savedAt,'reason'=>$state->reason];
    }catch(Throwable $error){if($pdo->inTransaction())$pdo->rollBack();throw $error;}
}

// 手動ロードは報酬履歴を含めて同じ時点へ戻す。通常のページ再開とは区別する。
function loadPlaySlot(PDO $pdo,int $userId,stdClass $data,stdClass $state,stdClass $record): void {
    $snapshot=$record->snapshot;
    $restored=playData($snapshot->stageData);
    $state->autoSnapshot ??= $state->snapshot;
    $state->autoSavedAt ??= $state->savedAt;
    $state->snapshot=$snapshot;$state->savedAt=$record->savedAt;$state->reason='slot-load';
    $state->activePlayHash=hash('sha256',bin2hex(random_bytes(16))); // 古い画面からの更新を遮断
    $restored->{PLAY_SAVE_KEY}=$state;
    $pdo->prepare('UPDATE users SET coin=?,items=?,chara_data=?,form_data1=?,form_data2=?,form_data3=?,form_data4=?,stage_data=? WHERE id=?')->execute([$snapshot->coin,$snapshot->items,$snapshot->charaData,...$snapshot->formation,json_encode($restored,JSON_THROW_ON_ERROR),$userId]);
    $pdo->prepare('DELETE FROM player_skill_states WHERE user_id=?')->execute([$userId]);
    $pdo->prepare('DELETE FROM player_flowers WHERE user_id=?')->execute([$userId]);
    $insert=$pdo->prepare('INSERT INTO player_flowers(user_id,flower_id,level,exp,skill_level,skill_exp,contracted_at) VALUES(?,?,?,?,?,?,?)');
    foreach($snapshot->flowers as $flower)$insert->execute([$userId,$flower->flower_id,$flower->level,$flower->exp,$flower->skill_level,$flower->skill_exp,$flower->contracted_at]);
}

function playAdventureStarted(stdClass $data,stdClass $state): bool {
    if(isset($state->startedAt) || ($state->reason??'initial')!=='initial' || !empty((array)($state->slots??[])))return true;
    foreach(['completed','completedStories','metPeople','heroClearReceipts'] as $key)if(!empty((array)($data->$key??[])))return true;
    if(($data->battleTutorialCompleted??false) || ($data->heroReplayExperience??0)>0 || count($data->unlockedAreas??[])>1)return true;
    $town=$data->townProgress??null;
    if($town && (($town->petals??false)||($town->delivery??false)||($town->restored??false)||($town->delivered??false)))return true;
    if(($state->snapshot->coin??0)>0 || count($state->snapshot->flowers??[])>1)return true;
    foreach((array)json_decode($state->snapshot->items??'{}') as $quantity)if((int)$quantity>0)return true;
    foreach($state->snapshot->flowers??[] as $flower)if(($flower->level??1)>1 || ($flower->skill_level??1)>1 || (int)($flower->exp??0)>0)return true;
    return false;
}
