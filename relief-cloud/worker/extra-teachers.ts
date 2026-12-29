import {assert,dateValue,minutes,nameKey,sessionValue,text,today} from '../shared/domain';
import type {AvailableWindow,Identity,TeacherRole} from '../shared/model';
import type {Database} from './db';
import {hash} from './service';
export function windowsValue(raw:unknown,sessions:string[]):AvailableWindow[]{
 assert(Array.isArray(raw)&&raw.length<=100,'Senarai waktu tersedia tidak sah.');
 const result=raw.map(w=>{assert(w&&typeof w==='object','Waktu tersedia tidak sah.');const sessionId=sessionValue(w.sessionId),day=Number(w.day),start=minutes(w.start),end=minutes(w.end);assert(sessions.includes(sessionId)&&Number.isInteger(day)&&day>=1&&day<=7&&start<end,'Semak sesi, hari dan masa tersedia.');return {sessionId,day,start,end};}).sort((a,b)=>a.sessionId.localeCompare(b.sessionId)||a.day-b.day||a.start-b.start);
 const merged:AvailableWindow[]=[];for(const w of result){const last=merged.at(-1);if(last&&last.sessionId===w.sessionId&&last.day===w.day&&w.start<=last.end)last.end=Math.max(last.end,w.end);else merged.push({...w});}return merged;
}
export class ExtraTeacherService{
 constructor(private db:Database){}
 async list(identity:Identity){
  assert(identity.role==='admin','Guru Tambahan hanya untuk pentadbir.',403);
  return this.db.read(async tx=>({teachers:(await tx.query(`SELECT t.id,t.name,t.active,e.effective_on::text AS "effectiveOn",e.active_until::text AS "activeUntil",e.kind,e.enabled,e.auto_suggest AS "autoSuggest",e.sessions,e.windows,e.version,COALESCE(r.role,'BIASA') AS role FROM teachers t LEFT JOIN LATERAL(SELECT * FROM extra_teacher_versions WHERE teacher_id=t.id ORDER BY effective_on DESC LIMIT 1) e ON true LEFT JOIN LATERAL(SELECT role FROM teacher_role_history WHERE teacher_id=t.id AND effective_on<=GREATEST(e.effective_on,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) ORDER BY effective_on DESC LIMIT 1) r ON true ORDER BY t.name`)).rows}));
 }
 async save(raw:Record<string,unknown>,identity:Identity){
  assert(identity.role==='admin','Guru Tambahan hanya untuk pentadbir.',403);
  const date=dateValue(raw.date),until=dateValue(raw.until||'2100-12-31'),key=text(raw.key,80),kind=text(raw.kind,20),role=text(raw.role,20) as TeacherRole;
  assert(date>=today()&&until>=date,'Semak tarikh mula dan tamat.');assert(['KAUNSELOR','PRAKTIKUM','LAIN'].includes(kind),'Jenis guru tidak sah.');assert(['BIASA','GKMP','KAUNSELOR','PK'].includes(role),'Jawatan tidak sah.');assert(kind!=='KAUNSELOR'||role==='KAUNSELOR','Kaunselor mesti menggunakan jawatan Kaunselor.');assert(kind!=='PRAKTIKUM'||role==='BIASA','Guru praktikum menggunakan jawatan Guru biasa.');assert(kind!=='PRAKTIKUM'||!!raw.until,'Isi tarikh tamat praktikum.');assert(typeof raw.enabled==='boolean'&&typeof raw.autoSuggest==='boolean','Status tidak sah.');assert(/^[a-f\d-]{36}$/.test(key),'ID permintaan tidak sah.');
  assert(Array.isArray(raw.sessions)&&raw.sessions.length>0&&raw.sessions.length<=2,'Pilih sesi bertugas.');const sessions=[...new Set(raw.sessions.map(sessionValue))],windows=windowsValue(raw.windows,sessions);assert(!raw.autoSuggest||windows.length>0,'Tetapkan waktu tersedia sebelum cadangan automatik diaktifkan.');
  const fingerprint=await hash(raw);let savedId='';
  await this.db.transaction(async tx=>{
   await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
   const receipt=(await tx.query<{actor:string;operation:string;payload_hash:string;result_json:{teacherId:string}}>('SELECT actor,operation,payload_hash,result_json FROM mutation_receipts WHERE key=$1',[key])).rows[0];
   if(receipt){assert(receipt.actor===identity.email&&receipt.operation==='extra-save'&&receipt.payload_hash===fingerprint,'ID permintaan sudah digunakan.',409);savedId=receipt.result_json.teacherId;return;}
   const registry=(await tx.query<{id:string;name:string}>('SELECT id,name FROM teachers')).rows;
   let id=typeof raw.teacherId==='string'&&raw.teacherId?text(raw.teacherId,100):'';
   if(id)assert(registry.some(t=>t.id===id),'Identiti guru tidak ditemui.');else{const name=text(raw.name,150);assert(name,'Isi nama guru.');assert(!registry.some(t=>nameKey(t.name)===nameKey(name)),'Nama ini sudah ada. Pilih rekod sedia ada supaya identiti tidak berganda.',409);id='T-M-'+crypto.randomUUID();await tx.query('INSERT INTO teachers(id,name,active) VALUES($1,$2,true)',[id,name]);}
   const previous=(await tx.query<{version:number;effective:string}>('SELECT version,effective_on::text AS effective FROM extra_teacher_versions WHERE teacher_id=$1 ORDER BY effective_on DESC LIMIT 1',[id])).rows[0];
   assert((previous?.version||0)===raw.version,'Rekod berubah. Muat semula sebelum menyimpan.',409);assert(!previous||date>=previous.effective,'Tarikh perubahan tidak boleh mendahului versi terakhir.');
   const version=(previous?.version||0)+1;
   await tx.query(`INSERT INTO extra_teacher_versions(teacher_id,effective_on,active_until,kind,enabled,auto_suggest,sessions,windows,version,updated_by) VALUES($1,$2::date,$3::date,$4,$5,$6,$7::text[],$8::jsonb,$9,$10) ON CONFLICT(teacher_id,effective_on) DO UPDATE SET active_until=EXCLUDED.active_until,kind=EXCLUDED.kind,enabled=EXCLUDED.enabled,auto_suggest=EXCLUDED.auto_suggest,sessions=EXCLUDED.sessions,windows=EXCLUDED.windows,version=EXCLUDED.version,updated_by=EXCLUDED.updated_by,updated_at=now()`,[id,date,until,kind,raw.enabled,raw.autoSuggest,sessions,JSON.stringify(windows),version,identity.email]);
   await tx.query(`INSERT INTO teacher_role_history(teacher_id,effective_on,role,updated_by) VALUES($1,$2::date,$3,$4) ON CONFLICT(teacher_id,effective_on) DO UPDATE SET role=EXCLUDED.role,version=teacher_role_history.version+1,updated_by=EXCLUDED.updated_by,updated_at=now()`,[id,date,role,identity.email]);
   await tx.query('UPDATE school SET revision=revision+1 WHERE id=1');
   await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,\'extra-save\',$3::date,$4::jsonb)',[crypto.randomUUID(),identity.email,date,JSON.stringify({teacherId:id,kind,enabled:raw.enabled,autoSuggest:raw.autoSuggest,version})]);
   await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date,result_json) VALUES($1,$2,\'extra-save\',$3,$4::date,$5::jsonb)',[key,identity.email,fingerprint,date,JSON.stringify({teacherId:id})]);savedId=id;
  });return {...await this.list(identity),savedId};
 }
}
