const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|flac|aif|aiff|ogg|opus|caf|mp4)$/i;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag'
};

function decodeHtmlEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const cp = Number(n);
      return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const cp = parseInt(h, 16);
      return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&');
}

function parseDriveEntries(html) {
  const files = [];
  const seen = new Set();
  const chunks = html.split('id="entry-');
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const idMatch = chunk.match(/^([a-zA-Z0-9_-]+)"/);
    const titleMatch = chunk.match(/<div class="flip-entry-title">([^<]+)<\/div>/);
    if (!idMatch || !titleMatch) continue;
    const id = idMatch[1];
    const name = decodeHtmlEntities(titleMatch[1]).trim();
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
  return files;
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
      if (env.ALLOWED_FOLDER_IDS) {
        const allowed = new Set(String(env.ALLOWED_FOLDER_IDS).split(',').map((s) => s.trim()).filter(Boolean));
        if (allowed.size && !allowed.has(folderId)) {
          return jsonResponse({ error: 'Folder not permitted' }, 403);
        }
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
        const files = parseDriveEntries(html);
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
        const baseHeaders = { 'User-Agent': 'Mozilla/5.0 (compatible; SoulCietyStageConsole/1.0)' };
        const reqHeaders = { ...baseHeaders };
        const range = request.headers.get('Range');
        if (range) reqHeaders['Range'] = range;

        let upstream = await fetch(dlUrl, {
          method: request.method,
          headers: reqHeaders,
          redirect: 'follow'
        });

        // Handle Google Drive virus-scan confirmation page for large files (>100MB)
        const ct = (upstream.headers.get('content-type') || '').toLowerCase();
        if ((upstream.ok || upstream.status === 206) && ct.includes('text/html')) {
          // Always fetch full confirmation page via GET without Range so HEAD/Range never miss uuid
          const confirmPageResp = (request.method === 'HEAD' || range)
            ? await fetch(dlUrl, { method: 'GET', headers: baseHeaders, redirect: 'follow' })
            : upstream;
          const html = await confirmPageResp.text();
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
          const safeStatus = (upstream.status >= 400 && upstream.status <= 599) ? upstream.status : 502;
          return jsonResponse({ error: `Drive download failed (${upstream.status})` }, safeStatus);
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
