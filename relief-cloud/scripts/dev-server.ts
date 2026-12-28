import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { localDatabase } from './local-db';
import { handle } from '../worker/index';

await mkdir('.local', { recursive: true });
const database = await localDatabase('.local/postgres', true);
const env = { LOCAL_DEVELOPMENT: 'true', SCHOOL_NAME: 'SMK Taman Desa 2 · Mod Setempat', ADMIN_EMAILS:'admin@example.test', ALLOWED_EMAILS:'admin@example.test,ajk1@example.test,ajk2@example.test' };
const server = createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(incoming.headers)) if (value) headers.set(key, Array.isArray(value) ? value.join(',') : value);
    const chunks: Buffer[] = []; let size = 0;
    for await (const part of incoming) { const chunk = Buffer.from(part); size += chunk.length; if (size > 6 * 1024 * 1024) { outgoing.writeHead(413).end('Fail terlalu besar'); return; } chunks.push(chunk); }
    const origin = headers.get('Origin');
    const base = origin && ['http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8787'].includes(origin) ? origin : 'http://127.0.0.1:8787';
    const request = new Request(new URL(incoming.url ?? '/', base), { method: incoming.method, headers, body: ['GET','HEAD'].includes(incoming.method ?? 'GET') ? undefined : Buffer.concat(chunks) });
    const response = await handle(request, env, database.db);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) { console.error(error); outgoing.writeHead(500).end('Ralat pelayan setempat'); }
});
server.listen(8787, '127.0.0.1', () => console.log('API setempat sedia di http://127.0.0.1:8787 — data contoh sahaja.'));
process.on('SIGINT', () => { server.close(); void database.close().then(() => process.exit(0)); });
