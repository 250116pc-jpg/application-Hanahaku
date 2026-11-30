<?php
declare(strict_types=1);
require_once __DIR__ . '/../php/flower/starter.php';
require_once __DIR__ . '/../php/flower/battle.php';

// 実アカウントに触れないインメモリDB。MySQLのINSERT IGNOREだけSQLiteの同等構文へ置き換える。
class StarterTestDatabase extends PDO
{
    public function __construct() { parent::__construct('sqlite::memory:'); }
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        return parent::prepare(str_replace('INSERT IGNORE INTO', 'INSERT OR IGNORE INTO', $query), $options);
    }
}
function checkStarter(bool $condition, string $message): void
{
    if (!$condition) throw new RuntimeException($message);
    echo "PASS $message\n";
}
$db = new StarterTestDatabase();
$db->exec('CREATE TABLE player_flowers (user_id INTEGER NOT NULL, flower_id INTEGER NOT NULL, level INTEGER DEFAULT 1, skill_level INTEGER DEFAULT 1, PRIMARY KEY(user_id, flower_id))');
$db->beginTransaction();
ensureStarterFlower($db, 101);
$db->commit();
checkStarter((int)$db->query('SELECT COUNT(*) FROM player_flowers WHERE user_id=101 AND flower_id=1')->fetchColumn() === 1, 'first story grants Zinnia');
$db->exec('UPDATE player_flowers SET level=17, skill_level=3 WHERE user_id=101');
ensureStarterFlower($db, 101);
checkStarter((int)$db->query('SELECT COUNT(*) FROM player_flowers')->fetchColumn() === 1, 'replay does not duplicate contract');
$flower = $db->query('SELECT level, skill_level FROM player_flowers WHERE user_id=101')->fetch(PDO::FETCH_ASSOC);
checkStarter((int)$flower['level'] === 17 && (int)$flower['skill_level'] === 3, 'repair preserves trained levels');
ensureStarterFlower($db, 102);
checkStarter((int)$db->query('SELECT COUNT(*) FROM player_flowers WHERE user_id=102')->fetchColumn() === 1, 'contract belongs to the authenticated user');
$db->beginTransaction();
ensureStarterFlower($db, 103);
$db->rollBack();
checkStarter((int)$db->query('SELECT COUNT(*) FROM player_flowers WHERE user_id=103')->fetchColumn() === 0, 'caller transaction rolls back contract');
checkStarter(openingBattleFormation([]) === [1, null, null, null], 'new account gets playable first formation');
checkStarter(openingBattleFormation([null, null, null, null]) === [1, null, null, null], 'old empty formation is repaired');
checkStarter(openingBattleFormation([null, 2, 3, null]) === [null, 2, 3, null], 'chosen formation remains intact');

$battle = buildBattleFlowers($db->query('SELECT flower_id, level, skill_level FROM player_flowers WHERE user_id=102')->fetchAll(PDO::FETCH_ASSOC));
checkStarter(count($battle) === 1 && $battle[0]['flowerId'] === 1 && $battle[0]['skillId'] === 1 && $battle[0]['stats']['mp'] > 0, 'new contract provides usable first battle skill data');
