<?php
declare(strict_types=1);
require_once __DIR__.'/common.php';
require_once __DIR__.'/../flower/starter.php';
if($_SERVER['REQUEST_METHOD']!=='POST')respond(['ok'=>false,'error'=>'POSTで送信してください。'],405);
$userId=requireStageUserId($pdo,true);$body=requestBody();checkStageAccount($body,$userId);
$id=$body['playSessionId']??null;
if(!isset($body['expectedAccountId'])||!is_string($id)||!preg_match('/^[a-f0-9]{32}$/D',$id)||isset($body['formation'])&&!is_array($body['formation']))respond(['ok'=>false,'error'=>'ゲーム開始の指定が正しくありません。'],422);
try{respond(beginPlaySession($pdo,$userId,$id,$body['formation']??null));}
catch(Throwable $error){error_log('Play restore failed: '.$error->getMessage());respond(['ok'=>false,'error'=>'保存済みの状態を読み込めませんでした。画面を再読み込みしてください。'],500);}
