// Local preview/development server for Reliance Dialysis Center Inc.
// Serves the static ES-module frontend and the same-origin /api/config endpoint.
// Production on Vercel uses api/config.js instead; this file is for local preview only.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processChatPayload, formatApiError } from './api/chat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = __dirname;

// Minimal .env loader for local development. Real environment variables win.
const envPath = path.join(root, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    const existing = process.env[key];
    if (existing && !existing.includes('YOUR_PROJECT_REF') && !existing.includes('REPLACE_ME')) continue;
    let value = rawValue.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[key] = value;
  }
}

const envPort = process.env.PORT && process.env.PORT !== process.env.NGINX_PORT ? process.env.PORT : '';
const port = Number(envPort || process.env.DEFAULT_APP_PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf'
};

const oauthRelayStore = new Map();

function pruneOauthRelayStore() {
  const cutoff = Date.now() - 2 * 60 * 1000;
  for (const [key, entry] of oauthRelayStore.entries()) {
    if (entry.createdAt < cutoff) oauthRelayStore.delete(key);
  }
}

function isValidRelayId(value) {
  return /^[a-zA-Z0-9_-]{16,80}$/.test(String(value || ''));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 32768) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Request payload too large.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.status = 400;
    throw err;
  }
}

function sendFile(res, filePath, req) {
  const ext = path.extname(filePath).toLowerCase();
  const type = mimeTypes[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  const isCode = ['.js', '.mjs', '.css'].includes(ext);
  res.writeHead(200, {
    'Content-Type': type,
    // Scripts and styles are revalidated on every load so edits show up without a stale cache.
    'Cache-Control': isHtml ? 'no-store' : isCode ? 'no-store' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  if (req.method === 'HEAD') return res.end();
  readFile(filePath).then((data) => res.end(data)).catch(() => {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Unable to read file.');
  });
}

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const normalized = path.posix.normalize(decoded);
  const candidate = path.join(root, normalized);
  if (!candidate.startsWith(root)) return null;

  try {
    const info = await stat(candidate);
    if (info.isFile()) return candidate;
    if (info.isDirectory()) {
      const index = path.join(candidate, 'index.html');
      try { await stat(index); return index; } catch { return null; }
    }
  } catch {
    // Try clean URL fallbacks below.
  }

  const withHtml = `${candidate}.html`;
  try { await stat(withHtml); return withHtml; } catch { /* ignore */ }
  const nestedIndex = path.join(candidate, 'index.html');
  try { await stat(nestedIndex); return nestedIndex; } catch { return null; }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname === '/api/config') {
      const supabaseUrl = process.env.SUPABASE_URL || '';
      const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
      const isPlaceholder = !supabaseUrl || !publishableKey || supabaseUrl.includes('YOUR_PROJECT_REF') || publishableKey.includes('REPLACE_ME');
      if (isPlaceholder) {
        return sendJson(res, 200, { supabaseUrl: '', publishableKey: '', demoMode: true });
      }
      return sendJson(res, 200, { supabaseUrl, publishableKey, demoMode: false });
    }

    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, service: 'reliance-dialysis-center' });

    if (pathname === '/api/chat') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
      try {
        const body = await readJsonBody(req);
        const result = await processChatPayload(body);
        return sendJson(res, 200, result);
      } catch (chatErr) {
        const formatted = formatApiError(chatErr);
        return sendJson(res, formatted.status, { error: formatted.message });
      }
    }

    if (pathname === '/api/oauth-result') {
      pruneOauthRelayStore();
      const relay = url.searchParams.get('relay') || '';
      if (!isValidRelayId(relay)) {
        return sendJson(res, 400, { found: false, error: 'Invalid relay token.' });
      }
      const entry = oauthRelayStore.get(relay);
      if (!entry) {
        return sendJson(res, 200, { found: false });
      }
      oauthRelayStore.delete(relay);
      return sendJson(res, 200, { found: true, search: entry.search, hash: entry.hash || '' });
    }

    if (pathname === '/api/oauth-callback' || pathname === '/api/oauth-callback/') {
      pruneOauthRelayStore();
      const relay = url.searchParams.get('relay') || '';
      if (isValidRelayId(relay)) {
        oauthRelayStore.set(relay, {
          search: url.search || '',
          hash: '',
          createdAt: Date.now()
        });
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Completing sign-in…</title></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#16243b;text-align:center;padding:24px">
  <div>
    <p style="font-weight:600;margin:0 0 8px">Completing Google sign-in for Reliance Dialysis Center Web…</p>
    <p style="color:#64748b;font-size:14px;margin:0">You can close this window if it does not close automatically.</p>
  </div>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search || '');
      var relay = params.get('relay') || '';
      var payload = {
        type: 'RELIANCE_OAUTH_CALLBACK',
        search: window.location.search || '',
        hash: window.location.hash || ''
      };
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(payload, window.location.origin);
        } catch (e) {
          window.opener.postMessage(payload, '*');
        }
        setTimeout(function () { window.close(); }, 150);
      } else if (relay) {
        setTimeout(function () { window.close(); }, 200);
      } else {
        window.location.replace('/public/auth.html' + payload.search + payload.hash);
      }
    })();
  </script>
</body>
</html>`);
    }

    if (pathname === '/') {
      res.writeHead(302, { Location: '/public/index.html' });
      return res.end();
    }

    const cleanRedirects = new Map([
      ['/public', '/public/index.html'],
      ['/patient', '/patient/index.html'],
      ['/staff', '/staff/index.html'],
      ['/super-admin', '/super-admin/index.html']
    ]);
    if (cleanRedirects.has(pathname)) {
      res.writeHead(302, { Location: cleanRedirects.get(pathname) });
      return res.end();
    }

    const filePath = await resolveFile(pathname);
    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('<!doctype html><title>Not found</title><h1>Not found</h1><p><a href="/public/index.html">Back to Reliance Dialysis Center</a></p>');
    }
    return sendFile(res, filePath, req);
  } catch (error) {
    return sendJson(res, 500, { error: 'Internal server error.' });
  }
});

server.listen(port, host, () => {
  console.log(`Reliance Dialysis Center local preview: http://${host}:${port}/public/index.html`);
});
