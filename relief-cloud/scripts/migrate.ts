import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { neonDatabase } from '../worker/db';
if (!process.env.DATABASE_URL) throw new Error('Tetapkan DATABASE_URL dalam persekitaran sebelum menjalankan migrasi.');
const database = neonDatabase(process.env.DATABASE_URL);
const sql = await readFile(resolve('migrations/001_initial.sql'), 'utf8');
await database.transaction(async tx => {
  await tx.query(sql);
  if (process.env.SCHOOL_NAME) await tx.query('UPDATE school SET name=$1 WHERE id=1', [process.env.SCHOOL_NAME]);
});
console.log('Migrasi selesai.');
