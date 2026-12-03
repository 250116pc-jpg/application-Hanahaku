<?php
declare(strict_types=1);

function validateTownContent(mixed $value): array
{
    if (!is_array($value) || ($value['version'] ?? null) !== 1) throw new InvalidArgumentException('街の設定形式が正しくありません。');
    $defaults = json_decode(file_get_contents(__DIR__ . '/../town/defaults.json'), true, 512, JSON_THROW_ON_ERROR);
    $ids = ['priest', 'marietta', 'mio'];
    $widths = ['atelier'=>1280, 'plaza'=>1280, 'market'=>1600, 'avenue'=>1280, 'gate'=>1280];
    $text = static function (mixed $text, int $max): string {
        if (!is_string($text) || trim($text) === '' || mb_strlen($text) > $max) throw new InvalidArgumentException("文章は1〜{$max}文字で入力してください。");
        return $text;
    };
    $optionalText = static function (mixed $value, int $max): string {
        if (!is_string($value) || mb_strlen($value) > $max) throw new InvalidArgumentException("図鑑の文章は{$max}文字以内で入力してください。");
        return trim($value);
    };
    $number = static function (mixed $n, float $min, float $max): float {
        if ((!is_int($n) && !is_float($n)) || !is_finite((float)$n) || $n < $min || $n > $max) throw new InvalidArgumentException("数値は{$min}〜{$max}で入力してください。");
        return (float)$n;
    };
    $result = ['version'=>1, 'npcs'=>[], 'quests'=>[], 'pickups'=>[], 'messages'=>[]];
    foreach ($ids as $id) {
        $npc = $value['npcs'][$id] ?? [];
        $area = $npc['area'] ?? '';
        if (!is_string($area) || !isset($widths[$area]) || !in_array($npc['asset'] ?? '', $ids, true)) throw new InvalidArgumentException('NPCのエリア・素材を選択してください。');
        $result['npcs'][$id] = ['name'=>$text($npc['name'] ?? null, 20), 'area'=>$area,
            'x'=>$number($npc['x'] ?? null, $area === 'atelier' ? 220 : 140, $area === 'atelier' ? 1060 : $widths[$area] - 140),
            'height'=>$number($npc['height'] ?? null, 64, 150), 'asset'=>$npc['asset'],
            'portraitHeight'=>$number($npc['portraitHeight'] ?? null, .35, .79),
            'journalRole'=>$optionalText($npc['journalRole'] ?? '', 40),
            'journalDescription'=>$optionalText($npc['journalDescription'] ?? '', 800)];
    }
    foreach (['petals','delivery'] as $id) {
        $quest = $value['quests'][$id] ?? [];
        $result['quests'][$id] = ['title'=>$text($quest['title'] ?? null, 40), 'reward'=>$text($quest['reward'] ?? null, 40)];
    }
    foreach (['plaza','market','avenue'] as $area) $result['pickups'][$area] = $number($value['pickups'][$area] ?? null, 140, $widths[$area] - 140);
    foreach ($defaults['messages'] as $id=>$default) {
        $message = $value['messages'][$id] ?? [];
        if (!in_array($message['speaker'] ?? null, ['', ...$ids], true)) throw new InvalidArgumentException('会話の話者を選択してください。');
        $body = $text($message['text'] ?? null, 800);
        preg_match_all('/\{([^{}]+)\}/u', $body, $matches);
        foreach ($matches[1] as $variable) if (!in_array($variable, ['priest','marietta','mio','petalsReward','deliveryReward','count','remaining'], true)) throw new InvalidArgumentException('未対応の差し込み項目：' . $variable);
        $result['messages'][$id] = ['speaker'=>$message['speaker'], 'text'=>$body];
        if (isset($default['choice'])) $result['messages'][$id]['choice'] = $text($message['choice'] ?? null, 24);
    }
    return $result;
}
function readTownContent(): array
{
    $path = __DIR__ . '/town-content.json';
    if (!is_file($path)) $path = __DIR__ . '/../town/defaults.json';
    return validateTownContent(json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR));
}
function townContentRevision(array $content): string { return hash('sha256', json_encode($content, JSON_THROW_ON_ERROR)); }
function writeTownContent(mixed $value, string $revision): array
{
    $content = validateTownContent($value);
    $lock = fopen(__DIR__ . '/town-content.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('街の設定をロックできません。');
    $temp = false;
    try {
        if (!hash_equals(townContentRevision(readTownContent()), $revision)) throw new InvalidArgumentException('別の画面で設定が更新されています。再読み込みしてから編集してください。');
        $temp = tempnam(__DIR__, '.town-content-');
        if (!$temp || file_put_contents($temp, json_encode($content, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), LOCK_EX) === false || !rename($temp, __DIR__ . '/town-content.json')) throw new RuntimeException('街の設定を保存できません。');
        return $content;
    } finally {
        if ($temp && is_file($temp)) unlink($temp);
        flock($lock, LOCK_UN); fclose($lock);
    }
}
