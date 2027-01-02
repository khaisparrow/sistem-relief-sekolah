import {activeSupplement,materialiseSupplement,supplementLessons,supplementForImport} from './supplementary-data';
import { AppError, assert, availability, candidateReasons, dateValue, dayView, partnerFor, prepareAbsences, prepareAssignments, prepareImport, revision, sameSchedule, suggest, overlaps, text, today } from '../shared/domain';
import type { AbsenceInput, Choice, Context, Identity, ImportRequest, PreparedImport, Teacher } from '../shared/model';
import { context, type Database, type SqlClient } from './db';

export const hash = async (value: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))))].map(b => b.toString(16).padStart(2, '0')).join('');
interface Mutation { date: string; key: string; scheduleId?: string; revision?: string; entries?: AbsenceInput[] | Choice[]; id?: string; confirmed?: boolean; count?: number }
export class ReliefService {
  constructor(private db: Database, private schoolName?: string,private sessionId='pagi') {}
  private async load(tx: SqlClient, date: string) { const c = await context(tx, date,this.sessionId); if (this.schoolName) c.schoolName = this.schoolName; return c; }
  day(date: string) { return this.db.read(async tx => dayView(await this.load(tx, dateValue(date)))); }
  async revision(date: string) {
    return this.db.read(async tx => {
      dateValue(date);
      const result = await tx.query<{ school: string; day: string; schedule: string }>(`SELECT s.revision::text AS school,
        COALESCE((SELECT revision FROM daily_revisions WHERE date=$1::date),0)::text AS day,
        COALESCE((SELECT id FROM schedules WHERE NOT is_supplementary AND effective_on<=$1::date AND session_id=$2 ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1),'none') AS schedule FROM school s WHERE id=1`, [date,this.sessionId]);
      assert(result.rows[0], 'Jalankan migrasi pangkalan data.', 503);
      const r = result.rows[0]; return { revision: `${r.school}:${r.day}:${r.schedule}` };
    });
  }
  propose(date:string,ids?:unknown){assert(ids===undefined||(Array.isArray(ids)&&ids.length<=1000&&ids.every(id=>typeof id==='string'&&id.length<=100)),'Senarai waktu tidak sah.');return this.db.read(async tx=>suggest(await this.load(tx,dateValue(date)),ids as string[]|undefined));}
  candidates(date: string, lessonId: string,allowPK=false) {
    return this.db.read(async tx => {
      const c = await this.load(tx, dateValue(date)), task = dayView(c).tasks.find(t => t.id === lessonId);
      assert(task, 'Waktu tidak ditemui.', 404);
      const index=availability(c);
      return { revision: revision(c), candidates: c.teachers.map(t => ({ ...t, partner:!!partnerFor(c,task,t.id), reasons: candidateReasons(c, task, t.id, task.assignment?.id,index,allowPK), count: index.assignments.get(t.id)?.length??0,teaching:index.lessons.get(t.id)?.length??0 }))
        .sort((a, b) => a.reasons.length - b.reasons.length || Number(b.partner)-Number(a.partner)|| a.count - b.count || a.name.localeCompare(b.name)) };
    });
  }
  async mutate(operation: string, raw: Mutation, identity: Identity):Promise<{day:ReturnType<typeof dayView>;affected?:number;replay?:boolean;batchId?:string;createdAssignmentIds?:string[]}> {
    const date = dateValue(raw.date), key = text(raw.key, 80);
    assert(/^[a-f\d-]{36}$/.test(key), 'ID permintaan tidak sah.');
    const fingerprint = await hash({session:this.sessionId,raw});
    return this.db.transaction(async tx => {
      // Serialise short writes, then validate against the latest committed timetable and day.
      await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
      const receipt = await tx.query<{ actor: string; operation: string; payload_hash: string;result_json:{batchId?:string;createdAssignmentIds?:string[]} }>('SELECT actor,operation,payload_hash,result_json FROM mutation_receipts WHERE key=$1', [key]);
      if (receipt.rows[0]) {
        const r = receipt.rows[0];
        assert(r.actor === identity.email && r.operation === operation && r.payload_hash === fingerprint, 'ID permintaan telah digunakan untuk kandungan lain.', 409);
        return { day: dayView(await this.load(tx, date)),...r.result_json, replay: true };
      }
      const c = await this.load(tx, date);
      if (operation !== 'reset') sameSchedule(c, raw.scheduleId);
      let affected = 0;let createdAssignmentIds:string[]=[];let auditDetails:Record<string,unknown>={};
      if (operation === 'absences') {
        const rows = prepareAbsences(c, raw.entries as AbsenceInput[], identity.email);
        await tx.query(`INSERT INTO session_absences(id,date,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,session_id)
          SELECT id,$2::date,"teacherId","teacherName","start","end",reason,'AKTIF',$3,$3,$4 FROM jsonb_to_recordset($1::jsonb)
          AS x(id text,"teacherId" text,"teacherName" text,"start" integer,"end" integer,reason text)`, [JSON.stringify(rows), date, identity.email,this.sessionId]);
        affected = rows.length;
      } else if (operation === 'assignments' || operation === 'assignment-change') {
        assert(raw.confirmed, 'Sahkan pilihan guru ganti.');
        const replace = operation === 'assignment-change';
        if (replace) assert(raw.revision === revision(c), 'Data berubah. Semak penetapan semula.', 409);
        const rows = prepareAssignments(c, raw.entries as Choice[], identity.email, replace,identity.role==='admin');
        if (replace) await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$3,updated_at=now() WHERE date=$1::date AND lesson_id=$2 AND status='AKTIF'`, [date, rows[0].lessonId, identity.email]);
        await tx.query(`INSERT INTO assignments(id,date,schedule_id,lesson_id,original_id,original_name,teacher_id,teacher_name,note,created_by,updated_by,session_id,pk_override,batch_id,covered_lesson_ids)
          SELECT id,$2::date,"scheduleId","lessonId","originalId",original,"teacherId","teacherName",note,$3,$3,$4,COALESCE("pkOverride",''),$5,"coveredLessonIds" FROM jsonb_to_recordset($1::jsonb)
          AS x(id text,"scheduleId" text,"lessonId" text,"originalId" text,original text,"teacherId" text,"teacherName" text,note text,"pkOverride" text,"coveredLessonIds" text[])`, [JSON.stringify(rows), date, identity.email,this.sessionId,key]);
        affected = rows.length;createdAssignmentIds=rows.map(r=>r.id);
      } else if (operation === 'reset') {
        assert(raw.confirmed && raw.revision === revision(c), 'Data berubah atau reset belum disahkan. Muat semula.', 409);
        affected = c.assignments.filter(a => a.status === 'AKTIF').length;
        assert(raw.count === affected, 'Bilangan penetapan berubah. Semak semula.', 409);
        await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE date=$1::date AND session_id=$3 AND status='AKTIF'`, [date, identity.email,this.sessionId]);
      } else if (operation === 'absence-cancel') {
        assert(raw.revision === revision(c), 'Data berubah. Muat semula sebelum membatalkan.', 409);
        const absence = c.absences.find(a => a.id === raw.id && a.status === 'AKTIF');
        assert(absence, 'Ketidakhadiran sudah dibatalkan atau tidak ditemui.', 409);
        await tx.query(`UPDATE session_absences SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1`, [absence.id, identity.email]);
        const tasks=dayView(c).tasks,remainingAbsences=c.absences.filter(a=>a.id!==absence.id&&a.status==='AKTIF');
        const cancelled:string[]=[],retained:string[]=[];
        for(const assignment of c.assignments.filter(a=>a.status==='AKTIF')){
          const task=tasks.find(t=>t.assignment?.id===assignment.id);
          if(assignment.originalId!==absence.teacherId&&!task?.teacherIds?.includes(absence.teacherId))continue;
          const remaining=(task?.coveredLessonIds||[assignment.lessonId]).map(id=>c.lessons.find(l=>l.id===id)).filter((l):l is Context['lessons'][number]=>!!l&&remainingAbsences.some(a=>a.teacherId===l.teacherId&&overlaps(a.start,a.end,l.start,l.end))).sort((a,b)=>a.id.localeCompare(b.id));
          const target=remaining.find(l=>!c.assignments.some(a=>a.status==='AKTIF'&&a.id!==assignment.id&&a.lessonId===l.id));
          if(target){
            const original=c.teachers.find(t=>t.id===target.teacherId)?.name||target.teacherId;
            await tx.query(`UPDATE assignments SET schedule_id=$2,lesson_id=$3,original_id=$4,original_name=$5,covered_lesson_ids=$6::text[],updated_by=$7,updated_at=now() WHERE id=$1`,[assignment.id,target.sourceScheduleId||c.schedule!.id,target.id,target.teacherId,original,remaining.map(l=>l.id),identity.email]);
            retained.push(assignment.id);
          }else{
            await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1`,[assignment.id,identity.email]);cancelled.push(assignment.id);
          }
        }
        auditDetails={absenceId:absence.id,teacherId:absence.teacherId,cancelledAssignmentIds:cancelled,retainedSharedAssignmentIds:retained};
        affected = 1;
      } else if (operation === 'assignment-cancel') {
        assert(raw.revision === revision(c), 'Data berubah. Muat semula sebelum membatalkan.', 409);
        const assignment = c.assignments.find(a => a.id === raw.id && a.status === 'AKTIF');
        assert(assignment, 'Penetapan tidak ditemui.', 409);
        await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1`, [assignment.id, identity.email]);
        affected = 1;
      } else throw new AppError('Operasi tidak ditemui.', 404);
      await tx.query('INSERT INTO daily_revisions(date,revision) VALUES($1::date,1) ON CONFLICT(date) DO UPDATE SET revision=daily_revisions.revision+1', [date]);
      await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,$3,$4::date,$5::jsonb)', [crypto.randomUUID(), identity.email, operation, date, JSON.stringify({ affected,session:this.sessionId, requestId: key,...auditDetails })]);
      const result=createdAssignmentIds.length?{batchId:key,createdAssignmentIds}:{};
      await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date,result_json) VALUES($1,$2,$3,$4,$5::date,$6::jsonb)', [key, identity.email, operation, fingerprint, date,JSON.stringify(result)]);
      return { day: dayView(await this.load(tx, date)), affected,...result };
    });
  }
  importInfo() {
    return this.db.read(async tx => {
      const registry = await tx.query<Teacher>('SELECT id,name,active FROM teachers ORDER BY name');
      const schedules = await tx.query('SELECT id,label,effective_on::text AS "effectiveOn",imported_at AS "importedAt",created_by AS "createdBy" FROM schedules WHERE NOT is_supplementary AND session_id=$1 ORDER BY effective_on DESC,imported_at DESC,id DESC',[this.sessionId]);
      return { teachers: registry.rows, schedules: schedules.rows, today: today() };
    });
  }
  private async importPlan(tx: SqlClient, request: ImportRequest) {
    const registry = (await tx.query<Teacher>('SELECT id,name,active FROM teachers ORDER BY id')).rows;
    const scoped={...request,sessionId:this.sessionId};
    const seed = await hash(scoped), prepared = prepareImport(scoped, registry, seed);
    const current=await this.load(tx,prepared.effectiveOn);
    const additions=await supplementForImport(tx,prepared.effectiveOn,this.sessionId);
    for(const e of additions){
      assert(prepared.teachers.some(t=>t.id===e.teacherId),'Ada guru dengan jadual tambahan yang tiada dalam CSV baharu. Tamatkan atau buang entri tambahan dahulu.');
      assert(!prepared.lessons.some(l=>l.teacherId===e.teacherId&&l.day===e.day&&overlaps(l.start,l.end,e.start,e.end)),'Jadual induk baharu bertindih dengan jadual tambahan. Semak entri tambahan dahulu.');
    }

    for(const t of prepared.teachers){const old=current.teachers.find(x=>x.id===t.id);if(old)Object.assign(t,{role:old.role,roleConfirmed:old.roleConfirmed});}
    const other=(await tx.query<{teacher_id:string}>(`SELECT st.teacher_id FROM schedule_teachers st JOIN (SELECT DISTINCT ON(session_id) id FROM schedules WHERE NOT is_supplementary AND session_id<>$1 ORDER BY session_id,effective_on DESC,imported_at DESC,id DESC) s ON s.id=st.schedule_id`,[this.sessionId])).rows;
    const manual=(await tx.query<{teacher_id:string}>(`SELECT e.teacher_id FROM extra_teacher_versions e WHERE e.effective_on=(SELECT max(v.effective_on) FROM extra_teacher_versions v WHERE v.teacher_id=e.teacher_id AND v.effective_on<=$1::date) AND e.enabled AND e.active_until>=$1::date`,[prepared.effectiveOn])).rows;
    prepared.inactive=prepared.inactive.filter(t=>!manual.some(e=>e.teacher_id===t.id));
    prepared.inactive=prepared.inactive.filter(t=>!other.some(o=>o.teacher_id===t.id));
    const cross=(await tx.query<{teacher_id:string;day:number;start_min:number;end_min:number}>(`SELECT l.teacher_id,l.day,l.start_min,l.end_min FROM lessons l JOIN schedules s ON s.id=l.schedule_id WHERE l.supplementary_entry_id IS NULL AND s.session_id<>$1 AND (s.effective_on>=$2::date OR s.id IN(SELECT DISTINCT ON(session_id) id FROM schedules WHERE NOT is_supplementary AND session_id<>$1 AND effective_on<=$2::date ORDER BY session_id,effective_on DESC,imported_at DESC,id DESC))`,[this.sessionId,prepared.effectiveOn])).rows;
    const otherExtra=await supplementForImport(tx,prepared.effectiveOn,this.sessionId==='pagi'?'petang':'pagi');
    for(const e of otherExtra)assert(!prepared.lessons.some(l=>l.teacherId===e.teacherId&&l.day===e.day&&overlaps(l.start,l.end,e.start,e.end)),'Jadual induk bertindih dengan pengajaran tambahan sesi lain.');
    for(const l of prepared.lessons)assert(!cross.some(o=>o.teacher_id===l.teacherId&&o.day===l.day&&o.start_min<l.end&&l.start<o.end_min),`Jadual ${prepared.teachers.find(t=>t.id===l.teacherId)?.name} bertindih dengan sesi lain.`);
    const latest = (await tx.query<{ effective: string }>('SELECT effective_on::text AS effective FROM schedules WHERE NOT is_supplementary AND session_id=$1 ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1',[this.sessionId])).rows[0];
    assert(prepared.effectiveOn >= today() && (!latest || prepared.effectiveOn >= latest.effective), 'Tarikh kuat kuasa mesti hari ini atau selepasnya dan tidak mendahului import terakhir.');
    const affectedDates = (await tx.query<{ date: string }>(`SELECT DISTINCT date::text FROM assignments WHERE date >= $1::date AND session_id=$2 AND status='AKTIF' ORDER BY date`, [prepared.effectiveOn,this.sessionId])).rows;
    const cancelled: { id: string; date: string; reason: string }[] = [], retained: string[] = [];
    const key = (l: Context['lessons'][number]) => JSON.stringify([l.teacherId,l.day,l.period,l.start,l.end,l.subject,l.classLabel,l.room]);
    for (const { date } of affectedDates) {
      const old = await this.load(tx, date);
      const extras=supplementLessons(await activeSupplement(tx,date,this.sessionId),this.sessionId as 'pagi'|'petang');
      const nextLessons=[...prepared.lessons.map(l=>({...l,sessionId:this.sessionId as 'pagi'|'petang'})),...extras];

      const proposed = { ...old,teachers:[...prepared.teachers.map(t=>({...t,role:old.teachers.find(x=>x.id===t.id)?.role||t.role})),...old.teachers.filter(t=>t.extra&&!prepared.teachers.some(n=>n.id===t.id))],lessons:nextLessons,allLessons:[...(old.allLessons||old.lessons).filter(l=>(l.sessionId||'pagi')!==this.sessionId),...nextLessons] };
      const preliminary = old.assignments.filter(a => a.status === 'AKTIF').filter(a => {
        const previous = old.lessons.find(l => l.id === a.lessonId), next = nextLessons.find(l => l.id === a.lessonId);
        const absent = next && old.absences.some(x => x.status === 'AKTIF' && x.teacherId === next.teacherId && x.start < next.end && next.start < x.end);
        if (!previous || !next || key(previous) !== key(next) || !absent) { cancelled.push({ id: a.id, date, reason: 'Kelas/masa berubah atau ketidakhadiran tidak lagi sepadan.' }); return false; }
        return true;
      });
      proposed.assignments = preliminary;proposed.allAssignments=[...(old.allAssignments||old.assignments).filter(a=>(a.sessionId||'pagi')!==this.sessionId),...preliminary];
      const index=availability(proposed);
      for (const a of preliminary) {
        const reasons = candidateReasons(proposed, index.byId.get(a.lessonId)!, a.teacherId, a.id,index,!!a.pkOverride);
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
      const fingerprint = await hash({ session:this.sessionId,request, token });
      const receipt = (await tx.query<{ actor: string; payload_hash: string }>("SELECT actor,payload_hash FROM mutation_receipts WHERE key=$1 AND operation='import'", [key])).rows[0];
      if (receipt) { assert(receipt.actor === identity.email && receipt.payload_hash === fingerprint, 'ID permintaan sudah digunakan.', 409); return { ok: true, replay: true }; }
      const plan = await this.importPlan(tx, request);
      assert(plan.token === token, 'Pratonton import berubah. Semak fail dan padanan sekali lagi.', 409);
      const p: PreparedImport = plan.prepared, id = crypto.randomUUID();

      await tx.query(`INSERT INTO teachers(id,name,active) SELECT id,name,true FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,active=true`, [JSON.stringify(p.teachers)]);
      await tx.query('INSERT INTO schedules(id,label,effective_on,created_by,session_id) VALUES($1,$2,$3::date,$4,$5)', [id, p.label, p.effectiveOn, identity.email,this.sessionId]);
      await tx.query(`INSERT INTO schedule_teachers(schedule_id,teacher_id,display_name) SELECT $1,id,name FROM jsonb_to_recordset($2::jsonb) AS x(id text,name text)`, [id, JSON.stringify(p.teachers)]);
      await tx.query(`INSERT INTO lessons(schedule_id,id,teacher_id,day,period,start_min,end_min,subject,class_label,room,block_id,page)
        SELECT $1,id,"teacherId",day,period,"start","end",subject,"classLabel",room,"blockId",page FROM jsonb_to_recordset($2::jsonb)
        AS x(id text,"teacherId" text,day integer,period integer,"start" integer,"end" integer,subject text,"classLabel" text,room text,"blockId" text,page text)`, [id, JSON.stringify(p.lessons)]);
      await materialiseSupplement(tx,this.sessionId);
      if (plan.cancelled.length) await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=ANY($1::text[])`, [plan.cancelled.map(x => x.id), identity.email]);
      await tx.query(`UPDATE teachers t SET active=EXISTS(SELECT 1 FROM schedule_teachers st JOIN (SELECT DISTINCT ON(session_id) id FROM schedules WHERE NOT is_supplementary ORDER BY session_id,effective_on DESC,imported_at DESC,id DESC) s ON s.id=st.schedule_id WHERE st.teacher_id=t.id) OR EXISTS(SELECT 1 FROM extra_teacher_versions e WHERE e.teacher_id=t.id AND e.effective_on=(SELECT max(v.effective_on) FROM extra_teacher_versions v WHERE v.teacher_id=t.id AND v.effective_on<=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) AND e.enabled AND e.active_until>=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)`);
      await tx.query('UPDATE school SET revision=revision+1 WHERE id=1');
      await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,\'import\',$3::date,$4::jsonb)', [crypto.randomUUID(), identity.email, p.effectiveOn, JSON.stringify({ scheduleId: id, teachers: p.teachers.length, lessons: p.lessons.length, cancelled: plan.cancelled.length })]);
      await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,\'import\',$3,$4::date)', [key, identity.email, fingerprint, p.effectiveOn]);
      return { ok: true, scheduleId: id, teachers: p.teachers.length, lessons: p.lessons.length, cancelled: plan.cancelled.length, retained: plan.retained.length };
    });
  }
}
