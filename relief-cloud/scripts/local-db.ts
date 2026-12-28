import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Database, SqlClient } from '../worker/db';
import { prepareImport } from '../shared/domain';

export async function localDatabase(path?: string, demo = false) {
  const pg = new PGlite(path);
  await pg.waitReady;
  for(const file of (await readdir('migrations')).filter(f=>f.endsWith('.sql')).sort())await pg.exec(await readFile(resolve('migrations',file), 'utf8'));
  const db: Database = {
    read: fn => fn(pg as SqlClient),
    transaction: fn => pg.transaction(tx => fn(tx as SqlClient))
  };
  if (demo && Number((await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM schedules')).rows[0].n) === 0) {
    const names = ['Aina','Farid','Hana','Iqbal','Jasmin','Kamal','Lina','Nadia','Rafiq','Sara','Syafiq','Yasmin'];
    const teachers = names.map((name, i) => ({ sourceId: `G${String(i + 1).padStart(3, '0')}`, name: `Cikgu ${name} (contoh)` }));
    const rows = teachers.flatMap((teacher, index) => [1,2,3,4,5].flatMap(day => [0,2,4].map(offset => {
      const period = ((index + offset) % 6) + 1, start = 450 + (period - 1) * 30;
      const clock = (n: number) => `${Math.floor(n / 60).toString().padStart(2,'0')}:${(n % 60).toString().padStart(2,'0')}`;
      return { guru_id: teacher.sourceId, nama_guru: teacher.name, hari_no: day, waktu: period, masa_mula: clock(start), masa_tamat: clock(start + 30), subjek_label: ['BM','BI','MAT','SN'][index % 4], kelas_label: `${index % 5 + 1} ${['AMANAH','BESTARI','CEKAL'][index % 3]}` };
    })));
    const prepared = prepareImport({ data: { teachers, rows }, label: 'Jadual contoh setempat', effectiveOn: '2000-01-01', mapping: {} }, [], 'demo-fixture');
    await db.transaction(async tx => {
      await tx.query("INSERT INTO schedules(id,label,effective_on,created_by) VALUES('demo',$1,'2000-01-01','demo@example.test')", [prepared.label]);
      for (const t of prepared.teachers) {
        await tx.query('INSERT INTO teachers(id,name) VALUES($1,$2)', [t.id,t.name]);
        await tx.query("INSERT INTO schedule_teachers(schedule_id,teacher_id,display_name) VALUES('demo',$1,$2)", [t.id,t.name]);
      }
      await tx.query(`INSERT INTO lessons(schedule_id,id,teacher_id,day,period,start_min,end_min,subject,class_label,room,block_id,page)
        SELECT 'demo',id,"teacherId",day,period,"start","end",subject,"classLabel",room,"blockId",page FROM jsonb_to_recordset($1::jsonb)
        AS x(id text,"teacherId" text,day integer,period integer,"start" integer,"end" integer,subject text,"classLabel" text,room text,"blockId" text,page text)`, [JSON.stringify(prepared.lessons)]);
    });
  }
  return { db, close: () => pg.close(), engine: pg };
}
