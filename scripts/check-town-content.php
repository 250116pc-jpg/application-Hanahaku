<?php
declare(strict_types=1);
require __DIR__ . '/../php/admin/town-content-config.php';
$defaults = json_decode(file_get_contents(__DIR__.'/../php/town/defaults.json'), true, 512, JSON_THROW_ON_ERROR);
validateTownContent($defaults);
$cases = [
    function (&$c) { $c['npcs']['priest']['height'] = 900; },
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
