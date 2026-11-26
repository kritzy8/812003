<?php
// Shared helpers for links.php and go.php.

// Never print PHP warnings into the page: they would break the JSON answer.
ini_set('display_errors', '0');

function cfg()
{
    static $config = null;
    if ($config === null) {
        $config = require __DIR__ . '/config.php';
    }
    return $config;
}

function json_out($data, $status = 200)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function is_https()
{
    return !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
}

function start_session()
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('kzlinks');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => is_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

function is_admin()
{
    start_session();
    return !empty($_SESSION['admin']);
}

function base_url()
{
    $site = rtrim(cfg()['site_url'], '/');
    if ($site !== '') {
        return $site;
    }
    return (is_https() ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'localhost');
}

/* ---------- storage (a JSON file, locked while it is read or changed) ---------- */

function store_open()
{
    $path = cfg()['data_file'];
    $dir = dirname($path);
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }
    $fh = @fopen($path, 'c+');
    if (!$fh) {
        json_out(['error' => 'Cannot write to api/data/links.json. Make the api/data folder and that file writable by the web server.'], 500);
    }
    return $fh;
}

function store_decode($fh)
{
    rewind($fh);
    $data = json_decode(stream_get_contents($fh), true);
    if (!is_array($data) || !isset($data['links']) || !is_array($data['links'])) {
        $data = ['links' => []];
    }
    if (!isset($data['tags']) || !is_array($data['tags'])) {
        $data['tags'] = []; // custom tag colors: { "smd": "#ef7623" }
    }
    return $data;
}

function store_read()
{
    $path = cfg()['data_file'];
    $fh = @fopen($path, 'r'); // read-only, so a file that cannot be written still shows
    if (!$fh) {
        return ['links' => [], 'tags' => []];
    }
    flock($fh, LOCK_SH);
    $data = store_decode($fh);
    flock($fh, LOCK_UN);
    fclose($fh);
    return $data;
}

// Runs $change(&$data) while holding an exclusive lock, then saves the result.
// Return false from $change to skip saving.
function store_update($change)
{
    $fh = store_open();
    flock($fh, LOCK_EX);
    $data = store_decode($fh);
    $result = $change($data);
    if ($result !== false) {
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        fflush($fh);
    }
    flock($fh, LOCK_UN);
    fclose($fh);
    return $result;
}

/* ---------- validation ---------- */

function clean_url($url)
{
    $url = trim((string) $url);
    if ($url === '' || strlen($url) > 2048 || preg_match('/[\s<>"\x00-\x1f]/', $url)) {
        return null;
    }
    $parts = parse_url($url);
    if (!$parts || empty($parts['host']) || empty($parts['scheme'])
        || !in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
        return null;
    }
    return $url;
}

function tag_key($tag)
{
    return mb_strtolower($tag);
}

// "#aabbcc" -> "#aabbcc", anything else -> null
function clean_color($color)
{
    return preg_match('/^#[0-9a-fA-F]{6}$/', (string) $color) ? strtolower($color) : null;
}

// Forget custom colors of tags that no link uses any more.
function prune_tags(&$data)
{
    $used = [];
    foreach ($data['links'] as $link) {
        if (($link['tag'] ?? '') !== '') {
            $used[tag_key($link['tag'])] = true;
        }
    }
    foreach (array_keys($data['tags']) as $key) {
        if (!isset($used[$key])) {
            unset($data['tags'][$key]);
        }
    }
}

// Words that already mean something on the site: configured words, files and folders in
// the site root, and the routes written in .htaccess.
function reserved_names()
{
    static $names = null;
    if ($names !== null) {
        return $names;
    }
    $names = array_map('strtolower', cfg()['reserved']);
    $root = dirname(__DIR__);
    foreach (scandir($root) as $entry) {
        if ($entry !== '.' && $entry !== '..') {
            $names[] = strtolower(pathinfo($entry, PATHINFO_FILENAME));
            $names[] = strtolower($entry);
        }
    }
    $htaccess = $root . '/.htaccess';
    if (is_readable($htaccess)) {
        foreach (file($htaccess, FILE_IGNORE_NEW_LINES) as $line) {
            if (preg_match('~^\s*RewriteRule\s+\^([\w-]+)~', $line, $m)
                || preg_match('~^\s*Redirect\s+/([\w-]+)~', $line, $m)) {
                $names[] = strtolower($m[1]);
            }
        }
    }
    return $names = array_unique($names);
}

function slug_error($slug, $links)
{
    if (!preg_match('/^[A-Za-z0-9_-]{2,32}$/', $slug)) {
        return 'The short name must be 2-32 characters: letters, numbers, - or _.';
    }
    $lower = strtolower($slug);
    if (in_array($lower, reserved_names(), true)) {
        return '"' . $slug . '" is already used by the site. Pick another short name.';
    }
    foreach ($links as $link) {
        if (!empty($link['slug']) && strtolower($link['slug']) === $lower) {
            return '"' . $slug . '" is already taken.';
        }
    }
    return null;
}

function random_slug($links)
{
    $alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    for ($try = 0; $try < 50; $try++) {
        $slug = '';
        for ($i = 0; $i < 5 + intdiv($try, 10); $i++) {
            $slug .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        if (slug_error($slug, $links) === null) {
            return $slug;
        }
    }
    return null;
}

/* ---------- login ---------- */

function password_matches($password)
{
    $config = cfg();
    if ($config['admin_password_hash'] !== '') {
        return password_verify($password, $config['admin_password_hash']);
    }
    if ($config['admin_password'] !== '') {
        return hash_equals($config['admin_password'], $password);
    }
    return false;
}

function password_configured()
{
    $config = cfg();
    return $config['admin_password_hash'] !== '' || $config['admin_password'] !== '';
}

// Allows 5 wrong passwords per address every 10 minutes.
function login_throttle($success = null)
{
    $file = dirname(cfg()['data_file']) . '/attempts.json';
    $key = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
    $now = time();
    $fh = @fopen($file, 'c+');
    if (!$fh) {
        return true;
    }
    flock($fh, LOCK_EX);
    $all = json_decode(stream_get_contents($fh), true);
    if (!is_array($all)) {
        $all = [];
    }
    foreach ($all as $k => $times) {
        $all[$k] = array_values(array_filter($times, function ($t) use ($now) {
            return $t > $now - 600;
        }));
        if (!$all[$k]) {
            unset($all[$k]);
        }
    }
    $recent = isset($all[$key]) ? $all[$key] : [];
    $allowed = count($recent) < 5;
    if ($success === false) {
        $all[$key] = array_merge($recent, [$now]);
    } elseif ($success === true) {
        unset($all[$key]);
    }
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($all));
    flock($fh, LOCK_UN);
    fclose($fh);
    return $allowed;
}
