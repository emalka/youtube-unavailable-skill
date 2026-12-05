#!/usr/bin/env python3
"""Look up the archived title and uploader of YouTube videos in the Wayback Machine.

Usage: python3 wayback_titles.py <video_id> [<video_id> ...]

For each video ID, lists the archived snapshots of its exact watch address
that were captured with status 200 ("snapshots" in the output is their count;
"truncated" is true if the list hit the request limit), opens the largest ones first (live pages are larger than redirects and pages
captured after the video died) and prints the title and uploader found in each.
Prints one JSON object per video ID.
"""
import gzip
import html
import json
import re
import sys
import urllib.request

MAX_SNAPSHOTS_TO_OPEN = 5
STOP_AFTER_AGREEING = 2

# Only status-200 captures are asked for, so redirects and error pages do not
# use up the limit. A popular video can have thousands of captures.
CDX_LIMIT = 3000
CDX = ('https://web.archive.org/cdx/search/cdx?url=youtube.com/watch?v=%s'
       '&output=json&filter=statuscode:200&limit=' + str(CDX_LIMIT) +
       '&fl=timestamp,statuscode,length')
SNAPSHOT = 'https://web.archive.org/web/%sid_/https://www.youtube.com/watch?v=%s'

TITLE_PATTERNS = [
    r'<meta name="title" content="([^"]*)"',
    r'<meta property="og:title" content="([^"]*)"',
    r'id="eow-title"[^>]*title="([^"]*)"',
    r'<title>([^<]*)</title>',
]
UPLOADER_PATTERNS = [
    r'<link itemprop="name" content="([^"]*)"',
    r'"author":"([^"]*)"',
]


def get(url, timeout=90):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    body = urllib.request.urlopen(req, timeout=timeout).read()
    # The archive returns a snapshot in the encoding it was captured with, and
    # many are gzip. Undecoded, such a page looks like it has no title.
    if body[:2] == b'\x1f\x8b':
        body = gzip.decompress(body)
    return body.decode('utf-8', 'replace')


def first_match(patterns, page):
    for pattern in patterns:
        m = re.search(pattern, page)
        if m:
            value = html.unescape(m.group(1)).strip()
            value = re.sub(r'\s*-\s*YouTube$', '', value).strip()
            if value and value != 'YouTube':
                return value
    return ''


def lookup(video_id):
    result = {'id': video_id, 'snapshots': 0, 'truncated': False, 'hits': [], 'errors': []}
    try:
        body = get(CDX % video_id)
        if 'Temporarily Offline' in body:
            raise RuntimeError('Wayback Machine reports it is temporarily offline')
        rows = json.loads(body or '[]')[1:]
    except Exception as e:  # report and carry on with the next video
        result['errors'].append('snapshot listing failed: %s' % e)
        return result
    result['snapshots'] = len(rows)
    result['truncated'] = len(rows) >= CDX_LIMIT
    candidates = sorted((r for r in rows if r[1] == '200'), key=lambda r: -int(r[2]))
    titles = {}
    for timestamp, _code, _length in candidates[:MAX_SNAPSHOTS_TO_OPEN]:
        try:
            page = get(SNAPSHOT % (timestamp, video_id))
        except Exception as e:
            result['errors'].append('%s: %s' % (timestamp, e))
            continue
        title = first_match(TITLE_PATTERNS, page)
        if not title:
            continue
        result['hits'].append({
            'snapshot': timestamp,
            'title': title,
            'uploader': first_match(UPLOADER_PATTERNS, page),
            'url': 'https://web.archive.org/web/%s/https://www.youtube.com/watch?v=%s' % (timestamp, video_id),
        })
        key = re.sub(r'\s+', ' ', title).lower()
        titles[key] = titles.get(key, 0) + 1
        if titles[key] >= STOP_AFTER_AGREEING:
            break
    return result


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for vid in sys.argv[1:]:
        print(json.dumps(lookup(vid), ensure_ascii=False))
