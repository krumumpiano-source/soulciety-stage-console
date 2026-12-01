const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|flac|aif|aiff|ogg|opus|caf|mp4)$/i;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range'
};

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseBpmHint(fileName) {
  const base = fileName.replace(/\.[^/.]+$/, '').trim();
  // Match trailing or separated BPM numbers (e.g. "24 K magic Fm 107", "APT - Cm - 149", "จันทร์ 80 ")
  const m = base.match(/(?:^|[\s\-_()])(\d{2,3})(?:\s*bpm)?\s*$/i);
  if (m) {
    const n = Number(m[1]);
    if (n >= 40 && n <= 240) return n;
  }
  return null;
}

function jsonResponse(data, status = 200, cacheSec = 0) {
  const headers = {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8'
  };
  if (cacheSec > 0) headers['Cache-Control'] = `public, max-age=${cacheSec}`;
  else headers['Cache-Control'] = 'no-store';
  return new Response(JSON.stringify(data), { status, headers });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const url = new URL(request.url);

    if (url.pathname === '/list' || url.pathname === '/') {
      const folderId = (url.searchParams.get('folderId') || env.DEFAULT_FOLDER_ID || '').trim();
      if (!VALID_ID_RE.test(folderId)) {
        return jsonResponse({ error: 'Invalid folderId' }, 400);
      }

      try {
        const embedUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
        const upstream = await fetch(embedUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SoulCietyStageConsole/1.0)' }
        });
        if (!upstream.ok) {
          return jsonResponse({ error: `Drive folder fetch failed (${upstream.status})` }, 502);
        }
        const html = await upstream.text();
        const entryRe = /id="entry-([a-zA-Z0-9_-]+)"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
        const files = [];
        const seen = new Set();
        let m;
        while ((m = entryRe.exec(html)) !== null) {
          const id = m[1];
          const name = decodeHtmlEntities(m[2]).trim();
          if (!id || !name || seen.has(id)) continue;
          if (!AUDIO_EXT_RE.test(name)) continue;
          seen.add(id);
          files.push({
            id,
            name,
            title: name.replace(/\.[^/.]+$/, '').trim() || name,
            bpmHint: parseBpmHint(name)
          });
        }
        files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        const noCache = url.searchParams.get('nocache') === '1';
        return jsonResponse({
          folderId,
          count: files.length,
          updatedAt: new Date().toISOString(),
          files
        }, 200, noCache ? 0 : 60);
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Failed to read Google Drive folder' }, 500);
      }
    }

    if (url.pathname === '/download') {
      const fileId = (url.searchParams.get('id') || '').trim();
      if (!VALID_ID_RE.test(fileId)) {
        return jsonResponse({ error: 'Invalid file id' }, 400);
      }

      try {
        const dlUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
        const reqHeaders = { 'User-Agent': 'Mozilla/5.0 (compatible; SoulCietyStageConsole/1.0)' };
        const range = request.headers.get('Range');
        if (range) reqHeaders['Range'] = range;

        let upstream = await fetch(dlUrl, {
          method: request.method,
          headers: reqHeaders,
          redirect: 'follow'
        });

        // Handle Google Drive virus-scan confirmation page for large files (>100MB)
        const ct = (upstream.headers.get('content-type') || '').toLowerCase();
        if (upstream.ok && ct.includes('text/html')) {
          const html = await upstream.text();
          const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/);
          if (uuidMatch) {
            const confirmedUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t&uuid=${encodeURIComponent(uuidMatch[1])}`;
            upstream = await fetch(confirmedUrl, {
              method: request.method,
              headers: reqHeaders,
              redirect: 'follow'
            });
          } else {
            return jsonResponse({ error: 'Drive returned HTML confirmation without uuid' }, 502);
          }
        }

        if (!upstream.ok && upstream.status !== 206) {
          return jsonResponse({ error: `Drive download failed (${upstream.status})` }, upstream.status);
        }

        const outHeaders = new Headers(CORS_HEADERS);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag']) {
          const val = upstream.headers.get(h);
          if (val) outHeaders.set(h, val);
        }
        outHeaders.set('Cache-Control', 'public, max-age=3600');
        // Stream directly without buffering in Worker memory
        return new Response(upstream.body, {
          status: upstream.status,
          headers: outHeaders
        });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Download stream failed' }, 500);
      }
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
};
