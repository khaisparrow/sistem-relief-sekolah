import { AppError, assert, availability, candidateReasons, dateValue, dayView, prepareAbsences, prepareAssignments, prepareImport, revision, sameSchedule, suggest, text, today } from '../shared/domain';
import type { AbsenceInput, Choice, Context, Identity, ImportRequest, PreparedImport, Teacher } from '../shared/model';
import { context, type Database, type SqlClient } from './db';

export const hash = async (value: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))))].map(b => b.toString(16).padStart(2, '0')).join('');
interface Mutation { date: string; key: string; scheduleId?: string; revision?: string; entries?: AbsenceInput[] | Choice[]; id?: string; confirmed?: boolean; count?: number }
export class ReliefService {
  constructor(private db: Database, private schoolName?: string) {}
  private async load(tx: SqlClient, date: string) { const c = await context(tx, date); if (this.schoolName) c.schoolName = this.schoolName; return c; }
  day(date: string) { return this.db.read(async tx => dayView(await this.load(tx, dateValue(date)))); }
  async revision(date: string) {
    return this.db.read(async tx => {
      dateValue(date);
      const result = await tx.query<{ school: string; day: string; schedule: string }>(`SELECT s.revision::text AS school,
        COALESCE((SELECT revision FROM daily_revisions WHERE date=$1::date),0)::text AS day,
        COALESCE((SELECT id FROM schedules WHERE effective_on<=$1::date ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1),'none') AS schedule FROM school s WHERE id=1`, [date]);
      assert(result.rows[0], 'Jalankan migrasi pangkalan data.', 503);
      const r = result.rows[0]; return { revision: `${r.school}:${r.day}:${r.schedule}` };
    });
  }
  propose(date: string) { return this.db.read(async tx => suggest(await this.load(tx, dateValue(date)))); }
  candidates(date: string, lessonId: string) {
    return this.db.read(async tx => {
      const c = await this.load(tx, dateValue(date)), task = dayView(c).tasks.find(t => t.id === lessonId);
      assert(task, 'Waktu tidak ditemui.', 404);
      const index=availability(c);
      return { revision: revision(c), candidates: c.teachers.map(t => ({ ...t, reasons: candidateReasons(c, task, t.id, task.assignment?.id,index), count: index.assignments.get(t.id)?.length??0 }))
        .sort((a, b) => a.reasons.length - b.reasons.length || a.count - b.count || a.name.localeCompare(b.name)) };
    });
  }
  async mutate(operation: string, raw: Mutation, identity: Identity) {
    const date = dateValue(raw.date), key = text(raw.key, 80);
    assert(/^[a-f\d-]{36}$/.test(key), 'ID permintaan tidak sah.');
    const fingerprint = await hash(raw);
    return this.db.transaction(async tx => {
      // Serialise short writes, then validate against the latest committed timetable and day.
      await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
      const receipt = await tx.query<{ actor: string; operation: string; payload_hash: string }>('SELECT actor,operation,payload_hash FROM mutation_receipts WHERE key=$1', [key]);
      if (receipt.rows[0]) {
        const r = receipt.rows[0];
        assert(r.actor === identity.email && r.operation === operation && r.payload_hash === fingerprint, 'ID permintaan telah digunakan untuk kandungan lain.', 409);
        return { day: dayView(await this.load(tx, date)), replay: true };
      }
      const c = await this.load(tx, date);
      if (operation !== 'reset') sameSchedule(c, raw.scheduleId);
      let affected = 0;
      if (operation === 'absences') {
        const rows = prepareAbsences(c, raw.entries as AbsenceInput[], identity.email);
        await tx.query(`INSERT INTO absences(id,date,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by)
          SELECT id,$2::date,"teacherId","teacherName","start","end",reason,'AKTIF',$3,$3 FROM jsonb_to_recordset($1::jsonb)
          AS x(id text,"teacherId" text,"teacherName" text,"start" integer,"end" integer,reason text)`, [JSON.stringify(rows), date, identity.email]);
        affected = rows.length;
      } else if (operation === 'assignments' || operation === 'assignment-change') {
        assert(raw.confirmed, 'Sahkan pilihan guru ganti.');
        const replace = operation === 'assignment-change';
        if (replace) assert(raw.revision === revision(c), 'Data berubah. Semak penetapan semula.', 409);
        const rows = prepareAssignments(c, raw.entries as Choice[], identity.email, replace);
        if (replace) await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$3,updated_at=now() WHERE date=$1::date AND lesson_id=$2 AND status='AKTIF'`, [date, rows[0].lessonId, identity.email]);
        await tx.query(`INSERT INTO assignments(id,date,schedule_id,lesson_id,original_id,original_name,teacher_id,teacher_name,note,created_by,updated_by)
          SELECT id,$2::date,"scheduleId","lessonId","originalId",original,"teacherId","teacherName",note,$3,$3 FROM jsonb_to_recordset($1::jsonb)
          AS x(id text,"scheduleId" text,"lessonId" text,"originalId" text,original text,"teacherId" text,"teacherName" text,note text)`, [JSON.stringify(rows), date, identity.email]);
        affected = rows.length;
      } else if (operation === 'reset') {
        assert(raw.confirmed && raw.revision === revision(c), 'Data berubah atau reset belum disahkan. Muat semula.', 409);
        affected = c.assignments.filter(a => a.status === 'AKTIF').length;
        assert(raw.count === affected, 'Bilangan penetapan berubah. Semak semula.', 409);
        await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE date=$1::date AND status='AKTIF'`, [date, identity.email]);
      } else if (operation === 'absence-cancel') {
        assert(raw.revision === revision(c), 'Data berubah. Muat semula sebelum membatalkan.', 409);
        const absence = c.absences.find(a => a.id === raw.id && a.status === 'AKTIF');
        assert(absence, 'Ketidakhadiran sudah dibatalkan atau tidak ditemui.', 409);
        await tx.query(`UPDATE absences SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1`, [absence.id, identity.email]);
        await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$3,updated_at=now() WHERE date=$1::date AND original_id=$2 AND status='AKTIF'`, [date, absence.teacherId, identity.email]);
        affected = 1;
      } else if (operation === 'assignment-cancel') {
        assert(raw.revision === revision(c), 'Data berubah. Muat semula sebelum membatalkan.', 409);
        const assignment = c.assignments.find(a => a.id === raw.id && a.status === 'AKTIF');
        assert(assignment, 'Penetapan tidak ditemui.', 409);
        await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1`, [assignment.id, identity.email]);
        affected = 1;
      } else throw new AppError('Operasi tidak ditemui.', 404);
      await tx.query('INSERT INTO daily_revisions(date,revision) VALUES($1::date,1) ON CONFLICT(date) DO UPDATE SET revision=daily_revisions.revision+1', [date]);
      await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,$3,$4::date,$5::jsonb)', [crypto.randomUUID(), identity.email, operation, date, JSON.stringify({ affected, requestId: key })]);
      await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,$3,$4,$5::date)', [key, identity.email, operation, fingerprint, date]);
      return { day: dayView(await this.load(tx, date)), affected };
    });
  }
  importInfo() {
    return this.db.read(async tx => {
      const registry = await tx.query<Teacher>('SELECT id,name,active FROM teachers ORDER BY name');
      const schedules = await tx.query('SELECT id,label,effective_on::text AS "effectiveOn",imported_at AS "importedAt",created_by AS "createdBy" FROM schedules ORDER BY effective_on DESC,imported_at DESC,id DESC');
      return { teachers: registry.rows, schedules: schedules.rows, today: today() };
    });
  }
  private async importPlan(tx: SqlClient, request: ImportRequest) {
    const registry = (await tx.query<Teacher>('SELECT id,name,active FROM teachers ORDER BY id')).rows;
    const seed = await hash(request), prepared = prepareImport(request, registry, seed);
    const latest = (await tx.query<{ effective: string }>('SELECT effective_on::text AS effective FROM schedules ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1')).rows[0];
    assert(prepared.effectiveOn >= today() && (!latest || prepared.effectiveOn >= latest.effective), 'Tarikh kuat kuasa mesti hari ini atau selepasnya dan tidak mendahului import terakhir.');
    const affectedDates = (await tx.query<{ date: string }>(`SELECT DISTINCT date::text FROM assignments WHERE date >= $1::date AND status='AKTIF' ORDER BY date`, [prepared.effectiveOn])).rows;
    const cancelled: { id: string; date: string; reason: string }[] = [], retained: string[] = [];
    const key = (l: Context['lessons'][number]) => JSON.stringify([l.teacherId,l.day,l.period,l.start,l.end,l.subject,l.classLabel,l.room]);
    for (const { date } of affectedDates) {
      const old = await this.load(tx, date);
      const proposed = { ...old, teachers: prepared.teachers, lessons: prepared.lessons };
      const preliminary = old.assignments.filter(a => a.status === 'AKTIF').filter(a => {
        const previous = old.lessons.find(l => l.id === a.lessonId), next = prepared.lessons.find(l => l.id === a.lessonId);
        const absent = next && old.absences.some(x => x.status === 'AKTIF' && x.teacherId === next.teacherId && x.start < next.end && next.start < x.end);
        if (!previous || !next || key(previous) !== key(next) || !absent) { cancelled.push({ id: a.id, date, reason: 'Kelas/masa berubah atau ketidakhadiran tidak lagi sepadan.' }); return false; }
        return true;
      });
      proposed.assignments = preliminary;
      const index=availability(proposed);
      for (const a of preliminary) {
        const reasons = candidateReasons(proposed, index.byId.get(a.lessonId)!, a.teacherId, a.id,index);
        if (reasons.length) cancelled.push({ id: a.id, date, reason: reasons.join(' ') }); else retained.push(a.id);
      }
    }
    const epoch = (await tx.query<{ revision: string }>('SELECT revision::text FROM school WHERE id=1')).rows[0].revision;
    const token = await hash({ request, epoch, cancelled: [...cancelled].sort((a,b)=>a.id.localeCompare(b.id)), retained: [...retained].sort() });
    return { prepared, cancelled, retained, token };
  }
  previewImport(request: ImportRequest) {
    return this.db.transaction(async tx => {
      await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
      const p = await this.importPlan(tx, request);
      return { token: p.token, teachers: p.prepared.teachers.length, lessons: p.prepared.lessons.length, newTeachers: p.prepared.newTeachers, matched: p.prepared.matched,
        inactive: p.prepared.inactive, cancelled: p.cancelled, retained: p.retained.length };
    });
  }
  commitImport(request: ImportRequest, token: string, key: string, identity: Identity) {
    assert(identity.role === 'admin', 'Import jadual hanya untuk pentadbir.', 403);
    assert(/^[a-f\d-]{36}$/.test(key), 'ID permintaan tidak sah.');
    return this.db.transaction(async tx => {
      await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
      const fingerprint = await hash({ request, token });
      const receipt = (await tx.query<{ actor: string; payload_hash: string }>("SELECT actor,payload_hash FROM mutation_receipts WHERE key=$1 AND operation='import'", [key])).rows[0];
      if (receipt) { assert(receipt.actor === identity.email && receipt.payload_hash === fingerprint, 'ID permintaan sudah digunakan.', 409); return { ok: true, replay: true }; }
      const plan = await this.importPlan(tx, request);
      assert(plan.token === token, 'Pratonton import berubah. Semak fail dan padanan sekali lagi.', 409);
      const p: PreparedImport = plan.prepared, id = crypto.randomUUID();
      await tx.query('UPDATE teachers SET active=false');
      await tx.query(`INSERT INTO teachers(id,name,active) SELECT id,name,true FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,active=true`, [JSON.stringify(p.teachers)]);
      await tx.query('INSERT INTO schedules(id,label,effective_on,created_by) VALUES($1,$2,$3::date,$4)', [id, p.label, p.effectiveOn, identity.email]);
      await tx.query(`INSERT INTO schedule_teachers(schedule_id,teacher_id,display_name) SELECT $1,id,name FROM jsonb_to_recordset($2::jsonb) AS x(id text,name text)`, [id, JSON.stringify(p.teachers)]);
      await tx.query(`INSERT INTO lessons(schedule_id,id,teacher_id,day,period,start_min,end_min,subject,class_label,room,block_id,page)
        SELECT $1,id,"teacherId",day,period,"start","end",subject,"classLabel",room,"blockId",page FROM jsonb_to_recordset($2::jsonb)
        AS x(id text,"teacherId" text,day integer,period integer,"start" integer,"end" integer,subject text,"classLabel" text,room text,"blockId" text,page text)`, [id, JSON.stringify(p.lessons)]);
      if (plan.cancelled.length) await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=ANY($1::text[])`, [plan.cancelled.map(x => x.id), identity.email]);
      await tx.query('UPDATE school SET revision=revision+1 WHERE id=1');
      await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,\'import\',$3::date,$4::jsonb)', [crypto.randomUUID(), identity.email, p.effectiveOn, JSON.stringify({ scheduleId: id, teachers: p.teachers.length, lessons: p.lessons.length, cancelled: plan.cancelled.length })]);
      await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,\'import\',$3,$4::date)', [key, identity.email, fingerprint, p.effectiveOn]);
      return { ok: true, scheduleId: id, teachers: p.teachers.length, lessons: p.lessons.length, cancelled: plan.cancelled.length, retained: plan.retained.length };
    });
  }
}
