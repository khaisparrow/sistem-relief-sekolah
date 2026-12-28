import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { neonDatabase } from '../worker/db';
if (!process.env.DATABASE_URL) throw new Error('Tetapkan DATABASE_URL dalam persekitaran sebelum menjalankan migrasi.');
const database = neonDatabase(process.env.DATABASE_URL);
const statements=await Promise.all((await readdir('migrations')).filter(f=>f.endsWith('.sql')).sort().map(f=>readFile(resolve('migrations',f),'utf8')));
await database.transaction(async tx => {
  for(const sql of statements)await tx.query(sql);
  if (process.env.SCHOOL_NAME) await tx.query('UPDATE school SET name=$1 WHERE id=1', [process.env.SCHOOL_NAME]);
});
console.log('Migrasi selesai.');
