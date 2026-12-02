<?php
declare(strict_types=1);

function normalizeTownProgress(array $value): array
{
    $areas = ['plaza', 'market', 'avenue'];
    $restored = ($value['restored'] ?? false) === true;
    $delivered = ($value['delivered'] ?? false) === true;
    $petals = $restored || ($value['petals'] ?? false) === true;
    $found = is_array($value['found'] ?? null) ? $value['found'] : [];
    $keepsakes = [];
    if ($restored) $keepsakes[] = '花時計のしおり';
    if ($delivered) $keepsakes[] = '旅人のお守り';
    return [
        'petals' => $petals,
        'found' => $restored ? $areas : ($petals ? array_values(array_intersect($areas, $found)) : []),
        'restored' => $restored,
        'delivery' => $delivered || ($value['delivery'] ?? false) === true,
        'delivered' => $delivered,
        'keepsakes' => $keepsakes,
    ];
}
