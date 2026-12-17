<?php
$file = __DIR__ . '/connection.php';
$settings = is_file($file) ? require $file : [];
$host = getenv('HANAHAKU_DB_HOST') ?: ($settings['host'] ?? '');
$port = (int)(getenv('HANAHAKU_DB_PORT') ?: ($settings['port'] ?? 3306));
$database = getenv('HANAHAKU_DB_NAME') ?: ($settings['database'] ?? '');
$user = getenv('HANAHAKU_DB_USER') ?: ($settings['user'] ?? '');
$password = getenv('HANAHAKU_DB_PASSWORD') ?: ($settings['password'] ?? '');
if (!$host || !$database || !$user || $password === '' || $port < 1 || $port > 65535) {
    throw new RuntimeException();
}
