<?php
declare(strict_types=1);
// CLI専用。一時ユーザーだけを作成し、終了時に削除する。
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$_SERVER['REQUEST_METHOD'] = 'GET';
require __DIR__ . '/../php/db.php';
$base = rtrim($argv[1] ?? '', '/') . '/';
if (!filter_var($base, FILTER_VALIDATE_URL)) throw new RuntimeException('テスト対象のPHP URLを指定してください。');
function expect(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
    echo 'PASS ' . $message . PHP_EOL;
}
function api(string $endpoint, array $body = [], string $token = '', array $extra = []): array {
    global $base;
    $headers = [];
    $curl = curl_init($base . $endpoint);
    curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode((object)$body),
        CURLOPT_HTTPHEADER => array_merge(array_filter(['Content-Type: application/json', 'Cookie: hanahaku_auth=' . $token], static fn($header) => !str_starts_with($header, 'Content-Type:') || !array_filter($extra, static fn($value) => str_starts_with($value, 'Content-Type:'))), $extra),
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
        CURLOPT_HEADERFUNCTION => static function($curl, $header) use (&$headers) { $headers[] = trim($header); return strlen($header); }]);
    $raw = curl_exec($curl);
    $code = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);
    return [$code, json_decode((string)$raw, true), $headers];
}
function cookie(array $response): string {
    foreach ($response[2] as $header) if (preg_match('/^Set-Cookie: hanahaku_auth=([^;]*)/i', $header, $match)) return $match[1];
    return '';
}
function cookieHeader(array $response): string {
    foreach ($response[2] as $header) if (str_starts_with(strtolower($header), 'set-cookie: hanahaku_auth=')) return strtolower($header);
    return '';
}
$ids=[];$activePlay='';
function gameApi(string $endpoint,array $body=[]):array {global $token,$activePlay,$id;return api($endpoint,$body+['playSessionId'=>$activePlay,'expectedAccountId'=>$id],$token);}
function startPlay(?string $reuse=null):string {global $activePlay,$token,$id;$activePlay=$reuse??bin2hex(random_bytes(16));$result=api('stage/play-session.php',['playSessionId'=>$activePlay,'expectedAccountId'=>$id,'formation'=>[1,null,null,null]],$token);expect($result[0]===200,'new page restores confirmed save');return $activePlay;}
function state():array { $r=gameApi('shop/state.php');expect($r[0]===200,'shop state readable');return $r[1]; }
function buy(int $item,int $quantity=1):void {$r=gameApi('shop/state.php',['action'=>'buy','itemId'=>$item,'quantity'=>$quantity]);expect($r[0]===200,'purchase updates working state');}
function flowerLevel():int{global $pdo,$id;$q=$pdo->prepare('SELECT level FROM player_flowers WHERE user_id=? AND flower_id=1');$q->execute([$id]);return (int)$q->fetchColumn();}
function upgrade():void{$r=gameApi('flower/upgrade.php',['kind'=>'level','flowerId'=>1,'expectedLevel'=>1,'expectedExp'=>'0','materials'=>[['itemId'=>3,'quantity'=>1]]]);expect($r[0]===200 && flowerLevel()>1,'training updates working flower');}
try {
    $column=passwordColumn($pdo);
    $original='{"completed":[],"unlockedAreas":[1],"battleTutorialCompleted":false,"nested":{"1":{"value":7}}}';
    $q=$pdo->prepare("INSERT INTO users(name,email,`{$column}`,coin,items,stage_data) VALUES(?,?,?,10000,?,?)");
    $q->execute(['Save trial','save-trial-'.bin2hex(random_bytes(8)).'@example.invalid',password_hash(bin2hex(random_bytes(12)),PASSWORD_DEFAULT),'{}',$original]);$id=(int)$pdo->lastInsertId();$ids[]=$id;
    $token=bin2hex(random_bytes(32));$pdo->prepare('INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))')->execute([hash('sha256',$token),$id]);
    expect(api('stage/play-session.php',['expectedAccountId'=>$id,'playSessionId'=>str_repeat('a',32)])[0]===401,'restore requires authentication');
    expect(api('stage/play-session.php',['expectedAccountId'=>$id+1,'playSessionId'=>str_repeat('a',32)],$token)[0]===409,'restore rejects another account');
    $first=startPlay();buy(3,5);$s=state();expect($s['coin']===8000 && $s['items']['3']===5,'five Lv3 nutrients exist during play');
    startPlay($first);expect(state()['coin']===8000,'retrying same page start does not roll back shopping');
    $old=$activePlay;startPlay();$s=state();expect($s['coin']===10000 && !isset($s['items']['3']),'reload discards unsaved purchase and restores its coins');
    expect(api('shop/state.php',['action'=>'buy','itemId'=>3,'quantity'=>1,'playSessionId'=>$old,'expectedAccountId'=>$id],$token)[0]===409,'old tab cannot overwrite new play');
    expect(api('shop/state.php',[],$token)[0]===409,'client cannot bypass play ID after migration');
    buy(3,5);upgrade();startPlay();expect(flowerLevel()===1 && state()['coin']===10000,'unsaved training and its item consumption roll back together');
    buy(3,5);upgrade();$savedLevel=flowerLevel();$r=gameApi('stage/savepoint.php',['formation'=>[1,null,null,null]]);expect($r[0]===200 && isset($r[1]['savedAt']),'bed saves working state');
    startPlay();$s=state();expect($s['coin']===8000 && $s['items']['3']===4 && flowerLevel()===$savedLevel,'bed restores coins items and flower growth together');
    gameApi('stage/areas.php',['unlock'=>[6]]);gameApi('stage/progress.php',['battleTutorialCompleted'=>true]);
    buy(3);startPlay();$r=gameApi('stage/areas.php');expect($r[1]['unlockedAreas']===[1,6],'area unlock survives without a bed save');
    $r=gameApi('stage/progress.php');expect($r[1]['progress']['battleTutorialCompleted']===true,'tutorial completion survives reload');
    expect(state()['coin']===8000,'permanent progress does not accidentally commit shopping');
    buy(3);$r=gameApi('skill/begin.php',['stageId'=>2,'formation'=>[1,null,null,null]]);expect($r[0]===200,'departure saves preparations');
    startPlay();$s=state();expect($s['coin']===7600 && $s['items']['3']===5,'departure checkpoint retains purchase after reload');
    buy(13);$r=gameApi('shop/state.php',['action'=>'consume','itemId'=>13]);expect($r[0]===200,'item use commits consumption');
    startPlay();$s=state();expect($s['coin']===7500 && $s['items']['13']===0,'item use cannot be refunded while progress remains');
    $run=bin2hex(random_bytes(16));$r=gameApi('stage/complete.php',['stageId'=>2,'runId'=>$run]);expect($r[0]===200 && $r[1]['reward']===300,'clear grants initial reward');$exp=$r[1]['progress']['heroExperience'];
    startPlay();$s=state();expect($s['coin']===7800 && $s['items']['13']===0,'clear auto saves reward and consumed items');
    $r=gameApi('stage/progress.php');expect($r[1]['progress']['completedStageIds']===[2] && $r[1]['progress']['heroExperience']===$exp,'clear and player EXP retained together');
    buy(3);$r=gameApi('stage/complete.php',['stageId'=>2,'runId'=>$run]);expect($r[0]===200 && state()['coin']===7400,'duplicate clear gives no additional coins');
    startPlay();expect(state()['coin']===7800,'duplicate clear does not commit later unsaved shopping');
    $r=gameApi('stage/complete.php',['stageId'=>2,'runId'=>bin2hex(random_bytes(16))]);expect($r[0]===200 && $r[1]['reward']===100,'new run grants repeat reward once');
    startPlay();expect(state()['coin']===7900,'repeat reward persists automatically');
    $q=$pdo->prepare('SELECT stage_data FROM users WHERE id=?');$q->execute([$id]);$data=json_decode($q->fetchColumn());expect($data->nested->{'1'}->value===7,'unrelated nested JSON keys preserved');
    $r=gameApi('stage/savepoint.php',['formation'=>[999999,null,null,null]]);expect($r[0]===500,'invalid save formation does not replace checkpoint');startPlay();expect(state()['coin']===7900,'failed save leaves previous confirmed state intact');
    $r=api('admin/manage.php',['action'=>'setCoin','userId'=>$id,'quantity'=>9999],$token);expect($r[0]===200,'admin change updates confirmed save');
    startPlay();expect(state()['coin']===9999,'admin grant survives game reload');

    $r=gameApi('stage/save-slots.php');expect($r[0]===200 && count($r[1]['slots'])===4 && $r[1]['slots'][1]['savedAt']===null,'legacy account gets auto plus three empty slots');
    expect(gameApi('stage/save-slots.php',['action'=>'load','slot'=>3,'revision'=>null])[0]===422,'empty slot cannot be loaded');
    expect(gameApi('stage/save-slots.php',['action'=>'save','slot'=>0])[0]===422,'auto slot cannot be manually overwritten');
    expect(gameApi('stage/save-slots.php',['action'=>'save','slot'=>4])[0]===422,'out of range slot rejected');
    $baseline=state();$baseProgress=gameApi('stage/progress.php')[1]['progress'];$baseLevel=flowerLevel();$r=gameApi('stage/save-slots.php',['action'=>'save','slot'=>1,'revision'=>null]);expect($r[0]===200,'first manual slot saved');$revision=$r[1]['slots'][1]['revision'];expect($r[1]['slots'][1]['userName']==='Save trial','slot records the server-side user name');
    $pdo->prepare('UPDATE users SET name=? WHERE id=?')->execute(['Renamed save user',$id]);
    buy(3,2);gameApi('stage/areas.php',['unlock'=>[5]]);
    $slotRun=bin2hex(random_bytes(16));$r=gameApi('stage/complete.php',['stageId'=>2,'runId'=>$slotRun]);expect($r[0]===200 && $r[1]['reward']===100,'later timeline grants its clear reward once');
    $pdo->prepare('UPDATE player_flowers SET level=level+1 WHERE user_id=? AND flower_id=1')->execute([$id]);
    $r=gameApi('stage/save-slots.php',['action'=>'save','slot'=>2,'revision'=>null]);expect($r[0]===200,'second slot saved independently');expect($r[1]['slots'][1]['userName']==='Save trial' && $r[1]['slots'][2]['userName']==='Renamed save user','slots retain the user name at each save');$autoRevision=$r[1]['slots'][0]['revision'];$secondCoin=state()['coin'];
    expect(gameApi('stage/save-slots.php',['action'=>'save','slot'=>1,'revision'=>null])[0]===409,'stale overwrite confirmation rejected');
    $beforeLoad=$activePlay;$r=gameApi('stage/save-slots.php',['action'=>'load','slot'=>1,'revision'=>$revision]);expect($r[0]===200,'first slot loaded');
    expect(gameApi('shop/state.php')[0]===409,'pre-load play session cannot change loaded data');
    startPlay();$s=state();expect($s['coin']===$baseline['coin'] && $s['items']===$baseline['items'],'slot restores items and coins to the same moment');
    $loadedProgress=gameApi('stage/progress.php')[1]['progress'];expect($loadedProgress['heroExperience']===$baseProgress['heroExperience'] && flowerLevel()===$baseLevel,'slot restores EXP and flower growth with inventory');
    $r=gameApi('stage/areas.php');expect(!in_array(5,$r[1]['unlockedAreas'],true),'explicit slot load also restores its stage progress');
    $r=gameApi('stage/save-slots.php');expect($r[1]['slots'][1]['savedAt']!==null && $r[1]['slots'][2]['savedAt']!==null,'load retains both manual slots');
    $r=gameApi('stage/save-slots.php',['action'=>'load','slot'=>0,'revision'=>$autoRevision]);expect($r[0]===200,'separate auto save remains loadable');startPlay();expect(state()['coin']===$secondCoin,'auto save restores the later inventory state');
    $r=gameApi('stage/complete.php',['stageId'=>2,'runId'=>$slotRun]);expect($r[0]===200 && state()['coin']===$secondCoin,'restored auto save retains receipt ledger against duplicate rewards');
    expect(api('stage/save-slots.php',['expectedAccountId'=>$id+1,'playSessionId'=>$activePlay],$token)[0]===409,'slot access rejects another account');
    expect(api('stage/save-slots.php',[])[0]===401,'slot access requires authentication');
    $bEmail='save-other-'.bin2hex(random_bytes(8)).'@example.invalid';
    $pdo->prepare("INSERT INTO users(name,email,`{$column}`,coin,items,stage_data) VALUES(?,?,?,321,?,?)")->execute(['Other account',$bEmail,password_hash(bin2hex(random_bytes(12)),PASSWORD_DEFAULT),'{}','{}']);$bid=(int)$pdo->lastInsertId();$ids[]=$bid;
    $bt=bin2hex(random_bytes(32));$bp=bin2hex(random_bytes(16));
    $pdo->prepare('INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))')->execute([hash('sha256',$bt),$bid]);
    $bcall=static fn(array $body=[])=>api('stage/save-slots.php',$body+['expectedAccountId'=>$bid,'playSessionId'=>$bp],$bt);
    expect(api('stage/play-session.php',['expectedAccountId'=>$bid,'playSessionId'=>$bp],$bt)[0]===200,'second account starts its own play session');
    $br=$bcall();expect($br[0]===200 && $br[1]['slots'][0]['coin']===321 && $br[1]['slots'][1]['savedAt']===null,'second account never sees first account slots');
    $br=$bcall(['action'=>'save','slot'=>1,'revision'=>null]);expect($br[0]===200 && $br[1]['slots'][1]['userName']==='Other account','same slot number saves independently for second account');$bRevision=$br[1]['slots'][1]['revision'];
    foreach(['list','save','load'] as $action)expect(api('stage/save-slots.php',['action'=>$action,'slot'=>1,'revision'=>$revision,'expectedAccountId'=>$id,'playSessionId'=>$bp],$bt)[0]===409,'second cookie rejects first account '.$action);
    expect($bcall(['action'=>'load','slot'=>1,'revision'=>$revision])[0]===409,'first account slot token cannot load second account slot');
    expect(gameApi('stage/save-slots.php',['action'=>'load','slot'=>1,'revision'=>$bRevision])[0]===409,'second account slot token cannot load first account slot');
    $ar=gameApi('stage/save-slots.php');expect($ar[0]===200 && $ar[1]['slots'][1]['coin']===$baseline['coin'] && $ar[1]['slots'][1]['userName']==='Save trial','first account save unchanged after second account operations');
    expect($bcall(['action'=>'load','slot'=>1,'revision'=>$bRevision])[0]===200,'second account can load its own record');
    expect(gameApi('stage/save-slots.php')[0]===200 && state()['coin']===$secondCoin,'loading second account does not invalidate or modify first account');


    $cEmail='new-adventure-'.bin2hex(random_bytes(8)).'@example.invalid';$cPassword=bin2hex(random_bytes(12));
    $reg=api('register.php',['name'=>'First adventure','email'=>$cEmail,'password'=>$cPassword]);expect($reg[0]===201,'new adventure account registered');$cid=$reg[1]['id'];$ids[]=$cid;
    $ct=cookie(api('login.php',['email'=>$cEmail,'password'=>$cPassword]));$cp=bin2hex(random_bytes(16));
    expect(api('stage/play-session.php',['expectedAccountId'=>$cid,'playSessionId'=>$cp],$ct)[0]===200,'new account creates an initial auto save');
    $cbody=['expectedAccountId'=>$cid,'playSessionId'=>$cp];
    $cr=api('stage/save-slots.php',$cbody,$ct);expect($cr[1]['firstAdventure']===true && $cr[1]['slots'][0]['savedAt']!==null,'first adventure prompt keeps the initial auto save');
    $cr=api('stage/save-slots.php',$cbody+['action'=>'start'],$ct);expect($cr[0]===200 && $cr[1]['firstAdventure']===false,'begin action marks only this account started');
    expect(api('stage/save-slots.php',$cbody+['action'=>'start'],$ct)[0]===200,'retrying begin is idempotent');
    $cp=bin2hex(random_bytes(16));api('stage/play-session.php',['expectedAccountId'=>$cid,'playSessionId'=>$cp],$ct);
    $cr=api('stage/save-slots.php',['expectedAccountId'=>$cid,'playSessionId'=>$cp],$ct);expect($cr[1]['firstAdventure']===false && $cr[1]['slots'][0]['coin']===0,'started flag survives new session without modifying inventory');
    // Reproduce legacy accounts after an associative JSON round trip in area progress.
    $q=$pdo->prepare('SELECT stage_data FROM users WHERE id=?');$q->execute([$cid]);
    $legacy=json_decode($q->fetchColumn(),false,512,JSON_THROW_ON_ERROR);
    $legacy->saveSystem->slots=new stdClass();
    $pdo->prepare('UPDATE users SET stage_data=? WHERE id=?')->execute([json_encode($legacy,JSON_THROW_ON_ERROR),$cid]);
    $cbody=['expectedAccountId'=>$cid,'playSessionId'=>$cp];
    expect(api('stage/areas.php',$cbody,$ct)[0]===200,'area sync before first manual save');
    $cr=api('stage/save-slots.php',$cbody+['action'=>'save','slot'=>1,'revision'=>null],$ct);
    expect($cr[0]===200 && isset($cr[1]['slots'][1]['revision']),'first manual save after empty slot map became an array');
    expect(gameApi('stage/save-slots.php')[1]['firstAdventure']===false,'existing account with progress still shows record selection');
}finally{
    $hasAudit=$pdo->query("SHOW TABLES LIKE 'admin_audit_log'")->fetchColumn()!==false;
    foreach($ids as $id){if($hasAudit)$pdo->prepare('DELETE FROM admin_audit_log WHERE target_user_id=?')->execute([$id]);$pdo->prepare('DELETE FROM player_skill_states WHERE user_id=?')->execute([$id]);$pdo->prepare('DELETE FROM player_flowers WHERE user_id=?')->execute([$id]);$pdo->prepare('DELETE FROM auth_sessions WHERE user_id=?')->execute([$id]);$pdo->prepare('DELETE FROM users WHERE id=?')->execute([$id]);}
    echo 'Temporary save test account removed'.PHP_EOL;
}
