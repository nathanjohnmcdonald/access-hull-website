<?php
// Live results for the home connectivity survey: totals only. Any question, ward or row answered by
// fewer than MIN homes is held back, so no one can be identified. Personal questions (benefits,
// age, gender, ethnicity, language, work), free text and postcodes are never published.
declare(strict_types=1);
require __DIR__ . '/lib.php';

const MIN = 10;
const PRIVATE_IDS = ['consent', 'who', 'postcode', 'ward', 'contactMe', 'benefits', 'age', 'gender', 'ethnicity', 'english', 'work', 'more', 'bbSpeed'];

$def = json_decode((string)file_get_contents(__DIR__ . '/home-survey.json'), true);
try {
    $rows = array_map(fn($r) => json_decode($r, true), ah_db()->query('SELECT data FROM home_responses')->fetchAll(PDO::FETCH_COLUMN));
} catch (Throwable $e) {
    error_log('Access:Hull home results: ' . $e->getMessage());
    ah_json(['ok' => false], 500);
}

$byWard = array_count_values(array_filter(array_column($rows, 'ward'), fn($w) => $w !== '' && $w !== 'Not sure' && $w !== 'Outside Hull'));
$wards = array_filter($byWard, fn($c) => $c >= MIN);
ksort($wards);

$ward = (string)($_GET['ward'] ?? '');
if ($ward !== '' && isset($wards[$ward])) $rows = array_values(array_filter($rows, fn($r) => ($r['ward'] ?? '') === $ward));
else $ward = '';

$n = count($rows);
$out = ['ok' => true, 'total' => $n, 'min' => MIN, 'ward' => $ward, 'wards' => $wards, 'enough' => $n >= MIN];
if ($n < MIN) ah_json($out);

$pct = fn(int $part, int $all) => (int)round($part / $all * 100);
// Share of homes choosing each option, among homes that answered the question
$dist = function (array $values, array $opts, bool $multi) use ($pct) {
    $answered = array_values(array_filter($values, fn($v) => $multi ? is_array($v) && $v : is_string($v) && $v !== ''));
    if (count($answered) < MIN) return null;
    $d = [];
    foreach ($opts as $o) $d[$o] = $pct(count(array_filter($answered, fn($v) => $multi ? in_array($o, $v, true) : $v === $o)), count($answered));
    return ['n' => count($answered), 'dist' => $d];
};

$q = [];
foreach ($def['steps'] as $step) {
    foreach ($step['questions'] as $item) {
        $id = $item['id'];
        if (in_array($id, PRIVATE_IDS, true)) continue;
        $vals = array_map(fn($r) => $r[$id] ?? null, $rows);
        if ($item['type'] === 'single' || $item['type'] === 'multi') {
            $q[$id] = $dist($vals, $item['options'], $item['type'] === 'multi');
        } elseif ($item['type'] === 'matrix') {
            $m = [];
            foreach ($item['rows'] as $row) $m[$row] = $dist(array_map(fn($v) => is_array($v) ? ($v[$row] ?? '') : '', $vals), $item['cols'], false);
            $q[$id] = $m;
        }
    }
}
$out['q'] = $q;

// Typical download speed from homes that ran a speed test
$speeds = array_values(array_filter(array_column($rows, 'bbSpeed'), fn($v) => is_numeric($v) && $v > 0));
sort($speeds);
$out['speed'] = count($speeds) >= MIN ? ['n' => count($speeds), 'median' => $speeds[intdiv(count($speeds), 2)]] : null;

ah_json($out);
