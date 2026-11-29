<?php
// Opens a short link: https://812003.xyz/<slug>  (routed here by .htaccess)

require __DIR__ . '/lib.php';

$slug = strtolower((string) ($_GET['s'] ?? ''));
$target = null;

if (preg_match('/^[a-z0-9_-]{2,32}$/', $slug)) {
    store_update(function (&$data) use ($slug, &$target) {
        foreach ($data['links'] as $i => $link) {
            if (empty($link['static']) && !empty($link['slug']) && strtolower($link['slug']) === $slug) {
                $data['links'][$i]['clicks'] = (int) ($link['clicks'] ?? 0) + 1;
                $target = $link['url'];
                return true;
            }
        }
        return false; // nothing to save
    });
}

if ($target !== null) {
    header('Cache-Control: no-cache');
    header('Location: ' . $target, true, 302);
    exit;
}

http_response_code(404);
$page = dirname(__DIR__) . '/error/404.html';
if (is_readable($page)) {
    readfile($page);
} else {
    echo 'Not found';
}
