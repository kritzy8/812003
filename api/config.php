<?php
// Settings for the link shortener (link.html).
// Needs PHP 7.3 or newer.

return [
    // Admin password, stored as a hash. Create one with:
    //   php -r "echo password_hash('your-password', PASSWORD_DEFAULT);"
    // and paste the result between the quotes. Until a password is set, nobody can log in.
    'admin_password_hash' => '',

    // Fallback if you cannot run PHP on the command line: put the password itself here.
    // Ignored when admin_password_hash is set. The hash is the safer option.
    'admin_password' => '2546D@ve',

    // Public address used to display short links, e.g. 'https://812003.xyz'.
    // Leave empty to use whatever address the page was opened from.
    'site_url' => 'https://812003.xyz',

    // Where the links are stored. api/data/ is blocked from the web by api/data/.htaccess.
    'data_file' => __DIR__ . '/data/links.json',

    // Extra words that can never be used as a short link (existing pages and routes
    // in .htaccess and the files/folders in the site root are blocked automatically).
    'reserved' => ['api', 'admin', 'login', 'logout', 'index', 'home'],
];
