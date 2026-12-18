// Shopping Empire — servidor de produção (Render free + Neon Postgres).
// Serve o jogo buildado (dist/) e a API de save na nuvem por código de
// jogador. Sem DATABASE_URL usa memória (dev/testes) e avisa no /health.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 3000);
const MAX_SAVE_BYTES = 1024 * 1024;
const VERSION = '0.20.0';

let pool = null;
if (process.env.DATABASE_URL) {
  const { default: pg } = await import('pg');
  pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 3,
  });
  await pool.query(`CREATE TABLE IF NOT EXISTS cloud_saves (
    code_hash TEXT PRIMARY KEY,
    save JSONB NOT NULL,
    save_version INTEGER NOT NULL,
    client_updated_at BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
}
const memory = new Map();

const hashCode = (code) => createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function generateCode() {
  const bytes = randomBytes(12);
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}
const validCode = (code) => typeof code === 'string'
  && /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(code.trim());

async function getSave(codeHash) {
  if (!pool) return memory.get(codeHash) ?? null;
  const { rows } = await pool.query(
    'SELECT save, save_version, client_updated_at, updated_at FROM cloud_saves WHERE code_hash = $1',
    [codeHash],
  );
  if (!rows[0]) return null;
  return {
    save: rows[0].save,
    saveVersion: rows[0].save_version,
    clientUpdatedAt: Number(rows[0].client_updated_at),
    updatedAt: new Date(rows[0].updated_at).getTime(),
  };
}
async function putSave(codeHash, save, clientUpdatedAt) {
  const record = {
    save, saveVersion: save.version, clientUpdatedAt, updatedAt: Date.now(),
  };
  if (!pool) { memory.set(codeHash, record); return record; }
  const { rows } = await pool.query(
    `INSERT INTO cloud_saves (code_hash, save, save_version, client_updated_at, updated_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (code_hash) DO UPDATE SET save = EXCLUDED.save,
       save_version = EXCLUDED.save_version,
       client_updated_at = EXCLUDED.client_updated_at, updated_at = now()
     RETURNING updated_at`,
    [codeHash, JSON.stringify(save), save.version, clientUpdatedAt],
  );
  record.updatedAt = new Date(rows[0].updated_at).getTime();
  return record;
}
async function deleteSave(codeHash) {
  if (!pool) return memory.delete(codeHash);
  const { rowCount } = await pool.query('DELETE FROM cloud_saves WHERE code_hash = $1', [codeHash]);
  return rowCount > 0;
}

// Rate limit simples por IP (janela de 1 min).
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 90;
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(text);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_SAVE_BYTES + 65536) { reject(new Error('too-large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};
async function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? 'index.html' : pathname.slice(1);
  rel = normalize(rel);
  if (rel.startsWith('..')) { res.writeHead(403); res.end(); return; }
  let file = join(DIST, rel);
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(DIST, 'index.html'); // SPA fallback
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=86400',
    });
    res.end(data);
  } catch {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Shopping Empire: build não encontrado.');
  }
}

export function createAppServer() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    try {
      if (pathname === '/health') {
        let db = pool ? 'postgres' : 'memory';
        if (pool) {
          try { await pool.query('SELECT 1'); } catch { db = 'postgres-error'; }
        }
        sendJson(res, db === 'postgres-error' ? 503 : 200, {
          ok: db !== 'postgres-error', service: 'shopping-empire', version: VERSION, db,
        });
        return;
      }
      if (pathname.startsWith('/api/cloud/')) {
        const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || '?';
        if (rateLimited(ip)) { sendJson(res, 429, { error: 'Muitas requisições. Tente em 1 minuto.' }); return; }

        if (pathname === '/api/cloud/register' && req.method === 'POST') {
          const code = generateCode();
          sendJson(res, 201, { code });
          return;
        }
        const code = req.headers['x-player-code'];
        if (!validCode(code)) { sendJson(res, 400, { error: 'Código de jogador inválido.' }); return; }
        const codeHash = hashCode(code);

        if (pathname === '/api/cloud/save' && req.method === 'GET') {
          const record = await getSave(codeHash);
          if (!record) { sendJson(res, 404, { error: 'Nenhum save na nuvem para este código.' }); return; }
          sendJson(res, 200, record);
          return;
        }
        if (pathname === '/api/cloud/save' && req.method === 'PUT') {
          let body;
          try { body = JSON.parse(await readBody(req)); } catch {
            sendJson(res, 400, { error: 'Corpo inválido ou save grande demais.' }); return;
          }
          const save = body?.save;
          const clientUpdatedAt = Number(body?.clientUpdatedAt);
          if (!save || typeof save !== 'object' || !Number.isInteger(save.version)
            || save.version < 1 || save.version > 100
            || !Number.isFinite(clientUpdatedAt) || clientUpdatedAt <= 0) {
            sendJson(res, 400, { error: 'Save inválido (versão ou data).' }); return;
          }
          if (JSON.stringify(save).length > MAX_SAVE_BYTES) {
            sendJson(res, 413, { error: 'Save grande demais (máx. 1 MB).' }); return;
          }
          const record = await putSave(codeHash, save, clientUpdatedAt);
          sendJson(res, 200, { ok: true, updatedAt: record.updatedAt, saveVersion: record.saveVersion });
          return;
        }
        if (pathname === '/api/cloud/save' && req.method === 'DELETE') {
          const removed = await deleteSave(codeHash);
          sendJson(res, 200, { ok: true, removed });
          return;
        }
        sendJson(res, 404, { error: 'Rota não encontrada.' });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405); res.end(); return;
      }
      await serveStatic(req, res, pathname);
    } catch (error) {
      console.error('erro:', error.message);
      if (!res.headersSent) sendJson(res, 500, { error: 'Erro interno do servidor.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createAppServer().listen(PORT, () => {
    console.log(`Shopping Empire ${VERSION} ouvindo na porta ${PORT} (banco: ${pool ? 'Neon Postgres' : 'memória — sem DATABASE_URL'})`);
  });
}
