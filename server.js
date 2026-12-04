'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const SITE_DIR = path.resolve(__dirname, 'site');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Safely resolve a URL pathname inside SITE_DIR, returning null if it escapes.
 */
function safeResolve(pathname) {
  const normalized = path.posix.normalize(pathname);
  const relative = normalized.replace(/^\/+/, '');
  const resolved = path.resolve(SITE_DIR, relative);
  if (resolved !== SITE_DIR && !resolved.startsWith(SITE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Return file stats if path exists and is a regular file, otherwise null.
 */
async function statFile(filePath) {
  if (!filePath) return null;
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

/**
 * Resolve a request pathname to a static file or route index.
 */
async function resolveRoute(pathname) {
  const candidates = [];

  if (pathname === '/') {
    candidates.push(path.join(SITE_DIR, 'index.html'));
  } else {
    const exact = safeResolve(pathname);
    if (!exact) return { filePath: null, status: 403 };

    candidates.push(exact);
    if (!path.extname(pathname)) {
      candidates.push(path.join(exact, 'index.html'));
      candidates.push(`${exact}.html`);
    } else if (pathname.endsWith('/')) {
      candidates.push(path.join(exact, 'index.html'));
    }
  }

  for (const candidate of candidates) {
    const stat = await statFile(candidate);
    if (stat) {
      return { filePath: candidate, stat, status: 200 };
    }
  }

  // Fall back to Framer's exported 404 page if present.
  for (const notFoundPath of [
    path.join(SITE_DIR, '404', 'index.html'),
    path.join(SITE_DIR, '404.html'),
  ]) {
    const stat = await statFile(notFoundPath);
    if (stat) {
      return { filePath: notFoundPath, stat, status: 404 };
    }
  }

  return { filePath: null, status: 404 };
}

function sendFile(req, res, filePath, stat, statusCode) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl =
    ext === '.html' || ext === '.htm'
      ? 'no-cache'
      : 'public, max-age=31536000, immutable';

  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'Content-Type': 'text/plain; charset=utf-8',
      Allow: 'GET, HEAD',
    });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const resolved = await resolveRoute(pathname);
  if (!resolved.filePath) {
    res.writeHead(resolved.status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(resolved.status === 403 ? 'Forbidden' : 'Not Found');
    return;
  }

  sendFile(req, res, resolved.filePath, resolved.stat, resolved.status);
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`Static server listening on http://${displayHost}:${PORT} (bound to ${HOST}:${PORT})`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
