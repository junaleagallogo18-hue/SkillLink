<?php

namespace App\Support;

class TesdaRegistryDestination
{
    public static function learnerHost(string $url): ?string
    {
        if (self::host($url) !== 't2mis.tesda.gov.ph') {
            return null;
        }
        $path = rawurldecode(parse_url($url, PHP_URL_PATH) ?? '');

        return preg_match('~(?:^|/)learners?(?:[-_]?profile)?(?:/[^/]+)~i', $path)
            ? 't2mis.tesda.gov.ph' : null;
    }

    public static function host(string $url): ?string
    {
        if (strlen($url) > 2048 || preg_match('/[\x00-\x20\x7f\\\\]/', $url)) {
            return null;
        }
        $parts = parse_url($url);
        if (! is_array($parts) || strtolower($parts['scheme'] ?? '') !== 'https'
            || isset($parts['user']) || isset($parts['pass']) || isset($parts['fragment'])
            || ($parts['port'] ?? 443) !== 443) {
            return null;
        }
        $host = strtolower($parts['host'] ?? '');
        $path = strtolower(rawurldecode($parts['path'] ?? ''));
        $query = rawurldecode(rawurldecode($parts['query'] ?? ''));
        if (preg_match('~(?:^|/)\.{1,2}(?:/|$)|[\\\\?#\x00-\x20]|//|(?:^|/)(?:redirect|login|signin)(?:[/.]|$)~', $path)
            || preg_match('~https?:|//|[\\\\\x00-\x1f]|(?:^|[&;])(?:redirect[^=&;]*|returnurl|returnto|url|next|continue|destination|target|goto|callback)=~i', $query)) {
            return null;
        }
        if ($host === 't2mis.tesda.gov.ph' && $path !== '' && $path !== '/') {
            return $host;
        }
        if (in_array($host, ['www.tesda.gov.ph', 'tesda.gov.ph'], true)
            && ($path === '/about/tesda/31' || preg_match('~^/rwac(?:/|$)~', $path))) {
            return $host;
        }
        return null;
    }
}
