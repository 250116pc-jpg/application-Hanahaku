<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'GET') { http_response_code(405); echo '{"ok":false}'; exit; }
require_once __DIR__ . '/admin/town-content-config.php';
try { echo json_encode(['ok'=>true, 'content'=>readTownContent()], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR); }
catch (Throwable $error) { http_response_code(500); echo json_encode(['ok'=>false,'error'=>'街の設定を読み込めませんでした。'], JSON_UNESCAPED_UNICODE); }
