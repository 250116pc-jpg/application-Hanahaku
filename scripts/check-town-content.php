<?php
declare(strict_types=1);
require __DIR__ . '/../php/admin/town-content-config.php';
$defaults = json_decode(file_get_contents(__DIR__.'/../php/town/defaults.json'), true, 512, JSON_THROW_ON_ERROR);
validateTownContent($defaults);
$profile = $defaults; $profile['npcs']['priest']['journalRole'] = '司祭'; $profile['npcs']['priest']['journalDescription'] = "紹介文\n二行目";
$normalized = validateTownContent($profile);
if ($normalized['npcs']['priest']['journalDescription'] !== "紹介文\n二行目") throw new RuntimeException('Profile not retained');
$legacy = $defaults; unset($legacy['npcs']['priest']['journalDescription']);
if (validateTownContent($legacy)['npcs']['priest']['journalDescription'] !== '') throw new RuntimeException('Legacy profile not empty');
$cases = [
    function (&$c) { $c['npcs']['priest']['height'] = 900; },
    function (&$c) { $c['npcs']['priest']['journalDescription'] = str_repeat('あ', 801); },
    function (&$c) { $c['npcs']['priest']['journalRole'] = []; },
    function (&$c) { $c['npcs']['mio']['asset'] = '../../etc/passwd'; },
    function (&$c) { $c['npcs']['priest']['x'] = 2000; },
    function (&$c) { $c['messages']['petals-offer']['text'] = '{unknown}'; },
    function (&$c) { unset($c['messages']['delivery-offer']['choice']); },
    function (&$c) { $c['messages']['gate-done']['speaker'] = 'missing'; },
];
foreach ($cases as $edit) {
    $candidate = $defaults; $edit($candidate);
    try { validateTownContent($candidate); throw new RuntimeException('Invalid content accepted'); }
    catch (InvalidArgumentException $expected) {}
}
try { writeTownContent($defaults, 'stale-revision'); throw new RuntimeException('Stale content accepted'); }
catch (InvalidArgumentException $expected) {}
echo "PASS town content defaults, size/position/asset/text validation, stale-write rejection\n";
