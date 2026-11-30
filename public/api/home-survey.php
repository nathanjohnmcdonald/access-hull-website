<?php
// Receives the home connectivity survey. Answers are stored anonymously (only the first part of the
// postcode is kept). If someone asks to be contacted, their details go to help_requests with nothing
// linking them to the answers. Questions and allowed answers come from home-survey.json (built from
// src/data/home-survey.json).
declare(strict_types=1);
require __DIR__ . '/lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') ah_json(['ok' => false], 405);
$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) ah_json(['ok' => false], 400);

// Spam: bots fill the hidden field. Pretend it worked so they don't retry.
if (trim((string)($in['bot-field'] ?? '')) !== '') ah_json(['ok' => true]);
if (ah_rate_limited('home-survey', 10)) ah_json(['ok' => false, 'error' => 'busy'], 429);

$def = json_decode((string)file_get_contents(__DIR__ . '/home-survey.json'), true);
$a = is_array($in['answers'] ?? null) ? $in['answers'] : [];
$str = fn($v, int $max = 200) => mb_substr(trim(is_string($v) ? $v : ''), 0, $max);

// Keep only answers that match the question's options
$answers = [];
foreach ($def['steps'] as $step) {
    foreach ($step['questions'] as $q) {
        $id = $q['id']; $v = $a[$id] ?? null;
        switch ($q['type']) {
            case 'single':
                $answers[$id] = in_array($v, $q['options'], true) ? $v : '';
                break;
            case 'multi':
                $answers[$id] = array_values(array_intersect($q['options'], is_array($v) ? $v : []));
                if (!empty($q['max'])) $answers[$id] = array_slice($answers[$id], 0, (int)$q['max']);
                break;
            case 'matrix':
                $answers[$id] = [];
                foreach ($q['rows'] as $row) $answers[$id][$row] = in_array($v[$row] ?? null, $q['cols'], true) ? $v[$row] : '';
                break;
            case 'select':
                $answers[$id] = in_array($v, $def['wards'], true) ? $v : '';
                break;
            case 'number':
                $answers[$id] = is_numeric($v) && $v >= 0 && $v <= 10000 ? round((float)$v, 1) : null;
                break;
            case 'textarea':
                $answers[$id] = $str($v, 2000);
                break;
            default:
                $answers[$id] = $str($v, 80);
        }
    }
}

// Postcode: keep only the sector (for example "HU6 7"), never the full postcode
$pc = strtoupper(preg_replace('/\s+/', '', (string)$answers['postcode']));
$answers['postcode'] = preg_match('/^([A-Z]{1,2}\d[A-Z\d]?)(\d)[A-Z]{2}$/', $pc, $m) ? $m[1] . ' ' . $m[2] : '';

if (!str_starts_with($answers['consent'], 'Yes') || $answers['ward'] === '' || $answers['people'] === '' || $answers['bb'] === '' || $answers['phone'] === '') {
    ah_json(['ok' => false, 'error' => 'incomplete'], 400);
}

$help = null;
if ($answers['contactMe'] === 'Yes, please') {
    $h = is_array($in['help'] ?? null) ? $in['help'] : [];
    $wants = $answers['bestHelp'];
    if ($answers['dealHelp'] === 'Yes') $wants[] = 'Check for a cheaper broadband or mobile deal';
    $help = [
        'source' => 'Home connectivity survey',
        'firstName' => $str($h['firstName'] ?? '', 80),
        'phone' => $str($h['phone'] ?? '', 40),
        'email' => filter_var($str($h['email'] ?? '', 200), FILTER_VALIDATE_EMAIL) ?: '',
        'bestTime' => in_array($h['bestTime'] ?? '', $def['bestTime'], true) ? $h['bestTime'] : 'Any time',
        'ward' => $answers['ward'],
        'helpWith' => array_values(array_unique($wants)),
        'sessions' => $answers['sessions'],
        'completedFor' => $answers['who'] === "Someone I'm helping" ? "Someone I'm helping" : 'Myself',
        'status' => 'new',
    ];
    if ($help['firstName'] === '' || ($help['phone'] === '' && $help['email'] === '') || ($h['consent'] ?? false) !== true) {
        ah_json(['ok' => false, 'error' => 'contact'], 400);
    }
}

try {
    $db = ah_db();
    // Only the day is kept with the answers, so they can't be matched to a contact request by time.
    $db->prepare('INSERT INTO home_responses (day, data) VALUES (?, ?)')->execute([gmdate('Y-m-d'), json_encode($answers)]);
    if ($help) $db->prepare('INSERT INTO help_requests (created_at, data) VALUES (?, ?)')->execute([gmdate('Y-m-d H:i:s'), json_encode($help)]);
    ah_purge();
} catch (Throwable $e) {
    error_log('Access:Hull home survey: ' . $e->getMessage());
    ah_json(['ok' => false], 500);
}

// Email alert for contact requests. Never include answers about health, disability or benefits.
$to = (array)(ah_config()['survey_alerts']['to'] ?? []);
if ($to && $help) {
    $body = "Someone has asked to be contacted through the home connectivity survey.\n\n"
        . "First name: {$help['firstName']}\n"
        . 'Phone: ' . ($help['phone'] ?: '(not given)') . "\n"
        . 'Email: ' . ($help['email'] ?: '(not given)') . "\n"
        . "Best time to contact: {$help['bestTime']}\n"
        . "Ward: {$help['ward']}\n"
        . 'Help wanted: ' . ($help['helpWith'] ? implode(', ', $help['helpWith']) : '(not given)') . "\n"
        . 'Interested in sessions: ' . ($help['sessions'] ? implode(', ', $help['sessions']) : '(not given)') . "\n"
        . "Filled in by: {$help['completedFor']}\n\n"
        . "Please contact them within 5 working days.\n--\nSent from the Access:Hull website on " . date('j F Y \a\t H:i') . "\n";
    ah_mail($to, 'Home survey: contact request from ' . $help['firstName'], $body, $help['email']);
}

ah_json(['ok' => true]);
