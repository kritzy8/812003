<?php
// JSON API used by pages/link.html.
//   GET  /api/links.php                      -> { links: [...], admin: bool, base: "https://..." }
//   POST /api/links.php  {action: "login",  password}
//   POST /api/links.php  {action: "logout"}
//   POST /api/links.php  {action: "add",    name, tag, url, slug, short, hidden, color}   (admin only)
//   POST /api/links.php  {action: "visibility", id, hidden}                    (admin only)
//   POST /api/links.php  {action: "update", id, name, tag, url, slug, hidden, color}  (admin only)
//   color: "#rrggbb" sets the tag's color, "" goes back to the automatic color, left out changes nothing.
//   GET also returns tags: the custom colors by lower-case tag name.
//   POST /api/links.php  {action: "delete", id}                            (admin only)

require __DIR__ . '/lib.php';

function public_link($link)
{
    return [
        'id' => $link['id'],
        'name' => $link['name'],
        'tag' => $link['tag'] ?? '',
        'url' => $link['url'],
        'slug' => $link['slug'] ?? null,
        'clicks' => (int) ($link['clicks'] ?? 0),
        'created' => $link['created'] ?? null,
        'static' => !empty($link['static']),
        'hidden' => !empty($link['hidden']),
    ];
}

// color: null = leave alone, '' = back to automatic, '#rrggbb' = custom
function apply_tag_color(&$data, $tag, $color)
{
    if ($tag === '' || $color === null) {
        return;
    }
    if ($color === '') {
        unset($data['tags'][tag_key($tag)]);
    } else {
        $data['tags'][tag_key($tag)] = $color;
    }
}

// Reads the optional "color" field. Returns [ok, color].
function read_color($body)
{
    if (!array_key_exists('color', $body) || $body['color'] === null) {
        return [true, null];
    }
    if ($body['color'] === '') {
        return [true, ''];
    }
    $color = clean_color($body['color']);
    return [$color !== null, $color];
}

function require_admin()
{
    if (!is_admin()) {
        json_out(['error' => 'Please log in as admin first.'], 401);
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $data = store_read();
    $admin = is_admin();
    // Links marked admin-only are left out for everyone else.
    $visible = array_values(array_filter($data['links'], function ($link) use ($admin) {
        return $admin || empty($link['hidden']);
    }));
    json_out([
        'links' => array_map('public_link', $visible),
        'admin' => $admin,
        'tags' => (object) $data['tags'],
        'base' => base_url(),
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_out(['error' => 'Method not allowed.'], 405);
}

// Browsers cannot send this header or a JSON body from another site without permission,
// so forms on other sites cannot trigger changes.
$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (stripos($contentType, 'application/json') !== 0 || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') {
    json_out(['error' => 'Bad request.'], 400);
}
$body = json_decode(file_get_contents('php://input'), true);
if (!is_array($body)) {
    json_out(['error' => 'Bad request.'], 400);
}
$action = $body['action'] ?? '';

if ($action === 'login') {
    if (!password_configured()) {
        json_out(['error' => 'No admin password is set yet. Edit api/config.php first.'], 503);
    }
    if (!login_throttle()) {
        json_out(['error' => 'Too many wrong passwords. Try again in 10 minutes.'], 429);
    }
    if (!password_matches((string) ($body['password'] ?? ''))) {
        login_throttle(false);
        sleep(1);
        json_out(['error' => 'Wrong password.'], 401);
    }
    login_throttle(true);
    start_session();
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    json_out(['ok' => true]);
}

if ($action === 'logout') {
    start_session();
    $_SESSION = [];
    session_destroy();
    json_out(['ok' => true]);
}

if ($action === 'add') {
    require_admin();
    $name = trim((string) ($body['name'] ?? ''));
    $tag = trim((string) ($body['tag'] ?? ''));
    $url = clean_url($body['url'] ?? '');
    $slug = trim((string) ($body['slug'] ?? ''));
    $wantShort = !empty($body['short']) || $slug !== '';
    $hidden = !empty($body['hidden']);
    list($colorOk, $color) = read_color($body);

    if (!$colorOk) {
        json_out(['error' => 'The tag color must look like #aabbcc.'], 422);
    }
    if ($name === '' || mb_strlen($name) > 100) {
        json_out(['error' => 'Enter a name (up to 100 characters).'], 422);
    }
    if (mb_strlen($tag) > 30) {
        json_out(['error' => 'The tag can be up to 30 characters.'], 422);
    }
    if ($url === null) {
        json_out(['error' => 'Enter a full link that starts with http:// or https://'], 422);
    }

    $result = store_update(function (&$data) use ($name, $tag, $url, $slug, $wantShort, $hidden, $color) {
        if ($wantShort) {
            if ($slug === '') {
                $slug = random_slug($data['links']);
                if ($slug === null) {
                    return ['error' => 'Could not make a short name. Try a custom one.', 'status' => 500];
                }
            } else {
                $problem = slug_error($slug, $data['links']);
                if ($problem !== null) {
                    return ['error' => $problem, 'status' => 422];
                }
            }
            // A short link that points back at itself would loop forever.
            $parts = parse_url($url);
            $sameHost = isset($parts['host']) && strcasecmp($parts['host'], $_SERVER['HTTP_HOST'] ?? '') === 0;
            if ($sameHost && strcasecmp(trim($parts['path'] ?? '', '/'), $slug) === 0) {
                return ['error' => 'That short name would point to itself.', 'status' => 422];
            }
        } else {
            $slug = null;
        }
        $link = [
            'id' => bin2hex(random_bytes(6)),
            'name' => $name,
            'tag' => $tag,
            'url' => $url,
            'slug' => $slug,
            'clicks' => 0,
            'created' => gmdate('c'),
            'hidden' => $hidden,
        ];
        array_unshift($data['links'], $link);
        apply_tag_color($data, $tag, $color);
        return ['link' => $link];
    });

    if (isset($result['error'])) {
        json_out(['error' => $result['error']], $result['status']);
    }
    json_out(['ok' => true, 'link' => public_link($result['link'])]);
}

if ($action === 'visibility') {
    require_admin();
    $id = (string) ($body['id'] ?? '');
    $hidden = !empty($body['hidden']);
    $result = store_update(function (&$data) use ($id, $hidden) {
        foreach ($data['links'] as $i => $link) {
            if ($link['id'] === $id) {
                $data['links'][$i]['hidden'] = $hidden;
                return ['ok' => true];
            }
        }
        return ['error' => 'Link not found.', 'status' => 404];
    });
    if (isset($result['error'])) {
        json_out(['error' => $result['error']], $result['status']);
    }
    json_out(['ok' => true, 'hidden' => $hidden]);
}

if ($action === 'update') {
    require_admin();
    $id = (string) ($body['id'] ?? '');
    $name = trim((string) ($body['name'] ?? ''));
    $tag = trim((string) ($body['tag'] ?? ''));
    $url = clean_url($body['url'] ?? '');
    $slug = trim((string) ($body['slug'] ?? ''));
    $hidden = !empty($body['hidden']);
    list($colorOk, $color) = read_color($body);
    if (!$colorOk) {
        json_out(['error' => 'The tag color must look like #aabbcc.'], 422);
    }

    $result = store_update(function (&$data) use ($id, $name, $tag, $url, $slug, $hidden, $color) {
        foreach ($data['links'] as $i => $link) {
            if ($link['id'] !== $id) {
                continue;
            }
            if ($name === '' || mb_strlen($name) > 100) {
                return ['error' => 'Enter a name (up to 100 characters).', 'status' => 422];
            }
            if (mb_strlen($tag) > 30) {
                return ['error' => 'The tag can be up to 30 characters.', 'status' => 422];
            }
            if (!empty($link['static'])) {
                // The link and short name of these come from .htaccess, so only the labels change.
                $data['links'][$i]['name'] = $name;
                $data['links'][$i]['tag'] = $tag;
                $data['links'][$i]['hidden'] = $hidden;
                apply_tag_color($data, $tag, $color);
                prune_tags($data);
                return ['link' => $data['links'][$i]];
            }
            if ($url === null) {
                return ['error' => 'Enter a full link that starts with http:// or https://', 'status' => 422];
            }
            if ($slug !== '') {
                $others = array_values(array_filter($data['links'], function ($other) use ($id) {
                    return $other['id'] !== $id;
                }));
                $problem = slug_error($slug, $others);
                if ($problem !== null) {
                    return ['error' => $problem, 'status' => 422];
                }
                $parts = parse_url($url);
                $sameHost = isset($parts['host']) && strcasecmp($parts['host'], $_SERVER['HTTP_HOST'] ?? '') === 0;
                if ($sameHost && strcasecmp(trim($parts['path'] ?? '', '/'), $slug) === 0) {
                    return ['error' => 'That short name would point to itself.', 'status' => 422];
                }
            }
            $data['links'][$i]['name'] = $name;
            $data['links'][$i]['tag'] = $tag;
            $data['links'][$i]['url'] = $url;
            $data['links'][$i]['slug'] = $slug === '' ? null : $slug;
            $data['links'][$i]['hidden'] = $hidden;
            apply_tag_color($data, $tag, $color);
            prune_tags($data);
            return ['link' => $data['links'][$i]];
        }
        return ['error' => 'Link not found.', 'status' => 404];
    });
    if (isset($result['error'])) {
        json_out(['error' => $result['error']], $result['status']);
    }
    json_out(['ok' => true, 'link' => public_link($result['link'])]);
}

if ($action === 'delete') {
    require_admin();
    $id = (string) ($body['id'] ?? '');
    $result = store_update(function (&$data) use ($id) {
        foreach ($data['links'] as $i => $link) {
            if ($link['id'] === $id) {
                if (!empty($link['static'])) {
                    return ['error' => 'This one is set in .htaccess. Remove it there first.', 'status' => 422];
                }
                array_splice($data['links'], $i, 1);
                prune_tags($data);
                return ['ok' => true];
            }
        }
        return ['error' => 'Link not found.', 'status' => 404];
    });
    if (isset($result['error'])) {
        json_out(['error' => $result['error']], $result['status']);
    }
    json_out(['ok' => true]);
}

json_out(['error' => 'Unknown action.'], 400);
